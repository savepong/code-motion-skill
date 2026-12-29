import { copyFileSync, existsSync, mkdirSync, readdirSync, realpathSync, unlinkSync } from "node:fs"
import { join, relative, resolve, sep } from "node:path"

export const ASPECT_SUFFIX_RE = /-(?:vertical|square)$/i
const SAFE_PROJECT_ID_RE = /^[a-z0-9][a-z0-9_-]{0,120}$/i

function isWithinDir(candidate: string, base: string): boolean {
  const rel = relative(base, candidate)
  return rel === "" || (!rel.startsWith("..") && !rel.startsWith(sep) && !rel.includes(":"))
}

/**
 * Strip a trailing aspect suffix (`-vertical` or `-square`) from a video id.
 */
export function stripAspectSuffix(id: string): string {
  return id.replace(ASPECT_SUFFIX_RE, "")
}

/**
 * Resolve a local project directory under `<repo>/projects/<id>` (or `<baseId>` when `-vertical` or `-square`).
 */
export function resolveProjectDir(tutorialRoot: string, id: string): string | null {
  if (!id || !SAFE_PROJECT_ID_RE.test(id)) return null
  const projectsRoot = resolve(tutorialRoot, "../../projects")
  const baseId = stripAspectSuffix(id)
  if (!baseId || !SAFE_PROJECT_ID_RE.test(baseId)) return null

  const exactDir = resolve(projectsRoot, id)
  if (isWithinDir(exactDir, projectsRoot) && existsSync(exactDir)) return exactDir
  const baseDir = resolve(projectsRoot, baseId)
  if (isWithinDir(baseDir, projectsRoot) && existsSync(baseDir)) return baseDir
  return null
}

function copyMediaDir(
  srcDir: string,
  destDir: string,
  realProjectRoot: string,
  filter?: (name: string) => boolean
) {
  if (!existsSync(srcDir)) return
  mkdirSync(destDir, { recursive: true })
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    const src = join(srcDir, entry.name)
    const dest = join(destDir, entry.name)
    if (entry.isDirectory()) {
      copyMediaDir(src, dest, realProjectRoot, filter)
      continue
    }
    if (filter && !filter(entry.name)) continue
    try {
      const real = realpathSync(src)
      if (!isWithinDir(real, realProjectRoot)) continue
      try {
        unlinkSync(dest)
      } catch {}
      copyFileSync(real, dest)
    } catch {
      // Ignore broken symlinks or unreadable files
    }
  }
}

/**
 * Remotion's serve-handler returns 404 for symlinks inside `publicDir`.
 * Ensure project audio (.mp3/.wav), captions (*-captions.json), and `images/`/`maps/` exist as concrete files in `examples/tutorial/public/`.
 */
export function syncProjectAssetsToPublic(tutorialRoot: string, projectDir: string) {
  const realProjectRoot = realpathSync(projectDir)
  const publicDir = join(tutorialRoot, "public")
  mkdirSync(publicDir, { recursive: true })
  for (const entry of readdirSync(projectDir, { withFileTypes: true })) {
    if (!entry.isDirectory() && (/\.(mp3|wav)$/i.test(entry.name) || /-captions\.json$/i.test(entry.name))) {
      const src = join(projectDir, entry.name)
      const dest = join(publicDir, entry.name)
      try {
        const real = realpathSync(src)
        if (!isWithinDir(real, realProjectRoot)) continue
        try {
          unlinkSync(dest)
        } catch {}
        copyFileSync(real, dest)
      } catch {}
    }
  }
  const projectImages = join(projectDir, "images")
  if (existsSync(projectImages)) {
    copyMediaDir(projectImages, join(publicDir, "images"), realProjectRoot)
  }
  const projectMaps = join(projectDir, "maps")
  if (existsSync(projectMaps)) {
    copyMediaDir(projectMaps, join(publicDir, "maps"), realProjectRoot, (name) => !name.startsWith("."))
  }
  const projectClips = join(projectDir, "clips")
  if (existsSync(projectClips)) {
    copyMediaDir(projectClips, join(publicDir, "clips"), realProjectRoot, (name) => !name.startsWith("."))
  }
}
