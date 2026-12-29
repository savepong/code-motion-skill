import { existsSync, readFileSync, statSync } from "node:fs"
import { join, resolve } from "node:path"
import { getContentType } from "../lib/mime"
import { isSpaRoutePath } from "../lib/router"
import {
  isAllowedFontPath,
  isAllowedMediaPath,
  isAllowedPromptFilePath,
  isAllowedPublicAssetPath,
  isAllowedStyleGalleryAssetPath,
} from "../lib/server-helpers"
import { streamFileWithRange, type RouteHandler } from "./context"

export const handleStaticRoutes: RouteHandler = async (req, url, ctx) => {
  const { pathname } = url

  if ((req.method === "GET" || req.method === "HEAD") && isSpaRoutePath(pathname)) {
    const html = readFileSync(join(ctx.studioDir, "src", "index.html"), "utf8")
    return new Response(html, {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    })
  }

  if (pathname === "/app.js") {
    const js = await ctx.getClientJs()
    return new Response(js, {
      headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-store" },
    })
  }

  if (pathname === "/styles.css") {
    const css = readFileSync(join(ctx.studioDir, "src", "styles.css"), "utf8")
    return new Response(css, {
      headers: { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "no-store" },
    })
  }

  if (pathname.startsWith("/fonts/")) {
    let fontFile: string
    try {
      fontFile = decodeURIComponent(pathname.slice("/fonts/".length))
    } catch {
      return new Response("Font not found", { status: 404 })
    }
    const full = resolve(ctx.fontsDir, fontFile)
    if (!isAllowedFontPath(ctx.fontsDir, full) || !existsSync(full)) {
      return new Response("Font not found", { status: 404 })
    }
    return new Response(Bun.file(full), {
      headers: {
        "Content-Type": getContentType(full),
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    })
  }

  if (pathname === "/style-gallery" && (req.method === "GET" || req.method === "HEAD")) {
    return new Response(null, {
      status: 302,
      headers: { Location: `/style-gallery/${url.search}` },
    })
  }

  if (pathname.startsWith("/style-gallery/prompts/") && (req.method === "GET" || req.method === "HEAD")) {
    let promptName: string
    try {
      promptName = decodeURIComponent(pathname.slice("/style-gallery/prompts/".length)).replace(/^\/+/, "")
    } catch {
      return new Response("Not found", { status: 404 })
    }
    const fullPath = resolve(ctx.repoRoot, "prompts", promptName)
    if (!isAllowedPromptFilePath(ctx.repoRoot, fullPath) || !existsSync(fullPath)) {
      return new Response("Not found", { status: 404 })
    }
    try {
      if (!statSync(fullPath).isFile()) {
        return new Response("Not found", { status: 404 })
      }
    } catch {
      return new Response("Not found", { status: 404 })
    }
    return new Response(req.method === "HEAD" ? null : Bun.file(fullPath), {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    })
  }

  if (pathname.startsWith("/style-gallery/") && (req.method === "GET" || req.method === "HEAD")) {
    let relPath: string
    try {
      relPath = decodeURIComponent(pathname.slice("/style-gallery/".length)).replace(/^\/+/, "")
    } catch {
      return new Response("Not found", { status: 404 })
    }
    const targetRel = relPath === "" ? "style-gallery.html" : relPath
    const fullPath = resolve(ctx.tutorialRoot, targetRel)
    if (!isAllowedStyleGalleryAssetPath(ctx.tutorialRoot, fullPath) || !existsSync(fullPath)) {
      return new Response("Not found", { status: 404 })
    }
    try {
      if (!statSync(fullPath).isFile()) {
        return new Response("Not found", { status: 404 })
      }
    } catch {
      return new Response("Not found", { status: 404 })
    }
    const contentType = getContentType(fullPath)
    return new Response(req.method === "HEAD" ? null : Bun.file(fullPath), {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": contentType.startsWith("font/") ? "public, max-age=86400" : "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    })
  }

  if (pathname.startsWith("/media/")) {
    let cleanRel: string
    try {
      cleanRel = decodeURIComponent(pathname.slice("/media/".length)).replace(/^\/+/, "")
    } catch {
      return new Response("Not found", { status: 404 })
    }
    const fullPath = resolve(ctx.repoRoot, cleanRel)
    if (!isAllowedMediaPath(ctx.repoRoot, fullPath) || !existsSync(fullPath)) {
      return new Response("Not found", { status: 404 })
    }
    const contentType = getContentType(fullPath)
    return streamFileWithRange(req, fullPath, {
      contentType,
      cacheControl: contentType.startsWith("image/") ? "public, max-age=15" : "no-store",
      allowHtmlSandbox: true,
    })
  }

  return null
}

/**
 * Fallback: serve Remotion `staticFile(...)` assets from `examples/tutorial/public/`.
 */
export const handlePublicFallbackRoute: RouteHandler = (req, url, ctx) => {
  const { pathname } = url
  if (
    (req.method !== "GET" && req.method !== "HEAD") ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/media/")
  ) {
    return null
  }
  let rel: string | null = null
  try {
    rel = decodeURIComponent(pathname).replace(/^\/+/, "")
  } catch {
    rel = null
  }
  if (!rel) return null

  const full = resolve(ctx.publicDir, rel)
  if (isAllowedPublicAssetPath(ctx.publicDir, full) && existsSync(full)) {
    return streamFileWithRange(req, full)
  }
  return null
}
