import { chmodSync, existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"

/**
 * Facebook Login ("Connect Meta") for Instagram + Facebook Page sync.
 *
 * Pure domain + Graph API client code. HTTP routing lives in routes/oauth.ts,
 * sync lives in lib/social-sync.ts — both depend on this module, never the reverse.
 */

export const META_GRAPH_VERSION = "v21.0"
export const META_GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`
export const META_TOKEN_FILENAME = ".meta-token.json"
export const META_DEFAULT_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_read_user_content",
  "instagram_basic",
  "instagram_manage_insights",
  "business_management",
] as const

type Env = Record<string, string | undefined>
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export interface MetaAppConfig {
  appId: string
  appSecret: string
  redirectUri: string
  scopes: string[]
  /** Optional META_PAGE_ID: pin a specific Page when the user admins several. */
  preferredPageId?: string
}

export interface MetaTokenFile {
  pageId: string
  pageName: string
  pageAccessToken: string
  instagramUserId?: string
  instagramUsername?: string
  userTokenExpiresAt?: string
  obtainedAt: string
}

export interface MetaPage {
  id: string
  name: string
  accessToken: string
  instagram?: { id: string; username?: string }
}

export type MetaPlatform = "ig" | "fb"
export type MetaCredentialSource = "env" | "oauth-file"

export interface MetaCredentials {
  /** Instagram user id (ig) or Facebook Page id (fb). */
  accountId: string
  accessToken: string
  source: MetaCredentialSource
}

export interface MetaPlatformStatus {
  connected: boolean
  source: MetaCredentialSource | "none"
}

/** Safe-to-display connection status: never carries tokens. */
export interface MetaAuthStatus {
  /** Per-platform state, derived from resolveMetaCredentials (the single precedence rule). */
  platforms: Record<MetaPlatform, MetaPlatformStatus>
  /** A Connect Meta token file exists (drives Reconnect / Disconnect). */
  hasTokenFile: boolean
  hasAppCredentials: boolean
  pageName?: string
  instagramUsername?: string
  redirectUri: string
}

// ---------------------------------------------------------------------------
// App config + authorize URL
// ---------------------------------------------------------------------------

export function loadMetaAppConfig(redirectUri: string, env: Env = process.env): MetaAppConfig {
  return {
    appId: (env.META_APP_ID || "").trim(),
    appSecret: (env.META_APP_SECRET || "").trim(),
    redirectUri,
    scopes: [...META_DEFAULT_SCOPES],
    preferredPageId: env.META_PAGE_ID?.trim() || undefined,
  }
}

export function hasMetaAppCredentials(cfg: MetaAppConfig): boolean {
  return Boolean(cfg.appId && cfg.appSecret)
}

export function buildMetaAuthorizeUrl(input: {
  appId: string
  redirectUri: string
  state: string
  scopes: readonly string[]
}): string {
  const params = new URLSearchParams({
    client_id: input.appId,
    redirect_uri: input.redirectUri,
    state: input.state,
    response_type: "code",
    scope: input.scopes.join(","),
  })
  return `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth?${params.toString()}`
}

// ---------------------------------------------------------------------------
// Graph API client (fetch is injectable for tests)
// ---------------------------------------------------------------------------

/** A Facebook user access token as returned by the Graph token endpoints. */
export interface MetaUserToken {
  accessToken: string
  expiresInSeconds?: number
}

export class MetaGraphClient {
  constructor(
    private readonly appId: string,
    private readonly appSecret: string,
    private readonly fetchImpl: FetchLike = fetch
  ) {}

  exchangeCodeForUserToken(code: string, redirectUri: string): Promise<MetaUserToken> {
    return this.getToken({
      client_id: this.appId,
      client_secret: this.appSecret,
      redirect_uri: redirectUri,
      code,
    })
  }

  exchangeForLongLivedUserToken(shortLivedToken: string): Promise<MetaUserToken> {
    return this.getToken({
      grant_type: "fb_exchange_token",
      client_id: this.appId,
      client_secret: this.appSecret,
      fb_exchange_token: shortLivedToken,
    })
  }

  async listPages(userToken: string): Promise<MetaPage[]> {
    const fields = "id,name,access_token,instagram_business_account{id,username}"
    const json = await this.getJson<{ data?: Array<Record<string, any>> }>(
      `${META_GRAPH_BASE}/me/accounts?fields=${encodeURIComponent(fields)}&limit=100`,
      userToken
    )
    return (json.data ?? [])
      .filter((p) => p?.id && p?.access_token)
      .map((p) => ({
        id: String(p.id),
        name: String(p.name ?? p.id),
        accessToken: String(p.access_token),
        instagram: p.instagram_business_account?.id
          ? {
              id: String(p.instagram_business_account.id),
              username: p.instagram_business_account.username
                ? String(p.instagram_business_account.username)
                : undefined,
            }
          : undefined,
      }))
  }

  private async getToken(params: Record<string, string>): Promise<MetaUserToken> {
    const url = `${META_GRAPH_BASE}/oauth/access_token?${new URLSearchParams(params).toString()}`
    const json = await this.getJson<{ access_token?: string; expires_in?: number }>(url)
    if (!json.access_token) throw new Error("Meta token exchange returned no access_token.")
    return { accessToken: json.access_token, expiresInSeconds: json.expires_in }
  }

  private async getJson<T>(url: string, bearer?: string): Promise<T> {
    const res = await this.fetchImpl(url, {
      headers: bearer ? { Authorization: `Bearer ${bearer}` } : undefined,
    })
    const text = await res.text()
    if (!res.ok) {
      throw new Error(`Meta Graph API error (${res.status}): ${describeGraphError(text)}`)
    }
    return JSON.parse(text) as T
  }
}

/** Extracts Graph API `error.message` from a response body, falling back to a truncated body. */
export function describeGraphError(body: string): string {
  try {
    const msg = (JSON.parse(body) as { error?: { message?: string } }).error?.message
    if (msg) return msg.slice(0, 200)
  } catch {
    // not JSON
  }
  return body.slice(0, 200)
}

// ---------------------------------------------------------------------------
// Page selection + connect orchestration
// ---------------------------------------------------------------------------

/** META_PAGE_ID if given, else the first Page with a linked Instagram account, else the first Page. */
export function selectMetaPage(pages: MetaPage[], preferredPageId?: string): MetaPage {
  if (pages.length === 0) {
    throw new Error(
      "No Facebook Pages found for this login. Make sure you admin a Page and granted it to the app during sign-in."
    )
  }
  if (preferredPageId) {
    const pinned = pages.find((p) => p.id === preferredPageId)
    if (!pinned) throw new Error(`META_PAGE_ID ${preferredPageId} is not among the Pages granted to the app.`)
    return pinned
  }
  return pages.find((p) => p.instagram) ?? pages[0]
}

export async function connectMetaAccount(
  client: MetaGraphClient,
  input: { code: string; redirectUri: string; preferredPageId?: string },
  now: () => Date = () => new Date()
): Promise<MetaTokenFile> {
  const shortLived = await client.exchangeCodeForUserToken(input.code, input.redirectUri)
  const longLived = await client.exchangeForLongLivedUserToken(shortLived.accessToken)
  const page = selectMetaPage(await client.listPages(longLived.accessToken), input.preferredPageId)
  const obtained = now()
  return {
    pageId: page.id,
    pageName: page.name,
    pageAccessToken: page.accessToken,
    instagramUserId: page.instagram?.id,
    instagramUsername: page.instagram?.username,
    userTokenExpiresAt: longLived.expiresInSeconds
      ? new Date(obtained.getTime() + longLived.expiresInSeconds * 1000).toISOString()
      : undefined,
    obtainedAt: obtained.toISOString(),
  }
}

// ---------------------------------------------------------------------------
// Token file store
// ---------------------------------------------------------------------------

export function getMetaTokenPath(tutorialRoot: string): string {
  return join(tutorialRoot, META_TOKEN_FILENAME)
}

export function readMetaTokenFile(tutorialRoot: string): MetaTokenFile | null {
  const path = getMetaTokenPath(tutorialRoot)
  if (!existsSync(path)) return null
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Partial<MetaTokenFile>
    if (!parsed.pageId || !parsed.pageAccessToken) return null
    return parsed as MetaTokenFile
  } catch {
    return null
  }
}

export function writeMetaTokenFile(tutorialRoot: string, token: MetaTokenFile): void {
  const path = getMetaTokenPath(tutorialRoot)
  writeFileSync(path, JSON.stringify(token, null, 2), { mode: 0o600 })
  try {
    chmodSync(path, 0o600)
  } catch {
    // Ignore on filesystems without POSIX permissions
  }
}

export function deleteMetaTokenFile(tutorialRoot: string): boolean {
  const path = getMetaTokenPath(tutorialRoot)
  if (!existsSync(path)) return false
  unlinkSync(path)
  return true
}

// ---------------------------------------------------------------------------
// Credential resolution for sync (env wins over the token file)
// ---------------------------------------------------------------------------

const ENV_KEYS: Record<MetaPlatform, { id: string; token: string }> = {
  ig: { id: "INSTAGRAM_USER_ID", token: "INSTAGRAM_ACCESS_TOKEN" },
  fb: { id: "FACEBOOK_PAGE_ID", token: "FACEBOOK_PAGE_ACCESS_TOKEN" },
}

export function metaEnvKeys(platform: MetaPlatform): string[] {
  return [ENV_KEYS[platform].id, ENV_KEYS[platform].token]
}

export function resolveMetaCredentials(
  platform: MetaPlatform,
  tutorialRoot: string,
  env: Env = process.env
): MetaCredentials | null {
  const keys = ENV_KEYS[platform]
  const envId = env[keys.id]?.trim()
  const envToken = env[keys.token]?.trim()
  if (envId && envToken) return { accountId: envId, accessToken: envToken, source: "env" }

  const file = readMetaTokenFile(tutorialRoot)
  if (!file) return null
  const accountId = platform === "ig" ? file.instagramUserId : file.pageId
  if (!accountId) return null
  return { accountId, accessToken: file.pageAccessToken, source: "oauth-file" }
}

export function getMetaAuthStatus(
  tutorialRoot: string,
  redirectUri: string,
  env: Env = process.env
): MetaAuthStatus {
  const cfg = loadMetaAppConfig(redirectUri, env)
  const file = readMetaTokenFile(tutorialRoot)
  const platformStatus = (platform: MetaPlatform): MetaPlatformStatus => {
    const creds = resolveMetaCredentials(platform, tutorialRoot, env)
    return { connected: Boolean(creds), source: creds?.source ?? "none" }
  }
  return {
    platforms: { ig: platformStatus("ig"), fb: platformStatus("fb") },
    hasTokenFile: Boolean(file),
    hasAppCredentials: hasMetaAppCredentials(cfg),
    pageName: file?.pageName,
    instagramUsername: file?.instagramUsername,
    redirectUri: cfg.redirectUri,
  }
}
