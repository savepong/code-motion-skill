import { copyFileSync, existsSync, mkdirSync, readdirSync, realpathSync, unlinkSync } from "node:fs"
import { join } from "node:path"

/**
 * Resolve a local project directory under `<repo>/projects/<id>` (or `<baseId>` when `-vertical`).
 */
export function resolveProjectDir(tutorialRoot: string, id: string): string | null {
  const baseId = id.replace(/-vertical$/, "")
  const exactDir = join(tutorialRoot, "../../projects", id)
  if (existsSync(exactDir)) return exactDir
  const baseDir = join(tutorialRoot, "../../projects", baseId)
  if (existsSync(baseDir)) return baseDir
  return null
}

function copyMediaDir(srcDir: string, destDir: string, filter?: (name: string) => boolean) {
  if (!existsSync(srcDir)) return
  mkdirSync(destDir, { recursive: true })
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    const src = join(srcDir, entry.name)
    const dest = join(destDir, entry.name)
    if (entry.isDirectory()) {
      copyMediaDir(src, dest, filter)
      continue
    }
    if (filter && !filter(entry.name)) continue
    try {
      const real = realpathSync(src)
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
 * Ensure project audio (.mp3/.wav) and `images/` exist as concrete files in `examples/tutorial/public/`.
 */
export function syncProjectAssetsToPublic(tutorialRoot: string, projectDir: string) {
  const publicDir = join(tutorialRoot, "public")
  mkdirSync(publicDir, { recursive: true })
  for (const entry of readdirSync(projectDir, { withFileTypes: true })) {
    if (!entry.isDirectory() && /\.(mp3|wav)$/i.test(entry.name)) {
      const src = join(projectDir, entry.name)
      const dest = join(publicDir, entry.name)
      try {
        const real = realpathSync(src)
        try {
          unlinkSync(dest)
        } catch {}
        copyFileSync(real, dest)
      } catch {}
    }
  }
  const projectImages = join(projectDir, "images")
  if (existsSync(projectImages)) {
    copyMediaDir(projectImages, join(publicDir, "images"))
  }
}
