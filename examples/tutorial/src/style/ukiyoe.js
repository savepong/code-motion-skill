// Ukiyo-e Woodblock Print style engine (Art & Craft / Edo Printmaking).
// Fibrous mulberry washi paper, bokashi ink-wash sky gradients, layered Hokusai-inspired wave bands
// with sumi-e ink outlines, scalloped woodblock clouds, vertical title cartouches, and vermilion hanko seals.
;(function () {
  'use strict'
  const TAU = Math.PI * 2
  const WASHI_CACHE = new Map()

  const PALETTE = {
    washi: '#f2e8d2',
    washiWarm: '#e6d4b3',
    indigo: '#1d3c6a',
    prussian: '#2d5c8f',
    skyBlue: '#76a1ba',
    vermilion: '#c83e2b',
    ochre: '#d49a4a',
    moss: '#4f6d52',
    sumi: '#1d1b18',
    foam: '#faf4e6',
  }

  function buildWashi(W, Hh) {
    const key = `${W}x${Hh}`
    if (WASHI_CACHE.has(key)) return WASHI_CACHE.get(key)
    const cv = H.layer(W, Hh)
    const ctx = cv.getContext('2d')
    if (!ctx) return cv
    ctx.fillStyle = PALETTE.washi
    ctx.fillRect(0, 0, W, Hh)

    // Delicate mulberry fibers
    const r = H.rng(1831)
    ctx.strokeStyle = 'rgba(120, 92, 58, 0.11)'
    ctx.lineWidth = 0.9
    for (let i = 0; i < 320; i++) {
      const x = r() * W
      const y = r() * Hh
      const len = r.range(8, 28)
      const ang = r.range(-0.4, 0.4)
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.quadraticCurveTo(x + Math.cos(ang) * len * 0.5, y + r.range(-3, 3), x + Math.cos(ang) * len, y + Math.sin(ang) * len)
      ctx.stroke()
    }
    WASHI_CACHE.set(key, cv)
    return cv
  }

  function washi(ctx, W, Hh) {
    ctx.drawImage(buildWashi(W, Hh), 0, 0)
  }

  // Bokashi (woodblock hand-wiped gradient) sky wash over washi paper
  function bokashiSky(ctx, W, Hh, opts = {}) {
    washi(ctx, W, Hh)
    const top = opts.top || PALETTE.indigo
    const mid = opts.mid || PALETTE.ochre
    const h = opts.height ?? Hh * 0.52
    ctx.save()
    ctx.globalCompositeOperation = 'multiply'
    const g = ctx.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, H.rgba(top, opts.topAlpha ?? 0.78))
    g.addColorStop(0.55, H.rgba(mid, opts.midAlpha ?? 0.25))
    g.addColorStop(1, 'rgba(242,232,210,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, h)
    ctx.restore()
  }

  // Stylized Ukiyo-e scalloped woodblock wave band with foam crest & sumi-e outline
  function waveBand(ctx, W, baseY, amp, t = 0, opts = {}) {
    const col = opts.color || PALETTE.prussian
    const speed = opts.speed ?? 0.8
    const freq = opts.freq ?? 0.011
    const depth = opts.depth ?? 220
    const phase = t * speed + (opts.offset ?? 0)

    ctx.save()
    ctx.beginPath()
    ctx.moveTo(0, baseY + depth)
    for (let x = 0; x <= W + 12; x += 12) {
      const y = baseY - Math.sin(x * freq + phase) * amp - Math.cos(x * freq * 2.1 - phase * 1.3) * (amp * 0.35)
      ctx.lineTo(x, y)
    }
    ctx.lineTo(W, baseY + depth)
    ctx.closePath()
    ctx.fillStyle = col
    ctx.fill()

    // White seafoam scalloped crest + sumi-e keyblock outline
    ctx.strokeStyle = PALETTE.foam
    ctx.lineWidth = opts.foamWidth ?? 7
    ctx.beginPath()
    for (let x = 0; x <= W + 12; x += 12) {
      const y = baseY - Math.sin(x * freq + phase) * amp - Math.cos(x * freq * 2.1 - phase * 1.3) * (amp * 0.35)
      if (x === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()

    ctx.strokeStyle = PALETTE.sumi
    ctx.lineWidth = 2.4
    ctx.stroke()
    ctx.restore()
  }

  // Stylized scalloped woodblock cloud ribbon
  function cloudBand(ctx, x, y, w, h, opts = {}) {
    ctx.save()
    ctx.fillStyle = opts.color || PALETTE.foam
    ctx.strokeStyle = PALETTE.sumi
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, h / 2)
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }

  // Vertical woodblock title cartouche frame
  function cartouche(ctx, x, y, w, h, title, sub = '', opts = {}) {
    ctx.save()
    ctx.fillStyle = opts.bg || PALETTE.washi
    ctx.fillRect(x, y, w, h)
    ctx.strokeStyle = opts.border || PALETTE.sumi
    ctx.lineWidth = 3
    ctx.strokeRect(x, y, w, h)
    ctx.strokeStyle = opts.innerBorder || PALETTE.vermilion
    ctx.lineWidth = 1.4
    ctx.strokeRect(x + 6, y + 6, w - 12, h - 12)

    ctx.fillStyle = PALETTE.sumi
    ctx.font = opts.font || '700 26px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(title, x + w / 2, y + h * (sub ? 0.4 : 0.5))
    if (sub) {
      ctx.fillStyle = PALETTE.vermilion
      ctx.font = '700 16px "Space Mono", monospace'
      ctx.fillText(sub, x + w / 2, y + h * 0.72)
    }
    ctx.restore()
  }

  // Vermilion Japanese artist hanko seal stamp
  function hanko(ctx, cx, cy, size, glyph = '印', prog = 1) {
    const p = H.clamp(prog)
    if (p <= 0) return
    const s = H.lerp(1.4, 1.0, H.ease.out(p))
    ctx.save()
    ctx.translate(cx, cy)
    ctx.scale(s, s)
    ctx.globalAlpha = Math.min(0.92, p * 1.4)
    ctx.fillStyle = PALETTE.vermilion
    ctx.beginPath()
    ctx.roundRect(-size / 2, -size / 2, size, size, 4)
    ctx.fill()
    ctx.strokeStyle = PALETTE.washi
    ctx.lineWidth = 2.2
    ctx.strokeRect(-size / 2 + 4, -size / 2 + 4, size - 8, size - 8)
    ctx.fillStyle = PALETTE.washi
    ctx.font = `700 ${Math.round(size * 0.52)}px Georgia, serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(glyph, 0, 1)
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.036, 1831 + (Math.floor(t * 8) % 4))
    H.vignette(ctx, W, Hh, 0.22, '52,38,20')
  }

  window.UKIYOE = {
    PALETTE,
    washi,
    bokashiSky,
    waveBand,
    cloudBand,
    cartouche,
    hanko,
    finish,
  }
})()
