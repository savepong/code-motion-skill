import { createHash } from "node:crypto"
import { chmodSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, test } from "bun:test"
import {
  buildTikTokAuthorizeUrl,
  deleteTikTokTokenFile,
  escapeHtml,
  generateTikTokCodeChallenge,
  generateTikTokCodeVerifier,
  getTikTokTokenPath,
  getValidTikTokAccessToken,
  loadTikTokClientConfig,
  parseTikTokScopes,
  readTikTokTokenFile,
  writeTikTokTokenFile,
} from "../scripts/tiktok-auth"
import { parseTikTokInitResponse, planTikTokUploadChunks } from "../scripts/upload-tiktok"

const tempDirs: string[] = []

function makeTempDir() {
  const dir = mkdtempSync(join(tmpdir(), "cm-tiktok-auth-"))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe("TikTok Login Kit for Desktop (PKCE)", () => {
  test("generateTikTokCodeVerifier produces 43..128 unreserved PKCE characters", () => {
    const v64 = generateTikTokCodeVerifier(64)
    expect(v64.length).toBe(64)
    expect(v64).toMatch(/^[A-Za-z0-9\-._~]+$/)

    expect(generateTikTokCodeVerifier(10).length).toBe(43)
    expect(generateTikTokCodeVerifier(999).length).toBe(128)
  })

  test("generateTikTokCodeChallenge uses SHA-256 lowercase hex encoding per TikTok Desktop spec", () => {
    const verifier = "test_verifier_1234567890-._~abcdefghijklmnopqrstuvwxyz"
    const expectedHex = createHash("sha256").update(verifier, "utf8").digest("hex")
    const challenge = generateTikTokCodeChallenge(verifier)
    expect(challenge).toBe(expectedHex)
    expect(challenge).toMatch(/^[0-9a-f]{64}$/)
  })

  test("buildTikTokAuthorizeUrl includes required Login Kit Desktop PKCE parameters", () => {
    const urlStr = buildTikTokAuthorizeUrl({
      clientKey: "sbaw_test_key",
      redirectUri: "http://127.0.0.1:4310/api/tiktok/callback/",
      scopes: ["user.info.basic", "video.upload"],
      state: "csrf_state_123",
      codeChallenge: "a".repeat(64),
    })

    const url = new URL(urlStr)
    expect(url.origin + url.pathname).toBe("https://www.tiktok.com/v2/auth/authorize/")
    expect(url.searchParams.get("client_key")).toBe("sbaw_test_key")
    expect(url.searchParams.get("response_type")).toBe("code")
    expect(url.searchParams.get("scope")).toBe("user.info.basic,video.upload")
    expect(url.searchParams.get("redirect_uri")).toBe("http://127.0.0.1:4310/api/tiktok/callback/")
    expect(url.searchParams.get("state")).toBe("csrf_state_123")
    expect(url.searchParams.get("code_challenge")).toBe("a".repeat(64))
    expect(url.searchParams.get("code_challenge_method")).toBe("S256")
  })

  test("parseTikTokScopes normalizes comma/space-separated scopes and deduplicates", () => {
    expect(parseTikTokScopes()).toEqual(["user.info.basic", "video.upload"])
    expect(parseTikTokScopes("user.info.basic, video.upload user.info.stats,user.info.basic")).toEqual([
      "user.info.basic",
      "video.upload",
      "user.info.stats",
    ])
  })

  test("token file persistence and getValidTikTokAccessToken lifecycle", async () => {
    const dir = makeTempDir()
    expect(readTikTokTokenFile(dir)).toBeNull()

    writeTikTokTokenFile(dir, {
      access_token: "act.test_token_123",
      refresh_token: "rft.test_refresh_456",
      open_id: "open_id_789",
      scope: "user.info.basic,video.upload",
      expiry_date: Date.now() + 3_600_000,
    })

    const loaded = readTikTokTokenFile(dir)
    expect(loaded?.access_token).toBe("act.test_token_123")
    expect(loaded?.open_id).toBe("open_id_789")

    const valid = await getValidTikTokAccessToken(dir)
    expect(valid).toBe("act.test_token_123")

    expect(deleteTikTokTokenFile(dir)).toBe(true)
    expect(readTikTokTokenFile(dir)).toBeNull()
  })

  test("writeTikTokTokenFile tightens permissions to 0600 even on pre-existing 0644 files", () => {
    if (process.platform === "win32") return
    const dir = makeTempDir()
    const tokenPath = getTikTokTokenPath(dir)
    writeFileSync(tokenPath, "{}")
    chmodSync(tokenPath, 0o644)

    writeTikTokTokenFile(dir, {
      access_token: "act.tight_perms",
      expiry_date: Date.now() + 3_600_000,
    })

    const mode = statSync(tokenPath).mode & 0o777
    expect(mode).toBe(0o600)
  })

  test("loadTikTokClientConfig isolates CLI and Studio redirect URIs", () => {
    const prevRedirect = process.env.TIKTOK_REDIRECT_URI
    const prevStudio = process.env.TIKTOK_STUDIO_REDIRECT_URI
    const prevCli = process.env.TIKTOK_CLI_REDIRECT_URI
    try {
      delete process.env.TIKTOK_STUDIO_REDIRECT_URI
      delete process.env.TIKTOK_CLI_REDIRECT_URI
      process.env.TIKTOK_REDIRECT_URI = "http://127.0.0.1:8086/callback/"

      // Studio ignores a CLI :8086 redirect URI and keeps its own callback
      const studioCfg = loadTikTokClientConfig("http://127.0.0.1:4310/api/tiktok/callback/", {
        mode: "studio",
      })
      expect(studioCfg.redirectUri).toBe("http://127.0.0.1:4310/api/tiktok/callback/")

      // Explicit TIKTOK_STUDIO_REDIRECT_URI takes precedence for Studio
      process.env.TIKTOK_STUDIO_REDIRECT_URI = "http://localhost:4310/api/tiktok/callback/"
      const studioOverride = loadTikTokClientConfig("http://127.0.0.1:4310/api/tiktok/callback/", {
        mode: "studio",
      })
      expect(studioOverride.redirectUri).toBe("http://localhost:4310/api/tiktok/callback/")

      // CLI respects TIKTOK_REDIRECT_URI and TIKTOK_CLI_REDIRECT_URI
      const cliCfg = loadTikTokClientConfig("http://127.0.0.1:8086/callback/", { mode: "cli" })
      expect(cliCfg.redirectUri).toBe("http://127.0.0.1:8086/callback/")
    } finally {
      if (prevRedirect === undefined) delete process.env.TIKTOK_REDIRECT_URI
      else process.env.TIKTOK_REDIRECT_URI = prevRedirect
      if (prevStudio === undefined) delete process.env.TIKTOK_STUDIO_REDIRECT_URI
      else process.env.TIKTOK_STUDIO_REDIRECT_URI = prevStudio
      if (prevCli === undefined) delete process.env.TIKTOK_CLI_REDIRECT_URI
      else process.env.TIKTOK_CLI_REDIRECT_URI = prevCli
    }
  })

  test("escapeHtml neutralizes HTML and script injection payloads", () => {
    expect(escapeHtml(`<script>alert("x"&'y')</script>`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot;&amp;&#39;y&#39;)&lt;/script&gt;"
    )
  })

  test("planTikTokUploadChunks handles single-chunk <= 64MB and multi-chunk > 64MB files", () => {
    const smallSize = 12 * 1024 * 1024
    const small = planTikTokUploadChunks(smallSize)
    expect(small.totalChunkCount).toBe(1)
    expect(small.chunkSize).toBe(smallSize)
    expect(small.chunks).toEqual([{ index: 0, start: 0, end: smallSize - 1, size: smallSize }])

    const largeSize = 75 * 1024 * 1024 + 1234 // > 64 MB
    const large = planTikTokUploadChunks(largeSize)
    expect(large.chunkSize).toBe(10 * 1024 * 1024)
    expect(large.totalChunkCount).toBe(7)
    expect(large.chunks.length).toBe(7)
    expect(large.chunks[0].start).toBe(0)
    expect(large.chunks[large.chunks.length - 1].end).toBe(largeSize - 1)
    // Verify contiguous byte coverage with no gaps or overlaps
    let covered = 0
    for (let i = 0; i < large.chunks.length; i++) {
      expect(large.chunks[i].start).toBe(covered)
      covered += large.chunks[i].size
    }
    expect(covered).toBe(largeSize)

    expect(() => planTikTokUploadChunks(0)).toThrow()
  })

  test("parseTikTokInitResponse handles valid payloads and non-JSON gateway errors", () => {
    const ok = parseTikTokInitResponse(
      200,
      true,
      JSON.stringify({ data: { publish_id: "pub_123", upload_url: "https://open-upload.tiktokapis.com/u" } })
    )
    expect(ok).toEqual({
      publish_id: "pub_123",
      upload_url: "https://open-upload.tiktokapis.com/u",
    })

    expect(() => parseTikTokInitResponse(502, false, "<html>502 Bad Gateway</html>")).toThrow(
      /non-JSON response/
    )
    expect(() =>
      parseTikTokInitResponse(401, false, JSON.stringify({ error: { code: "access_token_invalid", message: "Expired" } }))
    ).toThrow(/Expired/)
  })
})
