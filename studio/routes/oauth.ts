import { randomBytes } from "node:crypto"
import {
  buildTikTokAuthorizeUrl,
  deleteTikTokTokenFile,
  escapeHtml,
  exchangeTikTokAuthCode,
  generateTikTokCodeChallenge,
  generateTikTokCodeVerifier,
  loadTikTokClientConfig,
  parseTikTokScopes,
  readTikTokTokenFile,
  writeTikTokTokenFile,
} from "../../examples/tutorial/scripts/tiktok-auth"
import { readStoredCloudSecrets } from "../lib/cloud-sync"
import {
  buildGoogleDriveAuthorizeUrl,
  deleteGoogleDriveToken,
  exchangeGoogleDriveAuthCode,
  generateGoogleCodeChallenge,
  generateGoogleCodeVerifier,
  getGoogleDriveAuthStatus,
  resolveGoogleDriveClientConfig,
  writeGoogleDriveToken,
} from "../lib/google-drive"
import {
  buildMetaAuthorizeUrl,
  connectMetaAccount,
  deleteMetaTokenFile,
  getMetaAuthStatus,
  hasMetaAppCredentials,
  loadMetaAppConfig,
  MetaGraphClient,
  writeMetaTokenFile,
} from "../lib/meta-auth"
import { loadWorkspaceEnv } from "../lib/metrics"
import { META_OAUTH_CONNECTED_MESSAGE } from "../lib/oauth-messages"
import { buildStatePayload, htmlResponse, jsonResponse, type RouteHandler, type StudioContext } from "./context"

interface PendingOAuthBase {
  redirectUri: string
  scopes?: string[]
  createdAt: number
}

/** TikTok and Google use PKCE; Facebook Login is a confidential-client flow (state + app secret). */
type PendingOAuthEntry =
  | (PendingOAuthBase & { provider: "tiktok" | "gdrive"; codeVerifier: string })
  | (PendingOAuthBase & { provider: "meta" })

const pendingOAuth = new Map<string, PendingOAuthEntry>()
const OAUTH_TTL_MS = 10 * 60_000

function prunePendingOAuth() {
  const cutoff = Date.now() - OAUTH_TTL_MS
  for (const [key, entry] of pendingOAuth.entries()) {
    if (entry.createdAt < cutoff) pendingOAuth.delete(key)
  }
}

function renderOAuthPage(title: string, bodyHtml: string, status = 200): Response {
  return htmlResponse(
    `<!doctype html><html><body style="font-family:system-ui,sans-serif;padding:40px;background:#0b0f17;color:#f8fafc;max-width:640px;margin:auto;">` +
      `<h2>${title}</h2>${bodyHtml}</body></html>`,
    status
  )
}

function getTikTokAuthStatusPayload(ctx: StudioContext) {
  loadWorkspaceEnv(ctx.repoRoot)
  const cfg = loadTikTokClientConfig(ctx.getTikTokRedirectUri(), { mode: "studio" })
  const token = readTikTokTokenFile(ctx.tutorialRoot)
  const envToken = process.env.TIKTOK_ACCESS_TOKEN?.trim()
  const connected = Boolean(token?.access_token || envToken)
  return {
    connected,
    source: token ? "oauth-file" : envToken ? "env" : "none",
    hasClientCredentials: Boolean(cfg.clientKey && cfg.clientSecret),
    openId: token?.open_id,
    scopes: token?.scope ? parseTikTokScopes(token.scope) : cfg.scopes,
    expiresAt: token?.expiry_date ? new Date(token.expiry_date).toISOString() : undefined,
    redirectUri: cfg.redirectUri,
  }
}

function getMetaAuthStatusPayload(ctx: StudioContext) {
  loadWorkspaceEnv(ctx.repoRoot)
  return getMetaAuthStatus(ctx.tutorialRoot, ctx.getMetaRedirectUri())
}

function getGoogleDriveAuthStatusPayload(ctx: StudioContext) {
  loadWorkspaceEnv(ctx.repoRoot)
  return getGoogleDriveAuthStatus(
    ctx.repoRoot,
    ctx.getGoogleDriveRedirectUri(),
    readStoredCloudSecrets(ctx.repoRoot)
  )
}

export const handleOAuthRoutes: RouteHandler = async (req, url, ctx) => {
  const { pathname } = url

  // --- TikTok Login Kit PKCE OAuth ---
  if (pathname === "/api/tiktok/auth/status" && req.method === "GET") {
    return jsonResponse(getTikTokAuthStatusPayload(ctx))
  }

  if (pathname === "/api/tiktok/auth/disconnect" && req.method === "POST") {
    deleteTikTokTokenFile(ctx.tutorialRoot)
    return jsonResponse({
      status: getTikTokAuthStatusPayload(ctx),
      state: buildStatePayload(ctx),
    })
  }

  if (pathname === "/api/tiktok/auth/start" && req.method === "GET") {
    loadWorkspaceEnv(ctx.repoRoot)
    prunePendingOAuth()
    const cfg = loadTikTokClientConfig(ctx.getTikTokRedirectUri(), { mode: "studio" })
    if (!cfg.clientKey || !cfg.clientSecret) {
      return renderOAuthPage(
        "TikTok Desktop Credentials Missing",
        `<p>Add <code>TIKTOK_CLIENT_KEY</code> and <code>TIKTOK_CLIENT_SECRET</code> to your <code>.env</code> file, and register this Redirect URI under <strong>Login Kit (Desktop)</strong>:</p>` +
          `<pre style="background:#161d2b;padding:12px;border-radius:6px;">${escapeHtml(cfg.redirectUri)}</pre>` +
          `<p><a href="/" style="color:#60a5fa;">← Back to Code Motion Studio</a></p>`,
        400
      )
    }
    const scopesParam = url.searchParams.get("scopes")
    const scopes = scopesParam ? parseTikTokScopes(scopesParam) : cfg.scopes
    const state = randomBytes(16).toString("hex")
    const codeVerifier = generateTikTokCodeVerifier(64)
    const codeChallenge = generateTikTokCodeChallenge(codeVerifier)

    pendingOAuth.set(state, {
      provider: "tiktok",
      codeVerifier,
      redirectUri: cfg.redirectUri,
      scopes,
      createdAt: Date.now(),
    })

    const authorizeUrl = buildTikTokAuthorizeUrl({
      clientKey: cfg.clientKey,
      redirectUri: cfg.redirectUri,
      scopes,
      state,
      codeChallenge,
    })
    return Response.redirect(authorizeUrl, 302)
  }

  if (
    (pathname === "/api/tiktok/callback" || pathname === "/api/tiktok/callback/") &&
    req.method === "GET"
  ) {
    loadWorkspaceEnv(ctx.repoRoot)
    prunePendingOAuth()
    const error = url.searchParams.get("error")
    const errorDesc = url.searchParams.get("error_description")
    const state = url.searchParams.get("state") || ""
    const code = url.searchParams.get("code") || ""

    if (error) {
      if (state) pendingOAuth.delete(state)
      return renderOAuthPage(
        "TikTok Authorization Cancelled",
        `<p>${escapeHtml(error)}: ${escapeHtml(errorDesc || "Authorization was not granted.")}</p>` +
          `<p><a href="/" style="color:#60a5fa;">← Return to Studio</a></p>`,
        400
      )
    }

    const pending = pendingOAuth.get(state)
    pendingOAuth.delete(state)
    if (!pending || pending.provider !== "tiktok" || !code) {
      return renderOAuthPage(
        "Invalid or Expired TikTok OAuth State",
        `<p>Please start the connection again from Code Motion Studio.</p>` +
          `<p><a href="/" style="color:#60a5fa;">← Return to Studio</a></p>`,
        400
      )
    }

    const cfg = loadTikTokClientConfig(pending.redirectUri, { mode: "studio" })
    if (!cfg.clientKey || !cfg.clientSecret) {
      return renderOAuthPage(
        "Missing TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET",
        `<p><a href="/" style="color:#60a5fa;">← Return to Studio</a></p>`,
        500
      )
    }

    const token = await exchangeTikTokAuthCode({
      clientKey: cfg.clientKey,
      clientSecret: cfg.clientSecret,
      code,
      redirectUri: pending.redirectUri,
      codeVerifier: pending.codeVerifier,
    })
    writeTikTokTokenFile(ctx.tutorialRoot, token)

    return renderOAuthPage(
      "✅ TikTok Connected",
      `<p>Saved local token to <code>examples/tutorial/.tiktok-token.json</code>.</p>` +
        `<p>Scopes: <code>${escapeHtml(token.scope || (pending.scopes ?? []).join(","))}</code></p>` +
        `<p>Redirecting back to Code Motion Studio...</p>` +
        `<script>setTimeout(function(){ if(window.opener && !window.opener.closed){ window.opener.postMessage({type:"tiktok-oauth-connected"}, window.location.origin); window.close(); } else { window.location.replace("/?tiktok=connected"); } }, 600);</script>` +
        `<p><a href="/?tiktok=connected" style="color:#60a5fa;">Continue to Studio →</a></p>`
    )
  }

  // --- Meta (Facebook Login) for Instagram + Facebook Page sync ---
  if (pathname === "/api/meta/auth/status" && req.method === "GET") {
    return jsonResponse(getMetaAuthStatusPayload(ctx))
  }

  if (pathname === "/api/meta/auth/disconnect" && req.method === "POST") {
    deleteMetaTokenFile(ctx.tutorialRoot)
    return jsonResponse({
      status: getMetaAuthStatusPayload(ctx),
      state: buildStatePayload(ctx),
    })
  }

  if (pathname === "/api/meta/auth/start" && req.method === "GET") {
    loadWorkspaceEnv(ctx.repoRoot)
    prunePendingOAuth()
    const cfg = loadMetaAppConfig(ctx.getMetaRedirectUri())
    if (!hasMetaAppCredentials(cfg)) {
      return renderOAuthPage(
        "Meta App Credentials Missing",
        `<p>Add <code>META_APP_ID</code> and <code>META_APP_SECRET</code> to <code>examples/tutorial/.env</code>, then restart Studio.</p>` +
          `<p>In your Meta app, add this URL under <strong>Facebook Login → Settings → Valid OAuth Redirect URIs</strong> (Meta allows http://localhost redirects only while the app is in Development mode):</p>` +
          `<pre style="background:#161d2b;padding:12px;border-radius:6px;">${escapeHtml(cfg.redirectUri)}</pre>` +
          `<p><a href="/" style="color:#60a5fa;">← Back to Code Motion Studio</a></p>`,
        400
      )
    }
    const state = randomBytes(16).toString("hex")
    pendingOAuth.set(state, {
      provider: "meta",
      redirectUri: cfg.redirectUri,
      scopes: cfg.scopes,
      createdAt: Date.now(),
    })
    return Response.redirect(
      buildMetaAuthorizeUrl({ appId: cfg.appId, redirectUri: cfg.redirectUri, state, scopes: cfg.scopes }),
      302
    )
  }

  if ((pathname === "/api/meta/callback" || pathname === "/api/meta/callback/") && req.method === "GET") {
    loadWorkspaceEnv(ctx.repoRoot)
    prunePendingOAuth()
    const error = url.searchParams.get("error")
    const errorDesc = url.searchParams.get("error_description")
    const state = url.searchParams.get("state") || ""
    const code = url.searchParams.get("code") || ""

    if (error) {
      if (state) pendingOAuth.delete(state)
      return renderOAuthPage(
        "Meta Authorization Cancelled",
        `<p>${escapeHtml(error)}: ${escapeHtml(errorDesc || "Authorization was not granted.")}</p>` +
          `<p><a href="/" style="color:#60a5fa;">← Return to Studio</a></p>`,
        400
      )
    }

    const pending = pendingOAuth.get(state)
    pendingOAuth.delete(state)
    if (pending?.provider !== "meta" || !code) {
      return renderOAuthPage(
        "Invalid or Expired Meta OAuth State",
        `<p>Please start the connection again from Code Motion Studio.</p>` +
          `<p><a href="/" style="color:#60a5fa;">← Return to Studio</a></p>`,
        400
      )
    }

    const cfg = loadMetaAppConfig(pending.redirectUri)
    if (!hasMetaAppCredentials(cfg)) {
      return renderOAuthPage(
        "Missing META_APP_ID / META_APP_SECRET",
        `<p><a href="/" style="color:#60a5fa;">← Return to Studio</a></p>`,
        500
      )
    }

    let token
    try {
      token = await connectMetaAccount(new MetaGraphClient(cfg.appId, cfg.appSecret), {
        code,
        redirectUri: pending.redirectUri,
        preferredPageId: cfg.preferredPageId,
      })
    } catch (err) {
      return renderOAuthPage(
        "Meta Connection Failed",
        `<p>${escapeHtml(err instanceof Error ? err.message : String(err))}</p>` +
          `<p><a href="/" style="color:#60a5fa;">← Return to Studio</a></p>`,
        502
      )
    }
    writeMetaTokenFile(ctx.tutorialRoot, token)

    const igLine = token.instagramUserId
      ? `<p>Instagram: <strong>@${escapeHtml(token.instagramUsername || token.instagramUserId)}</strong></p>`
      : `<p>No Instagram Business/Creator account is linked to this Page, so only Facebook will sync.</p>`
    return renderOAuthPage(
      "✅ Meta Connected",
      `<p>Facebook Page: <strong>${escapeHtml(token.pageName)}</strong></p>` +
        igLine +
        `<p>Saved local token to <code>examples/tutorial/.meta-token.json</code> (0600).</p>` +
        `<p>Redirecting back to Code Motion Studio...</p>` +
        `<script>setTimeout(function(){ if(window.opener && !window.opener.closed){ window.opener.postMessage({type:${JSON.stringify(META_OAUTH_CONNECTED_MESSAGE)}}, window.location.origin); window.close(); } else { window.location.replace("/?meta=connected"); } }, 600);</script>` +
        `<p><a href="/?meta=connected" style="color:#60a5fa;">Continue to Studio →</a></p>`
    )
  }

  // --- Google Drive PKCE OAuth ---
  if (pathname === "/api/gdrive/auth/status" && req.method === "GET") {
    return jsonResponse(getGoogleDriveAuthStatusPayload(ctx))
  }

  if (pathname === "/api/gdrive/auth/disconnect" && req.method === "POST") {
    deleteGoogleDriveToken(ctx.repoRoot)
    return jsonResponse({
      status: getGoogleDriveAuthStatusPayload(ctx),
      state: buildStatePayload(ctx),
    })
  }

  if (pathname === "/api/gdrive/auth/start" && req.method === "GET") {
    loadWorkspaceEnv(ctx.repoRoot)
    prunePendingOAuth()
    const redirectUri = ctx.getGoogleDriveRedirectUri()
    const cfg = resolveGoogleDriveClientConfig(ctx.repoRoot, readStoredCloudSecrets(ctx.repoRoot))
    if (!cfg.clientId || !cfg.clientSecret) {
      return renderOAuthPage(
        "Google Drive OAuth Credentials Missing",
        `<p>Add <code>GOOGLE_DRIVE_CLIENT_ID</code> &amp; <code>GOOGLE_DRIVE_CLIENT_SECRET</code> in Settings (or <code>.env</code> / <code>client_secrets.json</code>), and register this Authorized Redirect URI in Google Cloud Console:</p>` +
          `<pre style="background:#161d2b;padding:12px;border-radius:6px;">${escapeHtml(redirectUri)}</pre>` +
          `<p><a href="/" style="color:#60a5fa;">← Back to Code Motion Studio</a></p>`,
        400
      )
    }
    const state = randomBytes(16).toString("hex")
    const codeVerifier = generateGoogleCodeVerifier()
    const codeChallenge = generateGoogleCodeChallenge(codeVerifier)

    pendingOAuth.set(state, {
      provider: "gdrive",
      codeVerifier,
      redirectUri,
      createdAt: Date.now(),
    })

    const authorizeUrl = buildGoogleDriveAuthorizeUrl({
      clientId: cfg.clientId,
      redirectUri,
      state,
      codeChallenge,
    })
    return Response.redirect(authorizeUrl, 302)
  }

  if (
    (pathname === "/api/gdrive/callback" || pathname === "/api/gdrive/callback/") &&
    req.method === "GET"
  ) {
    loadWorkspaceEnv(ctx.repoRoot)
    prunePendingOAuth()
    const error = url.searchParams.get("error")
    const state = url.searchParams.get("state") || ""
    const code = url.searchParams.get("code") || ""

    if (error) {
      if (state) pendingOAuth.delete(state)
      return renderOAuthPage(
        "Google Drive Authorization Cancelled",
        `<p>${escapeHtml(error)}</p>` +
          `<p><a href="/" style="color:#60a5fa;">← Return to Studio</a></p>`,
        400
      )
    }

    const pending = pendingOAuth.get(state)
    pendingOAuth.delete(state)
    if (!pending || pending.provider !== "gdrive" || !code) {
      return renderOAuthPage(
        "Invalid or Expired Google Drive OAuth State",
        `<p>Please start the connection again from Studio Settings → Cloud Storage Sync.</p>` +
          `<p><a href="/" style="color:#60a5fa;">← Return to Studio</a></p>`,
        400
      )
    }

    const cfg = resolveGoogleDriveClientConfig(ctx.repoRoot, readStoredCloudSecrets(ctx.repoRoot))
    if (!cfg.clientId || !cfg.clientSecret) {
      return renderOAuthPage(
        "Missing Google OAuth Client Credentials",
        `<p><a href="/" style="color:#60a5fa;">← Return to Studio</a></p>`,
        500
      )
    }

    const token = await exchangeGoogleDriveAuthCode({
      clientId: cfg.clientId,
      clientSecret: cfg.clientSecret,
      code,
      redirectUri: pending.redirectUri,
      codeVerifier: pending.codeVerifier,
    })
    writeGoogleDriveToken(ctx.repoRoot, token)

    return renderOAuthPage(
      "✅ Google Drive Connected",
      `<p>Connected account: <strong>${escapeHtml(token.email || "Google Drive")}</strong></p>` +
        `<p>Saved local token to <code>projects/.gdrive-token.json</code> (0600, excluded from sync).</p>` +
        `<p>Redirecting back to Code Motion Studio...</p>` +
        `<script>setTimeout(function(){ if(window.opener && !window.opener.closed){ window.opener.postMessage({type:"gdrive-oauth-connected"}, window.location.origin); window.close(); } else { window.location.replace("/?gdrive=connected"); } }, 600);</script>` +
        `<p><a href="/?gdrive=connected" style="color:#60a5fa;">Continue to Studio →</a></p>`
    )
  }

  return null
}
