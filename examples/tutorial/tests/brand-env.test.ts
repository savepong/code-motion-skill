import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { BRAND_ENV_KEYS, brandEnvVariables } from "../scripts/brand-env"

const root = join(import.meta.dir, "..")
const read = (path: string) => readFileSync(join(root, path), "utf8")

describe("brandEnvVariables", () => {
  test("passes branding through and leaves secrets behind", () => {
    const vars = brandEnvVariables({
      REMOTION_COPYRIGHT_OWNER: " Demo Studio ",
      REMOTION_YOUTUBE_HANDLE: "@demo",
      REMOTION_TIKTOK_HANDLE: "  ",
      REMOTION_API_TOKEN: "secret",
      ELEVENLABS_API_KEY: "secret",
      YOUTUBE_CLIENT_SECRET: "secret",
      INSTAGRAM_ACCESS_TOKEN: "secret",
      PATH: "/usr/bin",
    })
    expect(vars).toEqual({ REMOTION_COPYRIGHT_OWNER: "Demo Studio", REMOTION_YOUTUBE_HANDLE: "@demo" })
  })

  test("allows no key that looks like a credential", () => {
    for (const key of BRAND_ENV_KEYS) {
      expect(key).toMatch(/^REMOTION_/)
      expect(key).not.toMatch(/KEY|SECRET|TOKEN|PASSWORD|CLIENT/)
    }
  })

  test("covers every setting config.ts reads", () => {
    const used = [...new Set(read("src/config.ts").match(/"REMOTION_[A-Z_]+"/g))].map((k) => k.slice(1, -1))
    // The scripts resolve the AI badge themselves and pass it as an input prop.
    const viaInputProps = ["REMOTION_AI_PLATFORM"]
    expect(used.filter((k) => !viaInputProps.includes(k)).sort()).toEqual([...BRAND_ENV_KEYS].sort())
  })

  test("every Remotion call in the render scripts receives it", () => {
    for (const script of ["render", "stills", "lint-stills", "thumbnail"]) {
      const calls = read(`scripts/${script}.ts`).split(/await (?:selectComposition|renderStill|renderMedia)\(/).slice(1)
      expect(calls.length).toBeGreaterThan(0)
      for (const call of calls) expect(call.slice(0, 400)).toContain("envVariables")
    }
  })
})
