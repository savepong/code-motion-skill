// Origami / Layered Papercraft style engine (Art & Craft / Tactile Folded Diorama).
// Matte pastel cardstock backdrop, folded two-facet origami polygons with sharp center crease
// highlights & directional cast shadows, stacked die-cut parallax ridges, and unfolding emblems.
;(function () {
  'use strict'

  const PALETTE = {
    backdropTop: '#f5efe7',
    backdropBot: '#e3d8ca',
    coral: '#ec6b56',
    teal: '#2f9e9a',
    indigo: '#3c4f8c',
    ochre: '#f0b643',
    sage: '#6fa87a',
    cream: '#fbf8f2',
    ink: '#222634',
  }

  function backdrop(ctx, W, Hh, top = PALETTE.backdropTop, bot = PALETTE.backdropBot) {
    const g = ctx.createLinearGradient(0, 0, 0, Hh)
    g.addColorStop(0, top)
    g.addColorStop(1, bot)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, Hh)
  }

  // Render a folded origami facet list: facets = [{ pts: [[x,y],...], shade: -0.3..0.3 }, ...]
  function foldedShape(ctx, facets, baseColor = PALETTE.coral, opts = {}) {
    const base = Array.isArray(baseColor) ? baseColor : H.hex(baseColor)
    const ox = opts.shadowX ?? 10
    const oy = opts.shadowY ?? 14

    ctx.save()
    // Soft cast paper shadow behind all facets
    if (opts.shadow !== false) {
      ctx.fillStyle = 'rgba(34, 38, 52, 0.16)'
      for (const f of facets) {
        ctx.beginPath()
        f.pts.forEach((p, i) => (i ? ctx.lineTo(p[0] + ox, p[1] + oy) : ctx.moveTo(p[0] + ox, p[1] + oy)))
        ctx.closePath()
        ctx.fill()
      }
    }

    // Lit & shaded cardstock facets
    for (const f of facets) {
      const sh = f.shade ?? 0
      const col = sh >= 0
        ? H.mix(base, [255, 252, 246], H.clamp(sh))
        : H.mix(base, [24, 28, 44], H.clamp(-sh))
      ctx.fillStyle = H.rgba(col)
      ctx.beginPath()
      f.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])))
      ctx.closePath()
      ctx.fill()

      // Crisp paper fold crease highlight
      ctx.strokeStyle = 'rgba(255,255,255,0.28)'
      ctx.lineWidth = 1.2
      ctx.stroke()
    }
    ctx.restore()
  }

  // Unfolding 4-facet origami diamond emblem (prog 0..1 unfolds wings)
  function foldEmblem(ctx, cx, cy, r, color = PALETTE.teal, prog = 1) {
    const p = H.ease.out(H.clamp(prog))
    if (p <= 0) return
    const w = r * p
    const h = r * (0.65 + 0.35 * p)
    const facets = [
      { pts: [[cx, cy - h], [cx + w, cy], [cx, cy]], shade: 0.22 },
      { pts: [[cx, cy - h], [cx, cy], [cx - w, cy]], shade: 0.04 },
      { pts: [[cx, cy], [cx + w, cy], [cx, cy + h]], shade: -0.14 },
      { pts: [[cx - w, cy], [cx, cy], [cx, cy + h]], shade: -0.28 },
    ]
    foldedShape(ctx, facets, color)
  }

  // Stacked die-cut cardstock landscape ridge with top drop-shadow depth
  function paperLayer(ctx, W, Hh, baseY, peaks, color = PALETTE.indigo, opts = {}) {
    const r = H.rng(opts.seed ?? Math.round(baseY * 7))
    const amp = opts.amp ?? 90
    const pts = [[0, Hh], [0, baseY]]
    for (let i = 1; i < peaks; i++) {
      const x = (i / peaks) * W
      const y = baseY - r.range(amp * 0.2, amp)
      pts.push([x, y])
    }
    pts.push([W, baseY], [W, Hh])

    ctx.save()
    ctx.shadowColor = 'rgba(26, 30, 44, 0.24)'
    ctx.shadowBlur = opts.shadowBlur ?? 22
    ctx.shadowOffsetY = -6
    ctx.fillStyle = color
    ctx.beginPath()
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])))
    ctx.closePath()
    ctx.fill()

    // Crisp cut cardstock top bevel
    ctx.shadowBlur = 0
    ctx.shadowOffsetY = 0
    ctx.strokeStyle = 'rgba(255,255,255,0.42)'
    ctx.lineWidth = 2
    ctx.beginPath()
    for (let i = 1; i < pts.length - 1; i++) {
      if (i === 1) ctx.moveTo(pts[i][0], pts[i][1])
      else ctx.lineTo(pts[i][0], pts[i][1])
    }
    ctx.stroke()
    ctx.restore()
  }

  // Creased folded cardstock title banner
  function foldBanner(ctx, cx, cy, w, h, title, opts = {}) {
    const bg = H.hex(opts.bg || PALETTE.cream)
    const facets = [
      { pts: [[cx - w / 2, cy - h / 2], [cx, cy - h / 2], [cx, cy + h / 2], [cx - w / 2, cy + h / 2]], shade: 0.08 },
      { pts: [[cx, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx, cy + h / 2]], shade: -0.06 },
    ]
    foldedShape(ctx, facets, bg, { shadowX: 8, shadowY: 12 })

    ctx.save()
    ctx.fillStyle = opts.color || PALETTE.ink
    ctx.font = opts.font || '800 38px "Inter", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(title, cx, cy + 1)
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.032, 303 + (Math.floor(t * 8) % 4))
    H.vignette(ctx, W, Hh, 0.16, '44,38,32')
  }

  window.ORIGAMI = {
    PALETTE,
    backdrop,
    foldedShape,
    foldEmblem,
    paperLayer,
    foldBanner,
    finish,
  }
})()
