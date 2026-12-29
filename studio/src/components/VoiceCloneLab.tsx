import React, { useCallback, useEffect, useRef, useState } from "react"
import type { LocalTtsServerStatus, LocalTtsVoiceRecord } from "../../lib/types"
import { api } from "../api"
import { formatBytes } from "../utils/format"

interface Props {
  localTts: LocalTtsServerStatus
  localTtsBusy: boolean
  onStartLocalTts: (port?: number) => Promise<void>
  onStopLocalTts: () => Promise<void>
  onRefreshState: () => Promise<void>
}

interface RecordingPreset {
  id: "th" | "en" | "custom"
  label: string
  suggestedName: string
  promptText: string
  hint: string
}

const RECORDING_PRESETS: RecordingPreset[] = [
  {
    id: "th",
    label: "Thai (F5-TTS-TH)",
    suggestedName: "my-voice-th",
    promptText:
      "สวัสดีครับ วันนี้เราจะมาเล่าเรื่องเทคโนโลยีที่น่าสนใจ ด้วยน้ำเสียงที่เป็นธรรมชาติและชัดเจนครับ",
    hint: "Read calmly in 5–8 seconds. Best for Thai zero-shot voice cloning (F5-TTS-TH-V2).",
  },
  {
    id: "en",
    label: "English (Qwen3-TTS)",
    suggestedName: "my-voice-en",
    promptText:
      "Hello everyone, today we are exploring how local artificial intelligence runs right on your laptop with natural, clear speech.",
    hint: "Read clearly in 5–8 seconds. Best for English & multilingual voice cloning (Qwen3-TTS).",
  },
  {
    id: "custom",
    label: "Custom Script",
    suggestedName: "my-voice",
    promptText: "",
    hint: "Type the exact words you will speak (or spoke in your uploaded file) so cloning locks cleanly onto your cadence.",
  },
]

const SAMPLE_TEST_LINES = {
  th: "นี่คือเสียงโคลนจากไมโครโฟนของคุณเอง รันบนเครื่องฟรีร้อยเปอร์เซ็นต์ ไม่มีค่าใช้จ่ายรายเดือนครับ",
  en: "This is your cloned voice running locally on Apple Silicon, ready for unlimited zero-cost video voiceovers.",
}

function pickSupportedRecorderMime(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return undefined
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ]
  return candidates.find((m) => MediaRecorder.isTypeSupported(m))
}

function sanitizeVoiceInput(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/\.{2,}/g, ".")
    .replace(/^[.-]+/, "")
    .slice(0, 48)
}

function finalizeVoiceName(raw: string): string {
  return sanitizeVoiceInput(raw).replace(/[.-]+$/g, "")
}

export function VoiceCloneLab({
  localTts,
  localTtsBusy,
  onStartLocalTts,
  onStopLocalTts,
  onRefreshState,
}: Props) {
  const [voices, setVoices] = useState<LocalTtsVoiceRecord[]>([])
  const [voicesDir, setVoicesDir] = useState("")
  const [loadingVoices, setLoadingVoices] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Recorder / Upload state
  const [presetId, setPresetId] = useState<"th" | "en" | "custom">("th")
  const [voiceName, setVoiceName] = useState("my-voice-th")
  const [transcript, setTranscript] = useState(RECORDING_PRESETS[0].promptText)
  const [isRecording, setIsRecording] = useState(false)
  const [recordElapsedSec, setRecordElapsedSec] = useState(0)
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null)
  const [capturedFileName, setCapturedFileName] = useState<string>("recording.webm")
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null)
  const [savingVoice, setSavingVoice] = useState(false)

  // Saved voice transcript inline editing & delete confirmation
  const [editingVoice, setEditingVoice] = useState<string | null>(null)
  const [editingTranscript, setEditingTranscript] = useState("")
  const [confirmDeleteVoice, setConfirmDeleteVoice] = useState<string | null>(null)
  const [busyVoiceName, setBusyVoiceName] = useState<string | null>(null)

  // Clone tester state
  const [testVoice, setTestVoice] = useState<string>("")
  const [testModel, setTestModel] = useState<"auto" | "f5-tts-th" | "qwen3-tts">("auto")
  const [testText, setTestText] = useState(SAMPLE_TEST_LINES.th)
  const [testSpeed, setTestSpeed] = useState(1.0)
  const [generatingPreview, setGeneratingPreview] = useState(false)
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null)
  const [previewMeta, setPreviewMeta] = useState<string | null>(null)
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null)

  // Refs for mic stream, waveform visualization, abort & unmount safety
  const mountedRef = useRef(true)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const rafRef = useRef<number | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const previewAbortRef = useRef<AbortController | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const loadVoices = useCallback(async () => {
    setLoadingVoices(true)
    try {
      const res = await api.listLocalTtsVoices()
      setVoices(res.voices)
      setVoicesDir(res.voicesDir)
      setTestVoice((prev) => {
        if (prev && res.voices.some((v) => v.name === prev)) return prev
        return res.voices[0]?.name ?? ""
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load saved voices.")
    } finally {
      setLoadingVoices(false)
    }
  }, [])

  useEffect(() => {
    void loadVoices()
  }, [loadVoices])

  const cleanupRecorderResources = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (timerRef.current !== null) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    const rec = mediaRecorderRef.current
    mediaRecorderRef.current = null
    if (rec) {
      rec.ondataavailable = null
      rec.onstop = null
      if (rec.state !== "inactive") {
        try {
          rec.stop()
        } catch {
          // Ignore recorder stop errors during teardown
        }
      }
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {})
      audioCtxRef.current = null
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop()
      }
      mediaStreamRef.current = null
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      previewAbortRef.current?.abort()
      previewAbortRef.current = null
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current)
        copyTimerRef.current = null
      }
      cleanupRecorderResources()
    }
  }, [cleanupRecorderResources])

  useEffect(() => {
    return () => {
      if (capturedUrl) URL.revokeObjectURL(capturedUrl)
    }
  }, [capturedUrl])

  useEffect(() => {
    return () => {
      if (previewAudioUrl) URL.revokeObjectURL(previewAudioUrl)
    }
  }, [previewAudioUrl])

  const applyPreset = (id: "th" | "en" | "custom") => {
    setPresetId(id)
    const preset = RECORDING_PRESETS.find((p) => p.id === id)
    if (!preset) return
    setVoiceName(preset.suggestedName)
    if (preset.promptText) {
      setTranscript(preset.promptText)
    }
  }

  const setCapturedAudio = (blob: Blob, fileName: string) => {
    if (!mountedRef.current) return
    const nextUrl = URL.createObjectURL(blob)
    setCapturedBlob(blob)
    setCapturedFileName(fileName)
    setCapturedUrl(nextUrl)
  }

  const startRecording = async () => {
    setError(null)
    setNotice(null)
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      setError(
        "Microphone capture is unavailable in this browser context. Use Upload Audio (e.g. a Voice Memo .m4a or .wav) instead."
      )
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      if (!mountedRef.current) {
        for (const track of stream.getTracks()) track.stop()
        return
      }
      mediaStreamRef.current = stream
      chunksRef.current = []

      const mimeType = pickSupportedRecorderMime()
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream)
      mediaRecorderRef.current = recorder

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data)
        }
      }
      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || "audio/webm"
        const blob = new Blob(chunksRef.current, { type: finalMime })
        const ext = finalMime.includes("mp4")
          ? ".m4a"
          : finalMime.includes("ogg")
            ? ".ogg"
            : ".webm"
        cleanupRecorderResources()
        if (!mountedRef.current) return
        if (blob.size > 0) {
          setCapturedAudio(blob, `recording${ext}`)
        }
        setIsRecording(false)
      }

      // Live waveform visualizer
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (AudioCtx) {
        const ctx = new AudioCtx()
        audioCtxRef.current = ctx
        const source = ctx.createMediaStreamSource(stream)
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 256
        source.connect(analyser)
        const data = new Uint8Array(analyser.frequencyBinCount)

        const draw = () => {
          const canvas = canvasRef.current
          if (canvas) {
            const c = canvas.getContext("2d")
            if (c) {
              analyser.getByteFrequencyData(data)
              const { width, height } = canvas
              c.clearRect(0, 0, width, height)
              c.fillStyle = "rgba(15, 23, 34, 0.9)"
              c.fillRect(0, 0, width, height)
              const bars = 40
              const gap = 3
              const barW = Math.max(2, (width - gap * (bars - 1)) / bars)
              for (let i = 0; i < bars; i++) {
                const v = data[Math.floor((i / bars) * (data.length * 0.65))] ?? 0
                const h = Math.max(3, (v / 255) * (height - 8))
                c.fillStyle = v > 170 ? "#B8FF3B" : v > 70 ? "#38BDF8" : "#334155"
                c.fillRect(i * (barW + gap), height - h - 4, barW, h)
              }
            }
          }
          rafRef.current = requestAnimationFrame(draw)
        }
        rafRef.current = requestAnimationFrame(draw)
      }

      recorder.start(150)
      setIsRecording(true)
      setRecordElapsedSec(0)
      const startedAt = Date.now()
      timerRef.current = setInterval(() => {
        setRecordElapsedSec(Math.round(((Date.now() - startedAt) / 1000) * 10) / 10)
      }, 100)
    } catch (err) {
      cleanupRecorderResources()
      setIsRecording(false)
      setError(
        err instanceof Error
          ? `Microphone access failed: ${err.message}`
          : "Could not access microphone. Check browser mic permissions."
      )
    }
  }

  const stopRecording = () => {
    const rec = mediaRecorderRef.current
    if (rec && rec.state !== "inactive") {
      rec.stop()
    } else {
      cleanupRecorderResources()
      setIsRecording(false)
    }
  }

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null)
    setNotice(null)
    const file = e.target.files?.[0]
    if (!file) return
    setCapturedAudio(file, file.name)
    if (!voiceName.trim()) {
      const stem = file.name.replace(/\.[^.]+$/, "")
      setVoiceName(sanitizeVoiceInput(stem) || "my-voice")
    }
    e.target.value = ""
  }

  const handleSaveVoice = async () => {
    setError(null)
    setNotice(null)
    const cleanName = finalizeVoiceName(voiceName)
    if (!cleanName || !/^[a-z0-9][a-z0-9._-]{0,47}$/.test(cleanName) || cleanName.includes("..")) {
      setError("Enter a valid voice name (letters, numbers, hyphens, underscores; e.g. my-voice-th).")
      return
    }
    if (!capturedBlob) {
      setError("Record from your microphone or upload an audio clip first.")
      return
    }
    setSavingVoice(true)
    try {
      const res = await api.saveLocalTtsVoice({
        name: cleanName,
        transcript: transcript.trim(),
        audio: capturedBlob,
        fileName: capturedFileName,
      })
      if (!mountedRef.current) return
      setVoiceName(res.voice.name)
      setVoices(res.voices)
      setVoicesDir(res.voicesDir)
      setTestVoice(res.voice.name)
      setNotice(
        `Saved "${res.voice.name}" (${res.voice.durationSec ? `${res.voice.durationSec}s · ` : ""}mono 24kHz WAV). Ready to clone!`
      )
      await onRefreshState()
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : "Failed to save voice.")
      }
    } finally {
      if (mountedRef.current) setSavingVoice(false)
    }
  }

  const handleSaveTranscript = async (name: string) => {
    setError(null)
    setBusyVoiceName(name)
    try {
      const res = await api.updateLocalTtsVoiceTranscript(name, editingTranscript)
      setVoices(res.voices)
      setEditingVoice(null)
      setNotice(`Updated transcript for "${name}".`)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update transcript.")
    } finally {
      setBusyVoiceName(null)
    }
  }

  const handleDeleteVoice = async (name: string) => {
    setError(null)
    setNotice(null)
    setConfirmDeleteVoice(null)
    setBusyVoiceName(name)
    try {
      const res = await api.deleteLocalTtsVoice(name)
      if (!mountedRef.current) return
      setVoices(res.voices)
      setTestVoice((prev) => (prev === name ? (res.voices[0]?.name ?? "") : prev))
      setNotice(`Removed voice "${name}".`)
      await onRefreshState()
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : "Failed to delete voice.")
      }
    } finally {
      if (mountedRef.current) setBusyVoiceName(null)
    }
  }

  const handleCancelPreview = () => {
    previewAbortRef.current?.abort()
    previewAbortRef.current = null
    setGeneratingPreview(false)
    setNotice("Preview synthesis cancelled.")
  }

  const handleGeneratePreview = async () => {
    setError(null)
    setNotice(null)
    if (!testVoice) {
      setError("Select or record a voice first.")
      return
    }
    if (!testText.trim()) {
      setError("Enter a line of text to synthesize.")
      return
    }
    previewAbortRef.current?.abort()
    const controller = new AbortController()
    previewAbortRef.current = controller
    setGeneratingPreview(true)
    const started = performance.now()
    try {
      const blob = await api.previewLocalTts(
        {
          text: testText.trim(),
          voice: testVoice,
          model: testModel,
          speed: testSpeed,
        },
        controller.signal
      )
      if (!mountedRef.current || controller.signal.aborted) return
      const url = URL.createObjectURL(blob)
      const sec = ((performance.now() - started) / 1000).toFixed(1)
      setPreviewAudioUrl(url)
      setPreviewMeta(
        `Cloned "${testVoice}" (${testModel}) in ${sec}s · ${formatBytes(blob.size)}`
      )
      await onRefreshState()
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : "Failed to synthesize voice preview.")
      }
    } finally {
      if (previewAbortRef.current === controller) {
        previewAbortRef.current = null
      }
      if (mountedRef.current) setGeneratingPreview(false)
    }
  }

  const copyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd)
      setCopiedCmd(cmd)
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null
        if (mountedRef.current) setCopiedCmd((prev) => (prev === cmd ? null : prev))
      }, 1800)
    } catch {
      // Ignore clipboard permission errors
    }
  }

  const normalizedVoiceTarget = finalizeVoiceName(voiceName)
  const willOverwriteExisting =
    Boolean(normalizedVoiceTarget) && voices.some((v) => v.name === normalizedVoiceTarget)

  const activePreset = RECORDING_PRESETS.find((p) => p.id === presetId) ?? RECORDING_PRESETS[0]
  const timerTone =
    recordElapsedSec >= 4 && recordElapsedSec <= 10
      ? "lime"
      : recordElapsedSec > 10
        ? "signal"
        : "wave-d"

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Server status header */}
      <div className="section-card" style={{ padding: 12 }}>
        <div className="section-heading" style={{ marginBottom: 4 }}>
          <span>Voice Clone Engine · Thai (F5-TTS-TH) + English (Qwen3-TTS)</span>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <span
              className={`pill ${
                localTts.status === "running"
                  ? "lime"
                  : localTts.status === "starting"
                    ? "wave-d"
                    : localTts.status === "error"
                      ? "signal"
                      : ""
              }`}
            >
              {localTts.status.toUpperCase()} :{localTts.port}
            </span>
            {localTts.status === "running" ? (
              !localTts.external && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={localTtsBusy}
                  onClick={() => void onStopLocalTts()}
                >
                  Stop
                </button>
              )
            ) : (
              <button
                type="button"
                className="btn btn-lime btn-sm"
                disabled={localTtsBusy || localTts.status === "starting"}
                onClick={() => void onStartLocalTts(localTts.port)}
              >
                Launch TTS
              </button>
            )}
          </div>
        </div>
        <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>
          Record a clean <strong>5–8 second</strong> clip once and reuse your own voice across
          unlimited $0 local voiceovers. Thai uses <code>F5-TTS-TH-V2</code>; English /
          multilingual uses{" "}
          <code>{localTts.enCloneModel || "mlx-community/Qwen3-TTS-12Hz-1.7B-Base-8bit"}</code>.
          {voicesDir && (
            <>
              {" "}
              Folder: <code>{voicesDir}</code>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="pill signal" style={{ padding: "8px 12px", fontSize: 12 }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="pill lime" style={{ padding: "8px 12px", fontSize: 12 }}>
          {notice}
        </div>
      )}

      {/* 1. Record / Upload Voice */}
      <div className="section-card" style={{ padding: 14 }}>
        <div className="section-heading">
          <span>01 · Record or Upload Your Voice Sample</span>
          <div style={{ display: "flex", gap: 6 }}>
            {RECORDING_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`btn btn-sm ${presetId === preset.id ? "btn-lime" : "btn-ghost"}`}
                onClick={() => applyPreset(preset.id)}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ fontSize: 11, color: "var(--ink-muted)", marginBottom: 10 }}>
          {activePreset.hint}
        </div>

        <div className="form-grid" style={{ marginBottom: 10 }}>
          <div className="field">
            <label>Voice ID (used in narration.json &amp; --voice)</label>
            <input
              className="input"
              value={voiceName}
              onChange={(e) => setVoiceName(sanitizeVoiceInput(e.target.value))}
              placeholder="my-voice-th"
            />
          </div>
          <div className="field" style={{ justifyContent: "flex-end" }}>
            <label>Capture Input</label>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              {!isRecording ? (
                <button
                  type="button"
                  className="btn btn-lime btn-sm"
                  onClick={() => void startRecording()}
                >
                  ● Start Mic Recording
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{
                    background: "var(--accent-signal)",
                    color: "#090d14",
                    fontWeight: 700,
                  }}
                  onClick={stopRecording}
                >
                  ■ Stop ({recordElapsedSec.toFixed(1)}s)
                </button>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.wav,.mp3,.m4a,.webm,.ogg,.flac"
                style={{ display: "none" }}
                onChange={handleFilePick}
              />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={isRecording}
                onClick={() => fileInputRef.current?.click()}
              >
                Upload Audio / Voice Memo
              </button>

              {isRecording && (
                <span className={`pill ${timerTone}`}>
                  {recordElapsedSec.toFixed(1)}s · ideal 4–8s
                </span>
              )}
            </div>
          </div>
        </div>

        {isRecording && (
          <div style={{ marginBottom: 10 }}>
            <canvas
              ref={canvasRef}
              width={560}
              height={54}
              style={{
                width: "100%",
                height: 54,
                borderRadius: 6,
                border: "1px solid var(--border-subtle)",
                display: "block",
              }}
            />
          </div>
        )}

        <div className="field" style={{ marginBottom: 10 }}>
          <label>
            Script / Exact Spoken Transcript{" "}
            <span style={{ color: "var(--ink-muted)", fontWeight: 400 }}>
              (read this aloud while recording, or edit to match what you said)
            </span>
          </label>
          <textarea
            className="textarea"
            rows={2}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Exact words spoken in the reference clip..."
          />
        </div>

        {capturedUrl && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
              padding: "8px 10px",
              borderRadius: 6,
              background: "rgba(184, 255, 59, 0.06)",
              border: "1px solid rgba(184, 255, 59, 0.25)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 240 }}>
              <span className="pill lime">CAPTURED</span>
              <audio controls src={capturedUrl} style={{ height: 32, flex: 1 }} />
            </div>
            <button
              type="button"
              className="btn btn-lime btn-sm"
              disabled={savingVoice || isRecording}
              onClick={() => void handleSaveVoice()}
            >
              {savingVoice
                ? "Normalizing 24kHz WAV..."
                : willOverwriteExisting
                  ? `Overwrite "${normalizedVoiceTarget}"`
                  : `Save as "${normalizedVoiceTarget || "my-voice"}"`}
            </button>
          </div>
        )}
      </div>

      {/* 2. Clone Tester (Thai + English) */}
      <div className="section-card" style={{ padding: 14 }}>
        <div className="section-heading">
          <span>02 · Test Your Cloned Voice (Thai &amp; English)</span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setTestText(SAMPLE_TEST_LINES.th)
                setTestModel("f5-tts-th")
              }}
            >
              Thai Sample
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setTestText(SAMPLE_TEST_LINES.en)
                setTestModel("qwen3-tts")
              }}
            >
              English Sample
            </button>
          </div>
        </div>

        <div className="form-grid" style={{ marginBottom: 10 }}>
          <div className="field">
            <label>Cloned Voice</label>
            <select
              className="select"
              value={testVoice}
              onChange={(e) => setTestVoice(e.target.value)}
              disabled={voices.length === 0}
            >
              {voices.length === 0 ? (
                <option value="">No voices saved yet</option>
              ) : (
                voices.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name} {v.durationSec ? `(${v.durationSec}s)` : ""}
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="field">
            <label>Engine / Model</label>
            <select
              className="select"
              value={testModel}
              onChange={(e) =>
                setTestModel(e.target.value as "auto" | "f5-tts-th" | "qwen3-tts")
              }
            >
              <option value="auto">Auto (Thai → F5-TTS-TH · EN → Qwen3-TTS)</option>
              <option value="f5-tts-th">Thai Clone (F5-TTS-TH-V2)</option>
              <option value="qwen3-tts">English / Multilingual Clone (Qwen3-TTS-1.7B)</option>
            </select>
          </div>
        </div>

        <div className="field" style={{ marginBottom: 10 }}>
          <label>Line to Speak in Your Cloned Voice</label>
          <textarea
            className="textarea"
            rows={2}
            value={testText}
            onChange={(e) => setTestText(e.target.value)}
            placeholder="Type any Thai or English line to hear it in your cloned voice..."
          />
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 11, color: "var(--ink-muted)" }}>
              Speed: {testSpeed.toFixed(2)}x
            </span>
            <input
              type="range"
              min="0.8"
              max="1.25"
              step="0.05"
              value={testSpeed}
              onChange={(e) => setTestSpeed(Number(e.target.value))}
              style={{ width: 110 }}
            />
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            {generatingPreview && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleCancelPreview}
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              className="btn btn-lime btn-sm"
              disabled={generatingPreview || !testVoice || !testText.trim()}
              onClick={() => void handleGeneratePreview()}
            >
              {generatingPreview
                ? "Synthesizing (first English run downloads Qwen3-TTS)..."
                : "▶ Generate & Play Cloned Voice"}
            </button>
          </div>
        </div>

        {previewAudioUrl && (
          <div
            style={{
              marginTop: 10,
              padding: "8px 10px",
              borderRadius: 6,
              background: "rgba(56, 189, 248, 0.08)",
              border: "1px solid rgba(56, 189, 248, 0.28)",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 11, color: "var(--accent-cyan)" }}>{previewMeta}</span>
              <a
                href={previewAudioUrl}
                download={`${testVoice || "clone"}-preview.mp3`}
                className="btn btn-ghost btn-sm"
              >
                Download MP3
              </a>
            </div>
            <audio controls autoPlay src={previewAudioUrl} style={{ width: "100%", height: 34 }} />
          </div>
        )}
      </div>

      {/* 3. Saved Voice Library */}
      <div className="section-card" style={{ padding: 14 }}>
        <div className="section-heading">
          <span>03 · Saved Voice Library ({voices.length})</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={loadingVoices}
            onClick={() => void loadVoices()}
          >
            Refresh
          </button>
        </div>

        {loadingVoices ? (
          <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>Loading saved voices...</div>
        ) : voices.length === 0 ? (
          <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
            No reference voices yet. Record a 5–8 second sample above to create your first cloned
            voice.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {voices.map((v) => {
              const isEditing = editingVoice === v.name
              const cliCmd = `bun run voiceover <id> --engine local --voice ${v.name}`
              return (
                <div
                  key={v.name}
                  style={{
                    padding: "10px 12px",
                    borderRadius: 6,
                    background: "rgba(255, 255, 255, 0.025)",
                    border:
                      testVoice === v.name
                        ? "1px solid rgba(184, 255, 59, 0.4)"
                        : "1px solid var(--border-subtle)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <strong style={{ fontSize: 13 }}>{v.name}</strong>
                      {v.durationSec !== undefined && (
                        <span className="pill">{v.durationSec}s</span>
                      )}
                      <span style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                        {v.fileName} · {formatBytes(v.sizeBytes)}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setTestVoice(v.name)}
                      >
                        Use in Tester
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => void copyCommand(cliCmd)}
                      >
                        {copiedCmd === cliCmd ? "Copied CLI!" : "Copy CLI"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          if (isEditing) {
                            setEditingVoice(null)
                          } else {
                            setEditingVoice(v.name)
                            setEditingTranscript(v.transcript)
                          }
                        }}
                      >
                        {isEditing ? "Cancel" : "Edit Text"}
                      </button>
                      {confirmDeleteVoice === v.name ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{
                              background: "var(--accent-signal)",
                              color: "#090d14",
                              fontWeight: 700,
                            }}
                            disabled={busyVoiceName === v.name}
                            onClick={() => void handleDeleteVoice(v.name)}
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setConfirmDeleteVoice(null)}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={busyVoiceName === v.name}
                          onClick={() => setConfirmDeleteVoice(v.name)}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>

                  <audio controls src={v.audioUrl} style={{ width: "100%", height: 30 }} />

                  {isEditing ? (
                    <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                      <textarea
                        className="textarea"
                        rows={2}
                        style={{ flex: 1 }}
                        value={editingTranscript}
                        onChange={(e) => setEditingTranscript(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-lime btn-sm"
                        disabled={busyVoiceName === v.name}
                        onClick={() => void handleSaveTranscript(v.name)}
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                      {v.transcript ? (
                        <>Transcript: &ldquo;{v.transcript}&rdquo;</>
                      ) : (
                        <span style={{ color: "var(--accent-amber)" }}>
                          No transcript (.txt) yet — add one for sharper voice cloning.
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
