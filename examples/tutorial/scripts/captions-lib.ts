// Word timings for kinetic captions, shared by voiceover-beats.ts and captions.ts.
// Each narration clip gets a sidecar beat-NN.words.json with clip-relative times. Those come from
// the TTS engine when it reports them (Edge word boundaries, ElevenLabs character alignment),
// otherwise they are estimated from the clip: speech is located with ffmpeg silencedetect and
// split across words by length, with pauses at punctuation matched to the silences in the clip.
import { execFileSync, spawnSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"

export type CaptionWord = { word: string; start: number; end: number }
export type ClipWords = { source: "edge" | "elevenlabs" | "estimate"; words: CaptionWord[] }
// public/<id>-captions.json
export type CaptionTrack = { locale: string; words: CaptionWord[] }

const round = (s: number) => Math.round(s * 1000) / 1000

// Edge voice names start with their locale: "en-GB-RyanNeural" -> "en-GB".
export const localeOf = (voice: string | undefined, fallback = "en-US") =>
  /^[a-z]{2,3}-[A-Z]{2}/.exec(voice ?? "")?.[0] ?? fallback

// Scripts written without spaces between words; captions there don't add spaces either.
export const isUnspaced = (locale: string) => /^(th|lo|km|my|ja|zh)\b/.test(locale)

// Edge metadata stream chunks: {"Metadata":[{"Type":"WordBoundary","Data":{"Offset","Duration","text":{"Text"}}}]}
// Offsets and durations are in 100 ns ticks.
export function parseEdgeMetadata(chunks: string[]): CaptionWord[] {
  const words: CaptionWord[] = []
  for (const chunk of chunks) {
    let parsed: { Metadata?: { Type: string; Data: { Offset: number; Duration: number; text?: { Text?: string } } }[] }
    try {
      parsed = JSON.parse(chunk)
    } catch {
      continue
    }
    for (const m of parsed.Metadata ?? []) {
      const text = m.Data.text?.Text?.trim()
      if (m.Type !== "WordBoundary" || !text) continue
      const start = m.Data.Offset / 1e7
      words.push({ word: text, start: round(start), end: round(start + m.Data.Duration / 1e7) })
    }
  }
  return words
}

// ElevenLabs /with-timestamps alignment: one start/end per character; words are whitespace-separated runs.
export function parseElevenAlignment(a: {
  characters: string[]
  character_start_times_seconds: number[]
  character_end_times_seconds: number[]
}): CaptionWord[] {
  const words: CaptionWord[] = []
  let current: CaptionWord | null = null
  a.characters.forEach((ch, i) => {
    if (/\s/.test(ch)) {
      current = null
      return
    }
    if (!current) words.push((current = { word: "", start: round(a.character_start_times_seconds[i]!), end: 0 }))
    current.word += ch
    current.end = round(a.character_end_times_seconds[i]!)
  })
  return words
}

// Display tokens with trailing punctuation kept: whitespace runs for spaced scripts,
// Intl.Segmenter words for Thai, Japanese and the like.
export function tokenize(text: string, locale: string): string[] {
  if (!isUnspaced(locale)) return text.split(/\s+/).filter(Boolean)
  const tokens: string[] = []
  for (const seg of new Intl.Segmenter(locale, { granularity: "word" }).segment(text)) {
    if (/^\s+$/.test(seg.segment)) continue
    if (!seg.isWordLike && tokens.length) tokens[tokens.length - 1] += seg.segment
    else tokens.push(seg.segment)
  }
  return tokens
}

const probe = (file: string) =>
  Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString().trim())

// Silent stretches in the clip, as [start, end] seconds.
function silences(file: string): [number, number][] {
  // silencedetect reports on stderr.
  const log = spawnSync("ffmpeg", ["-nostats", "-i", file, "-af", "silencedetect=noise=-40dB:d=0.12", "-f", "null", "-"]).stderr.toString()
  const out: [number, number][] = []
  for (const line of log.split("\n")) {
    const s = /silence_start: ([\d.]+)/.exec(line)
    const e = /silence_end: ([\d.]+)/.exec(line)
    if (s) out.push([Number(s[1]), Infinity])
    if (e && out.length) out[out.length - 1]![1] = Number(e[1])
  }
  return out
}

// How long a token takes to say, in rough character units. Digits are read as words, so they count more.
const weight = (token: string) => {
  const letters = token.match(/\p{L}|\p{M}/gu)?.length ?? 0
  const digits = token.match(/\p{N}/gu)?.length ?? 0
  return Math.max(1, letters + digits * 3.5)
}
const endsPhrase = (token: string) => /[,;:.!?…—、。，！？]$/.test(token)

export function estimateWords(text: string, clipFile: string, locale: string): CaptionWord[] {
  const tokens = tokenize(text, locale)
  if (!tokens.length) return []
  const duration = probe(clipFile)
  const quiet = silences(clipFile).map(([s, e]) => [s, Math.min(e, duration)] as [number, number])

  // Speech runs between silences.
  const runs: [number, number][] = []
  let cursor = 0
  for (const [s, e] of quiet) {
    if (s - cursor > 0.05) runs.push([cursor, s])
    cursor = e
  }
  if (duration - cursor > 0.05) runs.push([cursor, duration])
  if (!runs.length) runs.push([0, duration])

  // Phrases end at punctuation. When the clip has exactly one speech run per phrase, each phrase
  // gets its own run; otherwise every token shares the whole speech span by weight.
  const phrases: string[][] = [[]]
  tokens.forEach((tok, i) => {
    phrases[phrases.length - 1]!.push(tok)
    if (endsPhrase(tok) && i < tokens.length - 1) phrases.push([])
  })
  const spans = phrases.length === runs.length ? runs : [[runs[0]![0], runs[runs.length - 1]![1]] as [number, number]]
  const groups = phrases.length === runs.length ? phrases : [tokens]

  const words: CaptionWord[] = []
  groups.forEach((group, g) => {
    const [s, e] = spans[g]!
    const total = group.reduce((sum, tok) => sum + weight(tok), 0)
    let t = s
    for (const tok of group) {
      const len = ((e - s) * weight(tok)) / total
      words.push({ word: tok, start: round(t), end: round(t + len) })
      t += len
    }
  })
  return words
}

export const sidecarPath = (clipFile: string) => clipFile.replace(/\.mp3$/, ".words.json")

export function readSidecar(clipFile: string): ClipWords | null {
  const file = sidecarPath(clipFile)
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as ClipWords) : null
}

export function writeSidecar(clipFile: string, words: ClipWords) {
  writeFileSync(sidecarPath(clipFile), JSON.stringify(words, null, 2))
}

// Places each clip's words at its beat start and drops words after `until` (the next beat, or the end of the video).
export function buildTrack(locale: string, clips: { start: number; until: number; words: CaptionWord[] }[]): CaptionTrack {
  const words: CaptionWord[] = []
  for (const clip of clips) {
    for (const w of clip.words) {
      const start = clip.start + w.start
      if (start >= clip.until) continue
      words.push({ word: w.word, start: round(start), end: round(Math.min(clip.start + w.end, clip.until)) })
    }
  }
  return { locale, words }
}

function formatSrtTime(sec: number, decimal = ","): string {
  const safe = Math.max(0, sec)
  const totalMs = Math.round(safe * 1000)
  const ms = totalMs % 1000
  const totalSec = Math.floor(totalMs / 1000)
  const s = totalSec % 60
  const totalMin = Math.floor(totalSec / 60)
  const m = totalMin % 60
  const h = Math.floor(totalMin / 60)
  return (
    `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` +
    `${decimal}${String(ms).padStart(3, "0")}`
  )
}

export interface SubtitleCue {
  start: number
  end: number
  text: string
}

export function trackToCues(track: CaptionTrack, maxChars = 42, maxWords = 7, breakGap = 0.55): SubtitleCue[] {
  const unspaced = isUnspaced(track.locale)
  const cues: SubtitleCue[] = []
  let group: CaptionWord[] = []

  const flush = () => {
    if (group.length === 0) return
    const text = group.map((g) => g.word).join(unspaced ? "" : " ").trim()
    if (text) {
      cues.push({
        start: group[0]!.start,
        end: Math.max(group[0]!.start + 0.15, group[group.length - 1]!.end),
        text,
      })
    }
    group = []
  }

  for (let i = 0; i < track.words.length; i++) {
    const w = track.words[i]!
    group.push(w)
    const next = track.words[i + 1]
    const len = group.reduce((n, g) => n + g.word.length + (unspaced ? 0 : 1), 0)
    if (
      !next ||
      group.length >= maxWords ||
      len + next.word.length > maxChars ||
      next.start - w.end > breakGap ||
      /[,;:.!?…—、。，！？]$/.test(w.word)
    ) {
      flush()
    }
  }
  flush()
  return cues
}

/** Converts a word-timed CaptionTrack into standard SubRip (.srt) text for YouTube/TikTok/Facebook SEO. */
export function trackToSrt(track: CaptionTrack): string {
  const cues = trackToCues(track)
  return cues
    .map((cue, idx) => `${idx + 1}\n${formatSrtTime(cue.start, ",")} --> ${formatSrtTime(cue.end, ",")}\n${cue.text}\n`)
    .join("\n")
}

/** Converts a word-timed CaptionTrack into WebVTT (.vtt) text. */
export function trackToVtt(track: CaptionTrack): string {
  const cues = trackToCues(track)
  const body = cues
    .map((cue) => `${formatSrtTime(cue.start, ".")} --> ${formatSrtTime(cue.end, ".")}\n${cue.text}\n`)
    .join("\n")
  return `WEBVTT\n\n${body}`
}
