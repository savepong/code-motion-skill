// Vintage Lithograph / Victorian Broadside style engine (Print & Archival).
// Aged sepia parchment, double engraved borders & corner rosettes, cross-hatching, stippling,
// Victorian ribbon banners, engraved Roman-numeral pocket watches, and letterpress stamps.
;(function () {
  'use strict'
  const TAU = Math.PI * 2
  const CACHE = new Map()

  const PALETTE = {
    parchment: '#f3ebd7',
    parchmentDark: '#e5d7bd',
    ink: '#241a14',
    inkFaded: '#48392d',
    inkLight: 'rgba(36, 26, 20, 0.45)',
    gold: '#c49339',
    goldDark: '#8a621e',
    crimson: '#942b23',
    crimsonDark: '#6e1e17',
    slate: '#3c4850',
    white: '#fcf8f0',
  }

  function buildParchment(W, Hh) {
    const key = `${W}x${Hh}`
    if (CACHE.has(key)) return CACHE.get(key)
    const cv = H.layer(W, Hh)
    const ctx = cv.getContext('2d')
    if (!ctx) return cv

    ctx.fillStyle = PALETTE.parchment
    ctx.fillRect(0, 0, W, Hh)

    const nz = H.makeNoise(1883)
    const r = H.rng(1883)
    const step = Math.max(4, Math.floor(W / 240))
    for (let y = 0; y < Hh; y += step * 2) {
      for (let x = 0; x < W; x += step * 2) {
        const v = nz.fbm2(x * 0.008, y * 0.008, 3)
        if (v > 0.05) {
          ctx.fillStyle = `rgba(92, 64, 34, ${(v * 0.08).toFixed(3)})`
          ctx.fillRect(x, y, step * 2, step * 2)
        }
      }
    }

    // Fine cotton paper fibers & specks
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle = r.chance(0.7) ? `rgba(70,48,25,${r.range(0.04, 0.12)})` : `rgba(255,250,240,${r.range(0.06, 0.16)})`
      ctx.fillRect(r() * W, r() * Hh, r.range(1, 3.2), r.range(0.8, 1.8))
    }

    // Aged edge darkening
    const grad = ctx.createRadialGradient(W / 2, Hh / 2, Math.min(W, Hh) * 0.34, W / 2, Hh / 2, Math.hypot(W, Hh) * 0.56)
    grad.addColorStop(0, 'rgba(0,0,0,0)')
    grad.addColorStop(1, 'rgba(72, 46, 20, 0.24)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, W, Hh)

    CACHE.set(key, cv)
    return cv
  }

  // Aged parchment background + optional Victorian double engraved frame
  function parchment(ctx, W, Hh, opts = {}) {
    const tile = buildParchment(W, Hh)
    ctx.save()
    ctx.drawImage(tile, 0, 0)
    if (opts.border !== false) frame(ctx, W, Hh, opts)
    ctx.restore()
  }

  function frame(ctx, W, Hh, opts = {}) {
    const m = opts.margin ?? Math.round(Math.min(W, Hh) * 0.028)
    const inset = Math.round(Math.min(W, Hh) * 0.009)
    ctx.save()
    ctx.strokeStyle = opts.color || PALETTE.ink
    ctx.lineWidth = Math.max(2, Math.round(W * 0.0024))
    ctx.strokeRect(m, m, W - m * 2, Hh - m * 2)
    ctx.lineWidth = Math.max(1, Math.round(W * 0.0011))
    ctx.strokeRect(m + inset, m + inset, W - (m + inset) * 2, Hh - (m + inset) * 2)

    const rSize = Math.max(5, Math.round(Math.min(W, Hh) * 0.009))
    const corners = [
      [m, m],
      [W - m, m],
      [m, Hh - m],
      [W - m, Hh - m],
    ]
    corners.forEach(([cx, cy]) => {
      ctx.fillStyle = PALETTE.parchment
      ctx.beginPath()
      ctx.arc(cx, cy, rSize * 1.45, 0, TAU)
      ctx.fill()
      ctx.strokeStyle = PALETTE.ink
      ctx.lineWidth = 1.6
      ctx.stroke()
      ctx.fillStyle = PALETTE.ink
      ctx.beginPath()
      ctx.arc(cx, cy, rSize * 0.55, 0, TAU)
      ctx.fill()
    })
    ctx.restore()
  }

  // Engraved cross-hatch fill inside a rectangle
  function crosshatch(ctx, x, y, w, h, opts = {}) {
    const step = opts.step || 7
    const angle = opts.angle ?? Math.PI / 4
    const cross = opts.cross ?? true
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, w, h)
    ctx.clip()
    ctx.strokeStyle = opts.color || 'rgba(36, 26, 20, 0.28)'
    ctx.lineWidth = opts.lineWidth || 1
    const diag = Math.hypot(w, h)
    const cx = x + w / 2
    const cy = y + h / 2

    const pass = (ang) => {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(ang)
      ctx.beginPath()
      for (let d = -diag; d <= diag; d += step) {
        ctx.moveTo(d, -diag)
        ctx.lineTo(d, diag)
      }
      ctx.stroke()
      ctx.restore()
    }
    pass(angle)
    if (cross) pass(-angle)
    ctx.restore()
  }

  // Seeded stipple engraving dots within a bounding box
  function stipple(ctx, x, y, w, h, count = 220, seed = 42, color = 'rgba(36,26,20,0.45)') {
    const r = H.rng(seed)
    ctx.save()
    ctx.fillStyle = color
    for (let i = 0; i < count; i++) {
      ctx.beginPath()
      ctx.arc(x + r() * w, y + r() * h, r.range(0.6, 1.5), 0, TAU)
      ctx.fill()
    }
    ctx.restore()
  }

  // Ornate horizontal broadsheet divider rule with central diamond medallion
  function ornamentRule(ctx, cx, y, w, prog = 1, color = PALETTE.ink) {
    const p = H.ease.out(H.clamp(prog))
    if (p <= 0) return
    const hw = (w * p) / 2
    ctx.save()
    ctx.strokeStyle = color
    ctx.fillStyle = color
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(cx - hw, y)
    ctx.lineTo(cx + hw, y)
    ctx.stroke()
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(cx - hw * 0.85, y + 4)
    ctx.lineTo(cx + hw * 0.85, y + 4)
    ctx.stroke()
    const d = 6 * p
    ctx.beginPath()
    ctx.moveTo(cx, y - d)
    ctx.lineTo(cx + d * 1.4, y)
    ctx.lineTo(cx, y + d)
    ctx.lineTo(cx - d * 1.4, y)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  // Victorian engraved ribbon banner
  function banner(ctx, cx, cy, w, h, title, subtitle = '', opts = {}) {
    const accent = !!opts.accent
    const endW = h * 0.4
    ctx.save()
    ctx.translate(cx, cy)
    if (opts.scale && opts.scale !== 1) ctx.scale(opts.scale, opts.scale)

    ctx.fillStyle = accent ? PALETTE.crimsonDark : PALETTE.inkFaded
    // Left & right ribbon swallowtails
    for (const dir of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo((dir * w) / 2, -h / 2)
      ctx.lineTo(dir * (w / 2 + endW), -h / 2 + 8)
      ctx.lineTo(dir * (w / 2 + endW * 0.6), 0)
      ctx.lineTo(dir * (w / 2 + endW), h / 2 - 8)
      ctx.lineTo((dir * w) / 2, h / 2)
      ctx.closePath()
      ctx.fill()
    }

    // Center ribbon face
    ctx.fillStyle = accent ? PALETTE.crimson : PALETTE.ink
    ctx.fillRect(-w / 2, -h / 2, w, h)
    ctx.strokeStyle = PALETTE.gold
    ctx.lineWidth = 2
    ctx.strokeRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10)

    ctx.fillStyle = PALETTE.white
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = opts.font || `700 ${Math.round(h * 0.42)}px "Archivo Black", Georgia, serif`
    ctx.fillText(title, 0, subtitle ? -h * 0.14 : 1)
    if (subtitle) {
      ctx.fillStyle = PALETTE.parchment
      ctx.font = opts.subFont || `700 ${Math.round(h * 0.22)}px "Space Mono", monospace`
      ctx.fillText(subtitle, 0, h * 0.24)
    }
    ctx.restore()
  }

  // Engraved Victorian pocket watch (angle 0 = 12:00 upright)
  function watch(ctx, x, y, r, hAngle, mAngle, secAngle, label = '', subtext = '') {
    ctx.save()
    ctx.translate(x, y)

    ctx.fillStyle = PALETTE.gold
    ctx.beginPath()
    ctx.arc(0, 0, r + 7, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = PALETTE.goldDark
    ctx.lineWidth = 3
    ctx.stroke()

    ctx.fillStyle = PALETTE.white
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = PALETTE.ink
    ctx.lineWidth = 2.4
    ctx.stroke()

    for (let i = 0; i < 60; i++) {
      const a = (i * Math.PI) / 30 - Math.PI / 2
      const isHour = i % 5 === 0
      const len = isHour ? r * 0.12 : r * 0.05
      ctx.lineWidth = isHour ? 2 : 1
      ctx.strokeStyle = isHour ? PALETTE.ink : PALETTE.inkFaded
      ctx.beginPath()
      ctx.moveTo(Math.cos(a) * (r - 6), Math.sin(a) * (r - 6))
      ctx.lineTo(Math.cos(a) * (r - 6 - len), Math.sin(a) * (r - 6 - len))
      ctx.stroke()
    }

    const romans = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']
    ctx.fillStyle = PALETTE.ink
    ctx.font = `700 ${Math.max(10, Math.round(r * 0.15))}px Georgia, serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6 - Math.PI / 2
      ctx.fillText(romans[i], Math.cos(a) * (r * 0.72), Math.sin(a) * (r * 0.72))
    }

    // Hour hand
    ctx.save()
    ctx.rotate(hAngle)
    ctx.strokeStyle = PALETTE.ink
    ctx.lineWidth = Math.max(2.5, r * 0.045)
    ctx.beginPath()
    ctx.moveTo(0, r * 0.1)
    ctx.lineTo(0, -r * 0.5)
    ctx.stroke()
    ctx.restore()

    // Minute hand
    ctx.save()
    ctx.rotate(mAngle)
    ctx.strokeStyle = PALETTE.ink
    ctx.lineWidth = Math.max(1.8, r * 0.03)
    ctx.beginPath()
    ctx.moveTo(0, r * 0.12)
    ctx.lineTo(0, -r * 0.76)
    ctx.stroke()
    ctx.restore()

    if (secAngle != null) {
      ctx.save()
      ctx.rotate(secAngle)
      ctx.strokeStyle = PALETTE.crimson
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.moveTo(0, r * 0.2)
      ctx.lineTo(0, -r * 0.82)
      ctx.stroke()
      ctx.restore()
    }

    ctx.fillStyle = PALETTE.goldDark
    ctx.beginPath()
    ctx.arc(0, 0, Math.max(3, r * 0.06), 0, TAU)
    ctx.fill()

    if (label) {
      ctx.fillStyle = PALETTE.ink
      ctx.font = `700 ${Math.max(14, Math.round(r * 0.2))}px Georgia, serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      ctx.fillText(label, 0, r + 14)
      if (subtext) {
        ctx.fillStyle = PALETTE.crimson
        ctx.font = `700 ${Math.max(12, Math.round(r * 0.15))}px "Space Mono", monospace`
        ctx.fillText(subtext, 0, r + Math.max(46, Math.round(r * 0.4)))
      }
    }
    ctx.restore()
  }

  // Heavy letterpress stamp-in headline
  function letterpress(ctx, text, x, y, prog = 1, opts = {}) {
    const p = H.clamp(prog)
    if (p <= 0) return
    const scale = H.lerp(1.18, 1.0, H.ease.out(p))
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(scale, scale)
    ctx.globalAlpha = Math.min(1, p * 1.4)
    ctx.font = opts.font || '700 54px Georgia, serif'
    ctx.textAlign = opts.align || 'center'
    ctx.textBaseline = 'middle'
    // Subtle blind deboss highlight
    ctx.fillStyle = 'rgba(255, 250, 238, 0.65)'
    ctx.fillText(text, 1.5, 1.5)
    ctx.fillStyle = opts.color || PALETTE.ink
    ctx.fillText(text, 0, 0)
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.035, 1883 + (Math.floor(t * 8) % 4))
    H.vignette(ctx, W, Hh, 0.25, '45,28,12')
  }

  window.LITHO = {
    PALETTE,
    parchment,
    frame,
    crosshatch,
    stipple,
    ornamentRule,
    banner,
    watch,
    letterpress,
    finish,
  }
})()
