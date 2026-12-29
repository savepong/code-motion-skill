import {
  deleteLocalTtsVoice,
  getLocalTtsStatus,
  isAllowedLocalTtsPreviewModel,
  isLocalTtsInstalled,
  isValidLocalTtsPort,
  isValidLocalTtsVoiceName,
  listLocalTtsVoices,
  MAX_VOICE_UPLOAD_BYTES,
  resolveLocalTtsVoiceAudio,
  sanitizeLocalTtsVoiceName,
  saveLocalTtsVoiceAsync,
  startLocalTtsServer,
  stopLocalTtsServer,
  updateLocalTtsVoiceTranscript,
} from "../lib/local-tts"
import { loadStudioData } from "../lib/store"
import {
  jsonResponse,
  parseJsonBody,
  safeDecodeParam,
  streamFileWithRange,
  type RouteHandler,
} from "./context"

export const handleLocalTtsRoutes: RouteHandler = async (req, url, ctx) => {
  const { pathname } = url
  if (!pathname.startsWith("/api/local-tts")) return null

  if (pathname === "/api/local-tts" && req.method === "GET") {
    const studioData = loadStudioData(ctx.dataPath)
    return jsonResponse({
      localTts: await getLocalTtsStatus(ctx.repoRoot, studioData.settings.localTts.port),
    })
  }

  if (pathname === "/api/local-tts/start" && req.method === "POST") {
    const body = await parseJsonBody<{ port?: unknown }>(req, { allowEmpty: true })
    let requestedPort: number | undefined
    if (body.port !== undefined) {
      if (!isValidLocalTtsPort(body.port)) {
        return jsonResponse(
          { error: "Invalid Local TTS port. Must be an integer between 1024 and 65535." },
          400
        )
      }
      requestedPort = body.port
    }
    const studioData = loadStudioData(ctx.dataPath)
    const localTts = await startLocalTtsServer(ctx.repoRoot, {
      port: requestedPort ?? studioData.settings.localTts.port,
    })
    return jsonResponse({ localTts })
  }

  if (pathname === "/api/local-tts/stop" && req.method === "POST") {
    const localTts = stopLocalTtsServer()
    return jsonResponse({ localTts })
  }

  if (pathname === "/api/local-tts/voices" && req.method === "GET") {
    const studioData = loadStudioData(ctx.dataPath)
    const { voicesDir, voices } = listLocalTtsVoices(ctx.repoRoot)
    const localTts = await getLocalTtsStatus(ctx.repoRoot, studioData.settings.localTts.port)
    return jsonResponse({ voices, voicesDir, localTts })
  }

  if (pathname === "/api/local-tts/voices" && req.method === "POST") {
    try {
      const contentLength = Number(req.headers.get("content-length") || "0")
      const maxBodyBytes = Math.ceil(MAX_VOICE_UPLOAD_BYTES * 1.4) + 64 * 1024
      if (Number.isFinite(contentLength) && contentLength > maxBodyBytes) {
        return jsonResponse({ error: "Audio upload is too large (max 25 MB)." }, 413)
      }

      const contentType = (req.headers.get("content-type") || "").toLowerCase()
      let rawName = ""
      let transcript = ""
      let audioBytes: Uint8Array | null = null
      let sourceExt = ".webm"

      if (contentType.includes("multipart/form-data")) {
        const form = await req.formData()
        rawName = String(form.get("name") ?? "")
        transcript = String(form.get("transcript") ?? "")
        const file = form.get("audio")
        if (file instanceof Blob) {
          if (file.size > MAX_VOICE_UPLOAD_BYTES) {
            return jsonResponse({ error: "Audio file is too large (max 25 MB)." }, 413)
          }
          audioBytes = new Uint8Array(await file.arrayBuffer())
          const fileName = "name" in file && typeof file.name === "string" ? file.name : ""
          const extMatch = fileName.match(/(\.[a-z0-9]{1,8})$/i)
          if (extMatch) {
            sourceExt = extMatch[1].toLowerCase()
          } else if (file.type.includes("wav")) {
            sourceExt = ".wav"
          } else if (file.type.includes("mp4") || file.type.includes("m4a")) {
            sourceExt = ".m4a"
          } else if (file.type.includes("mpeg") || file.type.includes("mp3")) {
            sourceExt = ".mp3"
          } else if (file.type.includes("ogg")) {
            sourceExt = ".ogg"
          } else if (file.type.includes("flac")) {
            sourceExt = ".flac"
          }
        }
      } else {
        const body = await parseJsonBody<{
          name?: string
          transcript?: string
          audioBase64?: string
          mimeType?: string
        }>(req, { allowEmpty: true })
        rawName = String(body.name ?? "")
        transcript = String(body.transcript ?? "")
        if (typeof body.audioBase64 === "string" && body.audioBase64.trim()) {
          const stripped = body.audioBase64.replace(/^data:[^;]+;base64,/, "")
          if (stripped.length > Math.ceil((MAX_VOICE_UPLOAD_BYTES * 4) / 3) + 4) {
            return jsonResponse({ error: "Audio file is too large (max 25 MB)." }, 413)
          }
          audioBytes = new Uint8Array(Buffer.from(stripped, "base64"))
          const mt = (body.mimeType || "").toLowerCase()
          if (mt.includes("wav")) sourceExt = ".wav"
          else if (mt.includes("mp4") || mt.includes("m4a")) sourceExt = ".m4a"
          else if (mt.includes("mpeg") || mt.includes("mp3")) sourceExt = ".mp3"
          else if (mt.includes("ogg")) sourceExt = ".ogg"
          else if (mt.includes("flac")) sourceExt = ".flac"
        }
      }

      const cleanName = isValidLocalTtsVoiceName(rawName.trim())
        ? rawName.trim()
        : sanitizeLocalTtsVoiceName(rawName)
      if (!isValidLocalTtsVoiceName(cleanName)) {
        return jsonResponse(
          { error: "Invalid voice name. Use letters, numbers, hyphens, or underscores." },
          400
        )
      }
      if (!audioBytes || audioBytes.byteLength === 0) {
        return jsonResponse({ error: "Missing audio file or microphone recording." }, 400)
      }

      const voice = await saveLocalTtsVoiceAsync(ctx.repoRoot, {
        name: cleanName,
        audioBytes,
        sourceExt,
        transcript,
      })
      const studioData = loadStudioData(ctx.dataPath)
      const { voicesDir, voices } = listLocalTtsVoices(ctx.repoRoot)
      const localTts = await getLocalTtsStatus(ctx.repoRoot, studioData.settings.localTts.port)
      return jsonResponse({ voice, voices, voicesDir, localTts }, 201)
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : "Failed to save voice sample." },
        400
      )
    }
  }

  const voiceAudioMatch = pathname.match(/^\/api\/local-tts\/voices\/([^/]+)\/audio$/)
  if (voiceAudioMatch && (req.method === "GET" || req.method === "HEAD")) {
    const voiceName = safeDecodeParam(voiceAudioMatch[1], "voice name")
    const resolved = resolveLocalTtsVoiceAudio(ctx.repoRoot, voiceName)
    if (!resolved) {
      return jsonResponse({ error: "Voice audio not found." }, 404)
    }
    return streamFileWithRange(req, resolved.path, {
      contentType: resolved.contentType,
      cacheControl: "no-store",
    })
  }

  const voiceItemMatch = pathname.match(/^\/api\/local-tts\/voices\/([^/]+)$/)
  if (voiceItemMatch && req.method === "PATCH") {
    const voiceName = safeDecodeParam(voiceItemMatch[1], "voice name")
    const body = await parseJsonBody<{ transcript?: unknown }>(req, { allowEmpty: true })
    if (typeof body.transcript !== "string") {
      return jsonResponse({ error: "Missing transcript string." }, 400)
    }
    try {
      const voice = updateLocalTtsVoiceTranscript(ctx.repoRoot, voiceName, body.transcript)
      const { voicesDir, voices } = listLocalTtsVoices(ctx.repoRoot)
      return jsonResponse({ voice, voices, voicesDir })
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : "Failed to update voice." },
        400
      )
    }
  }

  if (voiceItemMatch && req.method === "DELETE") {
    const voiceName = safeDecodeParam(voiceItemMatch[1], "voice name")
    try {
      const deleted = deleteLocalTtsVoice(ctx.repoRoot, voiceName)
      const studioData = loadStudioData(ctx.dataPath)
      const { voicesDir, voices } = listLocalTtsVoices(ctx.repoRoot)
      const localTts = await getLocalTtsStatus(ctx.repoRoot, studioData.settings.localTts.port)
      return jsonResponse({ deleted, voices, voicesDir, localTts })
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : "Failed to delete voice." },
        400
      )
    }
  }

  if (pathname === "/api/local-tts/preview" && req.method === "POST") {
    const body = await parseJsonBody<{
      text?: unknown
      voice?: unknown
      model?: unknown
      speed?: unknown
    }>(req, { allowEmpty: true })
    const text = typeof body.text === "string" ? body.text.trim() : ""
    if (!text) {
      return jsonResponse({ error: "Preview text is required." }, 400)
    }
    if (text.length > 2000) {
      return jsonResponse({ error: "Preview text must be 2000 characters or fewer." }, 400)
    }
    const voice = typeof body.voice === "string" && body.voice.trim() ? body.voice.trim() : "default"
    if (!isValidLocalTtsVoiceName(voice)) {
      return jsonResponse({ error: "Invalid voice name." }, 400)
    }
    const model = typeof body.model === "string" && body.model.trim() ? body.model.trim() : "auto"
    const speedRaw = Number(body.speed)
    const speed = Number.isFinite(speedRaw) ? Math.max(0.5, Math.min(2.0, speedRaw)) : 1.0

    const studioData = loadStudioData(ctx.dataPath)
    const port = studioData.settings.localTts.port || 8880
    let ttsStatus = await getLocalTtsStatus(ctx.repoRoot, port)
    if (!isAllowedLocalTtsPreviewModel(model, ttsStatus.enCloneModel)) {
      return jsonResponse(
        { error: `Unsupported Local TTS model "${model}". Use auto, f5-tts-th, qwen3-tts, or kokoro.` },
        400
      )
    }
    if (ttsStatus.status !== "running") {
      if (isLocalTtsInstalled(ctx.repoRoot)) {
        ttsStatus = await startLocalTtsServer(ctx.repoRoot, { port })
      }
      if (ttsStatus.status !== "running") {
        return jsonResponse(
          {
            error:
              ttsStatus.error ||
              "Local TTS server is not running. Launch it first from Settings → Remotion & Render.",
          },
          503
        )
      }
    }

    try {
      const upstream = await fetch(`${ttsStatus.url}/audio/speech`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer local",
        },
        body: JSON.stringify({
          model,
          input: text,
          voice,
          speed,
          response_format: "mp3",
        }),
        signal: AbortSignal.timeout(240_000),
      })
      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => "")
        let detail = errText
        try {
          const parsed = JSON.parse(errText) as { detail?: string; error?: string }
          detail = parsed.detail || parsed.error || errText
        } catch {
          // Keep raw text
        }
        return jsonResponse(
          { error: detail || `Local TTS synthesis failed (${upstream.status})` },
          upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502
        )
      }
      const audioBuf = await upstream.arrayBuffer()
      return new Response(audioBuf, {
        headers: {
          "Content-Type": upstream.headers.get("content-type") || "audio/mpeg",
          "Cache-Control": "no-store",
        },
      })
    } catch (err) {
      return jsonResponse(
        {
          error:
            err instanceof Error
              ? `Local TTS preview failed: ${err.message}`
              : "Local TTS preview failed.",
        },
        502
      )
    }
  }

  return null
}
