import { execFileSync } from "node:child_process"
import {
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import { homedir, tmpdir } from "node:os"
import { basename, extname, join, relative, resolve, sep } from "node:path"
import { getContentType } from "./mime"
import type { LocalTtsServerStatus, LocalTtsVoiceRecord } from "./types"

const FALLBACK_PORT = 8880
const MAX_LOG_LINES = 120
const MAX_CARRY_CHARS = 16 * 1024
const SIGKILL_FALLBACK_MS = 3000

const ALLOWED_CHILD_ENV_KEYS = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "LANG",
  "LC_ALL",
  "TMPDIR",
  "SSL_CERT_FILE",
  "REQUESTS_CA_BUNDLE",
  "HF_HOME",
  "HUGGINGFACE_HUB_CACHE",
  "TORCH_HOME",
  "XDG_CACHE_HOME",
] as const

export function isValidLocalTtsPort(port: unknown): port is number {
  return typeof port === "number" && Number.isInteger(port) && port >= 1024 && port <= 65535
}

export function resolveDefaultLocalTtsPort(): number {
  const raw = process.env.LOCAL_TTS_PORT?.trim()
  if (!raw) return FALLBACK_PORT
  const parsed = Number(raw)
  return isValidLocalTtsPort(parsed) ? parsed : FALLBACK_PORT
}

export interface LocalTtsPaths {
  installDir: string
  venvPython: string
  voicesDir: string
  serverScript: string
}

export function resolveLocalTtsPaths(repoRoot: string): LocalTtsPaths {
  const installDir =
    process.env.LOCAL_TTS_DIR?.trim() || join(homedir(), ".local", "share", "code-motion-local-tts")
  const voicesDir = process.env.LOCAL_TTS_VOICES_DIR?.trim() || join(installDir, "voices")
  const repoScript = join(repoRoot, "examples", "tutorial", "scripts", "local-tts-server.py")
  const fallbackScript = join(installDir, "local-tts-server.py")
  return {
    installDir,
    venvPython: join(installDir, ".venv", "bin", "python"),
    voicesDir,
    serverScript: existsSync(repoScript) ? repoScript : fallbackScript,
  }
}

export function isLocalTtsInstalled(repoRoot?: string): boolean {
  const paths = resolveLocalTtsPaths(repoRoot ?? process.cwd())
  return existsSync(paths.venvPython) && existsSync(paths.serverScript)
}

export function buildLocalTtsBaseUrl(port: number): string {
  return `http://127.0.0.1:${port}/v1`
}

export function buildLocalTtsChildEnv(port: number, voicesDir: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const key of ALLOWED_CHILD_ENV_KEYS) {
    const val = process.env[key]
    if (val !== undefined) env[key] = val
  }
  for (const [key, val] of Object.entries(process.env)) {
    if (key.startsWith("LOCAL_TTS_") && val !== undefined) {
      env[key] = val
    }
  }
  env.PYTORCH_ENABLE_MPS_FALLBACK = "1"
  env.LOCAL_TTS_HOST = "127.0.0.1"
  env.LOCAL_TTS_PORT = String(port)
  env.LOCAL_TTS_VOICES_DIR = voicesDir
  return env
}

export interface LocalTtsHealthResponse {
  ok: true
  backends: { f5_thai?: boolean; mlx_audio?: boolean; en_clone?: boolean }
  en_clone_model?: string
  voices: string[]
}

type SpawnedProc = ReturnType<typeof Bun.spawn>

let activeProc: SpawnedProc | null = null
let startInFlight: Promise<LocalTtsServerStatus> | null = null
const liveProcs = new Set<SpawnedProc>()
const killTimers = new WeakMap<SpawnedProc, ReturnType<typeof setTimeout>>()

let managedEnvActive = false
let originalLocalTtsUrl: string | undefined

const initialPort = resolveDefaultLocalTtsPort()
let activeState: LocalTtsServerStatus = {
  status: "stopped",
  port: initialPort,
  url: buildLocalTtsBaseUrl(initialPort),
  installed: false,
  logs: [],
}

function setManagedLocalTtsUrl(url: string) {
  if (!managedEnvActive) {
    originalLocalTtsUrl = process.env.LOCAL_TTS_URL
    managedEnvActive = true
  }
  process.env.LOCAL_TTS_URL = url
}

function restoreLocalTtsUrl() {
  if (!managedEnvActive) return
  managedEnvActive = false
  if (originalLocalTtsUrl === undefined) {
    delete process.env.LOCAL_TTS_URL
  } else {
    process.env.LOCAL_TTS_URL = originalLocalTtsUrl
  }
  originalLocalTtsUrl = undefined
}

function clearKillTimer(proc: SpawnedProc) {
  const timer = killTimers.get(proc)
  if (timer) {
    clearTimeout(timer)
    killTimers.delete(proc)
  }
}

function scheduleForceKill(proc: SpawnedProc, delayMs = SIGKILL_FALLBACK_MS) {
  clearKillTimer(proc)
  const timer = setTimeout(() => {
    killTimers.delete(proc)
    if (!liveProcs.has(proc)) return
    try {
      proc.kill("SIGKILL")
    } catch {
      // Ignore already exited process
    }
  }, delayMs)
  if (typeof (timer as { unref?: () => void }).unref === "function") {
    ;(timer as { unref: () => void }).unref()
  }
  killTimers.set(proc, timer)
}

function pushLog(line: string) {
  const clean = line.trimEnd()
  if (!clean) return
  activeState.logs.push(clean)
  if (activeState.logs.length > MAX_LOG_LINES) {
    activeState.logs.shift()
  }
}

export async function probeLocalTtsHealth(port: number): Promise<LocalTtsHealthResponse | null> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 500)
  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`, {
      method: "GET",
      signal: controller.signal,
    })
    if (!res.ok) return null
    const data = (await res.json()) as Record<string, unknown> | null
    if (
      data &&
      typeof data === "object" &&
      data.ok === true &&
      typeof data.backends === "object" &&
      data.backends !== null &&
      !Array.isArray(data.backends) &&
      Array.isArray(data.voices)
    ) {
      return data as unknown as LocalTtsHealthResponse
    }
    return null
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}

function applyHealth(health: LocalTtsHealthResponse) {
  activeState.backends = {
    f5_thai: Boolean(health.backends.f5_thai),
    mlx_audio: Boolean(health.backends.mlx_audio),
    en_clone: Boolean(health.backends.en_clone ?? health.backends.mlx_audio),
  }
  if (typeof health.en_clone_model === "string" && health.en_clone_model.trim()) {
    activeState.enCloneModel = health.en_clone_model.trim()
  }
  activeState.voices = health.voices.map((v) => String(v))
}

export function getLocalTtsStatusSync(
  repoRoot?: string,
  preferredPort?: number
): LocalTtsServerStatus {
  const resolvedPort =
    !activeProc && !activeState.external && isValidLocalTtsPort(preferredPort)
      ? preferredPort
      : activeState.port || resolveDefaultLocalTtsPort()
  const resolvedUrl = buildLocalTtsBaseUrl(resolvedPort)
  const voices = activeState.voices
    ? [...activeState.voices]
    : repoRoot
      ? listLocalTtsVoiceNamesFast(repoRoot)
      : undefined
  return {
    ...activeState,
    port: resolvedPort,
    url: resolvedUrl,
    installed: repoRoot ? isLocalTtsInstalled(repoRoot) : activeState.installed,
    logs: [...activeState.logs],
    ...(voices ? { voices } : {}),
    ...(activeState.backends ? { backends: { ...activeState.backends } } : {}),
  }
}

export async function getLocalTtsStatus(
  repoRoot?: string,
  port?: number
): Promise<LocalTtsServerStatus> {
  const targetPort = isValidLocalTtsPort(port)
    ? port
    : activeProc || activeState.external
      ? activeState.port || resolveDefaultLocalTtsPort()
      : resolveDefaultLocalTtsPort()
  const installed = repoRoot ? isLocalTtsInstalled(repoRoot) : activeState.installed
  activeState.installed = installed
  if (!activeProc && targetPort !== activeState.port) {
    activeState.port = targetPort
    activeState.url = buildLocalTtsBaseUrl(targetPort)
  }

  const probePort = activeState.port
  const procBeforeProbe = activeProc
  const health = await probeLocalTtsHealth(probePort)

  // Guard against state transitions that occurred while health check was in flight
  if (procBeforeProbe && activeProc !== procBeforeProbe) {
    return getLocalTtsStatusSync(repoRoot)
  }

  if (activeProc) {
    if (health) {
      applyHealth(health)
      if (activeState.status === "starting") {
        activeState.status = "running"
      }
      setManagedLocalTtsUrl(activeState.url)
    }
  } else if (health) {
    activeState = {
      status: "running",
      port: probePort,
      url: buildLocalTtsBaseUrl(probePort),
      installed,
      external: true,
      logs: activeState.logs,
    }
    applyHealth(health)
    setManagedLocalTtsUrl(activeState.url)
  } else if (activeState.external && activeState.status === "running") {
    activeState = {
      status: "stopped",
      port: probePort,
      url: buildLocalTtsBaseUrl(probePort),
      installed,
      logs: activeState.logs,
    }
    restoreLocalTtsUrl()
  }
  return getLocalTtsStatusSync(repoRoot)
}

async function startLocalTtsServerImpl(
  repoRoot: string,
  opts?: { port?: number }
): Promise<LocalTtsServerStatus> {
  const requestedPort = isValidLocalTtsPort(opts?.port)
    ? opts.port
    : resolveDefaultLocalTtsPort()

  const paths = resolveLocalTtsPaths(repoRoot)
  const installed = existsSync(paths.venvPython) && existsSync(paths.serverScript)
  activeState.installed = installed

  if (activeProc && (activeState.status === "starting" || activeState.status === "running")) {
    if (activeState.port === requestedPort) {
      return await getLocalTtsStatus(repoRoot, requestedPort)
    }
    // Requested a different port while managed server is running -> cleanly restart on new port
    await stopLocalTtsServerAsync(2000)
  }

  // Detect already-running external Local TTS on the target port
  const existing = await probeLocalTtsHealth(requestedPort)
  if (existing) {
    activeState = {
      status: "running",
      port: requestedPort,
      url: buildLocalTtsBaseUrl(requestedPort),
      installed,
      external: true,
      startedAt: new Date().toISOString(),
      logs: [`Detected running Local TTS server on http://127.0.0.1:${requestedPort}`],
    }
    applyHealth(existing)
    setManagedLocalTtsUrl(activeState.url)
    return getLocalTtsStatusSync(repoRoot)
  }

  if (!installed) {
    activeState = {
      status: "error",
      port: requestedPort,
      url: buildLocalTtsBaseUrl(requestedPort),
      installed: false,
      error:
        "Local TTS environment is not installed yet. Run `cd examples/tutorial && bash scripts/setup-local-tts.sh` once.",
      logs: [
        `Missing Python venv at ${paths.venvPython}`,
        "Run: cd examples/tutorial && bash scripts/setup-local-tts.sh",
      ],
    }
    return getLocalTtsStatusSync(repoRoot)
  }

  const args = [paths.venvPython, paths.serverScript]
  activeState = {
    status: "starting",
    port: requestedPort,
    url: buildLocalTtsBaseUrl(requestedPort),
    installed: true,
    startedAt: new Date().toISOString(),
    external: false,
    logs: [`$ ${args.join(" ")}`],
  }

  try {
    const proc = Bun.spawn(args, {
      cwd: paths.installDir,
      stdout: "pipe",
      stderr: "pipe",
      env: buildLocalTtsChildEnv(requestedPort, paths.voicesDir),
    })
    activeProc = proc
    liveProcs.add(proc)
    activeState.pid = proc.pid

    void proc.exited.finally(() => {
      liveProcs.delete(proc)
      clearKillTimer(proc)
    })

    const pump = async (stream: ReadableStream<Uint8Array> | null) => {
      if (!stream) return
      const reader = stream.getReader()
      const decoder = new TextDecoder()
      let carry = ""
      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          if (activeProc !== proc) break
          carry += decoder.decode(value, { stream: true }).replace(/\r/g, "\n")
          if (carry.length > MAX_CARRY_CHARS && !carry.includes("\n")) {
            pushLog(carry.slice(0, MAX_CARRY_CHARS))
            carry = ""
            continue
          }
          const parts = carry.split("\n")
          carry = parts.pop() ?? ""
          if (carry.length > MAX_CARRY_CHARS) {
            carry = carry.slice(-MAX_CARRY_CHARS)
          }
          for (const line of parts) {
            if (activeProc !== proc) break
            pushLog(line)
            if (
              activeState.status === "starting" &&
              (/Uvicorn running on/i.test(line) || /Application startup complete/i.test(line))
            ) {
              activeState.status = "running"
              setManagedLocalTtsUrl(activeState.url)
            }
          }
        }
        if (activeProc === proc) {
          carry += decoder.decode().replace(/\r/g, "\n")
          if (carry.length > MAX_CARRY_CHARS) {
            carry = carry.slice(0, MAX_CARRY_CHARS)
          }
          for (const line of carry.split("\n")) {
            if (activeProc !== proc) break
            pushLog(line)
          }
        }
      } catch {
        // Ignore stream read errors when child terminates or closes pipes
      } finally {
        try {
          reader.releaseLock()
        } catch {
          // Ignore release failures
        }
      }
    }

    void Promise.all([pump(proc.stdout), pump(proc.stderr), proc.exited])
      .then(([, , code]) => {
        clearKillTimer(proc)
        if (activeProc !== proc) return
        activeProc = null
        const wasStopped = activeState.status === "stopped"
        if (!wasStopped) {
          activeState.status = code === 0 ? "stopped" : "error"
          if (code !== 0) {
            activeState.error = `Local TTS exited with code ${code}`
          }
          pushLog(`[Local TTS exited with code ${code}]`)
        }
        activeState.pid = undefined
        restoreLocalTtsUrl()
      })
      .catch((err) => {
        clearKillTimer(proc)
        if (activeProc !== proc) return
        activeProc = null
        activeState.pid = undefined
        if (activeState.status !== "stopped") {
          activeState.status = "error"
          activeState.error = err instanceof Error ? err.message : String(err)
          pushLog(`[ERR] Local TTS monitor failed: ${activeState.error}`)
        }
        restoreLocalTtsUrl()
      })

    // Brief startup probe (Uvicorn typically boots in <1.5s)
    const getStatus = (): LocalTtsServerStatus["status"] => activeState.status
    for (let i = 0; i < 12; i++) {
      if (activeProc !== proc || getStatus() !== "starting") break
      const health = await probeLocalTtsHealth(requestedPort)
      if (activeProc !== proc || getStatus() !== "starting") {
        if (health && activeProc === proc && getStatus() === "running") {
          applyHealth(health)
        }
        break
      }
      if (health) {
        activeState.status = "running"
        applyHealth(health)
        setManagedLocalTtsUrl(activeState.url)
        break
      }
      await Bun.sleep(250)
    }
    if (activeProc === proc && getStatus() === "running" && !activeState.backends) {
      const health = await probeLocalTtsHealth(requestedPort)
      if (health && activeProc === proc && getStatus() === "running") {
        applyHealth(health)
      }
    }
  } catch (err) {
    activeProc = null
    activeState.status = "error"
    activeState.pid = undefined
    activeState.error = err instanceof Error ? err.message : String(err)
    pushLog(`[ERR] Failed to spawn Local TTS: ${activeState.error}`)
    restoreLocalTtsUrl()
  }

  return getLocalTtsStatusSync(repoRoot)
}

export function startLocalTtsServer(
  repoRoot: string,
  opts?: { port?: number }
): Promise<LocalTtsServerStatus> {
  if (startInFlight) {
    return startInFlight
  }
  const p = startLocalTtsServerImpl(repoRoot, opts).finally(() => {
    if (startInFlight === p) {
      startInFlight = null
    }
  })
  startInFlight = p
  return p
}

export function stopLocalTtsServer(forceKill = false): LocalTtsServerStatus {
  const proc = activeProc
  activeProc = null
  activeState = {
    ...activeState,
    status: "stopped",
    pid: undefined,
    external: false,
    error: undefined,
  }
  restoreLocalTtsUrl()

  if (forceKill) {
    const toKill = new Set<SpawnedProc>(liveProcs)
    if (proc) toKill.add(proc)
    for (const p of toKill) {
      clearKillTimer(p)
      try {
        p.kill("SIGKILL")
      } catch {
        // Ignore already exited process
      }
      liveProcs.delete(p)
    }
    if (proc) pushLog("[Local TTS force-stopped]")
  } else if (proc) {
    try {
      proc.kill("SIGTERM")
      scheduleForceKill(proc, SIGKILL_FALLBACK_MS)
    } catch {
      clearKillTimer(proc)
      liveProcs.delete(proc)
    }
    pushLog("[Local TTS stopped]")
  }
  return getLocalTtsStatusSync()
}

export async function stopLocalTtsServerAsync(timeoutMs = 2000): Promise<LocalTtsServerStatus> {
  const pending = new Set<SpawnedProc>(liveProcs)
  if (activeProc) pending.add(activeProc)

  stopLocalTtsServer(false)

  if (pending.size > 0) {
    const exits = Array.from(pending).map((p) => p.exited.catch(() => undefined))
    await Promise.race([Promise.all(exits), Bun.sleep(Math.max(0, timeoutMs))])

    for (const p of pending) {
      clearKillTimer(p)
      if (liveProcs.has(p)) {
        try {
          p.kill("SIGKILL")
        } catch {
          // Ignore already exited process
        }
        liveProcs.delete(p)
      }
    }
  }

  return getLocalTtsStatusSync()
}

// ---------------------------------------------------------------------------
// Voice sample library management ($LOCAL_TTS_VOICES_DIR)
// ---------------------------------------------------------------------------

const VOICE_AUDIO_EXTS = [".wav", ".mp3", ".m4a", ".flac"] as const
const SAFE_VOICE_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,47}$/
const SAFE_PREVIEW_MODEL_ALIASES = new Set(["auto", "f5-tts-th", "qwen3-tts", "kokoro"])
const SAFE_MLX_REPO_RE = /^mlx-community\/[a-zA-Z0-9._-]+$/
export const MAX_VOICE_UPLOAD_BYTES = 25 * 1024 * 1024 // 25 MB

export function isValidLocalTtsVoiceName(name: unknown): name is string {
  return (
    typeof name === "string" &&
    SAFE_VOICE_NAME_RE.test(name.trim()) &&
    !name.includes("..") &&
    name.trim() !== "." &&
    name.trim() !== ".."
  )
}

export function isAllowedLocalTtsPreviewModel(model: string, enCloneModel?: string): boolean {
  const trimmed = model.trim()
  if (!trimmed) return false
  const lower = trimmed.toLowerCase()
  if (SAFE_PREVIEW_MODEL_ALIASES.has(lower)) return true
  if (enCloneModel && trimmed === enCloneModel.trim()) return true
  return SAFE_MLX_REPO_RE.test(trimmed) && !trimmed.includes("..")
}

export function sanitizeLocalTtsVoiceName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/\.{2,}/g, ".")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, 48)
  return cleaned
}

function isSafeTargetInVoicesDir(voicesDir: string, candidatePath: string): boolean {
  const resolvedDir = resolve(voicesDir)
  const resolvedCandidate = resolve(candidatePath)
  const rel = relative(resolvedDir, resolvedCandidate)
  if (!rel || rel.startsWith("..") || rel.startsWith(sep)) return false
  try {
    const realDir = existsSync(resolvedDir) ? realpathSync(resolvedDir) : resolvedDir
    if (existsSync(resolvedCandidate)) {
      const lst = lstatSync(resolvedCandidate)
      if (lst.isSymbolicLink()) return false
      const realCandidate = realpathSync(resolvedCandidate)
      const realRel = relative(realDir, realCandidate)
      return Boolean(realRel) && !realRel.startsWith("..") && !realRel.startsWith(sep)
    }
    return true
  } catch {
    return false
  }
}

function writeFileAtomic(destPath: string, data: Uint8Array | string): void {
  const tmpPath = `${destPath}.${process.pid}.${Date.now()}.tmp`
  if (typeof data === "string") {
    writeFileSync(tmpPath, data, "utf8")
  } else {
    writeFileSync(tmpPath, data)
  }
  renameSync(tmpPath, destPath)
}

function listLocalTtsVoiceNamesFast(repoRoot: string): string[] {
  const { voicesDir } = resolveLocalTtsPaths(repoRoot)
  if (!existsSync(voicesDir)) return []
  const seen = new Set<string>()
  const names: string[] = []
  try {
    for (const entry of readdirSync(voicesDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name)
    )) {
      if (!entry.isFile()) continue
      const ext = extname(entry.name).toLowerCase()
      if (!(VOICE_AUDIO_EXTS as readonly string[]).includes(ext)) continue
      const stem = entry.name.slice(0, entry.name.length - ext.length)
      if (!isValidLocalTtsVoiceName(stem) || seen.has(stem)) continue
      seen.add(stem)
      names.push(stem)
    }
  } catch {
    return []
  }
  return names
}

function parseWavDurationSec(filePath: string): number | undefined {
  let fd: number | null = null
  try {
    fd = openSync(filePath, "r")
    const headerBuf = Buffer.alloc(4096)
    const bytesRead = readSync(fd, headerBuf, 0, headerBuf.length, 0)
    if (bytesRead < 44) return undefined
    const buf = headerBuf.subarray(0, bytesRead)
    if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
      return undefined
    }
    let offset = 12
    let byteRate = 0
    let dataSize = 0
    while (offset + 8 <= buf.length) {
      const chunkId = buf.toString("ascii", offset, offset + 4)
      const chunkSize = buf.readUInt32LE(offset + 4)
      const dataStart = offset + 8
      if (chunkId === "fmt " && dataStart + 12 <= buf.length) {
        byteRate = buf.readUInt32LE(dataStart + 8)
      } else if (chunkId === "data") {
        dataSize = chunkSize
        break
      }
      offset = dataStart + chunkSize + (chunkSize % 2)
    }
    if (byteRate > 0 && dataSize > 0) {
      return Math.round((dataSize / byteRate) * 10) / 10
    }
  } catch {
    // Ignore parse errors
  } finally {
    if (fd !== null) {
      try {
        closeSync(fd)
      } catch {
        // Ignore close errors
      }
    }
  }
  return undefined
}

function probeDurationSec(filePath: string): number | undefined {
  if (extname(filePath).toLowerCase() === ".wav") {
    const wavDur = parseWavDurationSec(filePath)
    if (wavDur !== undefined) return wavDur
  }
  try {
    const out = execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        filePath,
      ],
      { encoding: "utf8", timeout: 3000 }
    ).trim()
    const num = Number(out)
    if (Number.isFinite(num) && num > 0) {
      return Math.round(num * 10) / 10
    }
  } catch {
    // ffprobe optional
  }
  return undefined
}

function buildVoiceRecord(voicesDir: string, filePath: string): LocalTtsVoiceRecord {
  const fileName = basename(filePath)
  const ext = extname(fileName)
  const name = fileName.slice(0, fileName.length - ext.length)
  const stat = statSync(filePath)
  const txtPath = join(voicesDir, `${name}.txt`)
  let transcript = ""
  if (existsSync(txtPath)) {
    try {
      transcript = readFileSync(txtPath, "utf8").trim()
    } catch {
      transcript = ""
    }
  }
  const durationSec = probeDurationSec(filePath)
  return {
    name,
    fileName,
    transcript,
    sizeBytes: stat.size,
    ...(durationSec !== undefined ? { durationSec } : {}),
    updatedAt: stat.mtime.toISOString(),
    audioUrl: `/api/local-tts/voices/${encodeURIComponent(name)}/audio?v=${Math.floor(stat.mtimeMs)}`,
  }
}

function syncCachedVoiceList(voices: LocalTtsVoiceRecord[]) {
  activeState.voices = voices.map((v) => v.name)
}

export function listLocalTtsVoices(repoRoot: string): {
  voicesDir: string
  voices: LocalTtsVoiceRecord[]
} {
  const { voicesDir } = resolveLocalTtsPaths(repoRoot)
  if (!existsSync(voicesDir)) {
    return { voicesDir, voices: [] }
  }
  const seen = new Set<string>()
  const records: LocalTtsVoiceRecord[] = []
  const entries = readdirSync(voicesDir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name)
  )
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const ext = extname(entry.name).toLowerCase()
    if (!(VOICE_AUDIO_EXTS as readonly string[]).includes(ext)) continue
    const stem = entry.name.slice(0, entry.name.length - ext.length)
    if (!isValidLocalTtsVoiceName(stem) || seen.has(stem)) continue
    seen.add(stem)
    const full = join(voicesDir, entry.name)
    records.push(buildVoiceRecord(voicesDir, full))
  }
  syncCachedVoiceList(records)
  return { voicesDir, voices: records }
}

export function resolveLocalTtsVoiceAudio(
  repoRoot: string,
  voiceName: string
): { path: string; contentType: string } | null {
  const name = voiceName.trim()
  if (!isValidLocalTtsVoiceName(name)) return null
  const { voicesDir } = resolveLocalTtsPaths(repoRoot)
  const resolvedDir = resolve(voicesDir)
  for (const ext of VOICE_AUDIO_EXTS) {
    const candidate = resolve(resolvedDir, `${name}${ext}`)
    if (!isSafeTargetInVoicesDir(resolvedDir, candidate)) continue
    if (existsSync(candidate)) {
      return { path: candidate, contentType: getContentType(candidate) }
    }
  }
  return null
}

function prepareVoiceUploadWorkdir(
  repoRoot: string,
  opts: {
    name: string
    audioBytes: Uint8Array
    sourceExt?: string
    transcript?: string
  }
) {
  const name = opts.name.trim()
  if (!isValidLocalTtsVoiceName(name)) {
    throw new Error(
      "Invalid voice name. Use 1-48 letters, numbers, hyphens, underscores, or dots (e.g. my-voice)."
    )
  }
  if (!opts.audioBytes || opts.audioBytes.byteLength === 0) {
    throw new Error("Audio recording is empty.")
  }
  if (opts.audioBytes.byteLength > MAX_VOICE_UPLOAD_BYTES) {
    throw new Error("Audio file is too large (max 25 MB).")
  }

  const { voicesDir } = resolveLocalTtsPaths(repoRoot)
  mkdirSync(voicesDir, { recursive: true })
  const resolvedDir = resolve(voicesDir)
  const destWav = resolve(resolvedDir, `${name}.wav`)
  const destTxt = resolve(resolvedDir, `${name}.txt`)
  if (!isSafeTargetInVoicesDir(resolvedDir, destWav) || !isSafeTargetInVoicesDir(resolvedDir, destTxt)) {
    throw new Error("Invalid voice target path.")
  }

  const safeExt =
    opts.sourceExt && /^\.[a-z0-9]{1,8}$/i.test(opts.sourceExt) ? opts.sourceExt.toLowerCase() : ".webm"
  const workDir = join(tmpdir(), `cm-voice-upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  mkdirSync(workDir, { recursive: true })
  const tmpIn = join(workDir, `input${safeExt}`)
  const tmpOut = join(workDir, "normalized.wav")
  const ffmpegArgs = [
    "-y",
    "-v",
    "error",
    "-i",
    tmpIn,
    "-ac",
    "1",
    "-ar",
    "24000",
    "-c:a",
    "pcm_s16le",
    "-af",
    "highpass=f=65",
    tmpOut,
  ]
  return { name, voicesDir, resolvedDir, destWav, destTxt, workDir, tmpIn, tmpOut, ffmpegArgs }
}

function finalizeVoiceUpload(
  repoRoot: string,
  ctx: ReturnType<typeof prepareVoiceUploadWorkdir>,
  transcript?: string
): LocalTtsVoiceRecord {
  const wavBytes = readFileSync(ctx.tmpOut)
  if (wavBytes.byteLength <= 44) {
    throw new Error("Converted audio contained no sound samples.")
  }

  for (const ext of VOICE_AUDIO_EXTS) {
    if (ext === ".wav") continue
    const oldPath = resolve(ctx.resolvedDir, `${ctx.name}${ext}`)
    if (isSafeTargetInVoicesDir(ctx.resolvedDir, oldPath) && existsSync(oldPath)) {
      try {
        unlinkSync(oldPath)
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  writeFileAtomic(ctx.destWav, wavBytes)
  writeFileAtomic(ctx.destTxt, `${(transcript ?? "").trim()}\n`)
  const record = buildVoiceRecord(ctx.voicesDir, ctx.destWav)
  listLocalTtsVoices(repoRoot)
  return record
}

export function saveLocalTtsVoice(
  repoRoot: string,
  opts: {
    name: string
    audioBytes: Uint8Array
    sourceExt?: string
    transcript?: string
  }
): LocalTtsVoiceRecord {
  const ctx = prepareVoiceUploadWorkdir(repoRoot, opts)
  try {
    writeFileSync(ctx.tmpIn, opts.audioBytes)
    execFileSync("ffmpeg", ctx.ffmpegArgs, { timeout: 30_000 })
    return finalizeVoiceUpload(repoRoot, ctx, opts.transcript)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    throw new Error(`Failed to normalize voice recording with ffmpeg: ${msg}`)
  } finally {
    try {
      rmSync(ctx.workDir, { recursive: true, force: true })
    } catch {
      // Ignore temp cleanup failure
    }
  }
}

export async function saveLocalTtsVoiceAsync(
  repoRoot: string,
  opts: {
    name: string
    audioBytes: Uint8Array
    sourceExt?: string
    transcript?: string
  }
): Promise<LocalTtsVoiceRecord> {
  const ctx = prepareVoiceUploadWorkdir(repoRoot, opts)
  try {
    writeFileSync(ctx.tmpIn, opts.audioBytes)
    const proc = Bun.spawn(["ffmpeg", ...ctx.ffmpegArgs], {
      stdout: "ignore",
      stderr: "pipe",
    })
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      try {
        proc.kill("SIGKILL")
      } catch {
        // Ignore
      }
    }, 30_000)
    const [stderrText, exitCode] = await Promise.all([
      new Response(proc.stderr).text().catch(() => ""),
      proc.exited,
    ]).finally(() => clearTimeout(timer))

    if (timedOut) {
      throw new Error("ffmpeg timed out after 30s")
    }
    if (exitCode !== 0) {
      throw new Error(stderrText.trim() || `ffmpeg exited with code ${exitCode}`)
    }
    return finalizeVoiceUpload(repoRoot, ctx, opts.transcript)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    throw new Error(`Failed to normalize voice recording with ffmpeg: ${msg}`)
  } finally {
    try {
      rmSync(ctx.workDir, { recursive: true, force: true })
    } catch {
      // Ignore temp cleanup failure
    }
  }
}

export function updateLocalTtsVoiceTranscript(
  repoRoot: string,
  voiceName: string,
  transcript: string
): LocalTtsVoiceRecord {
  const name = voiceName.trim()
  const existing = resolveLocalTtsVoiceAudio(repoRoot, name)
  if (!existing) {
    throw new Error(`Voice "${name}" not found.`)
  }
  const { voicesDir } = resolveLocalTtsPaths(repoRoot)
  const resolvedDir = resolve(voicesDir)
  const txtPath = resolve(resolvedDir, `${name}.txt`)
  if (!isSafeTargetInVoicesDir(resolvedDir, txtPath)) {
    throw new Error("Invalid voice path.")
  }
  writeFileAtomic(txtPath, `${transcript.trim()}\n`)
  return buildVoiceRecord(voicesDir, existing.path)
}

export function deleteLocalTtsVoice(repoRoot: string, voiceName: string): boolean {
  const name = voiceName.trim()
  if (!isValidLocalTtsVoiceName(name)) {
    throw new Error("Invalid voice name.")
  }
  const { voicesDir } = resolveLocalTtsPaths(repoRoot)
  const resolvedDir = resolve(voicesDir)
  let deleted = false
  for (const ext of [...VOICE_AUDIO_EXTS, ".txt"]) {
    const candidate = resolve(resolvedDir, `${name}${ext}`)
    if (isSafeTargetInVoicesDir(resolvedDir, candidate) && existsSync(candidate)) {
      unlinkSync(candidate)
      deleted = true
    }
  }
  listLocalTtsVoices(repoRoot)
  return deleted
}
