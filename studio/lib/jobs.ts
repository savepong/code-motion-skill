import { join } from "node:path"
import type { EngineActionId, EngineJob, EngineJobProgress, EngineJobProgressStage } from "./types"
import { isSafeProjectId } from "./scanner"

const MAX_JOBS = 25
const MAX_LOG_LINES = 300
const PROGRESS_PREFIX = "[PROGRESS] "
const VALID_PROGRESS_STAGES = new Set<EngineJobProgressStage>([
  "bundle",
  "audio",
  "render",
  "encoding",
  "polish",
  "done",
])

const jobs: EngineJob[] = []

/**
 * Parses structured `[PROGRESS] {...}` lines emitted by `examples/tutorial/scripts/render.ts`.
 */
export function parseJobProgressLine(line: string): EngineJobProgress | null {
  const trimmed = line.trim()
  if (!trimmed.startsWith(PROGRESS_PREFIX)) return null
  try {
    const raw = JSON.parse(trimmed.slice(PROGRESS_PREFIX.length)) as Record<string, unknown>
    const stage = typeof raw.stage === "string" && VALID_PROGRESS_STAGES.has(raw.stage as EngineJobProgressStage)
      ? (raw.stage as EngineJobProgressStage)
      : "render"
    const pctNum = Number(raw.pct)
    if (!Number.isFinite(pctNum)) return null
    const pct = Math.max(0, Math.min(100, Math.round(pctNum)))
    return {
      stage,
      pct,
      stagePct: typeof raw.stagePct === "number" && Number.isFinite(raw.stagePct) ? Math.round(raw.stagePct) : undefined,
      renderedFrames:
        typeof raw.renderedFrames === "number" && Number.isFinite(raw.renderedFrames)
          ? Math.round(raw.renderedFrames)
          : undefined,
      encodedFrames:
        typeof raw.encodedFrames === "number" && Number.isFinite(raw.encodedFrames)
          ? Math.round(raw.encodedFrames)
          : undefined,
      totalFrames:
        typeof raw.totalFrames === "number" && Number.isFinite(raw.totalFrames)
          ? Math.round(raw.totalFrames)
          : undefined,
      label: typeof raw.label === "string" ? raw.label : undefined,
      updatedAt: new Date().toISOString(),
    }
  } catch {
    return null
  }
}

export function listJobs(): EngineJob[] {
  return jobs
}

export function getJob(jobId: string): EngineJob | undefined {
  return jobs.find((j) => j.id === jobId)
}

export interface StartJobOptions {
  repoRoot: string
  projectId: string
  action: EngineActionId
  topic?: string
  style?: string
  lang?: string
  series?: string
  episode?: number
  normalizeAudio?: boolean
  targetLufs?: number
  onFinished?: (job: EngineJob) => void | Promise<void>
}

export function buildCommandArgs(opts: StartJobOptions): { args: string[]; label: string } {
  const id = opts.projectId
  const renderAudioFlags: string[] = []
  if (opts.normalizeAudio === false) {
    renderAudioFlags.push("--no-normalize")
  } else if (typeof opts.targetLufs === "number" && Number.isFinite(opts.targetLufs) && opts.targetLufs !== -14) {
    renderAudioFlags.push("--lufs", String(opts.targetLufs))
  }
  switch (opts.action) {
    case "render-vertical": {
      const args = ["bun", "run", "render", `${id}-vertical`, ...renderAudioFlags]
      return {
        args,
        label: args.join(" "),
      }
    }
    case "render-landscape": {
      const args = ["bun", "run", "render", id, ...renderAudioFlags]
      return {
        args,
        label: args.join(" "),
      }
    }
    case "render-audio":
      return {
        args: ["bun", "run", "render", id, "--audio"],
        label: `bun run render ${id} --audio`,
      }
    case "stills":
      return {
        args: ["bun", "run", "stills", `${id}-vertical`, "0", "5", "12", "20", "28"],
        label: `bun run stills ${id}-vertical 0 5 12 20 28`,
      }
    case "lint-stills":
      return {
        args: ["bun", "run", "lint-stills", `${id}-vertical`],
        label: `bun run lint-stills ${id}-vertical`,
      }
    case "thumbnail":
      return {
        args: ["bun", "run", "thumbnail", id, "--variants"],
        label: `bun run thumbnail ${id} --variants`,
      }
    case "voiceover":
      return {
        args: ["bun", "run", "voiceover-beats", id],
        label: `bun run voiceover-beats ${id}`,
      }
    case "captions":
      return {
        args: ["bun", "run", "captions", id],
        label: `bun run captions ${id}`,
      }
    case "tiktok-kit":
      return {
        args: ["bun", "run", "upload:tt", id, "--export-kit"],
        label: `bun run upload:tt ${id} --export-kit`,
      }
    case "tiktok-inbox":
      return {
        args: ["bun", "run", "upload:tt", id, "--inbox", "--non-interactive"],
        label: `bun run upload:tt ${id} --inbox --non-interactive`,
      }
    case "schedule-dry-run":
      return {
        args: ["bun", "run", "schedule", id, "--platform", "yt,ig,tt,fb", "--dry-run"],
        label: `bun run schedule ${id} --platform yt,ig,tt,fb --dry-run`,
      }
    case "generate": {
      const args = [
        "bun",
        "run",
        "generate",
        "--id",
        id,
        "--topic",
        opts.topic || id,
        "--style",
        opts.style || "tech-glow",
        "--lang",
        opts.lang === "th" ? "th" : "en",
      ]
      if (opts.series) args.push("--series", opts.series)
      if (opts.episode) args.push("--episode", String(opts.episode))
      return {
        args,
        label: args.join(" "),
      }
    }
  }
}

export function startEngineJob(opts: StartJobOptions): EngineJob {
  if (!isSafeProjectId(opts.projectId)) {
    throw new Error(`Invalid project id: ${opts.projectId}`)
  }

  const { args, label } = buildCommandArgs(opts)
  const tutorialDir = join(opts.repoRoot, "examples", "tutorial")
  const job: EngineJob = {
    id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    projectId: opts.projectId,
    action: opts.action,
    command: label,
    status: "running",
    startedAt: new Date().toISOString(),
    logs: [`$ ${label}`],
  }

  jobs.unshift(job)
  if (jobs.length > MAX_JOBS) jobs.length = MAX_JOBS

  const pushLines = (chunk: string) => {
    const lines = chunk.replace(/\r/g, "\n").split("\n").filter(Boolean)
    for (const line of lines) {
      job.logs.push(line)
      if (job.logs.length > MAX_LOG_LINES) {
        job.logs.shift()
      }
    }
  }

  try {
    const proc = Bun.spawn(args, {
      cwd: tutorialDir,
      stdout: "pipe",
      stderr: "pipe",
      env: process.env,
    })

    const pushLine = (line: string) => {
      if (!line) return
      const parsed = parseJobProgressLine(line)
      if (parsed) {
        const prevStage = job.progress?.stage
        job.progress = parsed
        // Keep terminal output readable: log stage transitions or completion instead of every frame tick
        if (parsed.stage !== prevStage && parsed.label) {
          job.logs.push(`[${parsed.pct}%] ${parsed.label}`)
          if (job.logs.length > MAX_LOG_LINES) job.logs.shift()
        }
        return
      }
      job.logs.push(line)
      if (job.logs.length > MAX_LOG_LINES) {
        job.logs.shift()
      }
    }

    const pump = async (stream: ReadableStream<Uint8Array> | null) => {
      if (!stream) return
      const reader = stream.getReader()
      const decoder = new TextDecoder()
      let carry = ""
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        carry += decoder.decode(value, { stream: true }).replace(/\r/g, "\n")
        const parts = carry.split("\n")
        carry = parts.pop() ?? ""
        for (const line of parts) pushLine(line)
      }
      carry += decoder.decode().replace(/\r/g, "\n")
      for (const line of carry.split("\n")) pushLine(line)
    }

    void Promise.all([pump(proc.stdout), pump(proc.stderr), proc.exited])
      .then(([, , code]) => {
        job.exitCode = code
        job.status = code === 0 ? "done" : "failed"
        job.finishedAt = new Date().toISOString()
        if (code === 0 && job.progress) {
          job.progress = {
            ...job.progress,
            stage: "done",
            pct: 100,
            updatedAt: job.finishedAt,
          }
        }
        pushLine(code === 0 ? `[OK] Finished with exit code 0` : `[ERR] Exited with code ${code}`)
        if (opts.onFinished) {
          void Promise.resolve(opts.onFinished(job)).catch((err) => {
            pushLine(`[WARN] Post-job hook failed: ${err instanceof Error ? err.message : String(err)}`)
          })
        }
      })
      .catch((err) => {
        job.status = "failed"
        job.exitCode = -1
        job.finishedAt = new Date().toISOString()
        pushLine(`[ERR] Stream read error: ${err instanceof Error ? err.message : String(err)}`)
      })
  } catch (err) {
    job.status = "failed"
    job.exitCode = -1
    job.finishedAt = new Date().toISOString()
    pushLines(`[ERR] Failed to spawn: ${err instanceof Error ? err.message : String(err)}`)
  }

  return job
}
