// Watercolor / Botanical Copperplate Wash style engine (Hand-Crafted Natural History).
// Warm cotton watercolor paper with foxing & debossed plate mark, fBm pigment wash granulation,
// wet-edge translucent pigment blooms, copperplate variable-width ribbon engraving, and stipple shading.
;(function () {
  'use strict'
  const TAU = Math.PI * 2
  const PAPER_CACHE = new Map()
  const WASH_CACHE = new Map()

  const PALETTE = {
    paper: '#efe5cf',
    ink: '#2b2016',
    sepia: '#5a432d',
    sage: '#4e7a5b',
    moss: '#355941',
    ochre: '#c98a3b',
    terracotta: '#b85038',
    indigo: '#3a547a',
    rose: '#c46c72',
  }

  function buildPaper(W, Hh) {
    const key = `${W}x${Hh}`
    if (PAPER_CACHE.has(key)) return PAPER_CACHE.get(key)
    const cv = H.layer(W, Hh)
    const c = cv.getContext('2d')
    if (!c) return cv
    const r = H.rng(1847)

    c.fillStyle = PALETTE.paper
    c.fillRect(0, 0, W, Hh)

    const eg = c.createRadialGradient(W / 2, Hh / 2, Math.min(W, Hh) * 0.34, W / 2, Hh / 2, Math.hypot(W, Hh) * 0.58)
    eg.addColorStop(0, 'rgba(170,130,70,0)')
    eg.addColorStop(1, 'rgba(160,115,50,0.28)')
    c.fillStyle = eg
    c.fillRect(0, 0, W, Hh)

    // Debossed copperplate plate-mark rectangle
    const mX = Math.round(W * 0.028)
    const mY = Math.round(Hh * 0.036)
    c.fillStyle = 'rgba(150,120,80,0.055)'
    c.fillRect(mX, mY, W - mX * 2, Hh - mY * 2)

    // Antique foxing spots
    c.save()
    c.globalCompositeOperation = 'multiply'
    for (let i = 0; i < 65; i++) {
      let x = r() * W
      const y = r() * Hh
      if (r.chance(0.55)) x = r.chance(0.5) ? r() * 140 : W - r() * 140
      const rad = r.range(1.2, r.chance(0.14) ? 8.5 : 3.2)
      const fg = c.createRadialGradient(x, y, 0, x, y, rad)
      fg.addColorStop(0, `rgba(160,100,45,${r.range(0.16, 0.36)})`)
      fg.addColorStop(1, 'rgba(170,110,55,0)')
      c.fillStyle = fg
      c.beginPath()
      c.arc(x, y, rad, 0, TAU)
      c.fill()
    }
    c.restore()

    c.strokeStyle = 'rgba(110,80,40,0.34)'
    c.lineWidth = 1.5
    c.strokeRect(mX, mY, W - mX * 2, Hh - mY * 2)
    c.strokeStyle = 'rgba(255,250,235,0.55)'
    c.lineWidth = 2
    c.strokeRect(mX - 2, mY - 2, W - mX * 2 + 4, Hh - mY * 2 + 4)

    PAPER_CACHE.set(key, cv)
    return cv
  }

  function paper(ctx, W, Hh) {
    ctx.drawImage(buildPaper(W, Hh), 0, 0)
  }

  // Organic pigment granulation alpha mask (cached per size)
  function washTex(W, Hh) {
    const key = `${W}x${Hh}`
    if (WASH_CACHE.has(key)) return WASH_CACHE.get(key)
    const nz = H.makeNoise(31)
    const cv = H.layer(W, Hh)
    const b = cv.getContext('2d')
    if (!b || !b.createImageData) return cv
    const img = b.createImageData(W, Hh)
    const d = img.data
    const st = 8
    const gw = Math.ceil(W / st) + 2
    const gh = Math.ceil(Hh / st) + 2
    const G = new Float32Array(gw * gh)
    for (let j = 0; j < gh; j++) {
      for (let i = 0; i < gw; i++) G[j * gw + i] = nz.fbm2(i * st * 0.015, j * st * 0.015, 3)
    }
    for (let y = 0; y < Hh; y++) {
      const fy = y / st, j = fy | 0, v = fy - j
      for (let x = 0; x < W; x++) {
        const fx = x / st, i = fx | 0, u = fx - i, o = j * gw + i
        const f = (G[o] * (1 - u) + G[o + 1] * u) * (1 - v) + (G[o + gw] * (1 - u) + G[o + gw + 1] * u) * v
        const val = H.clamp(0.72 + 0.36 * f)
        const idx = (y * W + x) * 4
        d[idx] = 255; d[idx + 1] = 255; d[idx + 2] = 255; d[idx + 3] = (val * 255) | 0
      }
    }
    b.putImageData(img, 0, 0)
    WASH_CACHE.set(key, cv)
    return cv
  }

  function poly(ctx, pts, close = true) {
    if (!pts || pts.length < 2) return
    ctx.beginPath()
    ctx.moveTo(pts[0][0], pts[0][1])
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1])
    if (close) ctx.closePath()
  }

  // Translucent watercolor pigment wash with slight misregistration & wet-edge pooling
  function wash(ctx, pts, color = PALETTE.sage, opts = {}) {
    const a = opts.alpha ?? 0.45
    const mis = opts.mis ?? [1.5, -1]
    const edge = opts.edge ?? 0.72
    ctx.save()
    ctx.globalCompositeOperation = 'multiply'
    ctx.translate(mis[0], mis[1])
    poly(ctx, pts, true)
    ctx.fillStyle = H.rgba(color, a)
    ctx.fill()
    // Wet-edge darker pigment rim
    ctx.strokeStyle = H.rgba(color, a * edge)
    ctx.lineWidth = opts.edgeWidth ?? 2.6
    ctx.stroke()
    ctx.restore()
  }

  // Soft expanding watercolor wet-on-wet bloom blotch
  function bloom(ctx, cx, cy, r, color = PALETTE.indigo, opts = {}) {
    const layers = opts.layers ?? 4
    const rng = H.rng(opts.seed ?? Math.round(cx * 3 + cy * 7))
    ctx.save()
    ctx.globalCompositeOperation = 'multiply'
    for (let l = 0; l < layers; l++) {
      const pts = []
      const n = 22
      const lr = r * (0.78 + l * 0.09)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU
        const wob = 1 + (rng() - 0.5) * 0.26
        pts.push([cx + Math.cos(a) * lr * wob, cy + Math.sin(a) * lr * wob])
      }
      poly(ctx, pts, true)
      ctx.fillStyle = H.rgba(color, (opts.alpha ?? 0.18) / (1 + l * 0.25))
      ctx.fill()
      if (l === layers - 1) {
        ctx.strokeStyle = H.rgba(color, (opts.alpha ?? 0.18) * 0.85)
        ctx.lineWidth = 1.8
        ctx.stroke()
      }
    }
    ctx.restore()
  }

  // Variable-width copperplate ribbon stroke: run = [[x, y, width], ...]
  function ribbonPath(ctx, run) {
    if (!run || run.length < 2) return
    const n = run.length
    const L = []
    const R = []
    for (let i = 0; i < n; i++) {
      const a = run[Math.max(0, i - 1)]
      const b = run[Math.min(n - 1, i + 1)]
      const tx = b[0] - a[0], ty = b[1] - a[1], m = Math.hypot(tx, ty) || 1
      const nx = -ty / m, ny = tx / m
      let w = run[i][2] / 2
      if (i === 0 || i === n - 1) w *= 0.35
      L.push([run[i][0] + nx * w, run[i][1] + ny * w])
      R.push([run[i][0] - nx * w, run[i][1] - ny * w])
    }
    const pts = L.concat(R.reverse())
    ctx.moveTo(pts[0][0], pts[0][1])
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1])
    ctx.closePath()
  }

  // Light-modulated copperplate contour outline around pts
  function contour(ctx, pts, w0 = 0.8, w1 = 2.0, close = true, color = PALETTE.ink) {
    if (!pts || pts.length < 2) return
    const run = []
    const n = pts.length
    for (let i = 0; i < n; i++) {
      const a = pts[(i - 1 + n) % n]
      const b = pts[(i + 1) % n]
      const tx = b[0] - a[0], ty = b[1] - a[1], m = Math.hypot(tx, ty) || 1
      const k = H.clamp(0.5 + 0.5 * ((-ty / m) * 0.6 + (tx / m) * 0.8))
      run.push([pts[i][0], pts[i][1], w0 + (w1 - w0) * k])
    }
    if (close) run.push(run[0])
    ctx.save()
    ctx.fillStyle = color
    ctx.beginPath()
    ribbonPath(ctx, run)
    ctx.fill()
    ctx.restore()
  }

  // Botanical specimen plate label with hairline leader line
  function plateLabel(ctx, anchor, pos, figureId, title, prog = 1) {
    const p = H.ease.out(H.clamp(prog))
    if (p <= 0) return
    ctx.save()
    ctx.strokeStyle = PALETTE.sepia
    ctx.lineWidth = 1.2
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(anchor[0], anchor[1])
    ctx.lineTo(H.lerp(anchor[0], pos[0], p), H.lerp(anchor[1], pos[1], p))
    ctx.stroke()
    ctx.setLineDash([])

    ctx.globalAlpha = p
    ctx.fillStyle = PALETTE.ink
    ctx.font = 'italic 700 22px Georgia, serif'
    ctx.textAlign = pos[0] >= anchor[0] ? 'left' : 'right'
    ctx.textBaseline = 'bottom'
    const tx = pos[0] + (pos[0] >= anchor[0] ? 8 : -8)
    ctx.fillText(`${figureId}  ${title}`, tx, pos[1] + 4)
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.03, 1847 + (Math.floor(t * 8) % 4))
    H.vignette(ctx, W, Hh, 0.22, '75,52,24')
  }

  window.WATERCOLOR = {
    PALETTE,
    paper,
    washTex,
    wash,
    bloom,
    ribbonPath,
    contour,
    plateLabel,
    finish,
  }
})()
