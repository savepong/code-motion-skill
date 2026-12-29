import { join } from "node:path"
import type { RemotionStudioStatus } from "./types"

const DEFAULT_PORT = Number(process.env.REMOTION_STUDIO_PORT || 3003)
const MAX_LOG_LINES = 120

let activeProc: ReturnType<typeof Bun.spawn> | null = null
let activeState: RemotionStudioStatus = {
  status: "stopped",
  port: DEFAULT_PORT,
  url: `http://127.0.0.1:${DEFAULT_PORT}`,
  logs: [],
}

function pushStudioLog(line: string) {
  const clean = line.trimEnd()
  if (!clean) return
  activeState.logs.push(clean)
  if (activeState.logs.length > MAX_LOG_LINES) {
    activeState.logs.shift()
  }
}

async function probeRemotionPort(port: number): Promise<boolean> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 500)
  try {
    const res = await fetch(`http://127.0.0.1:${port}/`, {
      method: "GET",
      signal: controller.signal,
    })
    return res.status > 0
  } catch {
    return false
  } finally {
    clearTimeout(timeout)
  }
}

export function buildRemotionStudioUrl(port: number, compositionId?: string): string {
  const base = `http://127.0.0.1:${port}`
  if (!compositionId) return base
  return `${base}/${encodeURIComponent(compositionId)}`
}

export function getRemotionStudioStatusSync(): RemotionStudioStatus {
  return {
    ...activeState,
    logs: [...activeState.logs],
  }
}

export async function getRemotionStudioStatus(): Promise<RemotionStudioStatus> {
  const reachable = await probeRemotionPort(activeState.port)
  if (activeProc) {
    if (reachable && activeState.status === "starting") {
      activeState.status = "running"
    }
  } else if (reachable) {
    activeState = {
      status: "running",
      port: activeState.port,
      url: `http://127.0.0.1:${activeState.port}`,
      external: true,
      logs: activeState.logs,
    }
  } else if (activeState.external && activeState.status === "running") {
    activeState = {
      status: "stopped",
      port: activeState.port,
      url: `http://127.0.0.1:${activeState.port}`,
      logs: activeState.logs,
    }
  }
  return getRemotionStudioStatusSync()
}

export async function startRemotionStudio(
  repoRoot: string,
  opts?: { port?: number }
): Promise<RemotionStudioStatus> {
  const requestedPort =
    opts?.port && Number.isFinite(opts.port) && opts.port >= 1024 && opts.port <= 65535
      ? Math.round(opts.port)
      : activeState.port || DEFAULT_PORT

  if (activeProc && (activeState.status === "starting" || activeState.status === "running")) {
    return await getRemotionStudioStatus()
  }

  // Detect an already-running external Remotion Studio on the target port
  if (await probeRemotionPort(requestedPort)) {
    activeState = {
      status: "running",
      port: requestedPort,
      url: `http://127.0.0.1:${requestedPort}`,
      external: true,
      startedAt: new Date().toISOString(),
      logs: [`Detected running Remotion Studio on http://127.0.0.1:${requestedPort}`],
    }
    return getRemotionStudioStatusSync()
  }

  const tutorialDir = join(repoRoot, "examples", "tutorial")
  const args = [
    "bunx",
    "remotion",
    "studio",
    "src/index.ts",
    "--port",
    String(requestedPort),
    "--no-open",
  ]

  activeState = {
    status: "starting",
    port: requestedPort,
    url: `http://127.0.0.1:${requestedPort}`,
    startedAt: new Date().toISOString(),
    external: false,
    logs: [`$ ${args.join(" ")}`],
  }

  try {
    const proc = Bun.spawn(args, {
      cwd: tutorialDir,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...process.env,
        BROWSER: "none",
      },
    })
    activeProc = proc
    activeState.pid = proc.pid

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
        for (const line of parts) {
          pushStudioLog(line)
          if (
            activeState.status === "starting" &&
            (/Server ready/i.test(line) || /localhost:\d+/i.test(line) || /127\.0\.0\.1:\d+/i.test(line))
          ) {
            activeState.status = "running"
          }
        }
      }
      carry += decoder.decode().replace(/\r/g, "\n")
      for (const line of carry.split("\n")) pushStudioLog(line)
    }

    void Promise.all([pump(proc.stdout), pump(proc.stderr), proc.exited])
      .then(([, , code]) => {
        if (activeProc === proc) {
          activeProc = null
          const wasStopped = activeState.status === "stopped"
          if (!wasStopped) {
            activeState.status = code === 0 ? "stopped" : "error"
            if (code !== 0) {
              activeState.error = `Remotion Studio exited with code ${code}`
            }
            pushStudioLog(`[Remotion Studio exited with code ${code}]`)
          }
          activeState.pid = undefined
        }
      })
      .catch((err) => {
        if (activeProc === proc) {
          activeProc = null
          activeState.status = "error"
          activeState.error = err instanceof Error ? err.message : String(err)
          activeState.pid = undefined
          pushStudioLog(`[ERR] Remotion Studio stream error: ${activeState.error}`)
        }
      })

    // Brief wait to see if the server comes up quickly
    for (let i = 0; i < 6; i++) {
      if (activeState.status === "running" || activeState.status === "error") break
      if (await probeRemotionPort(requestedPort)) {
        activeState.status = "running"
        break
      }
      await Bun.sleep(250)
    }
  } catch (err) {
    activeProc = null
    activeState.status = "error"
    activeState.error = err instanceof Error ? err.message : String(err)
    pushStudioLog(`[ERR] Failed to spawn Remotion Studio: ${activeState.error}`)
  }

  return getRemotionStudioStatusSync()
}

export function stopRemotionStudio(): RemotionStudioStatus {
  const proc = activeProc
  activeProc = null
  activeState = {
    ...activeState,
    status: "stopped",
    pid: undefined,
    external: false,
    error: undefined,
  }
  if (proc) {
    try {
      proc.kill("SIGTERM")
    } catch {
      // Ignore already exited process
    }
    pushStudioLog("[Remotion Studio stopped]")
  }
  return getRemotionStudioStatusSync()
}
