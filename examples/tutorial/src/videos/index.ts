// Plain browser scripts that publish window globals. Order matters: lib first.
import "../lib/harness.js"
import "../lib/sound.js"
import "../style/manga.js"
import "../style/blueprint.js"
import "../style/voxel.js"
import "../style/music-video.js"
import "./tutorial/timing.js"
import "./tutorial/visuals.js"
import "./tutorial/score.js"
import "./tutorial/vertical.js"
import "./launch/logos.js"
import "./launch/visuals.js"
import "./launch/score.js"
import "./launch/vertical.js"

// Load optional gitignored local projects (root projects/index.ts) without failing on clean clones.
declare const require:
  | {
      context: (
        directory: string,
        useSubdirectories: boolean,
        regExp: RegExp
      ) => { keys: () => string[]; (id: string): unknown }
    }
  | undefined

try {
  const localProjects = require?.context("../../../../projects", false, /^\.\/index\.(ts|js)$/)
  if (localProjects) {
    for (const key of localProjects.keys()) {
      localProjects(key)
    }
  }
} catch {
  // No local projects/index.ts or bundler without require.context
}

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void
type OfflineResult = { inter: Float32Array; peak: number; sr: number }

declare global {
  interface Window {
    VIDEOS: Record<
      string,
      {
        draw: Draw
        duration: number
        score?: unknown
        width?: number
        height?: number
        fps?: number
        voice?: string
        music?: string
        images?: string[]
      }
    >
    SOUND: {
      renderOffline: (score: unknown, duration: number, sampleRate: number, opts: object) => Promise<OfflineResult>
    }
    LOGO: HTMLImageElement | null
    TIMING: Record<string, unknown>
    LOADED_IMAGES: Record<string, HTMLImageElement>
  }
}

export const VIDEOS = window.VIDEOS
