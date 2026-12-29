// Paper Cutout / Risograph Editorial style engine (Vox / NYT Print Explainer).
// Warm uncoated newsprint stock, duotone risograph spot-ink misregistration, angled halftone screens,
// layered cutout cards with directional drop shadows, translucent masking tape strips, and highlighter sweeps.
;(function () {
  'use strict'
  const TAU = Math.PI * 2
  const PAPER_CACHE = new Map()

  const PALETTE = {
    paper: '#f5efe2',
    paperWarm: '#ebe1cc',
    ink: '#18181b',
    coral: '#ff4f42',
    cobalt: '#1c5cff',
    sun: '#ffcb2e',
    mint: '#12b886',
    tape: 'rgba(244, 224, 168, 0.78)',
  }

  function buildPaper(W, Hh) {
    const key = `${W}x${Hh}`
    if (PAPER_CACHE.has(key)) return PAPER_CACHE.get(key)
    const cv = H.layer(W, Hh)
    const ctx = cv.getContext('2d')
    if (!ctx) return cv
    ctx.fillStyle = PALETTE.paper
    ctx.fillRect(0, 0, W, Hh)
    const r = H.rng(707)
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = r.chance(0.6) ? `rgba(80,68,50,${r.range(0.03, 0.09)})` : `rgba(255,255,255,${r.range(0.1, 0.25)})`
      ctx.fillRect(r() * W, r() * Hh, r.range(1, 2.8), r.range(1, 2))
    }
    PAPER_CACHE.set(key, cv)
    return cv
  }

  function paper(ctx, W, Hh) {
    ctx.drawImage(buildPaper(W, Hh), 0, 0)
  }

  // Draw a polygon or rectangle twice with risograph spot-ink misregistration + multiply blend
  function risoRect(ctx, x, y, w, h, opts = {}) {
    const c1 = opts.color1 || PALETTE.coral
    const c2 = opts.color2 || PALETTE.cobalt
    const ox = opts.offsetX ?? 7
    const oy = opts.offsetY ?? 6
    ctx.save()
    ctx.globalCompositeOperation = 'multiply'
    ctx.fillStyle = H.rgba(c2, opts.alpha2 ?? 0.85)
    ctx.fillRect(x + ox, y + oy, w, h)
    ctx.fillStyle = H.rgba(c1, opts.alpha1 ?? 0.9)
    ctx.fillRect(x, y, w, h)
    ctx.restore()
  }

  // Duotone risograph display text with print offset ghost
  function risoText(ctx, text, x, y, opts = {}) {
    const font = opts.font || '400 62px "Archivo Black", sans-serif'
    const c1 = opts.color1 || PALETTE.ink
    const c2 = opts.color2 || PALETTE.coral
    const ox = opts.offsetX ?? 5
    const oy = opts.offsetY ?? 4
    ctx.save()
    ctx.font = font
    ctx.textAlign = opts.align || 'center'
    ctx.textBaseline = opts.baseline || 'middle'
    ctx.globalCompositeOperation = 'multiply'
    ctx.fillStyle = H.rgba(c2, 0.78)
    ctx.fillText(text, x + ox, y + oy)
    ctx.fillStyle = c1
    ctx.fillText(text, x, y)
    ctx.restore()
  }

  // Angled halftone dot block inside rectangle
  function halftone(ctx, x, y, w, h, opts = {}) {
    const step = opts.step || 10
    const rad = opts.radius || 2.6
    const col = opts.color || H.rgba(PALETTE.cobalt, 0.35)
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, w, h)
    ctx.clip()
    ctx.fillStyle = col
    for (let yy = y; yy < y + h + step; yy += step) {
      const shift = (((yy - y) / step) | 0) % 2 ? step * 0.5 : 0
      for (let xx = x + shift; xx < x + w + step; xx += step) {
        ctx.beginPath()
        ctx.arc(xx, yy, rad, 0, TAU)
        ctx.fill()
      }
    }
    ctx.restore()
  }

  // Layered paper-cutout editorial card with crisp directional shadow and optional tilt
  function cutoutCard(ctx, x, y, w, h, opts = {}) {
    const angle = opts.angle ?? 0
    const elev = opts.elevation ?? 10
    ctx.save()
    ctx.translate(x + w / 2, y + h / 2)
    ctx.rotate(angle)
    ctx.fillStyle = 'rgba(24, 24, 27, 0.22)'
    ctx.fillRect(-w / 2 + elev, -h / 2 + elev, w, h)
    ctx.fillStyle = opts.bg || '#fffdf8'
    ctx.fillRect(-w / 2, -h / 2, w, h)
    ctx.strokeStyle = opts.border || PALETTE.ink
    ctx.lineWidth = opts.lineWidth ?? 2.5
    ctx.strokeRect(-w / 2, -h / 2, w, h)
    ctx.restore()
  }

  // Translucent masking-tape strip holding a cutout card
  function tapeStrip(ctx, cx, cy, w = 110, h = 28, angle = -0.14) {
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(angle)
    ctx.fillStyle = PALETTE.tape
    ctx.beginPath()
    ctx.moveTo(-w / 2, -h / 2)
    ctx.lineTo(w / 2, -h / 2 + 2)
    ctx.lineTo(w / 2 - 4, h / 2)
    ctx.lineTo(-w / 2 + 3, h / 2 - 1)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = 'rgba(180, 155, 95, 0.35)'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.restore()
  }

  // Animated translucent highlighter marker sweep behind text
  function highlighter(ctx, x, y, w, h, prog = 1, color = PALETTE.sun) {
    const p = H.ease.out(H.clamp(prog))
    if (p <= 0) return
    ctx.save()
    ctx.globalCompositeOperation = 'multiply'
    ctx.fillStyle = H.rgba(color, 0.72)
    ctx.beginPath()
    ctx.moveTo(x, y + 3)
    ctx.lineTo(x + w * p, y)
    ctx.lineTo(x + w * p - 4, y + h)
    ctx.lineTo(x - 3, y + h - 2)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.04, 707 + (Math.floor(t * 8) % 4))
    H.vignette(ctx, W, Hh, 0.16, '40,32,20')
  }

  window.RISO = {
    PALETTE,
    paper,
    risoRect,
    risoText,
    halftone,
    cutoutCard,
    tapeStrip,
    highlighter,
    finish,
  }
})()
