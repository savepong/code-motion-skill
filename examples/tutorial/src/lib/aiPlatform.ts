// Pure, deterministic AI platform detection, hashtag helpers, and Canvas 2D vector logos.
// Safe to import in both browser (Remotion VideoCanvas / ThumbnailCanvas) and Node/Bun CLI scripts.

export type KnownAiPlatformId =
  | "gemini"
  | "claude"
  | "codex"
  | "openai"
  | "cursor"
  | "windsurf"
  | "copilot"
  | "antigravity"

export type AiPlatformSource = "override" | "env" | "runtime" | "path" | "provider"

export interface AiPlatformInfo {
  id: string
  name: string
  hashtag: string
  tag: string
  accent: string
  secondaryAccent: string
  source?: AiPlatformSource
}

export type AiPlatformOverride = false | "auto" | "none" | string | Partial<AiPlatformInfo>

export const AI_PLATFORMS: Record<KnownAiPlatformId, AiPlatformInfo> = {
  gemini: {
    id: "gemini",
    name: "Gemini",
    hashtag: "#buildwithgemini",
    tag: "buildwithgemini",
    accent: "#4285F4",
    secondaryAccent: "#9B72CB",
  },
  claude: {
    id: "claude",
    name: "Claude",
    hashtag: "#buildwithclaude",
    tag: "buildwithclaude",
    accent: "#D97757",
    secondaryAccent: "#F4A261",
  },
  codex: {
    id: "codex",
    name: "Codex",
    hashtag: "#buildwithcodex",
    tag: "buildwithcodex",
    accent: "#10A37F",
    secondaryAccent: "#34D399",
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    hashtag: "#buildwithopenai",
    tag: "buildwithopenai",
    accent: "#10A37F",
    secondaryAccent: "#6EE7B7",
  },
  cursor: {
    id: "cursor",
    name: "Cursor",
    hashtag: "#buildwithcursor",
    tag: "buildwithcursor",
    accent: "#E2E8F0",
    secondaryAccent: "#60A5FA",
  },
  windsurf: {
    id: "windsurf",
    name: "Windsurf",
    hashtag: "#buildwithwindsurf",
    tag: "buildwithwindsurf",
    accent: "#09B6A2",
    secondaryAccent: "#38BDF8",
  },
  copilot: {
    id: "copilot",
    name: "Copilot",
    hashtag: "#buildwithcopilot",
    tag: "buildwithcopilot",
    accent: "#7C3AED",
    secondaryAccent: "#38BDF8",
  },
  antigravity: {
    id: "antigravity",
    name: "Antigravity",
    hashtag: "#buildwithantigravity",
    tag: "buildwithantigravity",
    accent: "#4285F4",
    secondaryAccent: "#A855F7",
  },
}

const DISABLED_VALUES = new Set(["none", "false", "off", "0", "disabled"])

const PLATFORM_ALIASES: Record<string, KnownAiPlatformId> = {
  gemini: "gemini",
  "gemini-cli": "gemini",
  "google-gemini": "gemini",
  google: "gemini",
  idx: "gemini",
  "firebase-studio": "gemini",
  claude: "claude",
  "claude-code": "claude",
  claudecode: "claude",
  anthropic: "claude",
  codex: "codex",
  "openai-codex": "codex",
  openai: "openai",
  chatgpt: "openai",
  gpt: "openai",
  cursor: "cursor",
  "cursor-ide": "cursor",
  "cursor-ai": "cursor",
  windsurf: "windsurf",
  codeium: "windsurf",
  copilot: "copilot",
  "github-copilot": "copilot",
  "gh-copilot": "copilot",
  antigravity: "antigravity",
  agy: "antigravity",
}

const BUILD_WITH_HASHTAG_RE = /#buil[dt]with[a-z0-9_]+/i

function isDisabledString(raw: string): boolean {
  return DISABLED_VALUES.has(raw.trim().toLowerCase())
}

function titleCase(slug: string): string {
  if (!slug) return "AI"
  return slug
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")
}

export function normalizeAiPlatform(
  raw: string | Partial<AiPlatformInfo> | false | null | undefined,
  source?: AiPlatformSource
): AiPlatformInfo | null {
  if (raw === false || raw === null || raw === undefined) return null

  if (typeof raw === "object") {
    const baseFromId = typeof raw.id === "string" ? normalizeAiPlatform(raw.id, source) : null
    const rawSlugSource = raw.id || raw.name || raw.hashtag || raw.tag || ""
    const cleanedSlug = String(rawSlugSource)
      .trim()
      .toLowerCase()
      .replace(/^#/, "")
      .replace(/^buil[dt]with/, "")
      .replace(/[^a-z0-9]+/g, "")
    const id = baseFromId?.id || cleanedSlug || "ai"
    const name = raw.name?.trim() || baseFromId?.name || titleCase(id)
    const rawHashtag = raw.hashtag?.trim()
    const tag = (raw.tag?.trim() || (rawHashtag ? rawHashtag.replace(/^#/, "") : baseFromId?.tag || `buildwith${id}`))
      .replace(/[^a-zA-Z0-9_]/g, "")
      .toLowerCase()
    const hashtag = rawHashtag ? (rawHashtag.startsWith("#") ? rawHashtag : `#${rawHashtag}`) : `#${tag}`
    return {
      id,
      name,
      hashtag,
      tag,
      accent: raw.accent?.trim() || baseFromId?.accent || "#6366F1",
      secondaryAccent: raw.secondaryAccent?.trim() || baseFromId?.secondaryAccent || "#38BDF8",
      ...(source ? { source } : {}),
    }
  }

  const trimmed = raw.trim()
  if (!trimmed) return null
  const lower = trimmed.toLowerCase()
  if (lower === "auto" || isDisabledString(lower)) return null

  const stripped = lower.replace(/^#/, "").replace(/^buil[dt]with[-_]?/, "")
  const aliasKey = stripped.replace(/[\s_]+/g, "-")
  const knownId = PLATFORM_ALIASES[aliasKey] ?? PLATFORM_ALIASES[stripped.replace(/[^a-z0-9]/g, "")]
  if (knownId) {
    return { ...AI_PLATFORMS[knownId], ...(source ? { source } : {}) }
  }

  const slug = stripped.replace(/[^a-z0-9]+/g, "")
  if (!slug) return null
  return {
    id: slug,
    name: titleCase(stripped.replace(/[^a-z0-9-_ ]+/g, "")),
    hashtag: `#buildwith${slug}`,
    tag: `buildwith${slug}`,
    accent: "#6366F1",
    secondaryAccent: "#38BDF8",
    ...(source ? { source } : {}),
  }
}

function hasAnyEnv(env: Record<string, string | undefined>, keys: string[]): boolean {
  return keys.some((k) => {
    const val = env[k]
    return typeof val === "string" && val.trim().length > 0
  })
}

function readRuntimeEnv(): Record<string, string | undefined> {
  if (typeof process === "undefined" || !process.env) return {}
  return process.env as Record<string, string | undefined>
}

function detectFromRuntimeEnv(env: Record<string, string | undefined>): KnownAiPlatformId | null {
  const term = `${env.TERM_PROGRAM ?? ""} ${env.LC_TERMINAL ?? ""}`.toLowerCase()
  const vscodeHints = `${env.VSCODE_IPC_HOOK_CLI ?? ""} ${env.VSCODE_GIT_ASKPASS_NODE ?? ""} ${env.VSCODE_CWD ?? ""}`.toLowerCase()

  // 1. Claude Code / Anthropic agent runtime
  if (
    hasAnyEnv(env, [
      "CLAUDECODE",
      "CLAUDE_CODE",
      "CLAUDE_CODE_ENTRYPOINT",
      "CLAUDE_CODE_SSE_PORT",
      "CLAUDE_CONFIG_DIR",
      "ANTHROPIC_CLAUDE_CODE",
    ]) ||
    /claude/.test(term)
  ) {
    return "claude"
  }

  // 2. Gemini CLI / Google Antigravity / Firebase Studio (IDX)
  if (
    hasAnyEnv(env, [
      "GEMINI_CLI",
      "GEMINI_CLI_VERSION",
      "GEMINI_SYSTEM_MD",
      "GOOGLE_GEMINI_CLI",
      "ANTIGRAVITY_AGENT",
      "ANTIGRAVITY_GEMINI_DIR",
      "ANTIGRAVITY_CONVERSATION_ID",
      "AGY_ENABLE_HUB",
      "AGY_SESSION",
      "IDX_CHANNEL",
    ]) ||
    /gemini|antigravity/.test(term)
  ) {
    return "gemini"
  }

  // 3. OpenAI Codex CLI / Codex Sandbox
  if (
    hasAnyEnv(env, [
      "CODEX_CI",
      "CODEX_SANDBOX",
      "CODEX_THREAD_ID",
      "CODEX_MANAGED_BY_NPM",
      "CODEX_HOME",
      "OPENAI_CODEX",
    ])
  ) {
    return "codex"
  }

  // 4. Cursor IDE / Cursor Agent
  if (
    hasAnyEnv(env, [
      "CURSOR_AGENT",
      "CURSOR_TRACE_ID",
      "CURSOR_CLI",
      "CURSOR_SESSION_ID",
      "CURSOR_INJECTION",
    ]) ||
    /cursor/.test(term) ||
    /[/\\]cursor(?:\.app|[/\\]|$)/i.test(vscodeHints)
  ) {
    return "cursor"
  }

  // 5. Windsurf / Codeium
  if (
    hasAnyEnv(env, ["WINDSURF_AGENT", "WINDSURF_SESSION", "CODEIUM_EDITOR_APP_ROOT"]) ||
    /windsurf/.test(term) ||
    /[/\\]windsurf(?:\.app|[/\\]|$)/i.test(vscodeHints)
  ) {
    return "windsurf"
  }

  // 6. GitHub Copilot CLI / Agent
  if (hasAnyEnv(env, ["GITHUB_COPILOT", "COPILOT_AGENT", "COPILOT_CLI", "GH_COPILOT"])) {
    return "copilot"
  }

  return null
}

function detectFromPathHints(paths: (string | undefined)[]): KnownAiPlatformId | null {
  for (const raw of paths) {
    if (!raw) continue
    const norm = raw.replace(/\\/g, "/").toLowerCase()
    if (/(?:^|\/)\.claude(?:\/|$)/.test(norm)) return "claude"
    if (/(?:^|\/)\.gemini(?:\/|$)/.test(norm)) return "gemini"
    if (/(?:^|\/)\.codex(?:\/|$)/.test(norm)) return "codex"
    if (/(?:^|\/)\.cursor(?:\/|$)/.test(norm)) return "cursor"
    if (/(?:^|\/)\.windsurf(?:\/|$)/.test(norm)) return "windsurf"
    if (/(?:^|\/)\.copilot(?:\/|$)/.test(norm)) return "copilot"
  }
  return null
}

function detectFromProvider(provider: string | undefined): KnownAiPlatformId | null {
  if (!provider) return null
  const norm = provider.trim().toLowerCase()
  if (norm === "gemini") return "gemini"
  if (norm === "anthropic" || norm === "claude") return "claude"
  if (norm === "openai") return "openai"
  if (norm === "codex") return "codex"
  return null
}

export interface DetectAiPlatformOptions {
  override?: AiPlatformOverride
  env?: Record<string, string | undefined>
  cwd?: string
  hintPath?: string
  provider?: string
}

/**
 * Detects which AI platform the user is building with.
 * Priority:
 *   1. Explicit `override` (string / object / `false` / `"none"` to opt out)
 *   2. Explicit env vars (`REMOTION_AI_PLATFORM`, `CODE_MOTION_AI_PLATFORM`, `AI_PLATFORM`)
 *   3. Active AI agent / IDE runtime environment variables (Claude Code, Gemini / Antigravity, Codex, Cursor, Windsurf, Copilot)
 *   4. Skill installation / workspace path hints (`.claude/`, `.gemini/`, `.codex/`, `.cursor/`, `.windsurf/`, `.copilot/`)
 *   5. Optional LLM generator provider hint (`gemini` | `anthropic` | `openai`)
 * Returns `null` when undetected or explicitly disabled.
 */
export function detectAiPlatform(opts: DetectAiPlatformOptions = {}): AiPlatformInfo | null {
  const override = opts.override
  if (override === false) return null
  if (typeof override === "string") {
    const trimmed = override.trim()
    if (trimmed && isDisabledString(trimmed)) return null
    if (trimmed && trimmed.toLowerCase() !== "auto") {
      return normalizeAiPlatform(trimmed, "override")
    }
  } else if (override && typeof override === "object") {
    return normalizeAiPlatform(override, "override")
  }

  const env = opts.env ?? readRuntimeEnv()

  const explicitEnv =
    env.REMOTION_AI_PLATFORM?.trim() ||
    env.CODE_MOTION_AI_PLATFORM?.trim() ||
    env.AI_PLATFORM?.trim()
  if (explicitEnv) {
    if (isDisabledString(explicitEnv)) return null
    if (explicitEnv.toLowerCase() !== "auto") {
      return normalizeAiPlatform(explicitEnv, "env")
    }
  }

  const runtimeId = detectFromRuntimeEnv(env)
  if (runtimeId) {
    return { ...AI_PLATFORMS[runtimeId], source: "runtime" }
  }

  const pathId = detectFromPathHints([opts.hintPath, opts.cwd, env.INIT_CWD, env.PWD])
  if (pathId) {
    return { ...AI_PLATFORMS[pathId], source: "path" }
  }

  const providerId = detectFromProvider(opts.provider)
  if (providerId) {
    return { ...AI_PLATFORMS[providerId], source: "provider" }
  }

  return null
}

/**
 * Appends `#buildwith<platform>` to social copy if not already present (idempotent).
 * When the final line already consists of hashtags, appends inline on that hashtag line.
 */
export function ensureBuildWithHashtag(
  text: string,
  platform: AiPlatformInfo | null | undefined,
  opts?: { maxLength?: number }
): string {
  if (!platform?.hashtag) return text
  if (BUILD_WITH_HASHTAG_RE.test(text)) return text

  const hashtag = platform.hashtag
  const trimmed = text.trimEnd()
  if (!trimmed) {
    return opts?.maxLength && hashtag.length > opts.maxLength ? "" : hashtag
  }

  const lines = trimmed.split("\n")
  const lastLine = lines[lines.length - 1] ?? ""
  const lastLineIsTags = /^(?:#[\p{L}\p{N}_]+(?:\s+|$))+$/u.test(lastLine.trim())

  const candidate = lastLineIsTags
    ? `${trimmed} ${hashtag}`
    : `${trimmed}\n\n${hashtag}`

  if (opts?.maxLength && candidate.length > opts.maxLength) {
    // Try single space / newline if compact form fits inside limit
    const compact = `${trimmed} ${hashtag}`
    if (compact.length <= opts.maxLength) return compact
    return text
  }
  return candidate
}

function makeGradient(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: [number, string][]
): CanvasGradient | string {
  if (typeof ctx.createLinearGradient !== "function") {
    return stops[0]?.[1] ?? "#6366F1"
  }
  const grad = ctx.createLinearGradient(x0, y0, x1, y1)
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color)
  }
  return grad
}

/**
 * Draws a crisp, deterministic Canvas 2D vector emblem for the detected AI platform,
 * centered at `(cx, cy)` within a `size × size` square.
 */
export function drawAiPlatformLogo(
  ctx: CanvasRenderingContext2D,
  platformId: string,
  cx: number,
  cy: number,
  size: number
): void {
  const key = platformId.trim().toLowerCase()
  const r = size / 2
  ctx.save()
  ctx.translate(cx, cy)

  if (key === "gemini") {
    // Signature 4-pointed curved Gemini sparkle star
    ctx.fillStyle = makeGradient(ctx, -r, -r, r, r, [
      [0, "#4285F4"],
      [0.55, "#9B72CB"],
      [1, "#D96570"],
    ])
    ctx.beginPath()
    ctx.moveTo(0, -r * 0.96)
    ctx.quadraticCurveTo(r * 0.1, -r * 0.1, r * 0.96, 0)
    ctx.quadraticCurveTo(r * 0.1, r * 0.1, 0, r * 0.96)
    ctx.quadraticCurveTo(-r * 0.1, r * 0.1, -r * 0.96, 0)
    ctx.quadraticCurveTo(-r * 0.1, -r * 0.1, 0, -r * 0.96)
    ctx.closePath()
    ctx.fill()

    // Subtle crisp inner highlight
    ctx.fillStyle = "rgba(255, 255, 255, 0.35)"
    ctx.beginPath()
    ctx.moveTo(0, -r * 0.42)
    ctx.quadraticCurveTo(r * 0.05, -r * 0.05, r * 0.42, 0)
    ctx.quadraticCurveTo(r * 0.05, r * 0.05, 0, r * 0.42)
    ctx.quadraticCurveTo(-r * 0.05, r * 0.05, -r * 0.42, 0)
    ctx.quadraticCurveTo(-r * 0.05, -r * 0.05, 0, -r * 0.42)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    return
  }

  if (key === "claude") {
    // Signature Anthropic terracotta starburst (12 alternating rays)
    const rayCount = 12
    ctx.strokeStyle = "#D97757"
    ctx.lineCap = "round"
    for (let i = 0; i < rayCount; i++) {
      const ang = (i * Math.PI * 2) / rayCount - Math.PI / 2
      const len = i % 2 === 0 ? r * 0.92 : r * 0.72
      const inner = r * 0.2
      ctx.lineWidth = Math.max(1.5, size * (i % 2 === 0 ? 0.115 : 0.09))
      ctx.beginPath()
      ctx.moveTo(Math.cos(ang) * inner, Math.sin(ang) * inner)
      ctx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len)
      ctx.stroke()
    }
    ctx.fillStyle = "#F4A261"
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    return
  }

  if (key === "codex" || key === "openai") {
    // Geometric 6-petal interlocking rosette emblem
    ctx.strokeStyle = makeGradient(ctx, -r, -r, r, r, [
      [0, "#10A37F"],
      [1, "#34D399"],
    ])
    ctx.lineWidth = Math.max(1.5, size * 0.105)
    ctx.lineJoin = "round"
    for (let i = 0; i < 6; i++) {
      ctx.save()
      ctx.rotate((i * Math.PI) / 3)
      ctx.beginPath()
      ctx.arc(0, -r * 0.36, r * 0.4, Math.PI * 0.18, Math.PI * 1.18)
      ctx.stroke()
      ctx.restore()
    }
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
    return
  }

  if (key === "cursor") {
    // Isometric faceted cube with crisp pointer silhouette
    const h = r * 0.94
    const w = r * 0.84
    // Top facet
    ctx.fillStyle = "#F8FAFC"
    ctx.beginPath()
    ctx.moveTo(0, -h)
    ctx.lineTo(w, -h * 0.45)
    ctx.lineTo(0, 0)
    ctx.lineTo(-w, -h * 0.45)
    ctx.closePath()
    ctx.fill()
    // Left facet
    ctx.fillStyle = "#94A3B8"
    ctx.beginPath()
    ctx.moveTo(-w, -h * 0.45)
    ctx.lineTo(0, 0)
    ctx.lineTo(0, h)
    ctx.lineTo(-w, h * 0.45)
    ctx.closePath()
    ctx.fill()
    // Right facet
    ctx.fillStyle = "#CBD5E1"
    ctx.beginPath()
    ctx.moveTo(w, -h * 0.45)
    ctx.lineTo(w, h * 0.45)
    ctx.lineTo(0, h)
    ctx.lineTo(0, 0)
    ctx.closePath()
    ctx.fill()
    // Crisp dark directional pointer notch
    ctx.fillStyle = "#0F172A"
    ctx.beginPath()
    ctx.moveTo(-w * 0.32, -h * 0.28)
    ctx.lineTo(w * 0.42, h * 0.02)
    ctx.lineTo(w * 0.04, h * 0.14)
    ctx.lineTo(-w * 0.08, h * 0.5)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    return
  }

  if (key === "windsurf") {
    // Flowing dual-wave teal/sky ribbon mark
    ctx.strokeStyle = makeGradient(ctx, -r, -r, r, r, [
      [0, "#09B6A2"],
      [1, "#38BDF8"],
    ])
    ctx.lineWidth = Math.max(1.8, size * 0.16)
    ctx.lineCap = "round"
    ctx.lineJoin = "round"
    ctx.beginPath()
    ctx.moveTo(-r * 0.78, -r * 0.36)
    ctx.quadraticCurveTo(-r * 0.32, -r * 0.84, 0, -r * 0.15)
    ctx.quadraticCurveTo(r * 0.32, r * 0.48, r * 0.78, -r * 0.12)
    ctx.stroke()

    ctx.strokeStyle = "#5EEAD4"
    ctx.lineWidth = Math.max(1.6, size * 0.13)
    ctx.beginPath()
    ctx.moveTo(-r * 0.72, r * 0.3)
    ctx.quadraticCurveTo(-r * 0.25, -r * 0.18, r * 0.08, r * 0.42)
    ctx.quadraticCurveTo(r * 0.38, r * 0.85, r * 0.78, r * 0.34)
    ctx.stroke()
    ctx.restore()
    return
  }

  if (key === "copilot") {
    // Rounded visor + twin lens mark
    const grad = makeGradient(ctx, -r, -r, r, r, [
      [0, "#7C3AED"],
      [1, "#38BDF8"],
    ])
    ctx.strokeStyle = grad
    ctx.lineWidth = Math.max(1.6, size * 0.12)
    ctx.beginPath()
    ctx.arc(0, r * 0.05, r * 0.76, Math.PI * 1.05, Math.PI * 1.95)
    ctx.stroke()

    ctx.fillStyle = grad
    const lw = r * 0.52
    // Left lens
    ctx.beginPath()
    ctx.arc(-r * 0.36, r * 0.16, lw * 0.56, 0, Math.PI * 2)
    ctx.fill()
    // Right lens
    ctx.beginPath()
    ctx.arc(r * 0.36, r * 0.16, lw * 0.56, 0, Math.PI * 2)
    ctx.fill()
    // Crisp pupils
    ctx.fillStyle = "#090B14"
    ctx.beginPath()
    ctx.arc(-r * 0.36, r * 0.18, r * 0.12, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(r * 0.36, r * 0.18, r * 0.12, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    return
  }

  if (key === "antigravity") {
    // Stylized orbital chevron "A" with floating zenith sparkle
    ctx.strokeStyle = makeGradient(ctx, -r, r, r, -r, [
      [0, "#4285F4"],
      [0.5, "#A855F7"],
      [1, "#06B6D4"],
    ])
    ctx.lineWidth = Math.max(1.8, size * 0.16)
    ctx.lineCap = "round"
    ctx.lineJoin = "round"
    ctx.beginPath()
    ctx.moveTo(-r * 0.68, r * 0.72)
    ctx.lineTo(0, -r * 0.58)
    ctx.lineTo(r * 0.68, r * 0.72)
    ctx.stroke()

    // Orbital crossbar arc
    ctx.lineWidth = Math.max(1.4, size * 0.1)
    ctx.beginPath()
    ctx.arc(0, r * 0.38, r * 0.48, Math.PI * 1.15, Math.PI * 1.85)
    ctx.stroke()

    // Floating zenith star
    ctx.fillStyle = "#E0F2FE"
    ctx.beginPath()
    ctx.arc(0, -r * 0.84, r * 0.14, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    return
  }

  // Generic AI platform sparkle emblem
  ctx.fillStyle = makeGradient(ctx, -r, -r, r, r, [
    [0, "#6366F1"],
    [1, "#38BDF8"],
  ])
  ctx.beginPath()
  ctx.moveTo(0, -r * 0.9)
  ctx.quadraticCurveTo(r * 0.14, -r * 0.14, r * 0.9, 0)
  ctx.quadraticCurveTo(r * 0.14, r * 0.14, 0, r * 0.9)
  ctx.quadraticCurveTo(-r * 0.14, r * 0.14, -r * 0.9, 0)
  ctx.quadraticCurveTo(-r * 0.14, -r * 0.14, 0, -r * 0.9)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}
