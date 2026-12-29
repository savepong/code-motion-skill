// Post-render audio polish for YouTube / TikTok / Instagram Reels:
//   - Broadcast loudness normalization (-14 LUFS, -1.5 dBTP, LRA 11) via ffmpeg loudnorm
//   - Optional seamless loop micro-fades (--loop) to prevent click/pop on infinite short-form loops
//   - Copies H.264 video stream without re-encoding (-c:v copy) + adds -movflags +faststart
import { execFileSync, spawnSync } from "node:child_process"
import { renameSync, unlinkSync } from "node:fs"

export interface AudioPolishOptions {
  /** Target integrated loudness in LUFS (default -14 for YouTube / TikTok / Reels) */
  targetLufs?: number
  /** True peak ceiling in dBTP (default -1.5) */
  truePeak?: number
  /** Loudness range target in LU (default 11) */
  lra?: number
  /** Add seamless short in/out fades for looping shorts/reels */
  loop?: boolean
  /** Video duration in seconds (required when loop=true) */
  durationSec?: number
}

export function buildAudioPolishFilter(opts: AudioPolishOptions = {}): string {
  const i = opts.targetLufs ?? -14
  const tp = opts.truePeak ?? -1.5
  const lra = opts.lra ?? 11
  const filters: string[] = [`loudnorm=I=${i}:TP=${tp}:LRA=${lra}`]

  if (opts.loop && typeof opts.durationSec === "number" && opts.durationSec > 0.5) {
    const fadeIn = 0.08
    const fadeOut = 0.16
    const outStart = Math.max(fadeIn, Number((opts.durationSec - fadeOut).toFixed(3)))
    filters.push(`afade=t=in:st=0:d=${fadeIn}`, `afade=t=out:st=${outStart}:d=${fadeOut}`)
  }

  return filters.join(",")
}

export function hasAudioStream(mediaPath: string): boolean {
  const res = spawnSync("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "a",
    "-show_entries",
    "stream=codec_type",
    "-of",
    "csv=p=0",
    mediaPath,
  ])
  if (res.status !== 0) return false
  return res.stdout.toString().trim().length > 0
}

export function probeDurationSec(mediaPath: string): number | undefined {
  const res = spawnSync("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "csv=p=0",
    mediaPath,
  ])
  if (res.status !== 0) return undefined
  const n = Number(res.stdout.toString().trim())
  return Number.isFinite(n) && n > 0 ? n : undefined
}

export function polishRenderedMp4(mp4Path: string, opts: AudioPolishOptions = {}): boolean {
  if (!hasAudioStream(mp4Path)) {
    return false
  }
  const durationSec = opts.durationSec ?? probeDurationSec(mp4Path)
  const filter = buildAudioPolishFilter({ ...opts, durationSec })
  const tmpPath = `${mp4Path}.polished.mp4`

  try {
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-v",
        "error",
        "-i",
        mp4Path,
        "-c:v",
        "copy",
        "-af",
        filter,
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        tmpPath,
      ],
      { stdio: "inherit" }
    )
    renameSync(tmpPath, mp4Path)
    return true
  } catch (err) {
    try {
      unlinkSync(tmpPath)
    } catch {}
    throw err
  }
}
