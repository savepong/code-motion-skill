// Chalkboard / Manim Math style engine (3Blue1Brown-inspired Mathematical Explainer).
// Textured dark slate blackboard with chalk dust, animated Cartesian coordinate axes & gridlines,
// progressive parametric curve plotting, clean math vectors, curly braces, chalk-jitter strokes,
// and smooth point-array shape morphing.
;(function () {
  'use strict'
  const TAU = Math.PI * 2
  const SLATE_CACHE = new Map()

  const PALETTE = {
    slate: '#13171d',
    slateBoard: '#172320',
    chalk: '#f4f2eb',
    blue: '#58c4dd',
    yellow: '#ffff00',
    gold: '#f7c948',
    green: '#83c167',
    red: '#fc6255',
    purple: '#c48aff',
    grid: 'rgba(88, 196, 221, 0.16)',
  }

  function buildSlate(W, Hh, bg) {
    const key = `${W}x${Hh}|${bg}`
    if (SLATE_CACHE.has(key)) return SLATE_CACHE.get(key)
    const cv = H.layer(W, Hh)
    const ctx = cv.getContext('2d')
    if (!ctx) return cv
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, W, Hh)

    const nz = H.makeNoise(314)
    const step = 8
    for (let y = 0; y < Hh; y += step) {
      for (let x = 0; x < W; x += step) {
        const v = nz.fbm2(x * 0.007, y * 0.007, 3)
        if (v > 0.08) {
          ctx.fillStyle = `rgba(244,242,235,${(v * 0.065).toFixed(3)})`
          ctx.fillRect(x, y, step, step)
        }
      }
    }
    SLATE_CACHE.set(key, cv)
    return cv
  }

  function slate(ctx, W, Hh, opts = {}) {
    const bg = opts.greenboard ? PALETTE.slateBoard : opts.bg || PALETTE.slate
    ctx.drawImage(buildSlate(W, Hh, bg), 0, 0)
  }

  // Animated Cartesian axes + coordinate grid; returns toScreen(mx, my) converter
  function axes(ctx, originX, originY, unit, opts = {}) {
    const prog = H.ease.out(H.clamp(opts.prog ?? 1))
    const xMin = opts.xMin ?? -6
    const xMax = opts.xMax ?? 6
    const yMin = opts.yMin ?? -4
    const yMax = opts.yMax ?? 4
    const toScreen = (mx, my) => [originX + mx * unit, originY - my * unit]

    if (prog <= 0) return { toScreen }

    ctx.save()
    if (opts.grid !== false) {
      ctx.strokeStyle = opts.gridColor || PALETTE.grid
      ctx.lineWidth = 1.2
      for (let gx = Math.ceil(xMin); gx <= Math.floor(xMax); gx++) {
        const [sx] = toScreen(gx, 0)
        const [, sy0] = toScreen(gx, yMin * prog)
        const [, sy1] = toScreen(gx, yMax * prog)
        ctx.beginPath(); ctx.moveTo(sx, sy0); ctx.lineTo(sx, sy1); ctx.stroke()
      }
      for (let gy = Math.ceil(yMin); gy <= Math.floor(yMax); gy++) {
        const [sx0, sy] = toScreen(xMin * prog, gy)
        const [sx1] = toScreen(xMax * prog, gy)
        ctx.beginPath(); ctx.moveTo(sx0, sy); ctx.lineTo(sx1, sy); ctx.stroke()
      }
    }

    // Principal X and Y axes
    ctx.strokeStyle = opts.axisColor || PALETTE.chalk
    ctx.lineWidth = 2.4
    const [ax0, ay] = toScreen(xMin * prog, 0)
    const [ax1] = toScreen(xMax * prog, 0)
    ctx.beginPath(); ctx.moveTo(ax0, ay); ctx.lineTo(ax1, ay); ctx.stroke()

    const [bx, by0] = toScreen(0, yMin * prog)
    const [, by1] = toScreen(0, yMax * prog)
    ctx.beginPath(); ctx.moveTo(bx, by0); ctx.lineTo(bx, by1); ctx.stroke()

    // Axis ticks & labels
    if (opts.ticks !== false && prog > 0.6) {
      ctx.globalAlpha = H.smooth(0.6, 1, prog)
      ctx.fillStyle = PALETTE.chalk
      ctx.font = '400 18px "IBM Plex Mono", monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      for (let gx = Math.ceil(xMin); gx <= Math.floor(xMax); gx++) {
        if (gx === 0) continue
        const [sx, sy] = toScreen(gx, 0)
        ctx.beginPath(); ctx.moveTo(sx, sy - 5); ctx.lineTo(sx, sy + 5); ctx.stroke()
        ctx.fillText(String(gx), sx, sy + 10)
      }
      ctx.textAlign = 'right'
      ctx.textBaseline = 'middle'
      for (let gy = Math.ceil(yMin); gy <= Math.floor(yMax); gy++) {
        if (gy === 0) continue
        const [sx, sy] = toScreen(0, gy)
        ctx.beginPath(); ctx.moveTo(sx - 5, sy); ctx.lineTo(sx + 5, sy); ctx.stroke()
        ctx.fillText(String(gy), sx - 10, sy)
      }
    }
    ctx.restore()
    return { toScreen }
  }

  // Progressive mathematical curve plotter fn(x) -> y across [x0, x1]
  function plotCurve(ctx, toScreen, fn, x0, x1, prog = 1, opts = {}) {
    const p = H.clamp(prog)
    if (p <= 0) return []
    const samples = opts.samples ?? 120
    const count = Math.max(2, Math.floor(samples * p))
    const pts = []
    for (let i = 0; i <= count; i++) {
      const u = i / samples
      const mx = H.lerp(x0, x1, u)
      const my = fn(mx)
      if (Number.isFinite(my)) pts.push(toScreen(mx, my))
    }
    if (pts.length < 2) return pts
    ctx.save()
    ctx.strokeStyle = opts.color || PALETTE.blue
    ctx.lineWidth = opts.lineWidth || 4
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    if (opts.glow) {
      ctx.shadowColor = opts.color || PALETTE.blue
      ctx.shadowBlur = opts.glow
    }
    ctx.beginPath()
    pts.forEach((pt, i) => (i ? ctx.lineTo(pt[0], pt[1]) : ctx.moveTo(pt[0], pt[1])))
    ctx.stroke()
    ctx.restore()
    return pts
  }

  // Manim-style crisp math vector from p0 to p1
  function vector(ctx, p0, p1, prog = 1, opts = {}) {
    const p = H.ease.out(H.clamp(prog))
    if (p <= 0) return
    const ex = H.lerp(p0[0], p1[0], p)
    const ey = H.lerp(p0[1], p1[1], p)
    const col = opts.color || PALETTE.gold
    const lw = opts.lineWidth || 4.5
    const ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0])
    const head = opts.headSize || 16

    ctx.save()
    ctx.strokeStyle = col
    ctx.fillStyle = col
    ctx.lineWidth = lw
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(p0[0], p0[1])
    ctx.lineTo(ex - Math.cos(ang) * head * 0.65, ey - Math.sin(ang) * head * 0.65)
    ctx.stroke()

    ctx.translate(ex, ey)
    ctx.rotate(ang)
    ctx.beginPath()
    ctx.moveTo(2, 0)
    ctx.lineTo(-head, -head * 0.55)
    ctx.lineTo(-head * 0.72, 0)
    ctx.lineTo(-head, head * 0.55)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  // Deterministic hand-drawn chalk stroke along points with grainy double pass
  function chalkPath(ctx, pts, prog = 1, opts = {}) {
    const p = H.clamp(prog)
    if (p <= 0 || !pts || pts.length < 2) return
    const n = Math.max(2, Math.ceil(pts.length * p))
    const r = H.rng(opts.seed ?? 3141)
    const col = opts.color || PALETTE.chalk
    const lw = opts.lineWidth || 3.5

    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = H.rgba(col, pass === 0 ? 0.86 : 0.36)
      ctx.lineWidth = pass === 0 ? lw : lw * 1.45
      ctx.beginPath()
      for (let i = 0; i < n; i++) {
        const jx = (r() - 0.5) * (pass === 0 ? 1.4 : 2.8)
        const jy = (r() - 0.5) * (pass === 0 ? 1.4 : 2.8)
        const px = pts[i][0] + jx
        const py = pts[i][1] + jy
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.stroke()
    }
    ctx.restore()
  }

  // Smoothly morph between two equal-length point arrays
  function morphPath(ptsA, ptsB, u) {
    const e = H.ease.inOut(H.clamp(u))
    const len = Math.min(ptsA.length, ptsB.length)
    const out = []
    for (let i = 0; i < len; i++) {
      out.push([H.lerp(ptsA[i][0], ptsB[i][0], e), H.lerp(ptsA[i][1], ptsB[i][1], e)])
    }
    return out
  }

  // Manim-style horizontal curly brace annotation under a span [x0..x1] at y
  function brace(ctx, x0, x1, y, label = '', prog = 1, opts = {}) {
    const p = H.ease.out(H.clamp(prog))
    if (p <= 0) return
    const mid = (x0 + x1) / 2
    const a = H.lerp(mid, x0, p)
    const b = H.lerp(mid, x1, p)
    const depth = opts.depth || 18
    const col = opts.color || PALETTE.chalk

    ctx.save()
    ctx.strokeStyle = col
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.moveTo(a, y)
    ctx.quadraticCurveTo(a, y + depth * 0.6, H.lerp(a, mid, 0.5), y + depth * 0.6)
    ctx.quadraticCurveTo(mid, y + depth * 0.6, mid, y + depth)
    ctx.quadraticCurveTo(mid, y + depth * 0.6, H.lerp(mid, b, 0.5), y + depth * 0.6)
    ctx.quadraticCurveTo(b, y + depth * 0.6, b, y)
    ctx.stroke()

    if (label && p > 0.4) {
      ctx.globalAlpha = H.smooth(0.4, 1, p)
      ctx.fillStyle = opts.labelColor || PALETTE.gold
      ctx.font = opts.font || '600 28px "IBM Plex Mono", monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      ctx.fillText(label, mid, y + depth + 8)
    }
    ctx.restore()
  }

  // Highlighting focus frame around an equation or region
  function calloutBox(ctx, x, y, w, h, prog = 1, opts = {}) {
    const p = H.clamp(prog)
    if (p <= 0) return
    const col = opts.color || PALETTE.gold
    ctx.save()
    ctx.strokeStyle = col
    ctx.fillStyle = H.rgba(col, 0.08 * p)
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.roundRect(x, y, w * p, h, 8)
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.03, 314 + (Math.floor(t * 10) % 4))
    H.vignette(ctx, W, Hh, 0.3, '5,8,12')
  }

  window.CHALK_MATH = {
    PALETTE,
    slate,
    axes,
    plotCurve,
    vector,
    chalkPath,
    morphPath,
    brace,
    calloutBox,
    finish,
  }
})()
