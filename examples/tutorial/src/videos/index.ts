// Plain browser scripts that publish window globals. Order matters: lib first.
import "../lib/harness.js"
import "../lib/sound.js"
import "../lib/sfx.js"
import "../lib/layout.js"
import "../lib/beats.js"
import "../lib/adKit.js"
import "../lib/world-atlas.js"
import "../lib/map.js"
import "../style/manga.js"
import "../style/blueprint.js"
import "../style/voxel.js"
import "../style/music-video.js"
import "../style/product-launch.js"
import "../style/lithograph.js"
import "../style/wireframe.js"
import "../style/low-poly.js"
import "../style/flat-science.js"
import "../style/tech-glow.js"
import "../style/chalkboard-math.js"
import "../style/risograph.js"
import "../style/retro-crt.js"
import "../style/synthwave.js"
import "../style/film-noir.js"
import "../style/whiteboard.js"
import "../style/watercolor.js"
import "../style/clay-iso.js"
import "../style/editorial-map.js"
import "../style/swiss-bauhaus.js"
import "../style/news-journal.js"
import "../style/brutalist.js"
import "../style/circuit-pcb.js"
import "../style/xray-scan.js"
import "../style/pixel-rpg.js"
import "../style/ukiyoe.js"
import "../style/art-deco.js"
import "../style/origami.js"
import "../style/visual-parable.js"
import "../style/data-chart.js"
import "../style/timeline.js"
import "../style/registry.js"
import "./tutorial/timing.js"
import "./tutorial/visuals.js"
import "./tutorial/score.js"
import "./tutorial/vertical.js"
import "./tutorial/square.js"
import "./launch/timing.js"
import "./launch/logos.js"
import "./launch/visuals.js"
import "./launch/score.js"
import "./launch/vertical.js"
import "./launch/square.js"
import "./suez-story/timing.js"
import "./suez-story/visuals.js"
import "./suez-story/score.js"
import "./suez-story/vertical.js"
import "./suez-story/square.js"
import "./asia-gdp-map/timing.js"
import "./asia-gdp-map/visuals.js"
import "./asia-gdp-map/score.js"
import "./megacity-race/timing.js"
import "./megacity-race/visuals.js"
import "./megacity-race/score.js"
import "./megacity-race/vertical.js"
import "./orbit-firsts/timing.js"
import "./orbit-firsts/visuals.js"
import "./orbit-firsts/score.js"
import "./orbit-firsts/vertical.js"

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

import type { CaptionThemeName } from "../KineticCaptions"
import type { SafeZoneMode, VideoBrandOverride } from "../lib/brandOverlay"
import type { VideoClip } from "../lib/clips"
import type { EngagementPrompt, PresenterConfig, ProgressBarConfig, SeriesConfig } from "../lib/creatorOverlay"

export type { CaptionThemeName, EngagementPrompt, PresenterConfig, ProgressBarConfig, SeriesConfig, VideoClip }

// Per-render knobs (hook, language, ...) passed as inputProps.variant; {} for the default cut.
export type Variant = Record<string, unknown>
type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number, variant?: Variant) => void
type Score = (k: unknown, variant?: Variant) => void
type OfflineResult = { inter: Float32Array; peak: number; sr: number }

declare global {
  interface Window {
    VIDEOS: Record<
      string,
      {
        draw: Draw
        duration: number
        score?: Score
        width?: number
        height?: number
        fps?: number
        voice?: string
        music?: string
        /** Optional BGM volume when narrator is silent (default 0.45) */
        musicVolume?: number
        /** Optional ducked BGM volume while narrator speaks (default 0.14) */
        duckVolume?: number
        images?: string[]
        /** Optional per-video brand logo relative to public/ (overrides global LOGO for brand CTA & window.VIDEO_LOGO) */
        logo?: string
        /** Safe-zone preset: "organic" (default) or "ad" (reserves taller bottom zone for TikTok/Meta Shop Now bars) */
        safeMode?: SafeZoneMode
        clips?: VideoClip[]
        lang?: "en" | "th"
        brand?: false | VideoBrandOverride
        // false hides the word-timed caption overlay even when public/<id>-captions.json exists.
        captions?: boolean
        // Caption line as a fraction of the height from the bottom; defaults to LAYOUT.viewport(...).captionBottom.
        captionBottom?: number
        /** Style-matched caption theme preset (defaults to auto-inferred from video id) */
        captionTheme?: CaptionThemeName
        /** Extra keywords highlighted in accent color inside KineticCaptions */
        highlightWords?: string[]
        /** Foreground creator PiP talking-head clip or audio-reactive circular avatar */
        presenter?: PresenterConfig
        /** Episodic series corner badge (EP.01/05) & final-seconds cliffhanger card */
        series?: SeriesConfig
        /** Timed engagement prompts (Comment / Poll / Save / Like) */
        engagementPrompts?: EngagementPrompt[]
        /** Retention progress bar across top or bottom edge */
        progressBar?: boolean | ProgressBarConfig
      }
    >
    SFX: (k: object) => object
    LAYOUT: {
      ZONES: {
        vertical: { top: number; bottom: number; left: number; right: number; caption: number }
        square: { top: number; bottom: number; left: number; right: number; caption: number }
        wide: { top: number; bottom: number; left: number; right: number; caption: number }
      }
      AD_ZONES: {
        vertical: { top: number; bottom: number; left: number; right: number; caption: number }
        square: { top: number; bottom: number; left: number; right: number; caption: number }
        wide: { top: number; bottom: number; left: number; right: number; caption: number }
      }
      viewport: (
        W: number,
        H: number,
        opts?: { mode?: SafeZoneMode } | SafeZoneMode
      ) => {
        W: number
        H: number
        vertical: boolean
        square: boolean
        wide: boolean
        aspect: "9:16" | "1:1" | "16:9"
        mode: SafeZoneMode
        scale: number
        safe: { left: number; top: number; right: number; bottom: number; w: number; h: number; cx: number; cy: number }
        captionBottom: number
      }
      wrap: (ctx: CanvasRenderingContext2D, text: string, maxW: number) => string[]
      textBlock: (
        ctx: CanvasRenderingContext2D,
        text: string,
        x: number,
        y: number,
        o?: Record<string, unknown>
      ) => { size: number; lines: string[]; bottom: number }
      strings: <T>(table: Record<string, T>, lang?: string) => T
    }
    ADKIT: {
      packshot: (ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, cx: number, cy: number, w: number, h: number, t?: number, o?: Record<string, unknown>) => void
      priceSlash: (ctx: CanvasRenderingContext2D, cx: number, cy: number, t?: number, o?: Record<string, unknown>) => void
      promoBadge: (ctx: CanvasRenderingContext2D, cx: number, cy: number, label: string, t?: number, o?: Record<string, unknown>) => void
      promoCode: (ctx: CanvasRenderingContext2D, cx: number, cy: number, code: string, t?: number, o?: Record<string, unknown>) => void
      reviewCard: (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, t?: number, o?: Record<string, unknown>) => void
      beforeAfter: (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, t?: number, o?: Record<string, unknown>) => void
      countdownBar: (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, progress: number, o?: Record<string, unknown>) => void
      endCard: (ctx: CanvasRenderingContext2D, W: number, H: number, t?: number, o?: Record<string, unknown>) => void
      fontFor: (text: string, weight: number, size: number, role?: string) => string
    }
    SOUND: {
      renderOffline: (score: unknown, duration: number, sampleRate: number, opts: object) => Promise<OfflineResult>
      musicPresets?: string[]
    }
    LOGO: HTMLImageElement | null
    VIDEO_LOGO: HTMLImageElement | null
    TIMING: Record<string, unknown>
    LOADED_IMAGES: Record<string, HTMLImageElement>
  }
}

export const VIDEOS = window.VIDEOS
