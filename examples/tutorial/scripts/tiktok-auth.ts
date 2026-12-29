import { execFile } from "node:child_process"
import { createHash, randomBytes } from "node:crypto"
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { join } from "node:path"

export const TIKTOK_AUTHORIZE_URL = "https://www.tiktok.com/v2/auth/authorize/"
export const TIKTOK_TOKEN_URL = "https://open.tiktokapis.com/v2/oauth/token/"
export const DEFAULT_TIKTOK_CLI_REDIRECT_URI = "http://127.0.0.1:8086/callback/"
export const DEFAULT_TIKTOK_SCOPES = ["user.info.basic", "video.upload"]

const PKCE_CHARSET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"

export interface TikTokTokenFile {
  access_token: string
  refresh_token?: string
  open_id?: string
  scope?: string
  token_type?: string
  expires_in?: number
  refresh_expires_in?: number
  expiry_date?: number
  refresh_expiry_date?: number
  updated_at?: string
}

export interface TikTokClientConfig {
  clientKey?: string
  clientSecret?: string
  redirectUri: string
  scopes: string[]
}

export function getTikTokTokenPath(tutorialRoot: string): string {
  return join(tutorialRoot, ".tiktok-token.json")
}

export function parseTikTokScopes(raw?: string): string[] {
  if (!raw || !raw.trim()) return [...DEFAULT_TIKTOK_SCOPES]
  const parsed = raw
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  return parsed.length > 0 ? Array.from(new Set(parsed)) : [...DEFAULT_TIKTOK_SCOPES]
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function isSameCallbackEndpoint(candidateUri: string, targetUri: string): boolean {
  try {
    const a = new URL(candidateUri)
    const b = new URL(targetUri)
    const normHost = (h: string) => (h === "localhost" ? "127.0.0.1" : h.toLowerCase())
    const normPath = (p: string) => p.replace(/\/+$/, "") || "/"
    return (
      a.protocol === b.protocol &&
      normHost(a.hostname) === normHost(b.hostname) &&
      (a.port || (a.protocol === "https:" ? "443" : "80")) ===
        (b.port || (b.protocol === "https:" ? "443" : "80")) &&
      normPath(a.pathname) === normPath(b.pathname)
    )
  } catch {
    return false
  }
}

export function loadTikTokClientConfig(
  defaultRedirectUri = DEFAULT_TIKTOK_CLI_REDIRECT_URI,
  options?: { mode?: "cli" | "studio" }
): TikTokClientConfig {
  const clientKey =
    process.env.TIKTOK_CLIENT_KEY?.trim() ||
    process.env.TIKTOK_DEV_API_KEY?.trim() ||
    undefined
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET?.trim() || undefined
  const mode = options?.mode ?? "cli"

  let redirectUri: string
  if (mode === "studio") {
    const studioOverride = process.env.TIKTOK_STUDIO_REDIRECT_URI?.trim()
    const sharedOverride = process.env.TIKTOK_REDIRECT_URI?.trim()
    if (studioOverride) {
      redirectUri = studioOverride
    } else if (sharedOverride && isSameCallbackEndpoint(sharedOverride, defaultRedirectUri)) {
      redirectUri = sharedOverride
    } else {
      redirectUri = defaultRedirectUri
    }
  } else {
    redirectUri =
      process.env.TIKTOK_CLI_REDIRECT_URI?.trim() ||
      process.env.TIKTOK_REDIRECT_URI?.trim() ||
      defaultRedirectUri
  }

  const scopes = parseTikTokScopes(process.env.TIKTOK_SCOPES)
  return { clientKey, clientSecret, redirectUri, scopes }
}

/**
 * Generates a PKCE code_verifier of length 43..128 using unreserved characters
 * per TikTok Login Kit for Desktop specification.
 */
export function generateTikTokCodeVerifier(length = 64): string {
  const safeLen = Math.max(43, Math.min(128, Math.floor(length)))
  const bytes = randomBytes(safeLen)
  let out = ""
  for (let i = 0; i < safeLen; i++) {
    out += PKCE_CHARSET[bytes[i] % PKCE_CHARSET.length]
  }
  return out
}

/**
 * TikTok Login Kit for Desktop requires SHA-256 hex encoding (not base64url)
 * for code_challenge with code_challenge_method=S256.
 */
export function generateTikTokCodeChallenge(codeVerifier: string): string {
  return createHash("sha256").update(codeVerifier, "utf8").digest("hex")
}

export function buildTikTokAuthorizeUrl(params: {
  clientKey: string
  redirectUri: string
  scopes: string[]
  state: string
  codeChallenge: string
}): string {
  const query = new URLSearchParams({
    client_key: params.clientKey,
    response_type: "code",
    scope: params.scopes.join(","),
    redirect_uri: params.redirectUri,
    state: params.state,
    code_challenge: params.codeChallenge,
    code_challenge_method: "S256",
  })
  return `${TIKTOK_AUTHORIZE_URL}?${query.toString()}`
}

export function readTikTokTokenFile(tutorialRoot: string): TikTokTokenFile | null {
  const tokenPath = getTikTokTokenPath(tutorialRoot)
  if (!existsSync(tokenPath)) return null
  try {
    const parsed = JSON.parse(readFileSync(tokenPath, "utf8")) as TikTokTokenFile
    if (!parsed || typeof parsed.access_token !== "string" || !parsed.access_token.trim()) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export function writeTikTokTokenFile(tutorialRoot: string, token: TikTokTokenFile): void {
  const tokenPath = getTikTokTokenPath(tutorialRoot)
  writeFileSync(tokenPath, JSON.stringify(token, null, 2), { mode: 0o600 })
  try {
    chmodSync(tokenPath, 0o600)
  } catch {
    // Ignore on filesystems that do not support POSIX chmod
  }
}

export function deleteTikTokTokenFile(tutorialRoot: string): boolean {
  const tokenPath = getTikTokTokenPath(tutorialRoot)
  if (!existsSync(tokenPath)) return false
  rmSync(tokenPath, { force: true })
  return true
}

function normalizeTokenResponse(
  raw: Record<string, any>,
  previous?: TikTokTokenFile | null
): TikTokTokenFile {
  const data = raw.data && typeof raw.data === "object" ? raw.data : raw
  if (raw.error && typeof raw.error === "string") {
    throw new Error(`TikTok OAuth error (${raw.error}): ${raw.error_description || "Unknown error"}`)
  }
  if (data.error_code && data.error_code !== 0) {
    throw new Error(`TikTok OAuth error (${data.error_code}): ${data.description || "Unknown error"}`)
  }
  if (!data.access_token) {
    throw new Error(`TikTok OAuth response missing access_token: ${JSON.stringify(raw).slice(0, 300)}`)
  }

  const now = Date.now()
  const expiresIn = Number(data.expires_in) || 86400
  const refreshExpiresIn = Number(data.refresh_expires_in) || previous?.refresh_expires_in
  return {
    access_token: String(data.access_token),
    refresh_token: data.refresh_token ? String(data.refresh_token) : previous?.refresh_token,
    open_id: data.open_id ? String(data.open_id) : previous?.open_id,
    scope: data.scope ? String(data.scope) : previous?.scope,
    token_type: data.token_type ? String(data.token_type) : previous?.token_type || "Bearer",
    expires_in: expiresIn,
    refresh_expires_in: refreshExpiresIn,
    expiry_date: now + expiresIn * 1000,
    refresh_expiry_date: refreshExpiresIn ? now + refreshExpiresIn * 1000 : previous?.refresh_expiry_date,
    updated_at: new Date(now).toISOString(),
  }
}

export async function exchangeTikTokAuthCode(params: {
  clientKey: string
  clientSecret: string
  code: string
  redirectUri: string
  codeVerifier: string
}): Promise<TikTokTokenFile> {
  const body = new URLSearchParams({
    client_key: params.clientKey,
    client_secret: params.clientSecret,
    code: params.code,
    grant_type: "authorization_code",
    redirect_uri: params.redirectUri,
    code_verifier: params.codeVerifier,
  })

  const res = await fetch(TIKTOK_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Cache-Control": "no-cache",
    },
    body: body.toString(),
  })

  const text = await res.text()
  let parsed: Record<string, any>
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error(`TikTok token exchange failed (${res.status}): ${text.slice(0, 240)}`)
  }

  if (!res.ok) {
    throw new Error(
      `TikTok token exchange failed (${res.status}): ${parsed.error_description || parsed.message || text.slice(0, 240)}`
    )
  }

  return normalizeTokenResponse(parsed)
}

export async function refreshTikTokAccessToken(params: {
  clientKey: string
  clientSecret: string
  refreshToken: string
  previous?: TikTokTokenFile | null
}): Promise<TikTokTokenFile> {
  const body = new URLSearchParams({
    client_key: params.clientKey,
    client_secret: params.clientSecret,
    grant_type: "refresh_token",
    refresh_token: params.refreshToken,
  })

  const res = await fetch(TIKTOK_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Cache-Control": "no-cache",
    },
    body: body.toString(),
  })

  const text = await res.text()
  let parsed: Record<string, any>
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error(`TikTok token refresh failed (${res.status}): ${text.slice(0, 240)}`)
  }

  if (!res.ok) {
    throw new Error(
      `TikTok token refresh failed (${res.status}): ${parsed.error_description || parsed.message || text.slice(0, 240)}`
    )
  }

  return normalizeTokenResponse(parsed, params.previous)
}

/**
 * Returns a valid TikTok access token from `.tiktok-token.json` (auto-refreshing if expired)
 * or falls back to `process.env.TIKTOK_ACCESS_TOKEN`.
 */
export async function getValidTikTokAccessToken(tutorialRoot: string): Promise<string | null> {
  const tokenData = readTikTokTokenFile(tutorialRoot)
  const now = Date.now()

  if (tokenData) {
    if (!tokenData.expiry_date || tokenData.expiry_date > now + 60_000) {
      return tokenData.access_token
    }

    if (tokenData.refresh_token) {
      const { clientKey, clientSecret } = loadTikTokClientConfig()
      if (clientKey && clientSecret) {
        try {
          const refreshed = await refreshTikTokAccessToken({
            clientKey,
            clientSecret,
            refreshToken: tokenData.refresh_token,
            previous: tokenData,
          })
          writeTikTokTokenFile(tutorialRoot, refreshed)
          return refreshed.access_token
        } catch (err) {
          console.warn(
            `[TikTok] Token refresh failed (${err instanceof Error ? err.message : String(err)}).`
          )
        }
      }
    }
  }

  const envToken = process.env.TIKTOK_ACCESS_TOKEN?.trim()
  return envToken || null
}

function openBrowserUrl(url: string): void {
  const platform = process.platform
  if (platform === "darwin") {
    execFile("open", [url], () => {})
  } else if (platform === "win32") {
    execFile("cmd", ["/c", "start", "", url], () => {})
  } else {
    execFile("xdg-open", [url], () => {})
  }
}

/**
 * Runs the TikTok Login Kit for Desktop PKCE OAuth flow using a temporary local loopback listener.
 */
export async function runInteractiveTikTokDesktopAuth(
  tutorialRoot: string,
  options?: {
    scopes?: string[]
    redirectUri?: string
    timeoutMs?: number
  }
): Promise<TikTokTokenFile> {
  const cfg = loadTikTokClientConfig(options?.redirectUri || DEFAULT_TIKTOK_CLI_REDIRECT_URI)
  if (!cfg.clientKey || !cfg.clientSecret) {
    throw new Error(
      `TikTok Desktop OAuth credentials missing!\n` +
        `Set TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET in .env (or examples/tutorial/.env).\n` +
        `In TikTok Developer Portal -> Login Kit (Desktop), add redirect URI: ${cfg.redirectUri}`
    )
  }

  const scopes = options?.scopes && options.scopes.length > 0 ? options.scopes : cfg.scopes
  let redirectUrl: URL
  try {
    redirectUrl = new URL(cfg.redirectUri)
  } catch {
    throw new Error(`Invalid TikTok redirect URI: "${cfg.redirectUri}"`)
  }
  if (redirectUrl.protocol !== "http:") {
    throw new Error(
      `TikTok CLI loopback listener requires an http:// redirect URI (got "${cfg.redirectUri}").`
    )
  }
  const hostname = redirectUrl.hostname === "localhost" ? "127.0.0.1" : redirectUrl.hostname
  const port = Number(redirectUrl.port) || 8086
  const callbackPath = redirectUrl.pathname || "/callback/"
  const normalizedCallbackPath = callbackPath.replace(/\/+$/, "") || "/"

  const state = randomBytes(16).toString("hex")
  const codeVerifier = generateTikTokCodeVerifier(64)
  const codeChallenge = generateTikTokCodeChallenge(codeVerifier)

  const authUrl = buildTikTokAuthorizeUrl({
    clientKey: cfg.clientKey,
    redirectUri: cfg.redirectUri,
    scopes,
    state,
    codeChallenge,
  })

  console.log(`\n======================================================`)
  console.log(`🎵 TikTok Login Kit for Desktop (PKCE S256)`)
  console.log(`======================================================`)
  console.log(`🔗 Redirect URI: ${cfg.redirectUri}`)
  console.log(`🔐 Scopes: ${scopes.join(", ")}`)
  console.log(`\nOpening browser for TikTok authorization...`)
  console.log(`If it does not open automatically, visit:\n${authUrl}\n`)

  return new Promise<TikTokTokenFile>((resolve, reject) => {
    const timeoutMs = options?.timeoutMs ?? 180_000
    let settled = false

    const server = createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || "/", `http://${hostname}:${port}`)
        const reqPath = reqUrl.pathname.replace(/\/+$/, "") || "/"
        if (reqPath !== normalizedCallbackPath) {
          res.writeHead(404, { "Content-Type": "text/plain" })
          res.end("Not Found")
          return
        }

        const error = reqUrl.searchParams.get("error")
        const errorDesc = reqUrl.searchParams.get("error_description")
        const returnedState = reqUrl.searchParams.get("state")
        const code = reqUrl.searchParams.get("code")

        if (error) {
          res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" })
          res.end(
            `<h1>TikTok Authorization Cancelled</h1><p>${escapeHtml(error)}: ${escapeHtml(errorDesc || "")}</p>`
          )
          finish(new Error(`TikTok OAuth error (${error}): ${errorDesc || "Authorization denied"}`))
          return
        }

        if (!code || returnedState !== state) {
          res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" })
          res.end(`<h1>Invalid OAuth Callback</h1><p>Missing code or state mismatch.</p>`)
          finish(new Error("Invalid TikTok OAuth callback: missing code or state mismatch."))
          return
        }

        const token = await exchangeTikTokAuthCode({
          clientKey: cfg.clientKey!,
          clientSecret: cfg.clientSecret!,
          code,
          redirectUri: cfg.redirectUri,
          codeVerifier,
        })
        writeTikTokTokenFile(tutorialRoot, token)

        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
        res.end(
          `<!doctype html><html><body style="font-family:system-ui,sans-serif;padding:40px;background:#0b0f17;color:#f8fafc;">` +
            `<h1>✅ TikTok Connected (code-motion-skills)</h1>` +
            `<p>OAuth token saved locally to <code>examples/tutorial/.tiktok-token.json</code>.</p>` +
            `<p>Granted scopes: <code>${escapeHtml(token.scope || scopes.join(","))}</code></p>` +
            `<p>You can close this tab and return to your terminal.</p>` +
            `</body></html>`
        )
        finish(null, token)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        res.writeHead(500, { "Content-Type": "text/html; charset=utf-8" })
        res.end(`<h1>TikTok Token Exchange Failed</h1><pre>${escapeHtml(msg)}</pre>`)
        finish(err instanceof Error ? err : new Error(msg))
      }
    })

    const timer = setTimeout(() => {
      finish(new Error(`TikTok OAuth timed out after ${Math.round(timeoutMs / 1000)}s.`))
    }, timeoutMs)

    function finish(err: Error | null, token?: TikTokTokenFile) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      server.close()
      if (err) reject(err)
      else resolve(token!)
    }

    server.on("error", (err) => {
      finish(new Error(`Failed to start local TikTok callback server on ${hostname}:${port}: ${err.message}`))
    })

    server.listen(port, hostname, () => {
      openBrowserUrl(authUrl)
    })
  })
}
