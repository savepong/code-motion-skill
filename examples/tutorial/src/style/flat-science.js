// Flat-Vector Science style engine (Kurzgesagt-inspired Popular Explainer Look).
// Deep twilight/cosmic gradients, outline-free multi-stop vector orbs & capsules with rim highlights,
// subtle stipple noise grain, orbital rings, bold geometric pill badges, stat cards, and iris wipes.
;(function () {
  'use strict'
  const TAU = Math.PI * 2

  const PALETTE = {
    spaceTop: '#0b1026',
    spaceMid: '#181c4b',
    spaceBot: '#2f205f',
    coral: '#ff5d73',
    amber: '#ffb647',
    teal: '#29e3c4',
    cyan: '#36c5ff',
    violet: '#9d7bff',
    cream: '#f9f7ff',
    ink: '#12152e',
  }

  function backdrop(ctx, W, Hh, colors = [PALETTE.spaceTop, PALETTE.spaceMid, PALETTE.spaceBot]) {
    const g = ctx.createLinearGradient(0, 0, 0, Hh)
    colors.forEach((c, i) => g.addColorStop(i / Math.max(1, colors.length - 1), c))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, Hh)
  }

  function starfield(ctx, W, Hh, t = 0, opts = {}) {
    const count = opts.count ?? 90
    const r = H.rng(opts.seed ?? 91)
    ctx.save()
    for (let i = 0; i < count; i++) {
      const x = r() * W
      const y = r() * Hh
      const rad = r.range(1.1, 3.4)
      const phase = r() * TAU
      const twinkle = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * r.range(1.2, 3.2) + phase))
      ctx.fillStyle = r.chance(0.22) ? H.rgba(PALETTE.cyan, twinkle * 0.7) : `rgba(255,250,240,${(twinkle * 0.85).toFixed(2)})`
      ctx.beginPath()
      ctx.arc(x, y, rad, 0, TAU)
      ctx.fill()
    }
    ctx.restore()
  }

  // Outline-free shaded vector orb/planet with directional rim highlight and optional glow aura
  function orb(ctx, cx, cy, r, opts = {}) {
    const colA = opts.light || PALETTE.cyan
    const colB = opts.dark || '#1a49a6'
    const rim = opts.rim || '#ffffff'
    ctx.save()
    if (opts.glow !== false) {
      const aura = ctx.createRadialGradient(cx, cy, r * 0.7, cx, cy, r * 1.9)
      aura.addColorStop(0, H.rgba(colA, opts.glowAlpha ?? 0.32))
      aura.addColorStop(1, H.rgba(colA, 0))
      ctx.fillStyle = aura
      ctx.beginPath()
      ctx.arc(cx, cy, r * 1.9, 0, TAU)
      ctx.fill()
    }

    const g = ctx.createRadialGradient(cx - r * 0.34, cy - r * 0.36, r * 0.08, cx, cy, r * 1.05)
    g.addColorStop(0, colA)
    g.addColorStop(0.75, colB)
    g.addColorStop(1, H.rgba(H.mix(colB, '#050816', 0.45)))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, TAU)
    ctx.fill()

    // Crescent rim highlight
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, TAU)
    ctx.clip()
    ctx.strokeStyle = H.rgba(rim, 0.45)
    ctx.lineWidth = Math.max(2, r * 0.08)
    ctx.beginPath()
    ctx.arc(cx + r * 0.16, cy + r * 0.16, r * 0.96, Math.PI * 0.95, Math.PI * 1.65)
    ctx.stroke()
    ctx.restore()
    ctx.restore()
  }

  // Softly shaded flat-vector capsule/pill shape
  function capsule(ctx, x, y, w, h, colTop = PALETTE.teal, colBot = '#128588') {
    const rad = Math.min(w, h) / 2
    const g = ctx.createLinearGradient(x, y, x, y + h)
    g.addColorStop(0, colTop)
    g.addColorStop(1, colBot)
    ctx.save()
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, rad)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.22)'
    ctx.beginPath()
    ctx.roundRect(x + rad * 0.3, y + h * 0.12, Math.max(4, w - rad * 0.6), Math.max(3, h * 0.16), rad)
    ctx.fill()
    ctx.restore()
  }

  // Tilted planetary/diagram orbital ring with optional animated orbiting dot
  function orbitRing(ctx, cx, cy, rx, ry, rot = -0.24, opts = {}) {
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(rot)
    ctx.strokeStyle = H.rgba(opts.color || PALETTE.cream, opts.alpha ?? 0.35)
    ctx.lineWidth = opts.lineWidth || 2.5
    if (opts.dash) ctx.setLineDash(opts.dash)
    ctx.beginPath()
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU)
    ctx.stroke()
    ctx.setLineDash([])

    if (opts.dotAngle != null) {
      const dx = Math.cos(opts.dotAngle) * rx
      const dy = Math.sin(opts.dotAngle) * ry
      ctx.fillStyle = opts.dotColor || PALETTE.amber
      ctx.beginPath()
      ctx.arc(dx, dy, opts.dotR || 7, 0, TAU)
      ctx.fill()
    }
    ctx.restore()
  }

  // Geometric rounded badge pill with shadow
  function badge(ctx, cx, cy, text, opts = {}) {
    const scale = opts.scale ?? 1
    if (scale <= 0) return
    ctx.save()
    ctx.translate(cx, cy)
    ctx.scale(scale, scale)
    ctx.font = opts.font || '700 28px "Fredoka", "Inter", sans-serif'
    const padX = opts.padX ?? 26
    const w = ctx.measureText(text).width + padX * 2
    const h = opts.h ?? 52
    ctx.fillStyle = 'rgba(8, 10, 28, 0.42)'
    ctx.beginPath()
    ctx.roundRect(-w / 2 + 4, -h / 2 + 6, w, h, h / 2)
    ctx.fill()
    ctx.fillStyle = opts.bg || PALETTE.coral
    ctx.beginPath()
    ctx.roundRect(-w / 2, -h / 2, w, h, h / 2)
    ctx.fill()
    ctx.fillStyle = opts.color || PALETTE.cream
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 0, 1)
    ctx.restore()
  }

  // Science explainer stat card (big colored number + crisp label)
  function statCard(ctx, x, y, w, h, value, label, opts = {}) {
    const accent = opts.accent || PALETTE.teal
    ctx.save()
    ctx.fillStyle = opts.bg || 'rgba(19, 25, 62, 0.92)'
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, 22)
    ctx.fill()
    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.roundRect(x, y, w, 10, [22, 22, 0, 0])
    ctx.fill()

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = opts.valFont || '800 66px "Inter", sans-serif'
    ctx.fillStyle = accent
    ctx.fillText(value, x + w / 2, y + h * 0.46)
    ctx.font = opts.labelFont || '600 26px "Inter", sans-serif'
    ctx.fillStyle = PALETTE.cream
    ctx.fillText(label, x + w / 2, y + h * 0.78)
    ctx.restore()
  }

  // Smooth curved quadratic flow arrow with progressive draw-on
  function flowArrow(ctx, a, c, b, prog = 1, opts = {}) {
    const p = H.clamp(prog)
    if (p <= 0) return null
    const q = (u) => [
      (1 - u) * (1 - u) * a[0] + 2 * u * (1 - u) * c[0] + u * u * b[0],
      (1 - u) * (1 - u) * a[1] + 2 * u * (1 - u) * c[1] + u * u * b[1],
    ]
    const steps = 24
    const pts = []
    for (let i = 0; i <= steps; i++) pts.push(q((p * i) / steps))
    ctx.save()
    ctx.strokeStyle = opts.color || PALETTE.amber
    ctx.lineWidth = opts.lineWidth || 6
    ctx.lineCap = 'round'
    ctx.beginPath()
    pts.forEach((pt, i) => (i ? ctx.lineTo(pt[0], pt[1]) : ctx.moveTo(pt[0], pt[1])))
    ctx.stroke()

    const tip = pts[pts.length - 1]
    const prev = pts[Math.max(0, pts.length - 2)]
    const ang = Math.atan2(tip[1] - prev[1], tip[0] - prev[0])
    const sz = opts.headSize || 16
    ctx.translate(tip[0], tip[1])
    ctx.rotate(ang)
    ctx.fillStyle = opts.color || PALETTE.amber
    ctx.beginPath()
    ctx.moveTo(sz * 0.6, 0)
    ctx.lineTo(-sz, -sz * 0.7)
    ctx.lineTo(-sz * 0.65, 0)
    ctx.lineTo(-sz, sz * 0.7)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    return tip
  }

  // Circular iris wipe overlay (prog 0..1 closes/opens circle)
  function irisWipe(ctx, W, Hh, prog, color = PALETTE.spaceTop) {
    const p = H.clamp(prog)
    if (p <= 0) return
    const maxR = Math.hypot(W, Hh) * 0.55
    const r = maxR * (1 - H.ease.inOut(p))
    ctx.save()
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.rect(0, 0, W, Hh)
    ctx.arc(W / 2, Hh / 2, Math.max(0, r), 0, TAU, true)
    ctx.fill('evenodd')
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.025, 101 + (Math.floor(t * 10) % 4))
    H.vignette(ctx, W, Hh, 0.24, '6,8,24')
  }

  window.FLAT_SCI = {
    PALETTE,
    backdrop,
    starfield,
    orb,
    capsule,
    orbitRing,
    badge,
    statCard,
    flowArrow,
    irisWipe,
    finish,
  }
})()
