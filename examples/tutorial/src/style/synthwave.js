// Synthwave Neon style engine (80s Outrun / Retrowave).
// Twilight indigo-to-magenta sky, sliced gradient retro sun, scrolling neon perspective laser grid,
// jagged horizon mountain silhouettes, double-pass glowing neon boxes, and chrome-gradient typography.
;(function () {
  'use strict'
  const TAU = Math.PI * 2

  const PALETTE = {
    skyTop: '#0a031d',
    skyMid: '#240b4c',
    skyLow: '#6e1466',
    horizon: '#ff2a85',
    pink: '#ff2a85',
    cyan: '#00f0ff',
    amber: '#ffb800',
    violet: '#9d4edd',
    ground: '#090216',
    white: '#fff5ff',
  }

  function sky(ctx, W, Hh, horizonY, seed = 1984) {
    const hy = horizonY ?? Hh * 0.56
    const g = ctx.createLinearGradient(0, 0, 0, hy)
    g.addColorStop(0, PALETTE.skyTop)
    g.addColorStop(0.55, PALETTE.skyMid)
    g.addColorStop(0.88, PALETTE.skyLow)
    g.addColorStop(1, PALETTE.horizon)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, hy + 2)

    ctx.fillStyle = PALETTE.ground
    ctx.fillRect(0, hy, W, Hh - hy)

    const r = H.rng(seed)
    for (let i = 0; i < 110; i++) {
      ctx.fillStyle = r.chance(0.25) ? `rgba(0,240,255,${r.range(0.3, 0.85)})` : `rgba(255,240,255,${r.range(0.25, 0.85)})`
      ctx.fillRect(r() * W, r() * hy * 0.82, r.range(1, 2.5), r.range(1, 2.5))
    }
  }

  // Iconic sliced Outrun sun with horizontal cutout stripes
  function retroSun(ctx, cx, cy, R, t = 0) {
    ctx.save()
    const halo = ctx.createRadialGradient(cx, cy, R * 0.7, cx, cy, R * 2.1)
    halo.addColorStop(0, 'rgba(255, 42, 133, 0.45)')
    halo.addColorStop(0.5, 'rgba(255, 130, 50, 0.16)')
    halo.addColorStop(1, 'rgba(255, 42, 133, 0)')
    ctx.fillStyle = halo
    ctx.beginPath()
    ctx.arc(cx, cy, R * 2.1, 0, TAU)
    ctx.fill()

    // Clip sun disc with animated horizontal slice bars on lower half
    ctx.beginPath()
    ctx.arc(cx, cy, R, 0, TAU)
    ctx.clip()

    const sg = ctx.createLinearGradient(0, cy - R, 0, cy + R)
    sg.addColorStop(0, '#fff36b')
    sg.addColorStop(0.42, '#ff8a1f')
    sg.addColorStop(0.8, '#ff2a85')
    sg.addColorStop(1, '#a61472')
    ctx.fillStyle = sg
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2)

    ctx.fillStyle = PALETTE.skyMid
    const shift = (t * 0.35) % 1
    for (let i = 0; i < 7; i++) {
      const u = (i + shift) / 7
      const y = cy + R * (0.05 + u * 0.95)
      const h = 2 + u * (R * 0.1)
      ctx.fillRect(cx - R - 2, y, R * 2 + 4, h)
    }
    ctx.restore()
  }

  // Silhouetted jagged horizon mountains with neon ridge highlights
  function mountains(ctx, W, horizonY, seed = 84, opts = {}) {
    const r = H.rng(seed)
    const peaks = opts.peaks ?? 14
    const maxH = opts.maxH ?? 125
    const pts = [[0, horizonY]]
    for (let i = 1; i < peaks; i++) {
      const x = (i / peaks) * W
      const edgeBias = 0.35 + 0.65 * Math.abs((i / peaks) * 2 - 1)
      const y = horizonY - r.range(maxH * 0.25, maxH) * edgeBias
      pts.push([x, y])
    }
    pts.push([W, horizonY])

    ctx.save()
    ctx.fillStyle = '#120529'
    ctx.beginPath()
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])))
    ctx.closePath()
    ctx.fill()

    ctx.strokeStyle = opts.rimColor || PALETTE.pink
    ctx.shadowColor = opts.rimColor || PALETTE.pink
    ctx.shadowBlur = 12
    ctx.lineWidth = 2.2
    ctx.beginPath()
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])))
    ctx.stroke()
    ctx.restore()
  }

  // Scrolling neon perspective laser grid
  function laserGrid(ctx, W, Hh, horizonY, t = 0, opts = {}) {
    const hy = horizonY ?? Hh * 0.56
    const col = opts.color || PALETTE.cyan
    const speed = opts.speed ?? 1.8
    const vpX = W / 2
    ctx.save()

    // Horizon glow line
    ctx.strokeStyle = PALETTE.pink
    ctx.shadowColor = PALETTE.pink
    ctx.shadowBlur = 18
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(0, hy)
    ctx.lineTo(W, hy)
    ctx.stroke()

    ctx.strokeStyle = col
    ctx.shadowColor = col
    ctx.shadowBlur = 10
    ctx.lineWidth = 1.6

    const cols = opts.cols ?? 14
    for (let i = -cols; i <= cols; i++) {
      ctx.beginPath()
      ctx.moveTo(vpX + i * 26, hy)
      ctx.lineTo(vpX + i * (W * 0.19), Hh)
      ctx.stroke()
    }

    const rows = opts.rows ?? 12
    const scroll = (t * speed) % 1
    for (let j = 0; j < rows; j++) {
      const u = (j + scroll) / rows
      const y = hy + (Hh - hy) * Math.pow(u, 2.2)
      ctx.globalAlpha = 0.25 + 0.75 * u
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(W, y)
      ctx.stroke()
    }
    ctx.restore()
  }

  // Double-pass neon tube rounded rectangle
  function neonBox(ctx, x, y, w, h, opts = {}) {
    const col = opts.color || PALETTE.cyan
    const r = opts.radius ?? 12
    ctx.save()
    ctx.fillStyle = opts.bg || 'rgba(12, 4, 30, 0.78)'
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fill()

    ctx.strokeStyle = col
    ctx.shadowColor = col
    ctx.shadowBlur = 18
    ctx.lineWidth = 3.2
    ctx.stroke()

    ctx.shadowBlur = 0
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.1
    ctx.stroke()
    ctx.restore()
  }

  // Metallic 80s chrome-gradient display headline
  function chromeText(ctx, text, x, y, opts = {}) {
    const size = opts.size || 76
    ctx.save()
    ctx.font = opts.font || `400 ${size}px "Archivo Black", sans-serif`
    ctx.textAlign = opts.align || 'center'
    ctx.textBaseline = 'middle'

    const g = ctx.createLinearGradient(0, y - size * 0.5, 0, y + size * 0.5)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(0.35, '#8ef7ff')
    g.addColorStop(0.5, '#1b1145')
    g.addColorStop(0.55, '#ff48b0')
    g.addColorStop(0.85, '#ffd480')
    g.addColorStop(1, '#ffffff')

    ctx.shadowColor = PALETTE.pink
    ctx.shadowBlur = 22
    ctx.lineWidth = 5
    ctx.strokeStyle = '#18052e'
    ctx.strokeText(text, x, y)
    ctx.fillStyle = g
    ctx.fillText(text, x, y)
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0) {
    ctx.save()
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)'
    for (let y = 0; y < Hh; y += 4) ctx.fillRect(0, y, W, 1)
    ctx.restore()
    H.grain(ctx, W, Hh, 0.03, 1984 + (Math.floor(t * 12) % 4))
    H.vignette(ctx, W, Hh, 0.4, '8,0,22')
  }

  window.SYNTHWAVE = {
    PALETTE,
    sky,
    retroSun,
    mountains,
    laserGrid,
    neonBox,
    chromeText,
    finish,
  }
})()
