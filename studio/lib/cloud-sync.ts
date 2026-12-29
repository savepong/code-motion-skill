import { createHash } from "node:crypto"
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import { homedir } from "node:os"
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path"
import { resolveYouTubeTokenPath } from "./metrics"
import { getContentType } from "./mime"
import { isSafeProjectId } from "./scanner"
import { isPrivateOrLoopbackHost, isSafeHttpUrl } from "./server-helpers"
import { getAiPassQuotaStatus } from "./llm"
import {
  createGoogleDriveTransport,
  getGoogleDriveAuthStatus,
  readGoogleDriveToken,
} from "./google-drive"
import type {
  CloudSyncConfig,
  CloudSyncCredentialsStatus,
  CloudSyncHistoryEntry,
  CloudSyncStatusPayload,
  IntegrationCheckItem,
  StudioDataFile,
} from "./types"

const SECRETS_FILENAME = ".studio-secrets.json"
const MANIFEST_FILENAME = "manifest.json"

const SOURCE_EXTENSIONS = new Set([
  ".js",
  ".ts",
  ".json",
  ".html",
  ".md",
  ".txt",
  ".css",
])

const MEDIA_EXTENSIONS = new Set([
  ".mp4",
  ".webm",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".svg",
  ".mp3",
  ".wav",
  ".ogg",
  ".m4a",
  ".srt",
  ".vtt",
])

interface StoredCloudSecrets {
  accessKeyId?: string
  secretAccessKey?: string
  googleDriveClientId?: string
  googleDriveClientSecret?: string
  updatedAt?: string
}

export interface ResolvedCloudCredentials {
  accessKeyId: string
  secretAccessKey: string
  source: "secrets-file" | "env" | "none"
}

export interface CloudManifestEntry {
  relPath: string
  key: string
  sha256: string
  size: number
  updatedAt: string
  contentType: string
  projectId?: string
}

export interface CloudSyncManifest {
  schemaVersion: 1
  updatedAt: string
  provider: string
  prefix: string
  files: Record<string, CloudManifestEntry>
}

export interface LocalSyncFile {
  relPath: string
  absPath: string
  size: number
  sha256: string
  contentType: string
  projectId?: string
}

export interface CloudSyncRunResult {
  entry: CloudSyncHistoryEntry
  dryRun: boolean
  uploadedFiles: string[]
  downloadedFiles: string[]
  skippedFiles: string[]
  failedFiles: Array<{ relPath: string; error: string }>
  publicUrls: Record<string, string[]>
  projectUpdates: Record<
    string,
    { lastSyncedAt: string; fileCount: number; bytes: number; publicUrls: string[] }
  >
}

export interface CloudSyncTestResult {
  ok: boolean
  provider: CloudSyncConfig["provider"]
  target: string
  latencyMs: number
  objectCount: number
  hasManifest: boolean
  message: string
}

export function getCloudSecretsPath(repoRoot: string): string {
  return join(repoRoot, "projects", SECRETS_FILENAME)
}

export function maskSecretPreview(value: string): string {
  const clean = value.trim()
  if (!clean) return ""
  if (clean.length <= 6) return "••••••"
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`
}

export function readStoredCloudSecrets(repoRoot: string): StoredCloudSecrets | null {
  const path = getCloudSecretsPath(repoRoot)
  if (!existsSync(path)) return null
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as StoredCloudSecrets
    if (!raw || typeof raw !== "object") return null
    return {
      accessKeyId: typeof raw.accessKeyId === "string" ? raw.accessKeyId.trim() : undefined,
      secretAccessKey:
        typeof raw.secretAccessKey === "string" ? raw.secretAccessKey.trim() : undefined,
      googleDriveClientId:
        typeof raw.googleDriveClientId === "string" ? raw.googleDriveClientId.trim() : undefined,
      googleDriveClientSecret:
        typeof raw.googleDriveClientSecret === "string"
          ? raw.googleDriveClientSecret.trim()
          : undefined,
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined,
    }
  } catch {
    return null
  }
}

export function saveCloudSecrets(
  repoRoot: string,
  patch: { accessKeyId?: string; secretAccessKey?: string; clear?: boolean }
): CloudSyncCredentialsStatus {
  const path = getCloudSecretsPath(repoRoot)
  if (patch.clear) {
    const existing = readStoredCloudSecrets(repoRoot)
    if (existing?.googleDriveClientId || existing?.googleDriveClientSecret) {
      const preserved: StoredCloudSecrets = {
        googleDriveClientId: existing.googleDriveClientId,
        googleDriveClientSecret: existing.googleDriveClientSecret,
        updatedAt: new Date().toISOString(),
      }
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, JSON.stringify(preserved, null, 2) + "\n", { encoding: "utf8", mode: 0o600 })
      try {
        chmodSync(path, 0o600)
      } catch {}
    } else {
      try {
        if (existsSync(path)) unlinkSync(path)
      } catch {
        // ignore
      }
    }
    return getCloudCredentialsStatus(repoRoot)
  }

  const existing = readStoredCloudSecrets(repoRoot) ?? {}
  const next: StoredCloudSecrets = {
    ...existing,
    accessKeyId:
      typeof patch.accessKeyId === "string" && patch.accessKeyId.trim()
        ? patch.accessKeyId.trim()
        : existing.accessKeyId,
    secretAccessKey:
      typeof patch.secretAccessKey === "string" && patch.secretAccessKey.trim()
        ? patch.secretAccessKey.trim()
        : existing.secretAccessKey,
    updatedAt: new Date().toISOString(),
  }
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(next, null, 2) + "\n", { encoding: "utf8", mode: 0o600 })
  try {
    chmodSync(path, 0o600)
  } catch {
    // ignore on platforms without POSIX chmod
  }
  return getCloudCredentialsStatus(repoRoot)
}

export function saveGoogleDriveClientCredentials(
  repoRoot: string,
  patch: { clientId?: string; clientSecret?: string; clear?: boolean }
): void {
  const path = getCloudSecretsPath(repoRoot)
  const existing = readStoredCloudSecrets(repoRoot) ?? {}
  if (patch.clear) {
    if (existing.accessKeyId || existing.secretAccessKey) {
      const preserved: StoredCloudSecrets = {
        accessKeyId: existing.accessKeyId,
        secretAccessKey: existing.secretAccessKey,
        updatedAt: new Date().toISOString(),
      }
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, JSON.stringify(preserved, null, 2) + "\n", { encoding: "utf8", mode: 0o600 })
      try {
        chmodSync(path, 0o600)
      } catch {}
    } else {
      try {
        if (existsSync(path)) unlinkSync(path)
      } catch {}
    }
    return
  }

  const next: StoredCloudSecrets = {
    ...existing,
    googleDriveClientId:
      typeof patch.clientId === "string" && patch.clientId.trim()
        ? patch.clientId.trim()
        : existing.googleDriveClientId,
    googleDriveClientSecret:
      typeof patch.clientSecret === "string" && patch.clientSecret.trim()
        ? patch.clientSecret.trim()
        : existing.googleDriveClientSecret,
    updatedAt: new Date().toISOString(),
  }
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(next, null, 2) + "\n", { encoding: "utf8", mode: 0o600 })
  try {
    chmodSync(path, 0o600)
  } catch {}
}

export function resolveCloudCredentials(repoRoot: string): ResolvedCloudCredentials {
  const stored = readStoredCloudSecrets(repoRoot)
  if (stored?.accessKeyId || stored?.secretAccessKey) {
    return {
      accessKeyId: stored.accessKeyId ?? "",
      secretAccessKey: stored.secretAccessKey ?? "",
      source: "secrets-file",
    }
  }
  const envKey =
    process.env.STUDIO_S3_ACCESS_KEY_ID?.trim() ||
    process.env.R2_ACCESS_KEY_ID?.trim() ||
    process.env.AWS_ACCESS_KEY_ID?.trim() ||
    ""
  const envSecret =
    process.env.STUDIO_S3_SECRET_ACCESS_KEY?.trim() ||
    process.env.R2_SECRET_ACCESS_KEY?.trim() ||
    process.env.AWS_SECRET_ACCESS_KEY?.trim() ||
    ""
  if (envKey || envSecret) {
    return {
      accessKeyId: envKey,
      secretAccessKey: envSecret,
      source: "env",
    }
  }
  return { accessKeyId: "", secretAccessKey: "", source: "none" }
}

export function getCloudCredentialsStatus(repoRoot: string): CloudSyncCredentialsStatus {
  const resolved = resolveCloudCredentials(repoRoot)
  return {
    hasAccessKey: Boolean(resolved.accessKeyId),
    hasSecretKey: Boolean(resolved.secretAccessKey),
    accessKeyPreview: resolved.accessKeyId ? maskSecretPreview(resolved.accessKeyId) : undefined,
    source: resolved.source,
  }
}

export function resolveEffectiveCloudConfig(config: CloudSyncConfig): CloudSyncConfig {
  const bucket =
    config.bucket ||
    process.env.STUDIO_S3_BUCKET?.trim() ||
    process.env.R2_BUCKET?.trim() ||
    process.env.AWS_S3_BUCKET?.trim() ||
    ""
  const endpoint =
    config.endpoint ||
    process.env.STUDIO_S3_ENDPOINT?.trim() ||
    process.env.R2_ENDPOINT?.trim() ||
    (config.provider === "gcs" ? "https://storage.googleapis.com" : "")
  const region =
    config.region ||
    process.env.STUDIO_S3_REGION?.trim() ||
    process.env.AWS_REGION?.trim() ||
    (config.provider === "r2" ? "auto" : "us-east-1")
  const publicBaseUrl =
    config.publicBaseUrl ||
    process.env.STUDIO_S3_PUBLIC_URL?.trim() ||
    process.env.R2_PUBLIC_URL?.trim() ||
    ""

  return {
    ...config,
    bucket,
    endpoint,
    region,
    publicBaseUrl: publicBaseUrl.replace(/\/+$/, ""),
  }
}

export function isCloudSyncConfigured(repoRoot: string, rawConfig: CloudSyncConfig): boolean {
  const config = resolveEffectiveCloudConfig(rawConfig)
  if (!config.enabled) return false
  if (config.provider === "local-mirror") {
    return Boolean(config.localMirrorDir.trim())
  }
  if (config.provider === "gdrive") {
    const token = readGoogleDriveToken(repoRoot)
    return Boolean(token && (token.refresh_token || token.access_token))
  }
  const creds = resolveCloudCredentials(repoRoot)
  if (!config.bucket || !creds.accessKeyId || !creds.secretAccessKey) return false
  if ((config.provider === "r2" || config.provider === "s3-custom") && !config.endpoint) {
    return false
  }
  return true
}

function isBlockedSecretPath(relPath: string): boolean {
  const lower = relPath.toLowerCase()
  const segments = lower.split("/")
  if (segments.some((s) => s.startsWith("."))) return true
  if (
    lower.includes("token.json") ||
    lower.includes("client_secrets") ||
    lower.includes(".env") ||
    lower.includes("studio-secrets") ||
    lower.endsWith(".tmp")
  ) {
    return true
  }
  return false
}

/**
 * Validates relative paths inside the cloud sync namespace:
 * - `"studio-data.json"` (maps to `projects/.studio-data.json`)
 * - `"projects/<projectId>/<subpath>"` (no traversal, no hidden segments, no secret filenames)
 */
export function isSafeSyncRelPath(relPath: string): boolean {
  if (!relPath || typeof relPath !== "string") return false
  const normalized = relPath.replace(/\\/g, "/")
  if (normalized === "studio-data.json") return true
  if (normalized.startsWith("/") || normalized.includes("..") || normalized.includes(":")) {
    return false
  }
  if (isBlockedSecretPath(normalized)) return false
  const parts = normalized.split("/")
  if (parts.length < 3 || parts[0] !== "projects") return false
  const projId = parts[1]
  if (!isSafeProjectId(projId)) return false
  return parts.every((p) => p.length > 0 && p !== "." && p !== "..")
}

function getContentTypeForSync(filePath: string): string {
  const ct = getContentType(filePath)
  if (ct !== "application/octet-stream") return ct
  return extname(filePath).toLowerCase() === ".ts"
    ? "application/javascript; charset=utf-8"
    : "text/plain; charset=utf-8"
}

function sha256File(absPath: string): string {
  const hash = createHash("sha256")
  hash.update(readFileSync(absPath))
  return hash.digest("hex")
}

function expandHomePath(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed === "~") return homedir()
  if (trimmed.startsWith("~/")) return join(homedir(), trimmed.slice(2))
  return resolve(trimmed)
}

function resolveRealPathOrAncestor(target: string): string {
  let cur = resolve(target)
  const missing: string[] = []
  while (!existsSync(cur)) {
    const parent = dirname(cur)
    if (parent === cur) break
    missing.unshift(relative(parent, cur))
    cur = parent
  }
  const realBase = existsSync(cur) ? realpathSync(cur) : cur
  return missing.length > 0 ? join(realBase, ...missing) : realBase
}

function hasSymlinkComponentWithin(candidate: string, base: string): boolean {
  const rel = relative(base, candidate)
  if (!rel || rel.startsWith("..")) return true
  let cur = base
  for (const part of rel.split(sep)) {
    if (!part) continue
    cur = join(cur, part)
    if (!existsSync(cur)) break
    if (lstatSync(cur).isSymbolicLink()) return true
  }
  return false
}

function isWithinDir(candidate: string, base: string): boolean {
  const rel = relative(base, candidate)
  return rel === "" || (!rel.startsWith("..") && !rel.startsWith(sep) && !rel.includes(":"))
}

export function validateLocalMirrorDir(repoRoot: string, rawDir: string): string {
  if (!rawDir || !rawDir.trim()) {
    throw new Error("Local mirror folder path is required.")
  }
  const target = resolveRealPathOrAncestor(expandHomePath(rawDir))
  const realRepo = resolveRealPathOrAncestor(repoRoot)
  const projectsDir = resolve(realRepo, "projects")
  const gitDir = resolve(realRepo, ".git")
  const studioDir = resolve(realRepo, "studio")
  const examplesDir = resolve(realRepo, "examples")

  if (isWithinDir(target, projectsDir) || isWithinDir(projectsDir, target)) {
    throw new Error("Local mirror folder cannot overlap with the workspace projects/ directory.")
  }
  if (isWithinDir(target, gitDir) || isWithinDir(gitDir, target)) {
    throw new Error("Local mirror folder cannot point inside .git/.")
  }
  if (isWithinDir(target, studioDir) || isWithinDir(target, examplesDir)) {
    throw new Error("Local mirror folder cannot point inside workspace source directories.")
  }

  const home = resolveRealPathOrAncestor(homedir())
  const forbiddenHomeDirs = [
    join(home, ".ssh"),
    join(home, ".aws"),
    join(home, ".gnupg"),
    join(home, ".kube"),
    join(home, ".config", "gcloud"),
  ]
  for (const sensitive of forbiddenHomeDirs) {
    if (isWithinDir(target, sensitive) || isWithinDir(sensitive, target)) {
      throw new Error("Local mirror folder cannot target sensitive credential directories.")
    }
  }
  return target
}

export function validateCloudEndpoint(
  endpoint: string,
  options?: { savedEndpoint?: string }
): void {
  if (!isSafeHttpUrl(endpoint)) {
    throw new Error("Cloud endpoint must be a valid http:// or https:// URL.")
  }
  const parsed = new URL(endpoint)
  const allowLocal = process.env.STUDIO_ALLOW_LOCAL_S3_ENDPOINT === "1"
  if (!allowLocal && parsed.protocol !== "https:") {
    throw new Error(
      "Cloud S3/R2 endpoint must use https:// (set STUDIO_ALLOW_LOCAL_S3_ENDPOINT=1 for local HTTP S3 emulators)."
    )
  }
  if (!allowLocal && isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error(
      "Cloud endpoint cannot target loopback or private network addresses (set STUDIO_ALLOW_LOCAL_S3_ENDPOINT=1 to allow local MinIO/emulators)."
    )
  }
  if (options?.savedEndpoint !== undefined) {
    const savedTrimmed = options.savedEndpoint.trim()
    let savedOrigin: string | null = null
    if (savedTrimmed) {
      try {
        savedOrigin = new URL(savedTrimmed).origin.toLowerCase()
      } catch {
        savedOrigin = null
      }
    }
    if (savedOrigin !== parsed.origin.toLowerCase()) {
      throw new Error(
        "Save your Cloud Sync settings before testing a new endpoint URL with stored credentials."
      )
    }
  }
}

interface CloudSyncTransport {
  readonly targetLabel: string
  listKeys(prefix: string): Promise<string[]>
  readText(key: string): Promise<string | null>
  readBytes(key: string): Promise<Uint8Array | null>
  writeBytes(key: string, data: Uint8Array, contentType: string): Promise<void>
}

function createTransport(
  repoRoot: string,
  rawConfig: CloudSyncConfig,
  opts?: {
    fetchImpl?: typeof fetch
    readOnly?: boolean
    savedConfig?: CloudSyncConfig
  }
): CloudSyncTransport {
  const config = resolveEffectiveCloudConfig(rawConfig)

  if (config.provider === "gdrive") {
    return createGoogleDriveTransport({
      repoRoot,
      prefix: config.prefix,
      folderId: config.googleDriveFolderId,
      storedSecrets: readStoredCloudSecrets(repoRoot),
      fetchImpl: opts?.fetchImpl,
    })
  }

  if (config.provider === "local-mirror") {
    const mirrorRoot = validateLocalMirrorDir(repoRoot, config.localMirrorDir)
    if (!opts?.readOnly) {
      mkdirSync(mirrorRoot, { recursive: true })
    }

    const resolveKeyPath = (key: string): string => {
      const clean = key.replace(/^\/+/, "").replace(/\\/g, "/")
      if (!clean || clean.includes("..")) {
        throw new Error(`Unsafe storage key: ${key}`)
      }
      const full = resolve(mirrorRoot, clean)
      if (!isWithinDir(full, mirrorRoot)) {
        throw new Error(`Storage key escapes mirror root: ${key}`)
      }
      if (existsSync(mirrorRoot) && hasSymlinkComponentWithin(full, mirrorRoot)) {
        throw new Error(`Storage key traverses a symbolic link: ${key}`)
      }
      const realFull = resolveRealPathOrAncestor(full)
      if (!isWithinDir(realFull, mirrorRoot)) {
        throw new Error(`Storage key escapes mirror root via symlink: ${key}`)
      }
      return full
    }

    const walkKeys = (dir: string, acc: string[]) => {
      if (!existsSync(dir)) return
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isSymbolicLink()) continue
        const full = join(dir, entry.name)
        if (entry.isDirectory()) {
          walkKeys(full, acc)
        } else if (entry.isFile()) {
          acc.push(relative(mirrorRoot, full).replace(/\\/g, "/"))
        }
      }
    }

    return {
      targetLabel: mirrorRoot,
      async listKeys(prefix: string) {
        if (!existsSync(mirrorRoot)) return []
        const all: string[] = []
        walkKeys(mirrorRoot, all)
        const cleanPrefix = prefix.replace(/^\/+/, "")
        return cleanPrefix ? all.filter((k) => k.startsWith(cleanPrefix)) : all
      },
      async readText(key: string) {
        const full = resolveKeyPath(key)
        if (!existsSync(full)) return null
        return readFileSync(full, "utf8")
      },
      async readBytes(key: string) {
        const full = resolveKeyPath(key)
        if (!existsSync(full)) return null
        return new Uint8Array(readFileSync(full))
      },
      async writeBytes(key: string, data: Uint8Array) {
        mkdirSync(mirrorRoot, { recursive: true })
        const full = resolveKeyPath(key)
        mkdirSync(dirname(full), { recursive: true })
        writeFileSync(full, data)
      },
    }
  }

  if (!config.bucket) {
    throw new Error("Cloud bucket name is required.")
  }
  if (config.endpoint) {
    validateCloudEndpoint(config.endpoint, {
      savedEndpoint: opts?.savedConfig ? resolveEffectiveCloudConfig(opts.savedConfig).endpoint : undefined,
    })
  }
  if ((config.provider === "r2" || config.provider === "s3-custom") && !config.endpoint) {
    throw new Error(
      config.provider === "r2"
        ? "Cloudflare R2 requires an endpoint (e.g. https://<account-id>.r2.cloudflarestorage.com)."
        : "Custom S3 provider requires an endpoint URL."
    )
  }

  const creds = resolveCloudCredentials(repoRoot)
  if (!creds.accessKeyId || !creds.secretAccessKey) {
    throw new Error(
      "Cloud Storage credentials are missing. Save Access Key + Secret Key in Settings or set STUDIO_S3_ACCESS_KEY_ID / STUDIO_S3_SECRET_ACCESS_KEY."
    )
  }

  const client = new Bun.S3Client({
    accessKeyId: creds.accessKeyId,
    secretAccessKey: creds.secretAccessKey,
    bucket: config.bucket,
    region: config.region || (config.provider === "r2" ? "auto" : "us-east-1"),
    ...(config.endpoint ? { endpoint: config.endpoint } : {}),
  })

  return {
    targetLabel: `${config.provider.toUpperCase()}://${config.bucket}/${config.prefix}`,
    async listKeys(prefix: string) {
      const keys: string[] = []
      let startAfter: string | undefined
      for (let page = 0; page < 10; page++) {
        const res = await client.list({
          prefix,
          maxKeys: 500,
          ...(startAfter ? { startAfter } : {}),
        })
        const contents = res.contents ?? []
        for (const obj of contents) {
          if (obj.key) keys.push(obj.key)
        }
        if (!res.isTruncated || contents.length === 0) break
        startAfter = contents[contents.length - 1]?.key
        if (!startAfter) break
      }
      return keys
    },
    async readText(key: string) {
      const f = client.file(key)
      if (!(await f.exists())) return null
      return await f.text()
    },
    async readBytes(key: string) {
      const f = client.file(key)
      if (!(await f.exists())) return null
      return new Uint8Array(await f.arrayBuffer())
    },
    async writeBytes(key: string, data: Uint8Array, contentType: string) {
      await client.file(key).write(data, { type: contentType })
    },
  }
}

function buildRemoteKey(prefix: string, relPath: string): string {
  const cleanPrefix = prefix.replace(/^\/+|\/+$/g, "")
  const cleanRel = relPath.replace(/^\/+/, "")
  return cleanPrefix ? `${cleanPrefix}/${cleanRel}` : cleanRel
}

function buildPublicUrl(publicBaseUrl: string, key: string): string | undefined {
  if (!publicBaseUrl || !isSafeHttpUrl(publicBaseUrl)) return undefined
  const base = publicBaseUrl.replace(/\/+$/, "")
  const encoded = key
    .split("/")
    .map((s) => encodeURIComponent(s))
    .join("/")
  return `${base}/${encoded}`
}

export function collectLocalSyncFiles(
  repoRoot: string,
  config: CloudSyncConfig,
  opts?: { projectId?: string }
): LocalSyncFile[] {
  const projectsRoot = join(repoRoot, "projects")
  const maxBytes = Math.max(1, config.maxFileSizeMB) * 1024 * 1024
  const collected: LocalSyncFile[] = []

  // 1. Studio metadata & analytics state (.studio-data.json)
  if (!opts?.projectId && config.syncStudioState) {
    const studioDataPath = join(projectsRoot, ".studio-data.json")
    if (existsSync(studioDataPath) && statSync(studioDataPath).isFile()) {
      const size = statSync(studioDataPath).size
      if (size <= maxBytes) {
        collected.push({
          relPath: "studio-data.json",
          absPath: studioDataPath,
          size,
          sha256: sha256File(studioDataPath),
          contentType: "application/json; charset=utf-8",
        })
      }
    }
  }

  if (!existsSync(projectsRoot)) return collected

  const projectIds = opts?.projectId
    ? isSafeProjectId(opts.projectId)
      ? [opts.projectId]
      : []
    : readdirSync(projectsRoot, { withFileTypes: true })
        .filter((e) => e.isDirectory() && !e.name.startsWith(".") && isSafeProjectId(e.name))
        .map((e) => e.name)

  const walkProject = (projId: string, dir: string) => {
    if (!existsSync(dir)) return
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        walkProject(projId, full)
        continue
      }
      if (!entry.isFile()) continue
      const relFromProj = relative(join(projectsRoot, projId), full).replace(/\\/g, "/")
      const relPath = `projects/${projId}/${relFromProj}`
      if (!isSafeSyncRelPath(relPath)) continue

      const ext = extname(entry.name).toLowerCase()
      const isSource = SOURCE_EXTENSIONS.has(ext)
      const isMedia = MEDIA_EXTENSIONS.has(ext)
      if (isSource && !config.syncSourceCode) continue
      if (isMedia && !config.syncRenderedMedia) continue
      if (!isSource && !isMedia) continue

      const size = statSync(full).size
      if (size > maxBytes) continue

      collected.push({
        relPath,
        absPath: full,
        size,
        sha256: sha256File(full),
        contentType: getContentTypeForSync(full),
        projectId: projId,
      })
    }
  }

  for (const projId of projectIds) {
    walkProject(projId, join(projectsRoot, projId))
  }

  return collected
}

async function loadRemoteManifest(
  transport: CloudSyncTransport,
  prefix: string
): Promise<CloudSyncManifest | null> {
  const key = buildRemoteKey(prefix, MANIFEST_FILENAME)
  const text = await transport.readText(key)
  if (!text) return null
  try {
    const parsed = JSON.parse(text) as CloudSyncManifest
    if (parsed && parsed.schemaVersion === 1 && parsed.files && typeof parsed.files === "object") {
      return parsed
    }
    return null
  } catch {
    return null
  }
}

export async function testCloudStorageConnection(
  repoRoot: string,
  rawConfig: CloudSyncConfig,
  fetchOrOpts?: typeof fetch | { fetchImpl?: typeof fetch; savedConfig?: CloudSyncConfig }
): Promise<CloudSyncTestResult> {
  const started = Date.now()
  const config = resolveEffectiveCloudConfig(rawConfig)
  const opts =
    typeof fetchOrOpts === "function" ? { fetchImpl: fetchOrOpts } : (fetchOrOpts ?? {})
  try {
    const transport = createTransport(repoRoot, config, {
      fetchImpl: opts.fetchImpl,
      savedConfig: opts.savedConfig,
      readOnly: true,
    })
    const keys = await transport.listKeys(config.prefix)
    const manifestKey = buildRemoteKey(config.prefix, MANIFEST_FILENAME)
    const hasManifest = keys.includes(manifestKey)
    return {
      ok: true,
      provider: config.provider,
      target: transport.targetLabel,
      latencyMs: Date.now() - started,
      objectCount: keys.length,
      hasManifest,
      message: `Connected to ${transport.targetLabel} (${keys.length} object${keys.length === 1 ? "" : "s"} under prefix).`,
    }
  } catch (err) {
    return {
      ok: false,
      provider: config.provider,
      target:
        config.provider === "local-mirror"
          ? config.localMirrorDir || "(unset)"
          : config.provider === "gdrive"
            ? config.googleDriveFolderId
              ? `Google Drive (folder:${config.googleDriveFolderId})`
              : `Google Drive (My Drive/${config.prefix || "code-motion-studio"})`
            : `${config.provider.toUpperCase()}://${config.bucket || "(unset)"}`,
      latencyMs: Date.now() - started,
      objectCount: 0,
      hasManifest: false,
      message: err instanceof Error ? err.message : String(err),
    }
  }
}

export async function pushCloudSync(
  repoRoot: string,
  rawConfig: CloudSyncConfig,
  opts?: { projectId?: string; dryRun?: boolean; fetchImpl?: typeof fetch }
): Promise<CloudSyncRunResult> {
  const started = Date.now()
  const config = resolveEffectiveCloudConfig(rawConfig)
  const transport = createTransport(repoRoot, config, { fetchImpl: opts?.fetchImpl })
  const localFiles = collectLocalSyncFiles(repoRoot, config, { projectId: opts?.projectId })
  const existingManifest = await loadRemoteManifest(transport, config.prefix)
  const nextFiles: Record<string, CloudManifestEntry> = {
    ...(existingManifest?.files ?? {}),
  }

  const uploadedFiles: string[] = []
  const skippedFiles: string[] = []
  const failedFiles: Array<{ relPath: string; error: string }> = []
  const publicUrlsByProject: Record<string, string[]> = {}
  const projectStats: Record<
    string,
    { fileCount: number; bytes: number; publicUrls: string[] }
  > = {}
  let bytesTransferred = 0
  const now = new Date().toISOString()

  for (const file of localFiles) {
    const remoteKey = buildRemoteKey(config.prefix, file.relPath)
    const prev = existingManifest?.files?.[file.relPath]
    const unchanged = prev && prev.sha256 === file.sha256 && prev.size === file.size

    if (file.projectId) {
      if (!projectStats[file.projectId]) {
        projectStats[file.projectId] = { fileCount: 0, bytes: 0, publicUrls: [] }
      }
      projectStats[file.projectId].fileCount += 1
      projectStats[file.projectId].bytes += file.size
      const pubUrl = buildPublicUrl(config.publicBaseUrl, remoteKey)
      if (pubUrl && /\.(mp4|png|jpg|webp|html)$/i.test(file.relPath)) {
        projectStats[file.projectId].publicUrls.push(pubUrl)
        if (!publicUrlsByProject[file.projectId]) publicUrlsByProject[file.projectId] = []
        publicUrlsByProject[file.projectId].push(pubUrl)
      }
    }

    if (unchanged) {
      skippedFiles.push(file.relPath)
      continue
    }

    if (opts?.dryRun) {
      uploadedFiles.push(file.relPath)
      bytesTransferred += file.size
      continue
    }

    try {
      const bytes = new Uint8Array(readFileSync(file.absPath))
      await transport.writeBytes(remoteKey, bytes, file.contentType)
      uploadedFiles.push(file.relPath)
      bytesTransferred += file.size
      nextFiles[file.relPath] = {
        relPath: file.relPath,
        key: remoteKey,
        sha256: file.sha256,
        size: file.size,
        updatedAt: now,
        contentType: file.contentType,
        projectId: file.projectId,
      }
    } catch (err) {
      failedFiles.push({
        relPath: file.relPath,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  if (!opts?.dryRun) {
    const manifest: CloudSyncManifest = {
      schemaVersion: 1,
      updatedAt: now,
      provider: config.provider,
      prefix: config.prefix,
      files: nextFiles,
    }
    const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest, null, 2) + "\n")
    await transport.writeBytes(
      buildRemoteKey(config.prefix, MANIFEST_FILENAME),
      manifestBytes,
      "application/json; charset=utf-8"
    )
  }

  const projectUpdates: CloudSyncRunResult["projectUpdates"] = {}
  if (!opts?.dryRun) {
    for (const [projId, st] of Object.entries(projectStats)) {
      projectUpdates[projId] = {
        lastSyncedAt: now,
        fileCount: st.fileCount,
        bytes: st.bytes,
        publicUrls: st.publicUrls.slice(0, 8),
      }
    }
  }

  const entry: CloudSyncHistoryEntry = {
    id: `sync_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    at: now,
    direction: "push",
    provider: config.provider,
    scope: opts?.projectId ?? "workspace",
    uploaded: uploadedFiles.length,
    downloaded: 0,
    skipped: skippedFiles.length,
    failed: failedFiles.length,
    bytesTransferred,
    durationMs: Date.now() - started,
    ok: failedFiles.length === 0,
    error: failedFiles.length > 0 ? failedFiles[0].error : undefined,
  }

  return {
    entry,
    dryRun: Boolean(opts?.dryRun),
    uploadedFiles,
    downloadedFiles: [],
    skippedFiles,
    failedFiles,
    publicUrls: publicUrlsByProject,
    projectUpdates,
  }
}

export async function pullCloudSync(
  repoRoot: string,
  rawConfig: CloudSyncConfig,
  opts?: { projectId?: string; dryRun?: boolean; fetchImpl?: typeof fetch }
): Promise<CloudSyncRunResult> {
  const started = Date.now()
  const config = resolveEffectiveCloudConfig(rawConfig)
  const transport = createTransport(repoRoot, config, { fetchImpl: opts?.fetchImpl })
  const manifest = await loadRemoteManifest(transport, config.prefix)
  if (!manifest) {
    throw new Error(`No cloud sync manifest (${MANIFEST_FILENAME}) found at ${transport.targetLabel}.`)
  }

  const projectsRoot = resolveRealPathOrAncestor(resolve(repoRoot, "projects"))
  const downloadedFiles: string[] = []
  const skippedFiles: string[] = []
  const failedFiles: Array<{ relPath: string; error: string }> = []
  let bytesTransferred = 0
  const now = new Date().toISOString()

  const entries = Object.values(manifest.files).filter((item) => {
    if (!isSafeSyncRelPath(item.relPath)) return false
    if (opts?.projectId) {
      return item.relPath.startsWith(`projects/${opts.projectId}/`)
    }
    if (item.relPath === "studio-data.json" && !config.syncStudioState) return false
    return true
  })

  for (const item of entries) {
    const destPath =
      item.relPath === "studio-data.json"
        ? resolve(projectsRoot, ".studio-data.json")
        : resolve(projectsRoot, item.relPath.replace(/^projects\//, ""))

    // Strict containment & symlink guard: pulled files may ONLY land inside real projects/
    const realDest = resolveRealPathOrAncestor(destPath)
    if (
      !isWithinDir(destPath, projectsRoot) ||
      !isWithinDir(realDest, projectsRoot) ||
      (existsSync(projectsRoot) && hasSymlinkComponentWithin(destPath, projectsRoot)) ||
      destPath.endsWith(SECRETS_FILENAME)
    ) {
      failedFiles.push({ relPath: item.relPath, error: "Blocked unsafe destination path." })
      continue
    }

    if (existsSync(destPath) && statSync(destPath).isFile()) {
      const localHash = sha256File(destPath)
      if (localHash === item.sha256) {
        skippedFiles.push(item.relPath)
        continue
      }
    }

    if (opts?.dryRun) {
      downloadedFiles.push(item.relPath)
      bytesTransferred += item.size
      continue
    }

    try {
      const remoteKey = item.key || buildRemoteKey(config.prefix, item.relPath)
      const bytes = await transport.readBytes(remoteKey)
      if (!bytes) {
        failedFiles.push({ relPath: item.relPath, error: "Remote object missing." })
        continue
      }
      mkdirSync(dirname(destPath), { recursive: true })
      writeFileSync(destPath, bytes)
      downloadedFiles.push(item.relPath)
      bytesTransferred += bytes.byteLength
    } catch (err) {
      failedFiles.push({
        relPath: item.relPath,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  const entry: CloudSyncHistoryEntry = {
    id: `sync_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    at: now,
    direction: "pull",
    provider: config.provider,
    scope: opts?.projectId ?? "workspace",
    uploaded: 0,
    downloaded: downloadedFiles.length,
    skipped: skippedFiles.length,
    failed: failedFiles.length,
    bytesTransferred,
    durationMs: Date.now() - started,
    ok: failedFiles.length === 0,
    error: failedFiles.length > 0 ? failedFiles[0].error : undefined,
  }

  return {
    entry,
    dryRun: Boolean(opts?.dryRun),
    uploadedFiles: [],
    downloadedFiles,
    skippedFiles,
    failedFiles,
    publicUrls: {},
    projectUpdates: {},
  }
}

export function buildCloudSyncStatusPayload(
  repoRoot: string,
  studioData: StudioDataFile,
  googleDriveRedirectUri?: string
): CloudSyncStatusPayload {
  const cfg = resolveEffectiveCloudConfig(studioData.settings.cloudSync)
  const credentials = getCloudCredentialsStatus(repoRoot)
  const port = Number(process.env.STUDIO_PORT || process.env.PORT || 4310)
  const redirectUri = googleDriveRedirectUri || `http://127.0.0.1:${port}/api/gdrive/callback`
  const googleDrive = getGoogleDriveAuthStatus(
    repoRoot,
    redirectUri,
    readStoredCloudSecrets(repoRoot)
  )
  const history = studioData.cloudSyncHistory ?? []
  return {
    configured: isCloudSyncConfigured(repoRoot, cfg),
    provider: cfg.provider,
    credentials,
    googleDrive,
    lastSync: history[0],
    history: history.slice(0, 12),
    syncedProjects: studioData.cloudSyncedProjects ?? {},
  }
}

export function buildIntegrationChecks(
  repoRoot: string,
  studioData: StudioDataFile
): IntegrationCheckItem[] {
  const hasEnv = (...keys: string[]) => keys.find((k) => Boolean(process.env[k]?.trim()))
  const cloudConfigured = isCloudSyncConfigured(repoRoot, studioData.settings.cloudSync)
  const cloudCreds = getCloudCredentialsStatus(repoRoot)
  const tutorialDir = join(repoRoot, "examples", "tutorial")
  const ytTokenPath = resolveYouTubeTokenPath(repoRoot)
  const hasYtToken = existsSync(ytTokenPath)
  const hasTtToken = existsSync(join(tutorialDir, ".tiktok-token.json"))

  const aipassKey = hasEnv("AIPASS_API_KEY", "TH_AI_PASSPORT_API_KEY")
  const aipassQuota = getAiPassQuotaStatus(repoRoot, process.env)
  const geminiKey = hasEnv("GEMINI_API_KEY", "GOOGLE_API_KEY")
  const anthropicKey = hasEnv("ANTHROPIC_API_KEY")
  const openaiKey = hasEnv("OPENAI_API_KEY")
  const elevenKey = hasEnv("ELEVENLABS_API_KEY")
  const paxaKey = hasEnv("PAXA_API_KEY", "PAXALABS_API_KEY")
  const ytKey = hasEnv("YOUTUBE_API_KEY")
  const ttClient = hasEnv("TIKTOK_CLIENT_KEY")
  const metaToken = hasEnv("META_ACCESS_TOKEN", "INSTAGRAM_ACCESS_TOKEN", "FACEBOOK_ACCESS_TOKEN")

  const aipassDetail = aipassKey
    ? aipassQuota.dailyTokenLimit > 0
      ? `${aipassQuota.model} · ${aipassQuota.usedTokens.toLocaleString()} / ${aipassQuota.dailyTokenLimit.toLocaleString()} tok today${aipassQuota.exceeded ? " (daily cap reached)" : ""}`
      : `${aipassQuota.model} · ${aipassQuota.usedTokens.toLocaleString()} tok today`
    : "Set AIPASS_API_KEY (and AIPASS_BASE_URL) in .env for TH-AI Passport credits"

  return [
    {
      id: "aipass",
      group: "ai",
      label: "TH-AI Passport (AiPASS)",
      configured: Boolean(aipassKey),
      source: aipassKey ?? "unset",
      detail: aipassDetail,
    },
    {
      id: "gemini",
      group: "ai",
      label: "Google Gemini API",
      configured: Boolean(geminiKey),
      source: geminiKey ?? "unset",
      detail: geminiKey ? "Available for Growth Coach, script generation, Gemini TTS & Lyria" : "Set GEMINI_API_KEY in .env",
    },
    {
      id: "anthropic",
      group: "ai",
      label: "Anthropic Claude API",
      configured: Boolean(anthropicKey),
      source: anthropicKey ?? "unset",
      detail: anthropicKey ? "Available for AI Growth Advisor" : "Set ANTHROPIC_API_KEY in .env",
    },
    {
      id: "openai",
      group: "ai",
      label: "OpenAI API",
      configured: Boolean(openaiKey),
      source: openaiKey ?? "unset",
      detail: openaiKey ? "Available for AI Growth Advisor" : "Set OPENAI_API_KEY in .env",
    },
    {
      id: "elevenlabs",
      group: "audio",
      label: "ElevenLabs TTS / Music",
      configured: Boolean(elevenKey),
      source: elevenKey ?? "unset",
      detail: elevenKey ? "Commercial neural voiceover enabled" : "Optional — Edge TTS free fallback active",
    },
    {
      id: "paxa",
      group: "audio",
      label: "Paxa Labs (Thai/Isan TTS)",
      configured: Boolean(paxaKey),
      source: paxaKey ?? "unset",
      detail: paxaKey ? "Thai & Isan dialect voices enabled" : "Set PAXA_API_KEY in .env for Thai/Isan voices",
    },
    {
      id: "youtube",
      group: "social",
      label: "YouTube Data API / OAuth",
      configured: Boolean(ytKey || hasYtToken),
      source: hasYtToken ? basename(ytTokenPath) : ytKey ?? "public-rss",
      detail: ytKey || hasYtToken ? "Live stats sync & uploads ready" : "Public RSS fallback active; set YOUTUBE_API_KEY for full stats",
    },
    {
      id: "tiktok",
      group: "social",
      label: "TikTok Content Posting API",
      configured: Boolean(hasTtToken || ttClient),
      source: hasTtToken ? ".tiktok-token.json" : ttClient ?? "unset",
      detail: hasTtToken ? "OAuth connected for Creator Inbox uploads" : "Configure TIKTOK_CLIENT_KEY or connect in Channel Hub",
    },
    {
      id: "meta",
      group: "social",
      label: "Meta Graph API (IG / FB)",
      configured: Boolean(metaToken),
      source: metaToken ?? "unset",
      detail: metaToken ? "Instagram & Facebook publishing ready" : "Set META_ACCESS_TOKEN in .env",
    },
    {
      id: "cloud",
      group: "cloud",
      label: `Cloud Storage (${studioData.settings.cloudSync.provider.toUpperCase()})`,
      configured: cloudConfigured,
      source:
        studioData.settings.cloudSync.provider === "local-mirror"
          ? studioData.settings.cloudSync.localMirrorDir || "unset"
          : studioData.settings.cloudSync.provider === "gdrive"
            ? readGoogleDriveToken(repoRoot)?.email || ".gdrive-token.json"
            : cloudCreds.source,
      detail: cloudConfigured
        ? "Enabled and ready to push/pull studio data & rendered media"
        : studioData.settings.cloudSync.provider === "gdrive"
          ? "Connect Google Drive in Cloud Storage Sync tab"
          : "Configure bucket & credentials in Cloud Storage Sync tab",
    },
    {
      id: "gdrive",
      group: "cloud",
      label: "Google Drive OAuth Sync",
      configured: Boolean(readGoogleDriveToken(repoRoot)),
      source: readGoogleDriveToken(repoRoot)?.email || ".gdrive-token.json",
      detail: readGoogleDriveToken(repoRoot)
        ? `Connected (${readGoogleDriveToken(repoRoot)?.email ?? "OAuth active"}) for Drive folder sync`
        : "Connect Google Drive in Settings → Cloud Storage Sync",
    },
    {
      id: "brand",
      group: "brand",
      label: "Video Brand Overlay",
      configured: true,
      source: process.env.REMOTION_COPYRIGHT_OWNER ? ".env" : "config.ts defaults",
      detail: `${process.env.REMOTION_COPYRIGHT_OWNER || "Unset (set REMOTION_COPYRIGHT_OWNER)"} · ${process.env.REMOTION_SOCIAL_HANDLE || process.env.REMOTION_YOUTUBE_HANDLE || "Unset"} · AI badge: ${process.env.REMOTION_AI_PLATFORM || "auto"}`,
    },
  ]
}
