// bun scripts/inkbox.ts <margin px> <png>... [--ignore x,y,w,h]... [--threshold <0-765>]
// Checks that non-background ink stays inside the safe margin on every still.
import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"

export interface IgnoreRect {
  x: number
  y: number
  w: number
  h: number
}

export interface InkBounds {
  x0: number
  y0: number
  x1: number
  y1: number
  width: number
  height: number
  ok: boolean
}

export function computeInkBounds(
  rgb: Uint8Array,
  width: number,
  height: number,
  margin: number,
  ignore: IgnoreRect[] = [],
  threshold = 48
): InkBounds {
  const bg0 = rgb[0] ?? 0
  const bg1 = rgb[1] ?? 0
  const bg2 = rgb[2] ?? 0
  let x0 = width
  let y0 = height
  let x1 = -1
  let y1 = -1

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (ignore.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)) continue
      const o = (y * width + x) * 3
      const diff = Math.abs(rgb[o]! - bg0) + Math.abs(rgb[o + 1]! - bg1) + Math.abs(rgb[o + 2]! - bg2)
      if (diff < threshold) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }

  const ok = x1 < 0 || (x0 >= margin && y0 >= margin && x1 < width - margin && y1 < height - margin)
  return { x0, y0, x1, y1, width, height, ok }
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const margin = Number(args[0])
  if (!args[0] || Number.isNaN(margin) || margin < 0) {
    console.error("Usage: bun scripts/inkbox.ts <margin px> <png>... [--ignore x,y,w,h]... [--threshold <n>]")
    process.exit(1)
  }

  const ignore: IgnoreRect[] = []
  const files: string[] = []
  let threshold = 48

  for (let i = 1; i < args.length; i++) {
    const arg = args[i]!
    if (arg === "--ignore") {
      const raw = args[++i]
      if (!raw) throw new Error("--ignore requires x,y,w,h")
      const [x, y, w, h] = raw.split(",").map(Number)
      if ([x, y, w, h].some(Number.isNaN)) throw new Error(`Invalid --ignore rect: ${raw}`)
      ignore.push({ x: x!, y: y!, w: w!, h: h! })
    } else if (arg === "--threshold") {
      threshold = Number(args[++i])
      if (Number.isNaN(threshold) || threshold < 0) throw new Error("Invalid --threshold")
    } else {
      files.push(arg)
    }
  }

  if (files.length === 0) {
    console.error("No PNG files provided.")
    process.exit(1)
  }

  let bad = 0
  for (const f of files) {
    if (!existsSync(f)) {
      console.error(`FAIL ${f} (file not found)`)
      bad++
      continue
    }
    const [width, height] = execFileSync("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      "v",
      "-show_entries",
      "stream=width,height",
      "-of",
      "csv=p=0",
      f,
    ])
      .toString()
      .trim()
      .split(",")
      .map(Number)

    if (!width || !height) {
      console.error(`FAIL ${f} (could not probe dimensions)`)
      bad++
      continue
    }

    const px = execFileSync("ffmpeg", ["-v", "error", "-i", f, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], {
      maxBuffer: 1 << 28,
    })
    const res = computeInkBounds(px, width, height, margin, ignore, threshold)
    if (!res.ok) bad++
    const box = res.x1 < 0 ? "empty" : `${res.x0},${res.y0} -> ${res.x1},${res.y1}`
    console.log(`${res.ok ? "ok  " : "FAIL"} ${f} ink ${box} (${width}x${height}, margin ${margin}px)`)
  }
  process.exit(bad ? 1 : 0)
}
