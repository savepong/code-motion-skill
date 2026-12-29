import { createHash, randomBytes } from "node:crypto"
import { chmodSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import type { GoogleDriveAuthStatus } from "./types"

export const GOOGLE_DRIVE_TOKEN_FILENAME = ".gdrive-token.json"
export const GOOGLE_DRIVE_SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/userinfo.email",
]

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo"
const DRIVE_API_BASE = "https://www.googleapis.com/drive/v3"
const DRIVE_UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3"
const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder"
const MULTIPART_MAX_BYTES = 4.5 * 1024 * 1024

export interface GoogleDriveTokenFile {
  access_token: string
  refresh_token?: string
  token_type?: string
  scope?: string
  expires_at?: string
  email?: string
  display_name?: string
  updated_at: string
}

export interface GoogleDriveClientConfig {
  clientId: string
  clientSecret: string
  source: GoogleDriveAuthStatus["clientSource"]
}

export function getGoogleDriveTokenPath(repoRoot: string): string {
  return join(repoRoot, "projects", GOOGLE_DRIVE_TOKEN_FILENAME)
}

function maskClientId(val: string): string {
  const clean = val.trim()
  if (!clean) return ""
  if (clean.length <= 10) return "••••••"
  return `${clean.slice(0, 6)}••••${clean.slice(-6)}`
}

/**
 * Extracts a clean Google Drive folder ID from either a raw ID or a full Drive folder URL
 * (e.g. `https://drive.google.com/drive/folders/1AbC_dEf123?usp=sharing`).
 */
export function extractGoogleDriveFolderId(raw?: string | null): string {
  if (!raw || typeof raw !== "string") return ""
  const trimmed = raw.trim()
  if (!trimmed) return ""
  const folderUrlMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{8,})/)
  if (folderUrlMatch) return folderUrlMatch[1]
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{8,})/)
  if (idParamMatch) return idParamMatch[1]
  // Raw folder ID
  if (/^[a-zA-Z0-9_-]{8,128}$/.test(trimmed)) return trimmed
  return ""
}

export function resolveGoogleDriveClientConfig(
  repoRoot: string,
  storedSecrets?: { googleDriveClientId?: string; googleDriveClientSecret?: string } | null,
  env: NodeJS.ProcessEnv = process.env
): GoogleDriveClientConfig {
  // 1. Studio secrets file override
  const secId = storedSecrets?.googleDriveClientId?.trim()
  const secSecret = storedSecrets?.googleDriveClientSecret?.trim()
  if (secId && secSecret) {
    return { clientId: secId, clientSecret: secSecret, source: "secrets-file" }
  }

  // 2. Environment variables
  const envId =
    env.GOOGLE_DRIVE_CLIENT_ID?.trim() ||
    env.GOOGLE_CLIENT_ID?.trim() ||
    env.YOUTUBE_CLIENT_ID?.trim() ||
    ""
  const envSecret =
    env.GOOGLE_DRIVE_CLIENT_SECRET?.trim() ||
    env.GOOGLE_CLIENT_SECRET?.trim() ||
    env.YOUTUBE_CLIENT_SECRET?.trim() ||
    ""
  if (envId && envSecret) {
    return { clientId: envId, clientSecret: envSecret, source: "env" }
  }

  // 3. Existing Google OAuth client_secrets.json in examples/tutorial or repo root
  const candidates = [
    join(repoRoot, "examples", "tutorial", "client_secrets.json"),
    join(repoRoot, "client_secrets.json"),
  ]
  for (const path of candidates) {
    if (!existsSync(path)) continue
    try {
      const parsed = JSON.parse(readFileSync(path, "utf8")) as {
        web?: { client_id?: string; client_secret?: string }
        installed?: { client_id?: string; client_secret?: string }
      }
      const block = parsed.web ?? parsed.installed
      if (block?.client_id && block?.client_secret) {
        return {
          clientId: block.client_id.trim(),
          clientSecret: block.client_secret.trim(),
          source: "client-secrets-json",
        }
      }
    } catch {
      // ignore invalid JSON
    }
  }

  return { clientId: "", clientSecret: "", source: "none" }
}

export function readGoogleDriveToken(repoRoot: string): GoogleDriveTokenFile | null {
  const path = getGoogleDriveTokenPath(repoRoot)
  if (!existsSync(path)) return null
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as Partial<GoogleDriveTokenFile>
    if (!raw || typeof raw !== "object" || (!raw.access_token && !raw.refresh_token)) {
      return null
    }
    return {
      access_token: typeof raw.access_token === "string" ? raw.access_token : "",
      refresh_token: typeof raw.refresh_token === "string" ? raw.refresh_token : undefined,
      token_type: typeof raw.token_type === "string" ? raw.token_type : "Bearer",
      scope: typeof raw.scope === "string" ? raw.scope : undefined,
      expires_at: typeof raw.expires_at === "string" ? raw.expires_at : undefined,
      email: typeof raw.email === "string" ? raw.email : undefined,
      display_name: typeof raw.display_name === "string" ? raw.display_name : undefined,
      updated_at: typeof raw.updated_at === "string" ? raw.updated_at : new Date().toISOString(),
    }
  } catch {
    return null
  }
}

export function writeGoogleDriveToken(repoRoot: string, token: GoogleDriveTokenFile): void {
  const path = getGoogleDriveTokenPath(repoRoot)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(token, null, 2) + "\n", { encoding: "utf8", mode: 0o600 })
  try {
    chmodSync(path, 0o600)
  } catch {
    // ignore on platforms without POSIX chmod
  }
}

export function deleteGoogleDriveToken(repoRoot: string): boolean {
  const path = getGoogleDriveTokenPath(repoRoot)
  if (!existsSync(path)) return false
  try {
    unlinkSync(path)
    return true
  } catch {
    return false
  }
}

export function getGoogleDriveAuthStatus(
  repoRoot: string,
  redirectUri: string,
  storedSecrets?: { googleDriveClientId?: string; googleDriveClientSecret?: string } | null,
  env: NodeJS.ProcessEnv = process.env
): GoogleDriveAuthStatus {
  const client = resolveGoogleDriveClientConfig(repoRoot, storedSecrets, env)
  const token = readGoogleDriveToken(repoRoot)
  const scopes = token?.scope
    ? token.scope
        .split(/\s+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : []

  return {
    connected: Boolean(token && (token.refresh_token || token.access_token)),
    hasClientCredentials: Boolean(client.clientId && client.clientSecret),
    clientSource: client.source,
    clientIdPreview: client.clientId ? maskClientId(client.clientId) : undefined,
    email: token?.email,
    displayName: token?.display_name,
    expiresAt: token?.expires_at,
    scopes,
    redirectUri,
  }
}

export function generateGoogleCodeVerifier(): string {
  return randomBytes(48).toString("base64url")
}

export function generateGoogleCodeChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url")
}

export function buildGoogleDriveAuthorizeUrl(opts: {
  clientId: string
  redirectUri: string
  state: string
  codeChallenge: string
  scopes?: string[]
}): string {
  const params = new URLSearchParams({
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    response_type: "code",
    scope: (opts.scopes?.length ? opts.scopes : GOOGLE_DRIVE_SCOPES).join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state: opts.state,
    code_challenge: opts.codeChallenge,
    code_challenge_method: "S256",
  })
  return `${GOOGLE_AUTH_URL}?${params.toString()}`
}

export async function exchangeGoogleDriveAuthCode(
  opts: {
    clientId: string
    clientSecret: string
    code: string
    redirectUri: string
    codeVerifier: string
  },
  fetchImpl: typeof fetch = fetch
): Promise<GoogleDriveTokenFile> {
  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
      code: opts.code,
      redirect_uri: opts.redirectUri,
      code_verifier: opts.codeVerifier,
      grant_type: "authorization_code",
    }),
  })
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string
    refresh_token?: string
    expires_in?: number
    scope?: string
    token_type?: string
    error?: string
    error_description?: string
  }
  if (!res.ok || !body.access_token) {
    throw new Error(
      `Google OAuth token exchange failed (${res.status}): ${body.error_description || body.error || "Unknown error"}`
    )
  }

  let email: string | undefined
  let displayName: string | undefined
  try {
    const infoRes = await fetchImpl(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${body.access_token}` },
    })
    if (infoRes.ok) {
      const info = (await infoRes.json()) as { email?: string; name?: string }
      email = info.email
      displayName = info.name
    }
  } catch {
    // Non-fatal: email label is optional
  }

  const expiresAt =
    typeof body.expires_in === "number"
      ? new Date(Date.now() + body.expires_in * 1000).toISOString()
      : undefined

  return {
    access_token: body.access_token,
    refresh_token: body.refresh_token,
    token_type: body.token_type ?? "Bearer",
    scope: body.scope ?? GOOGLE_DRIVE_SCOPES.join(" "),
    expires_at: expiresAt,
    email,
    display_name: displayName,
    updated_at: new Date().toISOString(),
  }
}

export async function getValidGoogleDriveAccessToken(
  repoRoot: string,
  storedSecrets?: { googleDriveClientId?: string; googleDriveClientSecret?: string } | null,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch
): Promise<string> {
  const token = readGoogleDriveToken(repoRoot)
  if (!token) {
    throw new Error(
      "Google Drive is not connected. Open Settings → Cloud Storage Sync and click Connect Google Drive."
    )
  }

  const expMs = token.expires_at ? Date.parse(token.expires_at) : 0
  const stillFresh = Boolean(token.access_token) && (expMs === 0 || expMs > Date.now() + 90_000)
  if (stillFresh) {
    return token.access_token
  }

  if (!token.refresh_token) {
    if (token.access_token) return token.access_token
    throw new Error("Google Drive session expired. Reconnect Google Drive in Studio Settings.")
  }

  const client = resolveGoogleDriveClientConfig(repoRoot, storedSecrets, env)
  if (!client.clientId || !client.clientSecret) {
    throw new Error(
      "Google OAuth client credentials missing; cannot refresh Google Drive access token."
    )
  }

  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: client.clientId,
      client_secret: client.clientSecret,
      refresh_token: token.refresh_token,
      grant_type: "refresh_token",
    }),
  })
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string
    expires_in?: number
    scope?: string
    error?: string
    error_description?: string
  }
  if (!res.ok || !body.access_token) {
    throw new Error(
      `Google Drive token refresh failed (${res.status}): ${body.error_description || body.error || "Reconnect Google Drive in Settings."}`
    )
  }

  const updated: GoogleDriveTokenFile = {
    ...token,
    access_token: body.access_token,
    scope: body.scope ?? token.scope,
    expires_at:
      typeof body.expires_in === "number"
        ? new Date(Date.now() + body.expires_in * 1000).toISOString()
        : token.expires_at,
    updated_at: new Date().toISOString(),
  }
  writeGoogleDriveToken(repoRoot, updated)
  return updated.access_token
}

function escapeDriveQueryValue(v: string): string {
  return v.replace(/\\/g, "\\\\").replace(/'/g, "\\'")
}

export interface GoogleDriveTransport {
  readonly targetLabel: string
  listKeys(prefix: string): Promise<string[]>
  readText(key: string): Promise<string | null>
  readBytes(key: string): Promise<Uint8Array | null>
  writeBytes(key: string, data: Uint8Array, contentType: string): Promise<void>
}

/**
 * Creates a Google Drive REST API v3 transport implementing Studio's `CloudSyncTransport`.
 * Files are stored in a clean browsable folder hierarchy under either `folderId` or an
 * auto-created `<prefix>` folder inside Google Drive's root.
 */
export function createGoogleDriveTransport(opts: {
  repoRoot: string
  prefix: string
  folderId?: string
  storedSecrets?: { googleDriveClientId?: string; googleDriveClientSecret?: string } | null
  env?: NodeJS.ProcessEnv
  fetchImpl?: typeof fetch
}): GoogleDriveTransport {
  const fetchFn = opts.fetchImpl ?? fetch
  const cleanPrefix = opts.prefix.replace(/^\/+|\/+$/g, "") || "code-motion-studio"
  const explicitFolderId = extractGoogleDriveFolderId(opts.folderId)
  const folderCache = new Map<string, string>() // logical folder path -> Drive folder ID
  const fileCache = new Map<string, string>() // relative path under prefix -> Drive file ID
  let resolvedRootFolderId: string | null = explicitFolderId || null

  const getToken = () =>
    getValidGoogleDriveAccessToken(opts.repoRoot, opts.storedSecrets, opts.env, fetchFn)

  const stripPrefix = (key: string): string => {
    const norm = key.replace(/^\/+/, "")
    if (norm === cleanPrefix) return ""
    if (norm.startsWith(`${cleanPrefix}/`)) return norm.slice(cleanPrefix.length + 1)
    return norm
  }

  const findChild = async (
    parentId: string,
    name: string,
    wantFolder: boolean
  ): Promise<{ id: string; name: string } | null> => {
    const token = await getToken()
    const mimeClause = wantFolder
      ? `mimeType = '${DRIVE_FOLDER_MIME}'`
      : `mimeType != '${DRIVE_FOLDER_MIME}'`
    const q = `'${escapeDriveQueryValue(parentId)}' in parents and name = '${escapeDriveQueryValue(name)}' and ${mimeClause} and trashed = false`
    const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5`
    const res = await fetchFn(url, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) {
      const txt = await res.text().catch(() => "")
      throw new Error(`Google Drive search failed (${res.status}): ${txt.slice(0, 180)}`)
    }
    const data = (await res.json()) as { files?: Array<{ id: string; name: string }> }
    return data.files?.[0] ?? null
  }

  const createFolder = async (parentId: string, name: string): Promise<string> => {
    const token = await getToken()
    const res = await fetchFn(`${DRIVE_API_BASE}/files?fields=id,name`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=utf-8",
      },
      body: JSON.stringify({
        name,
        mimeType: DRIVE_FOLDER_MIME,
        parents: [parentId],
      }),
    })
    if (!res.ok) {
      const txt = await res.text().catch(() => "")
      throw new Error(`Failed to create Drive folder "${name}" (${res.status}): ${txt.slice(0, 180)}`)
    }
    const created = (await res.json()) as { id: string }
    return created.id
  }

  const ensureRootFolder = async (createIfMissing: boolean): Promise<string | null> => {
    if (resolvedRootFolderId) return resolvedRootFolderId
    const found = await findChild("root", cleanPrefix, true)
    if (found) {
      resolvedRootFolderId = found.id
      folderCache.set("", found.id)
      return found.id
    }
    if (!createIfMissing) return null
    const id = await createFolder("root", cleanPrefix)
    resolvedRootFolderId = id
    folderCache.set("", id)
    return id
  }

  const ensureFolderPath = async (
    segments: string[],
    createIfMissing: boolean
  ): Promise<string | null> => {
    const rootId = await ensureRootFolder(createIfMissing)
    if (!rootId) return null
    let currentId = rootId
    let pathAcc = ""
    for (const seg of segments) {
      pathAcc = pathAcc ? `${pathAcc}/${seg}` : seg
      const cached = folderCache.get(pathAcc)
      if (cached) {
        currentId = cached
        continue
      }
      const existing = await findChild(currentId, seg, true)
      if (existing) {
        folderCache.set(pathAcc, existing.id)
        currentId = existing.id
      } else if (createIfMissing) {
        const createdId = await createFolder(currentId, seg)
        folderCache.set(pathAcc, createdId)
        currentId = createdId
      } else {
        return null
      }
    }
    return currentId
  }

  const resolveFileId = async (relPath: string): Promise<string | null> => {
    const cached = fileCache.get(relPath)
    if (cached) return cached
    const parts = relPath.split("/").filter(Boolean)
    if (parts.length === 0) return null
    const fileName = parts[parts.length - 1]
    const dirSegments = parts.slice(0, -1)
    const parentId = await ensureFolderPath(dirSegments, false)
    if (!parentId) return null
    const found = await findChild(parentId, fileName, false)
    if (!found) return null
    fileCache.set(relPath, found.id)
    return found.id
  }

  const listRecursive = async (
    folderId: string,
    pathPrefix: string,
    out: string[]
  ): Promise<void> => {
    const token = await getToken()
    let pageToken: string | undefined
    for (let page = 0; page < 20; page++) {
      const q = `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false`
      const params = new URLSearchParams({
        q,
        fields: "nextPageToken,files(id,name,mimeType)",
        pageSize: "200",
      })
      if (pageToken) params.set("pageToken", pageToken)
      const res = await fetchFn(`${DRIVE_API_BASE}/files?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) {
        const txt = await res.text().catch(() => "")
        throw new Error(`Google Drive list failed (${res.status}): ${txt.slice(0, 180)}`)
      }
      const data = (await res.json()) as {
        nextPageToken?: string
        files?: Array<{ id: string; name: string; mimeType?: string }>
      }
      for (const f of data.files ?? []) {
        const rel = pathPrefix ? `${pathPrefix}/${f.name}` : f.name
        if (f.mimeType === DRIVE_FOLDER_MIME) {
          folderCache.set(rel, f.id)
          await listRecursive(f.id, rel, out)
        } else {
          fileCache.set(rel, f.id)
          out.push(`${cleanPrefix}/${rel}`)
        }
      }
      if (!data.nextPageToken) break
      pageToken = data.nextPageToken
    }
  }

  const uploadNewMultipart = async (
    parentId: string,
    name: string,
    data: Uint8Array,
    contentType: string
  ): Promise<string> => {
    const token = await getToken()
    const boundary = `cm_studio_${randomBytes(8).toString("hex")}`
    const metaJson = JSON.stringify({ name, parents: [parentId] })
    const enc = new TextEncoder()
    const head = enc.encode(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metaJson}\r\n` +
        `--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`
    )
    const tail = enc.encode(`\r\n--${boundary}--`)
    const combined = new Uint8Array(head.byteLength + data.byteLength + tail.byteLength)
    combined.set(head, 0)
    combined.set(data, head.byteLength)
    combined.set(tail, head.byteLength + data.byteLength)

    const res = await fetchFn(`${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body: combined,
    })
    if (!res.ok) {
      const txt = await res.text().catch(() => "")
      throw new Error(`Google Drive upload failed for "${name}" (${res.status}): ${txt.slice(0, 180)}`)
    }
    const created = (await res.json()) as { id: string }
    return created.id
  }

  const uploadNewResumable = async (
    parentId: string,
    name: string,
    data: Uint8Array,
    contentType: string
  ): Promise<string> => {
    const token = await getToken()
    const initRes = await fetchFn(`${DRIVE_UPLOAD_BASE}/files?uploadType=resumable&fields=id`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": contentType,
        "X-Upload-Content-Length": String(data.byteLength),
      },
      body: JSON.stringify({ name, parents: [parentId] }),
    })
    const uploadUrl = initRes.headers.get("location")
    if (!initRes.ok || !uploadUrl) {
      const txt = await initRes.text().catch(() => "")
      throw new Error(
        `Google Drive resumable init failed for "${name}" (${initRes.status}): ${txt.slice(0, 180)}`
      )
    }
    const putRes = await fetchFn(uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(data.byteLength),
      },
      body: new Uint8Array(data),
    })
    if (!putRes.ok) {
      const txt = await putRes.text().catch(() => "")
      throw new Error(
        `Google Drive resumable upload failed for "${name}" (${putRes.status}): ${txt.slice(0, 180)}`
      )
    }
    const created = (await putRes.json()) as { id: string }
    return created.id
  }

  return {
    targetLabel: explicitFolderId
      ? `Google Drive (folder:${explicitFolderId})`
      : `Google Drive (My Drive/${cleanPrefix})`,

    async listKeys(prefix: string) {
      // Verify token works even if folder doesn't exist yet
      await getToken()
      const rootId = await ensureRootFolder(false)
      if (!rootId) return []
      const keys: string[] = []
      await listRecursive(rootId, "", keys)
      const pfx = prefix.replace(/^\/+/, "")
      return pfx ? keys.filter((k) => k.startsWith(pfx)) : keys
    },

    async readText(key: string) {
      const bytes = await this.readBytes(key)
      if (!bytes) return null
      return new TextDecoder().decode(bytes)
    },

    async readBytes(key: string) {
      const rel = stripPrefix(key)
      if (!rel) return null
      const fileId = await resolveFileId(rel)
      if (!fileId) return null
      const token = await getToken()
      const res = await fetchFn(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.status === 404) return null
      if (!res.ok) {
        const txt = await res.text().catch(() => "")
        throw new Error(`Google Drive download failed (${res.status}): ${txt.slice(0, 180)}`)
      }
      return new Uint8Array(await res.arrayBuffer())
    },

    async writeBytes(key: string, data: Uint8Array, contentType: string) {
      const rel = stripPrefix(key)
      const parts = rel.split("/").filter(Boolean)
      if (parts.length === 0) throw new Error(`Invalid Drive key: ${key}`)
      const fileName = parts[parts.length - 1]
      const dirSegments = parts.slice(0, -1)
      const parentId = await ensureFolderPath(dirSegments, true)
      if (!parentId) throw new Error("Failed to resolve Google Drive sync folder.")

      const existingId = await resolveFileId(rel)
      if (existingId) {
        const token = await getToken()
        const res = await fetchFn(
          `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(existingId)}?uploadType=media&fields=id`,
          {
            method: "PATCH",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": contentType,
            },
            body: new Uint8Array(data),
          }
        )
        if (!res.ok) {
          const txt = await res.text().catch(() => "")
          throw new Error(
            `Google Drive update failed for "${fileName}" (${res.status}): ${txt.slice(0, 180)}`
          )
        }
        return
      }

      const newId =
        data.byteLength <= MULTIPART_MAX_BYTES
          ? await uploadNewMultipart(parentId, fileName, data, contentType)
          : await uploadNewResumable(parentId, fileName, data, contentType)
      fileCache.set(rel, newId)
    },
  }
}
