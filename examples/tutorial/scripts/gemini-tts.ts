// Shared Google Gemini TTS helper for voiceover.ts and voiceover-beats.ts.
// Uses the Gemini REST API (v1beta generateContent with AUDIO responseModality) via GEMINI_API_KEY.
// Supports both audio/wav (Gemini 3.8 Flash TTS) and raw PCM audio/L16 (Gemini 2.5 Flash TTS),
// normalizing output to 24kHz mono 96kbps MP3 with ffmpeg.
import { execFileSync } from "node:child_process"
import { unlinkSync, writeFileSync } from "node:fs"

export const DEFAULT_GEMINI_TTS_MODEL = "gemini-3.8-flash-tts"
export const DEFAULT_GEMINI_TTS_VOICE = "Kore"

export interface GeminiTtsConfig {
  voice?: string
  model?: string
  style?: string
  languageCode?: string
}

export interface GeminiTtsOptions {
  text: string
  out: string
  voice?: string
  model?: string
  style?: string
  languageCode?: string
  apiKey?: string
}

export function buildGeminiTtsRequest(opts: {
  text: string
  voice?: string
  model?: string
  style?: string
  languageCode?: string
}) {
  const model = opts.model?.trim() || process.env.GEMINI_TTS_MODEL?.trim() || DEFAULT_GEMINI_TTS_MODEL
  const voice = opts.voice?.trim() || DEFAULT_GEMINI_TTS_VOICE
  const style = opts.style?.trim()
  const supportsSpeechMetadata = /gemini-3\.8/i.test(model)

  const part: Record<string, unknown> = {
    text: style && !supportsSpeechMetadata ? `Say in a ${style} tone: ${opts.text}` : opts.text,
  }
  if (style && supportsSpeechMetadata) {
    part.speechMetadata = { style }
  }

  const speechConfig: Record<string, unknown> = {
    voiceConfig: {
      prebuiltVoiceConfig: { voiceName: voice },
    },
  }
  if (opts.languageCode?.trim()) {
    speechConfig.languageCode = opts.languageCode.trim()
  }

  return {
    model,
    voice,
    url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    body: {
      contents: [{ role: "user", parts: [part] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig,
      },
    },
  }
}

export function parsePcmSampleRate(mimeType: string): number {
  const match = /rate=(\d+)/i.exec(mimeType)
  if (!match) return 24000
  const rate = Number(match[1])
  return Number.isFinite(rate) && rate >= 8000 && rate <= 192000 ? rate : 24000
}

export function isDailyQuotaError(bodyText: string): boolean {
  return /GenerateRequestsPerDay|RequestsPerDay|PerDay|daily/i.test(bodyText)
}

export function parseRetryDelayMs(retryAfterHeader: string | null, bodyText: string): number | null {
  if (retryAfterHeader) {
    const secs = Number(retryAfterHeader)
    if (Number.isFinite(secs) && secs > 0) return Math.ceil(secs * 1000)
  }
  const match = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i.exec(bodyText)
  if (match) {
    const secs = Number(match[1])
    if (Number.isFinite(secs) && secs > 0) return Math.ceil(secs * 1000)
  }
  return null
}

export function writeGeminiAudioToMp3(audioBuf: Buffer, mimeType: string, out: string): void {
  const mime = mimeType.toLowerCase()
  if (mime.startsWith("audio/mpeg") || mime.startsWith("audio/mp3")) {
    writeFileSync(out, audioBuf)
    return
  }

  const isRawPcm = mime.includes("pcm") || mime.startsWith("audio/l16")
  const tmpPath = `${out}.gemini-tmp.${isRawPcm ? "pcm" : "wav"}`
  writeFileSync(tmpPath, audioBuf)
  try {
    if (isRawPcm) {
      const rate = parsePcmSampleRate(mimeType)
      execFileSync("ffmpeg", [
        "-y",
        "-v",
        "error",
        "-f",
        "s16le",
        "-ar",
        String(rate),
        "-ac",
        "1",
        "-i",
        tmpPath,
        "-ar",
        "24000",
        "-ac",
        "1",
        "-b:a",
        "96k",
        out,
      ])
    } else {
      execFileSync("ffmpeg", [
        "-y",
        "-v",
        "error",
        "-i",
        tmpPath,
        "-ar",
        "24000",
        "-ac",
        "1",
        "-b:a",
        "96k",
        out,
      ])
    }
  } finally {
    try {
      unlinkSync(tmpPath)
    } catch {
      // ignore temp cleanup errors
    }
  }
}

export async function synthesizeGeminiClip(opts: GeminiTtsOptions): Promise<void> {
  const apiKey = opts.apiKey?.trim() || process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim()
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not set in .env.")
  }

  const { url, body, model } = buildGeminiTtsRequest(opts)
  const maxAttempts = 4

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(body),
    })

    if (res.ok) {
      const data = (await res.json()) as {
        candidates?: {
          content?: {
            parts?: {
              inlineData?: { mimeType?: string; data?: string }
            }[]
          }
          finishReason?: string
        }[]
      }
      const parts = data.candidates?.[0]?.content?.parts ?? []
      const audioPart = parts.find((p) => p.inlineData?.data)
      if (!audioPart?.inlineData?.data) {
        const reason = data.candidates?.[0]?.finishReason ?? "no audio inlineData returned"
        throw new Error(`Gemini TTS (${model}) returned no audio (${reason})`)
      }
      const mimeType = audioPart.inlineData.mimeType || "audio/L16;codec=pcm;rate=24000"
      const audioBuf = Buffer.from(audioPart.inlineData.data, "base64")
      writeGeminiAudioToMp3(audioBuf, mimeType, opts.out)
      return
    }

    const errText = await res.text()
    if (res.status === 429) {
      if (isDailyQuotaError(errText)) {
        throw new Error(
          `Gemini TTS (${model}) daily free-tier quota reached (429). Cached beats are preserved; retry tomorrow, check https://aistudio.google.com/rate-limit, or switch model (e.g. --model gemini-3.8-flash-lite-tts). Details: ${errText.slice(0, 300)}`
        )
      }
      if (attempt < maxAttempts) {
        const parsedMs = parseRetryDelayMs(res.headers.get("retry-after"), errText)
        const waitMs = Math.min(Math.max(parsedMs ?? 21_000 * attempt, 5_000), 65_000)
        console.log(
          `  [gemini-tts] Rate limited (429, free-tier RPM window). Waiting ${(waitMs / 1000).toFixed(1)}s before retry ${attempt + 1}/${maxAttempts}...`
        )
        await new Promise((r) => setTimeout(r, waitMs))
        continue
      }
    }

    if (res.status >= 500 && attempt < maxAttempts) {
      const waitMs = 2000 * attempt
      console.log(`  [gemini-tts] Server error (${res.status}). Retrying in ${(waitMs / 1000).toFixed(1)}s...`)
      await new Promise((r) => setTimeout(r, waitMs))
      continue
    }

    throw new Error(`Gemini TTS (${model}) ${res.status}: ${errText.slice(0, 500)}`)
  }
}
