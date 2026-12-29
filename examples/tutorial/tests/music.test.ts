import { describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { runInNewContext } from "node:vm"
import {
  buildMusicPostProcessArgs,
  hashMusicRequest,
  inferDurationFromDir,
  inferPresetFromContext,
  parseMusicSpec,
  resolveAutoProvider,
  resolveMusicSpec,
  spaceIdToBaseUrl,
} from "../scripts/music"
import { noteToHz, PROCEDURAL_PRESETS, synthesizeProceduralMusic, writeStereoWav } from "../scripts/music-synth"

const root = join(import.meta.dir, "..")

function createFakeAudioCtx(scheduledGains: number[]) {
  const makeParam = (track = false) => ({
    value: 0,
    setValueAtTime: () => {},
    linearRampToValueAtTime: (v: number) => {
      if (track) scheduledGains.push(v)
    },
    exponentialRampToValueAtTime: () => {},
  })
  return {
    currentTime: 0,
    sampleRate: 48000,
    destination: {},
    createGain: () => ({ gain: makeParam(true), connect: () => {} }),
    createDynamicsCompressor: () => ({
      threshold: makeParam(),
      knee: makeParam(),
      ratio: makeParam(),
      attack: makeParam(),
      release: makeParam(),
      connect: () => {},
    }),
    createConvolver: () => ({ buffer: null, connect: () => {} }),
    createBuffer: (_ch: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
    createStereoPanner: () => ({ pan: makeParam(), connect: () => {} }),
    createBiquadFilter: () => ({ type: "lowpass", Q: makeParam(), frequency: makeParam(), connect: () => {} }),
    createOscillator: () => ({
      type: "sine",
      frequency: makeParam(),
      detune: makeParam(),
      connect: () => {},
      start: () => {},
      stop: () => {},
    }),
    createBufferSource: () => ({
      buffer: null,
      loop: false,
      playbackRate: makeParam(),
      connect: () => {},
      start: () => {},
      stop: () => {},
    }),
  }
}

describe("sound.js upgraded procedural music presets", () => {
  test("all 9 presets schedule deterministically and respect underVoice opt-in", () => {
    const src = readFileSync(join(root, "src/lib/sound.js"), "utf8")
    expect(src).not.toMatch(/Math\.random|Date\.now/)

    const ctxObj: Record<string, any> = { window: {}, Math, Float32Array, Object, Array, Number, String, Error }
    ctxObj.window = ctxObj
    runInNewContext(src, ctxObj, { filename: "src/lib/sound.js" })

    expect(ctxObj.SOUND.musicPresets).toEqual([...PROCEDURAL_PRESETS])

    for (const preset of PROCEDURAL_PRESETS) {
      const gains: number[] = []
      const kit = ctxObj.SOUND.kit(createFakeAudioCtx(gains), { voiceover: false })
      kit.music(preset, 0, 4)
      expect(gains.length).toBeGreaterThan(0)
    }

    // Default VO drops music; explicit underVoice: true keeps ducked music
    const voDropped: number[] = []
    const voKitDrop = ctxObj.SOUND.kit(createFakeAudioCtx(voDropped), { voiceover: true })
    voKitDrop.music("lofi", 0, 4)
    expect(voDropped.length).toBe(0)

    const voKept: number[] = []
    const voKitKeep = ctxObj.SOUND.kit(createFakeAudioCtx(voKept), { voiceover: true })
    voKitKeep.music("lofi", 0, 4, { underVoice: true, voGain: 0.3 })
    expect(voKept.length).toBeGreaterThan(0)

    const fullGains: number[] = []
    const fullKit = ctxObj.SOUND.kit(createFakeAudioCtx(fullGains), { voiceover: false })
    fullKit.music("lofi", 0, 4)
    expect(Math.max(...voKept)).toBeLessThan(Math.max(...fullGains))

    expect(() => fullKit.music("nonexistent", 0, 4)).toThrow(/unknown music/)
  })
})

describe("music-synth.ts deterministic offline synthesizer", () => {
  test("synthesizes identical stereo waveforms for the same seed across all presets", () => {
    expect(noteToHz("A4")).toBeCloseTo(440, 4)
    expect(noteToHz("C4")).toBeCloseTo(261.63, 1)

    const a = synthesizeProceduralMusic({ preset: "tech", duration: 2, seed: 77, sampleRate: 16000 })
    const b = synthesizeProceduralMusic({ preset: "tech", duration: 2, seed: 77, sampleRate: 16000 })
    expect(a.left.length).toBe(32000)
    expect(a.peak).toBeGreaterThan(0.05)
    expect(a.peak).toBeLessThanOrEqual(1)
    expect(a.left[1000]).toBe(b.left[1000])
    expect(a.right[1000]).toBe(b.right[1000])

    for (const preset of PROCEDURAL_PRESETS) {
      const res = synthesizeProceduralMusic({ preset, duration: 1.5, seed: 1, sampleRate: 8000 })
      expect(res.peak).toBeGreaterThan(0.01)
    }

    const tmpWav = join(tmpdir(), `code-motion-test-synth-${Date.now()}.wav`)
    try {
      writeStereoWav(tmpWav, a.left, a.right, a.sampleRate)
      const bytes = readFileSync(tmpWav)
      expect(bytes.subarray(0, 4).toString("ascii")).toBe("RIFF")
      expect(bytes.subarray(8, 12).toString("ascii")).toBe("WAVE")
      expect(bytes.length).toBe(44 + a.left.length * 4)
    } finally {
      try {
        rmSync(tmpWav)
      } catch {}
    }
  })
})

describe("scripts/music.ts pipeline helpers", () => {
  test("infers presets, parses music.json, resolves providers, and builds ffmpeg post-process args", () => {
    expect(inferPresetFromContext("dark folk horror ambient", "isan-ghost-ep01")).toBe("noir")
    expect(inferPresetFromContext("warm editorial map explainer", "suez-story")).toBe("doc")
    expect(inferPresetFromContext("cyberpunk coding hud", "flutter-2026")).toBe("tech")
    expect(inferPresetFromContext("chill study beats", "demo")).toBe("lofi")
    expect(inferPresetFromContext("epic WWII trailer", "wwii-history")).toBe("cinematic")
    expect(inferPresetFromContext("fun tiktok intro", "channel-motion-intro")).toBe("upbeat")

    expect(
      resolveAutoProvider({ acestepHealthy: true, hfSpaceConfigured: true, hasGeminiKey: true, hasElevenLabsKey: true })
    ).toBe("acestep")
    expect(
      resolveAutoProvider({ acestepHealthy: false, hfSpaceConfigured: true, hasGeminiKey: true, hasElevenLabsKey: true })
    ).toBe("acestep-hf")
    expect(
      resolveAutoProvider({ acestepHealthy: false, hfSpaceConfigured: false, hasGeminiKey: true, hasElevenLabsKey: true })
    ).toBe("lyria")
    expect(
      resolveAutoProvider({ acestepHealthy: false, hfSpaceConfigured: false, hasGeminiKey: false, hasElevenLabsKey: true })
    ).toBe("elevenlabs")
    expect(
      resolveAutoProvider({ acestepHealthy: false, hfSpaceConfigured: false, hasGeminiKey: false, hasElevenLabsKey: false })
    ).toBe("procedural")

    expect(spaceIdToBaseUrl("ACE-Step/ACE-Step")).toBe("https://ace-step-ace-step.hf.space")
    expect(spaceIdToBaseUrl("https://custom.hf.space/")).toBe("https://custom.hf.space")

    const specFile = parseMusicSpec({
      provider: "procedural",
      preset: "tech",
      bpm: 118,
      duration: 32,
      loop: true,
    })
    const resolved = resolveMusicSpec("channel-motion-intro-vertical", specFile, {}, 30, {})
    expect(resolved.output).toBe("channel-motion-intro-music.mp3")
    expect(resolved.preset).toBe("tech")
    expect(resolved.duration).toBe(32)
    expect(resolved.loop).toBe(true)

    const h1 = hashMusicRequest("procedural", resolved)
    const h2 = hashMusicRequest("procedural", { ...resolved })
    const h3 = hashMusicRequest("procedural", { ...resolved, bpm: 124 })
    expect(h1).toBe(h2)
    expect(h1).not.toBe(h3)

    // Short source loops via -stream_loop -1; long source trims without looping
    const loopArgs = buildMusicPostProcessArgs("in.wav", "out.mp3", {
      duration: 60,
      sourceDuration: 20,
      loop: true,
      targetLufs: -18,
    })
    expect(loopArgs).toContain("-stream_loop")
    expect(loopArgs.join(" ")).toContain("loudnorm=I=-18:TP=-1.5:LRA=11")

    const trimArgs = buildMusicPostProcessArgs("in.wav", "out.mp3", {
      duration: 30,
      sourceDuration: 45,
      loop: false,
      targetLufs: -18,
    })
    expect(trimArgs).not.toContain("-stream_loop")
    expect(trimArgs.join(" ")).toContain("atrim=0:30")
  })

  test("infers video duration from narration.json or timing.js", () => {
    const tmp = join(tmpdir(), `code-motion-music-dur-${Date.now()}`)
    mkdirSync(tmp, { recursive: true })
    try {
      writeFileSync(join(tmp, "timing.js"), "const TOTAL = 45.5;\n")
      expect(inferDurationFromDir(tmp)).toBe(45.5)

      writeFileSync(join(tmp, "narration.json"), JSON.stringify({ duration: 32.3, beats: [] }))
      expect(inferDurationFromDir(tmp)).toBe(32.3)
    } finally {
      if (existsSync(tmp)) rmSync(tmp, { recursive: true, force: true })
    }
  })
})
