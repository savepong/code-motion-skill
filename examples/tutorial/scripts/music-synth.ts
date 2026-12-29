// Deterministic offline procedural music bed synthesizer for Bun / Node.
// Mirrors the 9 presets in src/lib/sound.js (`pad`, `pulse`, `chip`, `lofi`, `tech`, `noir`, `doc`, `cinematic`, `upbeat`)
// without needing a browser or external API, producing a 48 kHz stereo PCM WAV ready for ffmpeg post-processing.
import { writeFileSync } from "node:fs"

export const PROCEDURAL_PRESETS = [
  "pad",
  "pulse",
  "chip",
  "lofi",
  "tech",
  "noir",
  "doc",
  "cinematic",
  "upbeat",
] as const

export type ProceduralPreset = (typeof PROCEDURAL_PRESETS)[number]

export interface SynthMusicOptions {
  preset: ProceduralPreset
  duration: number
  bpm?: number
  chords?: string[][]
  seed?: number | string
  sampleRate?: number
}

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

export function noteToHz(note: string | number): number {
  if (typeof note === "number") return note
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(note.trim())
  if (!m) throw new Error(`Invalid note name: "${note}"`)
  const semis = STEP[m[1]!]! + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (Number(m[3]) - 4) * 12 - 9
  return 440 * Math.pow(2, semis / 12)
}

function makeRng(seedKey: string): () => number {
  let h = 2166136261
  for (let i = 0; i < seedKey.length; i++) {
    h ^= seedKey.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  let a = h >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const PRESET_DEFAULTS: Record<ProceduralPreset, { bpm: number; chords: string[][] }> = {
  pad: {
    bpm: 100,
    chords: [
      ["C4", "E4", "G4", "B4"],
      ["A3", "C4", "E4", "G4"],
      ["F3", "A3", "C4", "E4"],
      ["G3", "B3", "D4", "F4"],
    ],
  },
  pulse: {
    bpm: 100,
    chords: [
      ["C4", "E4", "G4", "B4"],
      ["A3", "C4", "E4", "G4"],
      ["F3", "A3", "C4", "E4"],
      ["G3", "B3", "D4", "F4"],
    ],
  },
  chip: {
    bpm: 112,
    chords: [
      ["C4", "E4", "G4", "B4"],
      ["A3", "C4", "E4", "G4"],
      ["F3", "A3", "C4", "E4"],
      ["G3", "B3", "D4", "F4"],
    ],
  },
  lofi: {
    bpm: 78,
    chords: [
      ["F3", "A3", "C4", "E4"],
      ["E3", "G3", "B3", "D4"],
      ["D3", "F3", "A3", "C4"],
      ["C3", "E3", "G3", "B3"],
    ],
  },
  tech: {
    bpm: 118,
    chords: [
      ["A3", "C4", "E4", "G4"],
      ["F3", "A3", "C4", "E4"],
      ["C3", "E3", "G3", "B3"],
      ["G3", "B3", "D4", "G4"],
    ],
  },
  noir: {
    bpm: 72,
    chords: [
      ["D3", "F3", "A3", "C#4"],
      ["Bb2", "D3", "F3", "A3"],
      ["G2", "Bb2", "D3", "F3"],
      ["A2", "C#3", "E3", "G3"],
    ],
  },
  doc: {
    bpm: 96,
    chords: [
      ["C4", "E4", "G4", "D5"],
      ["A3", "C4", "E4", "B4"],
      ["F3", "A3", "C4", "G4"],
      ["G3", "B3", "D4", "A4"],
    ],
  },
  cinematic: {
    bpm: 86,
    chords: [
      ["D3", "A3", "D4", "F4"],
      ["Bb2", "F3", "Bb3", "D4"],
      ["C3", "G3", "C4", "E4"],
      ["A2", "E3", "A3", "C#4"],
    ],
  },
  upbeat: {
    bpm: 122,
    chords: [
      ["C4", "E4", "G4", "B4"],
      ["G3", "B3", "D4", "F#4"],
      ["A3", "C4", "E4", "G4"],
      ["F3", "A3", "C4", "E4"],
    ],
  },
}

type WaveType = "sine" | "triangle" | "sawtooth" | "square"

function oscSample(type: WaveType, phase: number): number {
  const p = phase - Math.floor(phase)
  if (type === "sine") return Math.sin(p * Math.PI * 2)
  if (type === "triangle") return 1 - 4 * Math.abs(p - 0.5)
  if (type === "sawtooth") return 2 * p - 1
  return p < 0.5 ? 1 : -1
}

export function synthesizeProceduralMusic(opts: SynthMusicOptions): {
  left: Float32Array
  right: Float32Array
  sampleRate: number
  peak: number
} {
  const sr = opts.sampleRate ?? 48000
  const duration = Math.max(1, opts.duration)
  const totalSamples = Math.ceil(duration * sr)
  const left = new Float32Array(totalSamples)
  const right = new Float32Array(totalSamples)

  const def = PRESET_DEFAULTS[opts.preset]
  if (!def) {
    throw new Error(`Unsupported procedural preset "${String(opts.preset)}"`)
  }
  const bpm = opts.bpm && opts.bpm > 0 ? opts.bpm : def.bpm
  const chords = opts.chords && opts.chords.length > 0 ? opts.chords : def.chords
  const beat = 60 / bpm
  const bar = beat * 4
  const rng = makeRng(`synth-${opts.preset}-${opts.seed ?? "0"}`)

  const addTone = (
    startSec: number,
    durSec: number,
    f0: number,
    f1: number,
    type: WaveType,
    gain: number,
    attackSec: number,
    holdSec: number,
    pan = 0,
    lpfHz = 0
  ) => {
    const startIdx = Math.max(0, Math.floor(startSec * sr))
    const endIdx = Math.min(totalSamples, Math.ceil((startSec + durSec) * sr))
    if (endIdx <= startIdx) return
    const panClamped = Math.max(-1, Math.min(1, pan))
    const lGain = Math.cos(((panClamped + 1) * Math.PI) / 4)
    const rGain = Math.sin(((panClamped + 1) * Math.PI) / 4)
    const n = endIdx - startIdx
    const aSamples = Math.max(1, Math.min(n - 1, Math.floor(attackSec * sr)))
    const hSamples = Math.max(0, Math.min(n - aSamples, Math.floor(holdSec * sr)))
    const rSamples = Math.max(1, n - aSamples - hSamples)
    const alpha = lpfHz > 0 ? Math.min(1, (2 * Math.PI * lpfHz) / (sr + 2 * Math.PI * lpfHz)) : 1

    let phase = 0
    let lp = 0
    for (let i = 0; i < n; i++) {
      const u = i / n
      const freq = f0 === f1 ? f0 : f0 * Math.pow(f1 / f0, u)
      phase += freq / sr
      let s = oscSample(type, phase)
      if (lpfHz > 0) {
        lp += alpha * (s - lp)
        s = lp
      }
      let env: number
      if (i < aSamples) {
        env = i / aSamples
      } else if (i < aSamples + hSamples) {
        env = 1
      } else {
        const ru = (i - aSamples - hSamples) / rSamples
        env = Math.pow(1 - ru, 2.2)
      }
      const val = s * env * gain
      const idx = startIdx + i
      left[idx] = left[idx]! + val * lGain
      right[idx] = right[idx]! + val * rGain
    }
  }

  const addNoise = (
    startSec: number,
    durSec: number,
    gain: number,
    mode: "lowpass" | "highpass" | "bandpass",
    cutoffHz: number,
    pan = 0,
    attackSec = 0.002
  ) => {
    const startIdx = Math.max(0, Math.floor(startSec * sr))
    const endIdx = Math.min(totalSamples, Math.ceil((startSec + durSec) * sr))
    if (endIdx <= startIdx) return
    const panClamped = Math.max(-1, Math.min(1, pan))
    const lGain = Math.cos(((panClamped + 1) * Math.PI) / 4)
    const rGain = Math.sin(((panClamped + 1) * Math.PI) / 4)
    const n = endIdx - startIdx
    const aSamples = Math.max(1, Math.min(n - 1, Math.floor(attackSec * sr)))
    const rSamples = Math.max(1, n - aSamples)
    const alpha = Math.min(0.99, (2 * Math.PI * cutoffHz) / (sr + 2 * Math.PI * cutoffHz))
    const alphaLow = Math.min(0.99, (2 * Math.PI * cutoffHz * 0.45) / (sr + 2 * Math.PI * cutoffHz * 0.45))

    let lp = 0
    let lp2 = 0
    for (let i = 0; i < n; i++) {
      const w = rng() * 2 - 1
      lp += alpha * (w - lp)
      lp2 += alphaLow * (w - lp2)
      let s: number
      if (mode === "lowpass") s = lp
      else if (mode === "highpass") s = w - lp
      else s = lp - lp2
      const env = i < aSamples ? i / aSamples : Math.pow(1 - (i - aSamples) / rSamples, 2.2)
      const val = s * env * gain
      const idx = startIdx + i
      left[idx] = left[idx]! + val * lGain
      right[idx] = right[idx]! + val * rGain
    }
  }

  const kick = (t: number, lvl: number, f0 = 125, f1 = 46) => {
    if (t >= duration - 0.03) return
    addTone(t, 0.2, f0, f1, "sine", lvl, 0.002, 0, 0)
    addNoise(t, 0.015, lvl * 0.18, "lowpass", 900, 0, 0.001)
  }
  const snare = (t: number, lvl: number, bright = false) => {
    if (t >= duration - 0.03) return
    addNoise(t, 0.13, lvl, "bandpass", bright ? 2600 : 1700, 0, 0.002)
    addTone(t, 0.09, 210, 128, "triangle", lvl * 0.42, 0.001, 0, 0)
  }
  const hat = (t: number, lvl: number, open = false) => {
    if (t >= duration - 0.02) return
    addNoise(t, open ? 0.14 : 0.035, lvl, "highpass", 7200, 0.08, 0.001)
  }

  // Texture beds for lofi / noir
  if (opts.preset === "lofi") {
    addNoise(0, duration, 0.014, "bandpass", 1400, 0, 0.3)
    for (let x = 0.15; x < duration - 0.1; x += 0.25 + rng() * 0.55) {
      addNoise(x, 0.005, 0.028 + rng() * 0.025, "highpass", 3200, rng() * 1.2 - 0.6, 0.001)
    }
  } else if (opts.preset === "noir") {
    addNoise(0, duration, 0.045, "lowpass", 380, 0, 0.5)
  }

  let barIdx = 0
  for (let t = 0; t < duration - 0.04; t += bar, barIdx++) {
    const ch = chords[barIdx % chords.length]!
    const len = Math.min(bar, duration - t)
    const rootHz = noteToHz(ch[0]!)
    const prog = Math.min(1, t / duration)

    if (opts.preset === "pad" || opts.preset === "pulse") {
      ch.forEach((n, k) => {
        const f = noteToHz(n)
        addTone(t, len + 0.25, f, f, "triangle", 0.055, 0.25, Math.max(0, len - 0.35), (k - 1.5) * 0.25, 1400)
        addTone(t, len + 0.25, f * 1.004, f * 1.004, "sine", 0.045, 0.3, Math.max(0, len - 0.35), -(k - 1.5) * 0.2)
      })
    }

    if (opts.preset === "pulse") {
      for (let b = 0; b < 4 && t + b * beat < duration - 0.04; b++) {
        const tb = t + b * beat
        kick(tb, b % 2 ? 0.18 : 0.28, 110, 48)
        hat(tb + beat * 0.5, 0.06, false)
        addTone(tb + beat * 0.5, beat * 0.45, rootHz / 2, rootHz / 2, "triangle", 0.1, 0.005, 0, 0, 900)
      }
    }

    if (opts.preset === "chip") {
      const seq = [0, 1, 2, 3, 2, 1, 2, 3]
      for (let s = 0; s < 8 && t + (s * beat) / 2 < duration - 0.04; s++) {
        const ts = t + (s * beat) / 2
        addTone(ts, beat * 0.44, rootHz / 2, rootHz / 2, "triangle", 0.15, 0.002, beat * 0.3, 0)
        const nf = noteToHz(ch[seq[s]! % ch.length]!)
        addTone(ts, beat * 0.38, nf, nf, "square", 0.045, 0.002, beat * 0.2, s % 2 ? 0.2 : -0.2, 3200)
      }
    }

    if (opts.preset === "lofi") {
      ch.forEach((n, k) => {
        const st = t + k * 0.018
        if (st >= duration - 0.04) return
        const f = noteToHz(n)
        addTone(st, Math.min(len * 0.92, duration - st), f, f, "triangle", 0.072, 0.018, Math.max(0, len * 0.42), (k - 1.5) * 0.22, 1200)
        addTone(st, 0.22, f * 2, f * 2, "sine", 0.02, 0.004, 0, (k - 1.5) * 0.22)
      })
      addTone(t, Math.min(beat * 2.4, len), rootHz / 2, rootHz / 2, "sine", 0.19, 0.02, beat * 1.2, 0)
      if (t + beat * 2.5 < duration - 0.05) {
        addTone(t + beat * 2.5, Math.min(beat * 1.4, duration - (t + beat * 2.5)), (rootHz / 2) * 1.122, (rootHz / 2) * 1.122, "sine", 0.14, 0.02, beat * 0.5, 0)
      }
      kick(t, 0.25, 105, 44)
      kick(t + beat * 2.62, 0.18, 100, 44)
      snare(t + beat * 1.0, 0.12, false)
      snare(t + beat * 3.0, 0.13, false)
      for (let s = 0; s < 8; s++) {
        const swing = s % 2 ? beat * 0.08 : 0
        hat(t + (s * beat) / 2 + swing, (s % 2 ? 0.025 : 0.042) * (0.85 + rng() * 0.3), false)
      }
    }

    if (opts.preset === "tech") {
      ch.forEach((n, k) => {
        const f = noteToHz(n)
        addTone(t, len + 0.15, f, f, "triangle", 0.044, 0.16, Math.max(0, len - 0.22), (k - 1.5) * 0.3, 1800)
      })
      for (let b = 0; b < 4 && t + b * beat < duration - 0.04; b++) {
        const tb = t + b * beat
        kick(tb, 0.28, 135, 45)
        if (b === 1 || b === 3) snare(tb, 0.1, true)
        hat(tb + beat * 0.5, 0.065, b === 3)
        hat(tb + beat * 0.25, 0.024, false)
        hat(tb + beat * 0.75, 0.028, false)
      }
      const arp = [0, 2, 1, 3, 2, 3, 1, 2]
      for (let s = 0; s < 16 && t + (s * beat) / 4 < duration - 0.04; s++) {
        const ts = t + (s * beat) / 4
        const accent = s % 4 === 2 ? 1.15 : s % 4 === 0 ? 0.45 : 0.85
        addTone(ts, beat * 0.22, rootHz / 2, rootHz / 2, "sawtooth", 0.085 * accent, 0.003, 0, 0, 720)
        if (s % 2 === 0) {
          const nf = noteToHz(ch[arp[(s / 2) % arp.length]! % ch.length]!) * 2
          addTone(ts, beat * 0.32, nf, nf, "sine", 0.036, 0.004, 0, (s / 2) % 2 ? 0.35 : -0.35)
        }
      }
    }

    if (opts.preset === "noir") {
      const fade = Math.min(0.45, len * 0.35)
      addTone(t, len + 0.35, rootHz / 2, rootHz / 2, "sawtooth", 0.09, fade, Math.max(0, len - fade), 0, 320)
      addTone(t, len + 0.35, rootHz * 0.75 * 1.003, rootHz * 0.75 * 1.003, "triangle", 0.06, fade, Math.max(0, len - fade), -0.25, 620)
      kick(t, 0.22, 82, 34)
      kick(t + beat * 0.55, 0.13, 74, 34)
      const bellIdx = Math.floor(rng() * ch.length)
      const bellT = t + beat * (1.5 + Math.floor(rng() * 2) * 0.5)
      if (bellT < duration - 0.1) {
        const bf = noteToHz(ch[bellIdx]!) * 2
        addTone(bellT, Math.min(beat * 2.2, duration - bellT), bf, bf, "sine", 0.072, 0.006, 0, rng() * 0.8 - 0.4)
        addTone(bellT, 0.45, bf * 2.005, bf * 2.005, "triangle", 0.02, 0.004, 0, rng() * 0.8 - 0.4, 2400)
      }
    }

    if (opts.preset === "doc") {
      addTone(t, len + 0.25, rootHz / 2, rootHz / 2, "triangle", 0.11, 0.2, Math.max(0, len - 0.25), 0, 520)
      const fifth = noteToHz(ch[2] ?? ch[1]!)
      addTone(t, len + 0.2, fifth, fifth, "sine", 0.04, 0.25, Math.max(0, len - 0.3), 0)
      const motif = [0, 1, 2, 1, 3, 2, 1, 2]
      for (let s = 0; s < 8 && t + (s * beat) / 2 < duration - 0.04; s++) {
        const ts = t + (s * beat) / 2
        const nf = noteToHz(ch[motif[s]! % ch.length]!)
        const acc = s % 2 === 0 ? 1 : 0.72
        addTone(ts, beat * 0.42, nf, nf, "sine", 0.095 * acc, 0.003, 0, s % 2 ? 0.22 : -0.22)
        addTone(ts, 0.055, nf * 3, nf * 3, "triangle", 0.022 * acc, 0.002, 0, s % 2 ? 0.22 : -0.22, 3200)
        if (s % 2 === 1) addNoise(ts, 0.02, 0.036, "bandpass", 3400, 0, 0.001)
      }
      kick(t, 0.16, 95, 48)
      kick(t + beat * 2, 0.11, 90, 48)
    }

    if (opts.preset === "cinematic") {
      const swell = 0.72 + 0.45 * prog
      ch.forEach((n, k) => {
        const f = noteToHz(n)
        addTone(t, len + 0.4, f, f, "sawtooth", 0.038 * swell, 0.45, Math.max(0, len - 0.5), (k - 1.5) * 0.35, 900 + prog * 900)
        addTone(t, len + 0.4, f * 1.005, f * 1.005, "triangle", 0.042 * swell, 0.5, Math.max(0, len - 0.5), -(k - 1.5) * 0.3, 1400)
      })
      kick(t, 0.32 * swell, 110, 36)
      addNoise(t, 0.28, 0.15 * swell, "lowpass", 420, 0, 0.005)
      for (let s = 0; s < 8 && t + (s * beat) / 2 < duration - 0.05; s++) {
        const ts = t + (s * beat) / 2
        addTone(ts, beat * 0.44, rootHz / 2, rootHz / 2, "sawtooth", 0.068 * swell * (s % 2 ? 0.8 : 1.05), 0.015, 0, 0, 520 + prog * 350)
      }
    }

    if (opts.preset === "upbeat") {
      for (let b = 0; b < 4 && t + b * beat < duration - 0.04; b++) {
        const tb = t + b * beat
        kick(tb, 0.29, 140, 48)
        if (b === 1 || b === 3) snare(tb, 0.16, true)
        hat(tb + beat * 0.5, 0.07, b === 3)
      }
      for (let s = 0; s < 8 && t + (s * beat) / 2 < duration - 0.04; s++) {
        const ts = t + (s * beat) / 2
        const oct = s % 2 === 1 ? 1 : 0.5
        addTone(ts, beat * 0.36, rootHz * oct, rootHz * oct, "triangle", s % 2 ? 0.12 : 0.15, 0.005, 0, 0, 1100)
      }
      for (const step of [0.5, 1.5, 2.5, 3.25]) {
        const tp = t + beat * step
        if (tp >= duration - 0.04) continue
        ch.forEach((n, k) => {
          const f = noteToHz(n)
          addTone(tp, beat * 0.34, f, f, "triangle", 0.055, 0.006, 0, (k - 1.5) * 0.28, 2600)
        })
      }
    }
  }

  // Lightweight stereo room ambience (two cross-coupled feedback delays)
  const dL = Math.floor(0.037 * sr)
  const dR = Math.floor(0.043 * sr)
  const wet = opts.preset === "noir" || opts.preset === "cinematic" ? 0.28 : 0.16
  for (let i = Math.max(dL, dR); i < totalSamples; i++) {
    const revL = right[i - dL]! * 0.42
    const revR = left[i - dR]! * 0.42
    left[i] = left[i]! + revL * wet
    right[i] = right[i]! + revR * wet
  }

  // Soft-knee saturation + peak tracking
  let peak = 0
  for (let i = 0; i < totalSamples; i++) {
    const l = Math.tanh(left[i]! * 1.15)
    const r = Math.tanh(right[i]! * 1.15)
    left[i] = l
    right[i] = r
    const m = Math.max(Math.abs(l), Math.abs(r))
    if (m > peak) peak = m
  }

  return { left, right, sampleRate: sr, peak }
}

export function writeStereoWav(outPath: string, left: Float32Array, right: Float32Array, sampleRate: number) {
  const frames = Math.min(left.length, right.length)
  const pcm = new Int16Array(frames * 2)
  let peak = 0
  for (let i = 0; i < frames; i++) {
    const m = Math.max(Math.abs(left[i]!), Math.abs(right[i]!))
    if (m > peak) peak = m
  }
  const scale = peak > 0.96 ? 0.96 / peak : 1
  for (let i = 0; i < frames; i++) {
    pcm[2 * i] = Math.round(Math.max(-1, Math.min(1, left[i]! * scale)) * 32767)
    pcm[2 * i + 1] = Math.round(Math.max(-1, Math.min(1, right[i]! * scale)) * 32767)
  }
  const data = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)
  const header = Buffer.alloc(44)
  header.write("RIFF", 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write("WAVEfmt ", 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(2, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 4, 28)
  header.writeUInt16LE(4, 32)
  header.writeUInt16LE(16, 34)
  header.write("data", 36)
  header.writeUInt32LE(data.length, 40)
  writeFileSync(outPath, Buffer.concat([header, data]))
}
