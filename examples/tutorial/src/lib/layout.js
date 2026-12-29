// Responsive layout helpers, shared by visuals, the caption overlay and `bun run lint-stills`.
// Kept out of harness.js because `bun run setup-style` overwrites that file.
//   const vp = LAYOUT.viewport(W, H)
//   vp.vertical, vp.square, vp.wide, vp.aspect ("9:16" | "1:1" | "16:9"), vp.scale (1 at 1080 on the short side)
//   vp.safe = { left, top, right, bottom, w, h, cx, cy }: where text and key visuals stay clear of
//     platform UI (search bar on top, like/share column on the right, handle and description at the bottom)
//   vp.captionBottom: distance from the bottom edge to the caption line
//   LAYOUT.wrap(ctx, text, maxW) -> lines (uses ctx.font)
//   LAYOUT.textBlock(ctx, text, x, y, { maxW, font: (px) => cssFont, size, minSize, lineHeight, maxLines, stroke })
//     shrinks the font until the text fits maxLines, draws it from y down, returns { size, lines, bottom }
;(function () {
  // Fractions of the frame reserved by platform UI (Shorts/Reels/TikTok on vertical,
  // Instagram/LinkedIn/X/Facebook feeds on 1:1 square, YouTube on widescreen).
  const ZONES = {
    vertical: { top: 0.1, bottom: 0.2, left: 0.06, right: 0.14, caption: 0.22 },
    square: { top: 0.07, bottom: 0.12, left: 0.06, right: 0.06, caption: 0.11 },
    wide: { top: 0.06, bottom: 0.1, left: 0.06, right: 0.06, caption: 0.1 },
  }

  // Paid-ads safe zones (TikTok Ads / Meta Reels Ads "Shop Now" bar at bottom ~30%,
  // YouTube in-stream "Skip Ad" & Visit Advertiser overlays on 16:9).
  const AD_ZONES = {
    vertical: { top: 0.12, bottom: 0.3, left: 0.06, right: 0.15, caption: 0.32 },
    square: { top: 0.08, bottom: 0.16, left: 0.06, right: 0.06, caption: 0.17 },
    wide: { top: 0.07, bottom: 0.16, left: 0.06, right: 0.08, caption: 0.17 },
  }

  const viewport = (W, H, opts) => {
    const rawMode = typeof opts === "string" ? opts : opts?.mode
    const mode = rawMode === "ad" ? "ad" : "organic"
    const vertical = H > W * 1.1
    const square = !vertical && W <= H * 1.1
    const wide = !vertical && !square
    const table = mode === "ad" ? AD_ZONES : ZONES
    const z = vertical ? table.vertical : square ? table.square : table.wide
    const left = W * z.left
    const right = W * (1 - z.right)
    const top = H * z.top
    const bottom = H * (1 - z.bottom)
    return {
      W,
      H,
      vertical,
      square,
      wide,
      aspect: vertical ? "9:16" : square ? "1:1" : "16:9",
      mode,
      scale: Math.min(W, H) / 1080,
      safe: { left, top, right, bottom, w: right - left, h: bottom - top, cx: (left + right) / 2, cy: (top + bottom) / 2 },
      captionBottom: H * z.caption,
    }
  }

  // Unspaced scripts (Thai, Japanese, Chinese...) break between characters' word segments instead of at spaces.
  const segmenters = {}
  const words = (text) => {
    if (/\s/.test(text.trim())) return text.trim().split(/(\s+)/)
    if (typeof Intl === "undefined" || !Intl.Segmenter) return [text]
    const seg = (segmenters.any = segmenters.any || new Intl.Segmenter(undefined, { granularity: "word" }))
    return [...seg.segment(text)].map((s) => s.segment)
  }

  const wrap = (ctx, text, maxW) => {
    const lines = []
    for (const paragraph of String(text).split("\n")) {
      let line = ""
      for (const piece of words(paragraph)) {
        const next = line + piece
        if (line.trim() && ctx.measureText(next.trim()).width > maxW) {
          lines.push(line.trim())
          line = piece.trim() ? piece : ""
        } else line = next
      }
      lines.push(line.trim())
    }
    return lines
  }

  const textBlock = (ctx, text, x, y, o = {}) => {
    const maxW = o.maxW ?? Infinity
    const maxLines = o.maxLines ?? 3
    const lineHeight = o.lineHeight ?? 1.2
    const font = o.font ?? ((px) => `700 ${px}px "Inter", "Kanit", sans-serif`)
    let size = o.size ?? 48
    const minSize = o.minSize ?? Math.round(size * 0.6)
    let lines
    for (;;) {
      ctx.font = font(size)
      lines = wrap(ctx, text, maxW)
      const widest = Math.max(...lines.map((l) => ctx.measureText(l).width))
      if ((lines.length <= maxLines && widest <= maxW) || size <= minSize) break
      size = Math.max(minSize, Math.floor(size * 0.92))
    }
    lines.forEach((line, i) => {
      const ly = y + i * size * lineHeight
      if (o.stroke) ctx.strokeText(line, x, ly)
      ctx.fillText(line, x, ly)
    })
    return { size, lines, bottom: y + lines.length * size * lineHeight }
  }

  // Pick a video's on-screen strings for the variant's language, falling back to the first entry.
  const strings = (table, lang) => table[lang] ?? table[Object.keys(table)[0]]

  window.LAYOUT = { ZONES, AD_ZONES, viewport, wrap, textBlock, strings }
})()
