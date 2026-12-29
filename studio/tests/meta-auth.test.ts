import { describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  buildMetaAuthorizeUrl,
  connectMetaAccount,
  deleteMetaTokenFile,
  getMetaAuthStatus,
  getMetaTokenPath,
  META_DEFAULT_SCOPES,
  MetaGraphClient,
  type MetaPage,
  type MetaTokenFile,
  readMetaTokenFile,
  resolveMetaCredentials,
  selectMetaPage,
  writeMetaTokenFile,
} from "../lib/meta-auth"

const REDIRECT = "http://127.0.0.1:4310/api/meta/callback"

function withTempDir(fn: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), "meta-auth-"))
  try {
    fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const sampleToken: MetaTokenFile = {
  pageId: "page-1",
  pageName: "KMVSD",
  pageAccessToken: "page-token",
  instagramUserId: "ig-1",
  instagramUsername: "kmvsd.motion",
  obtainedAt: "2026-12-16T00:00:00.000Z",
}

describe("buildMetaAuthorizeUrl", () => {
  test("targets the v21.0 dialog with code flow, state and comma-joined scopes", () => {
    const url = new URL(
      buildMetaAuthorizeUrl({ appId: "123", redirectUri: REDIRECT, state: "abc", scopes: META_DEFAULT_SCOPES })
    )
    expect(url.origin + url.pathname).toBe("https://www.facebook.com/v21.0/dialog/oauth")
    expect(url.searchParams.get("client_id")).toBe("123")
    expect(url.searchParams.get("redirect_uri")).toBe(REDIRECT)
    expect(url.searchParams.get("state")).toBe("abc")
    expect(url.searchParams.get("response_type")).toBe("code")
    expect(url.searchParams.get("scope")).toBe(META_DEFAULT_SCOPES.join(","))
  })
})

describe("selectMetaPage", () => {
  const plain: MetaPage = { id: "p1", name: "Plain", accessToken: "t1" }
  const withIg: MetaPage = { id: "p2", name: "Linked", accessToken: "t2", instagram: { id: "ig2" } }

  test("prefers the first Page with a linked Instagram account", () => {
    expect(selectMetaPage([plain, withIg]).id).toBe("p2")
  })
  test("falls back to the first Page", () => {
    expect(selectMetaPage([plain]).id).toBe("p1")
  })
  test("honours META_PAGE_ID", () => {
    expect(selectMetaPage([plain, withIg], "p1").id).toBe("p1")
  })
  test("throws when the pinned Page is not granted", () => {
    expect(() => selectMetaPage([plain], "nope")).toThrow(/META_PAGE_ID/)
  })
  test("throws when there are no Pages", () => {
    expect(() => selectMetaPage([])).toThrow(/No Facebook Pages/)
  })
})

describe("connectMetaAccount", () => {
  test("exchanges code → long-lived token → Page + Instagram account", async () => {
    const calls: string[] = []
    const fakeFetch = async (input: string) => {
      calls.push(input)
      const u = new URL(input)
      if (u.pathname.endsWith("/oauth/access_token")) {
        const body = u.searchParams.get("grant_type")
          ? { access_token: "long", expires_in: 5_184_000 }
          : { access_token: "short", expires_in: 3600 }
        return new Response(JSON.stringify(body))
      }
      if (u.pathname.endsWith("/me/accounts")) {
        return new Response(
          JSON.stringify({
            data: [
              { id: "p1", name: "Other", access_token: "pt1" },
              {
                id: "p2",
                name: "KMVSD",
                access_token: "pt2",
                instagram_business_account: { id: "ig2", username: "kmvsd.motion" },
              },
            ],
          })
        )
      }
      return new Response("{}", { status: 404 })
    }
    const client = new MetaGraphClient("app", "secret", fakeFetch)
    const now = new Date("2026-12-16T00:00:00.000Z")
    const token = await connectMetaAccount(client, { code: "c0de", redirectUri: REDIRECT }, () => now)

    expect(token).toEqual({
      pageId: "p2",
      pageName: "KMVSD",
      pageAccessToken: "pt2",
      instagramUserId: "ig2",
      instagramUsername: "kmvsd.motion",
      userTokenExpiresAt: new Date(now.getTime() + 5_184_000_000).toISOString(),
      obtainedAt: now.toISOString(),
    })
    expect(new URL(calls[0]).searchParams.get("code")).toBe("c0de")
    expect(new URL(calls[1]).searchParams.get("fb_exchange_token")).toBe("short")
  })

  test("surfaces Graph API error messages", async () => {
    const fakeFetch = async () =>
      new Response(JSON.stringify({ error: { message: "Invalid verification code" } }), { status: 400 })
    const client = new MetaGraphClient("app", "secret", fakeFetch)
    await expect(connectMetaAccount(client, { code: "bad", redirectUri: REDIRECT })).rejects.toThrow(
      /Invalid verification code/
    )
  })
})

describe("token file", () => {
  test("writes with mode 0600 and round-trips", () => {
    withTempDir((dir) => {
      writeMetaTokenFile(dir, sampleToken)
      expect(statSync(getMetaTokenPath(dir)).mode & 0o777).toBe(0o600)
      expect(readMetaTokenFile(dir)).toEqual(sampleToken)
      expect(deleteMetaTokenFile(dir)).toBe(true)
      expect(readMetaTokenFile(dir)).toBeNull()
    })
  })
})

describe("resolveMetaCredentials", () => {
  test("env values win over the token file", () => {
    withTempDir((dir) => {
      writeMetaTokenFile(dir, sampleToken)
      const env = { INSTAGRAM_USER_ID: "env-ig", INSTAGRAM_ACCESS_TOKEN: "env-tok" }
      expect(resolveMetaCredentials("ig", dir, env)).toEqual({
        accountId: "env-ig",
        accessToken: "env-tok",
        source: "env",
      })
    })
  })

  test("falls back to the token file (IG uses the Page token)", () => {
    withTempDir((dir) => {
      writeMetaTokenFile(dir, sampleToken)
      expect(resolveMetaCredentials("ig", dir, {})).toEqual({
        accountId: "ig-1",
        accessToken: "page-token",
        source: "oauth-file",
      })
      expect(resolveMetaCredentials("fb", dir, {})).toEqual({
        accountId: "page-1",
        accessToken: "page-token",
        source: "oauth-file",
      })
    })
  })

  test("returns null for IG when no Instagram account is linked", () => {
    withTempDir((dir) => {
      writeMetaTokenFile(dir, { ...sampleToken, instagramUserId: undefined, instagramUsername: undefined })
      expect(resolveMetaCredentials("ig", dir, {})).toBeNull()
      expect(resolveMetaCredentials("fb", dir, {})?.accountId).toBe("page-1")
    })
  })

  test("returns null when nothing is configured", () => {
    withTempDir((dir) => {
      expect(resolveMetaCredentials("fb", dir, {})).toBeNull()
    })
  })
})

describe("getMetaAuthStatus", () => {
  test("never exposes tokens", () => {
    withTempDir((dir) => {
      writeMetaTokenFile(dir, sampleToken)
      const status = getMetaAuthStatus(dir, REDIRECT, { META_APP_ID: "a", META_APP_SECRET: "s" })
      expect(status).toMatchObject({
        platforms: { ig: { connected: true, source: "oauth-file" }, fb: { connected: true, source: "oauth-file" } },
        hasTokenFile: true,
        hasAppCredentials: true,
        pageName: "KMVSD",
        instagramUsername: "kmvsd.motion",
      })
      expect(JSON.stringify(status)).not.toContain("page-token")
    })
  })

  test("agrees with resolveMetaCredentials when env and token file are both present", () => {
    withTempDir((dir) => {
      writeMetaTokenFile(dir, sampleToken)
      const env = { FACEBOOK_PAGE_ID: "env-page", FACEBOOK_PAGE_ACCESS_TOKEN: "env-tok" }
      const status = getMetaAuthStatus(dir, REDIRECT, env)
      for (const p of ["ig", "fb"] as const) {
        expect(status.platforms[p].source).toBe(resolveMetaCredentials(p, dir, env)?.source ?? "none")
      }
      expect(status.platforms.fb.source).toBe("env")
      expect(status.platforms.ig.source).toBe("oauth-file")
      expect(status.hasTokenFile).toBe(true)
    })
  })

  test("only FB env configured: IG is not connected", () => {
    withTempDir((dir) => {
      const status = getMetaAuthStatus(dir, REDIRECT, {
        FACEBOOK_PAGE_ID: "env-page",
        FACEBOOK_PAGE_ACCESS_TOKEN: "env-tok",
      })
      expect(status.platforms.fb).toEqual({ connected: true, source: "env" })
      expect(status.platforms.ig).toEqual({ connected: false, source: "none" })
      expect(status.hasTokenFile).toBe(false)
    })
  })
})
