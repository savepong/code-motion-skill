import { describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  AiPassQuotaExceededError,
  assertAiPassQuotaAvailable,
  callOpenAiCompatibleChat,
  computeIctCycleWindow,
  getAiPassQuotaStatus,
  normalizeChatCompletionsUrl,
  recordAiPassTokenUsage,
  resolveActiveLlmProvider,
} from "../lib/llm"
import { computeTokenEventCostUsd, inferProviderFromModel } from "../lib/tokens"
import { DEFAULT_COST_RATES } from "../lib/cost"
import { detectAvailableLlmProvider } from "../../examples/tutorial/scripts/generate-project"
import { auditPipelineEnv } from "../../examples/tutorial/scripts/pipeline-lib"

function makeTempRepo(): string {
  return mkdtempSync(join(tmpdir(), "code-motion-aipass-"))
}

describe("TH-AI Passport (AiPASS) OpenAI-compatible wrapper", () => {
  test("normalizes chat completion URLs cleanly", () => {
    expect(normalizeChatCompletionsUrl("https://api.aipass.go.th/v1")).toBe(
      "https://api.aipass.go.th/v1/chat/completions"
    )
    expect(normalizeChatCompletionsUrl("https://api.aipass.go.th/v1/")).toBe(
      "https://api.aipass.go.th/v1/chat/completions"
    )
    expect(normalizeChatCompletionsUrl("https://api.aipass.go.th")).toBe(
      "https://api.aipass.go.th/v1/chat/completions"
    )
    expect(normalizeChatCompletionsUrl("https://api.aipass.go.th/v1/chat/completions")).toBe(
      "https://api.aipass.go.th/v1/chat/completions"
    )
  })

  test("computes Asia/Bangkok (UTC+7) 02:00 ICT daily quota cycle boundaries", () => {
    // 2027-02-01 01:30 ICT == 2027-01-31 18:30 UTC -> still in 2027-01-31 cycle
    const beforeReset = computeIctCycleWindow(new Date("2027-01-31T18:30:00.000Z"), 2)
    expect(beforeReset.cycleKey).toBe("2027-01-31")
    expect(beforeReset.resetAtIso).toBe("2027-01-31T19:00:00.000Z")

    // 2027-02-01 02:05 ICT == 2027-01-31 19:05 UTC -> rolled into 2027-02-01 cycle
    const afterReset = computeIctCycleWindow(new Date("2027-01-31T19:05:00.000Z"), 2)
    expect(afterReset.cycleKey).toBe("2027-02-01")
    expect(afterReset.resetAtIso).toBe("2027-02-01T19:00:00.000Z")
  })

  test("tracks daily token quota, enforces cap, and auto-resets across ICT cycles", () => {
    const repoRoot = makeTempRepo()
    try {
      const env: NodeJS.ProcessEnv = {
        AIPASS_API_KEY: "test-aipass-key",
        AIPASS_DAILY_TOKEN_LIMIT: "1000",
        AIPASS_RESET_HOUR_ICT: "2",
      }
      const day1 = new Date("2027-02-01T03:00:00.000Z") // 10:00 ICT
      const day2 = new Date("2027-02-02T03:00:00.000Z") // next day 10:00 ICT

      const s0 = getAiPassQuotaStatus(repoRoot, env, day1)
      expect(s0.configured).toBe(true)
      expect(s0.usedTokens).toBe(0)
      expect(s0.remainingTokens).toBe(1000)
      expect(s0.exceeded).toBe(false)

      const s1 = recordAiPassTokenUsage(
        repoRoot,
        { inputTokens: 600, outputTokens: 450, model: "deepseek-flash", stage: "generate" },
        env,
        day1
      )
      expect(s1.usedTokens).toBe(1050)
      expect(s1.remainingTokens).toBe(0)
      expect(s1.exceeded).toBe(true)
      expect(s1.requests).toBe(1)

      expect(() => assertAiPassQuotaAvailable(repoRoot, env, day1)).toThrow(AiPassQuotaExceededError)

      // Next ICT cycle resets daily token counters automatically
      const sNextDay = getAiPassQuotaStatus(repoRoot, env, day2)
      expect(sNextDay.usedTokens).toBe(0)
      expect(sNextDay.exceeded).toBe(false)
      expect(sNextDay.daysSinceLastUse).toBe(1)
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  test("prioritizes AiPASS over paid keys and falls back when daily cap is exceeded", () => {
    const repoRoot = makeTempRepo()
    try {
      const env: NodeJS.ProcessEnv = {
        AIPASS_API_KEY: "test-aipass-key",
        AIPASS_DAILY_TOKEN_LIMIT: "500",
        GEMINI_API_KEY: "test-gemini-key",
      }
      const now = new Date("2027-02-01T05:00:00.000Z")

      expect(resolveActiveLlmProvider(env, { repoRoot, now })).toBe("aipass")
      expect(detectAvailableLlmProvider(env, repoRoot)).toBe("aipass")

      // Explicit AI_PROVIDER override works
      expect(resolveActiveLlmProvider({ ...env, AI_PROVIDER: "gemini" }, { repoRoot, now })).toBe("gemini")

      // Exhaust AiPASS daily quota -> falls back to Gemini automatically
      recordAiPassTokenUsage(repoRoot, { inputTokens: 300, outputTokens: 250 }, env, now)
      expect(resolveActiveLlmProvider(env, { repoRoot, now })).toBe("gemini")
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  test("retries without response_format when open-weight AiPASS model rejects json_object mode", async () => {
    const repoRoot = makeTempRepo()
    try {
      const calls: Array<{ url: string; auth: string | null; body: Record<string, unknown> }> = []
      const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
        const headers = new Headers(init?.headers)
        calls.push({ url: String(input), auth: headers.get("Authorization"), body })

        if (calls.length === 1) {
          return new Response(JSON.stringify({ error: { message: "response_format json_object is unsupported" } }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          })
        }
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: '{"ok":true}' } }],
            usage: { prompt_tokens: 120, completion_tokens: 45 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      }) as typeof fetch

      const env: NodeJS.ProcessEnv = {
        AIPASS_API_KEY: "sk-aipass-demo",
        AIPASS_BASE_URL: "https://api.aipass.go.th/v1",
        AIPASS_MODEL: "nvidia-nemotron",
        AIPASS_DAILY_TOKEN_LIMIT: "10000",
      }
      const now = new Date("2027-02-01T06:00:00.000Z")

      const result = await callOpenAiCompatibleChat({
        provider: "aipass",
        messages: [{ role: "user", content: "Return JSON" }],
        jsonMode: true,
        repoRoot,
        stage: "generate",
        env,
        now,
        fetchImpl: fakeFetch,
      })

      expect(calls.length).toBe(2)
      expect(calls[0]!.url).toBe("https://api.aipass.go.th/v1/chat/completions")
      expect(calls[0]!.auth).toBe("Bearer sk-aipass-demo")
      expect(calls[0]!.body.response_format).toEqual({ type: "json_object" })
      expect(calls[1]!.body.response_format).toBeUndefined()

      expect(result.text).toBe('{"ok":true}')
      expect(result.usedJsonMode).toBe(false)
      expect(result.usage).toEqual({ inputTokens: 120, outputTokens: 45, cachedInputTokens: 0 })
      expect(result.quota?.usedTokens).toBe(165)
      expect(result.quota?.requests).toBe(1)
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  test("routes OpenAI calls to custom OPENAI_BASE_URL when configured", async () => {
    let seenUrl = ""
    const fakeFetch = (async (input: RequestInfo | URL) => {
      seenUrl = String(input)
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"hello":"world"}' } }],
          usage: { prompt_tokens: 10, completion_tokens: 5 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    }) as typeof fetch

    const res = await callOpenAiCompatibleChat({
      provider: "openai",
      messages: [{ role: "user", content: "hi" }],
      env: {
        OPENAI_API_KEY: "sk-custom",
        OPENAI_BASE_URL: "https://gateway.example.local/v1",
        OPENAI_MODEL: "custom-model",
      },
      fetchImpl: fakeFetch,
    })

    expect(seenUrl).toBe("https://gateway.example.local/v1/chat/completions")
    expect(res.model).toBe("custom-model")
    expect(res.text).toBe('{"hello":"world"}')
  })

  test("prices AiPASS token usage at $0 USD and detects AiPASS in env audit", () => {
    expect(inferProviderFromModel("deepseek-flash")).toBe("aipass")
    expect(inferProviderFromModel("nvidia-nemotron")).toBe("aipass")

    const cost = computeTokenEventCostUsd(
      {
        provider: "aipass",
        model: "some-custom-aipass-model",
        inputTokens: 500_000,
        outputTokens: 250_000,
        cachedInputTokens: 0,
      },
      DEFAULT_COST_RATES
    )
    expect(cost).toBe(0)

    const repoRoot = makeTempRepo()
    try {
      const audit = auditPipelineEnv(repoRoot, { AIPASS_API_KEY: "test-key", AIPASS_MODEL: "deepseek-flash" })
      const llmCheck = audit.find((c) => c.category === "ai")
      expect(llmCheck?.configured).toBe(true)
      expect(llmCheck?.detail).toContain("AIPASS_API_KEY")
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
})
