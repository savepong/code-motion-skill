// Whiteboard Marker style engine (Hand-Drawn Dry-Erase / Sketchbook).
// Bright enamel whiteboard with subtle ghosted marker smudges, deterministic hand-jittered marker
// strokes, sketch rectangles & ellipses, chisel-tip highlighter sweeps, pastel sticky notes, and eraser wipes.
;(function () {
  'use strict'
  const TAU = Math.PI * 2
  const BOARD_CACHE = new Map()

  const PALETTE = {
    board: '#f7f8fa',
    ink: '#1a1e26',
    blue: '#1c64f2',
    red: '#e02424',
    green: '#0e9f6e',
    orange: '#ff5a1f',
    highlight: '#fde047',
    stickyYellow: '#fef08a',
    stickyPink: '#fbcfe8',
    stickyBlue: '#bfdbfe',
  }

  function buildBoard(W, Hh) {
    const key = `${W}x${Hh}`
    if (BOARD_CACHE.has(key)) return BOARD_CACHE.get(key)
    const cv = H.layer(W, Hh)
    const ctx = cv.getContext('2d')
    if (!ctx) return cv
    ctx.fillStyle = PALETTE.board
    ctx.fillRect(0, 0, W, Hh)

    // Subtle overhead room reflection sheen
    const sheen = ctx.createLinearGradient(0, 0, W, Hh)
    sheen.addColorStop(0, 'rgba(255,255,255,0.65)')
    sheen.addColorStop(0.4, 'rgba(230,236,245,0.12)')
    sheen.addColorStop(1, 'rgba(210,220,234,0.28)')
    ctx.fillStyle = sheen
    ctx.fillRect(0, 0, W, Hh)

    // Faint ghosted dry-erase smudges
    const r = H.rng(551)
    for (let i = 0; i < 14; i++) {
      const x = r() * W
      const y = r() * Hh
      const rad = r.range(60, 180)
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
      g.addColorStop(0, 'rgba(130, 145, 165, 0.032)')
      g.addColorStop(1, 'rgba(130, 145, 165, 0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, rad, 0, TAU)
      ctx.fill()
    }
    BOARD_CACHE.set(key, cv)
    return cv
  }

  function board(ctx, W, Hh) {
    ctx.drawImage(buildBoard(W, Hh), 0, 0)
  }

  // Deterministic hand-drawn dry-erase marker path with progressive draw-on
  function markerPath(ctx, pts, prog = 1, opts = {}) {
    const p = H.clamp(prog)
    if (p <= 0 || !pts || pts.length < 2) return null
    const col = opts.color || PALETTE.ink
    const lw = opts.lineWidth || 5
    const jitter = opts.jitter ?? 1.8
    const r = H.rng(opts.seed ?? 99)

    // Subdivide segments for organic hand wobble
    const dense = []
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1]
      const segs = Math.max(4, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 24))
      for (let s = 0; s < segs; s++) {
        const u = s / segs
        dense.push([H.lerp(a[0], b[0], u) + (r() - 0.5) * jitter, H.lerp(a[1], b[1], u) + (r() - 0.5) * jitter])
      }
    }
    dense.push(pts[pts.length - 1])

    const count = Math.max(2, Math.floor(dense.length * p))
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = col
    ctx.lineWidth = lw
    ctx.beginPath()
    for (let i = 0; i < count; i++) {
      if (i === 0) ctx.moveTo(dense[i][0], dense[i][1])
      else ctx.lineTo(dense[i][0], dense[i][1])
    }
    ctx.stroke()

    // Dry-erase ink pooling sheen
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'
    ctx.lineWidth = Math.max(1, lw * 0.25)
    ctx.stroke()
    ctx.restore()
    return dense[count - 1]
  }

  function markerRect(ctx, x, y, w, h, prog = 1, opts = {}) {
    const pts = [
      [x, y], [x + w, y + 1], [x + w - 1, y + h], [x + 1, y + h - 1], [x, y + 2],
    ]
    return markerPath(ctx, pts, prog, opts)
  }

  function markerCircle(ctx, cx, cy, rx, ry = rx, prog = 1, opts = {}) {
    const steps = 36
    const pts = []
    for (let i = 0; i <= steps; i++) {
      const a = -Math.PI / 2 + (i / steps) * (TAU + 0.16)
      pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry])
    }
    return markerPath(ctx, pts, prog, opts)
  }

  function markerArrow(ctx, a, b, prog = 1, opts = {}) {
    const p = H.clamp(prog)
    if (p <= 0) return
    const shaftP = H.clamp(p / 0.8)
    const tip = markerPath(ctx, [a, b], shaftP, opts)
    if (p > 0.72 && tip) {
      const hp = H.clamp((p - 0.72) / 0.28)
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0])
      const sz = (opts.headSize || 20) * hp
      const p1 = [b[0] - Math.cos(ang - 0.55) * sz, b[1] - Math.sin(ang - 0.55) * sz]
      const p2 = [b[0] - Math.cos(ang + 0.55) * sz, b[1] - Math.sin(ang + 0.55) * sz]
      markerPath(ctx, [p1, b, p2], 1, Object.assign({}, opts, { seed: (opts.seed ?? 99) + 7 }))
    }
  }

  function highlight(ctx, x, y, w, h, prog = 1, color = PALETTE.highlight) {
    const p = H.ease.out(H.clamp(prog))
    if (p <= 0) return
    ctx.save()
    ctx.globalCompositeOperation = 'multiply'
    ctx.fillStyle = H.rgba(color, 0.7)
    ctx.beginPath()
    ctx.roundRect(x, y, w * p, h, 6)
    ctx.fill()
    ctx.restore()
  }

  function stickyNote(ctx, x, y, w, h, text, opts = {}) {
    const bg = opts.bg || PALETTE.stickyYellow
    const angle = opts.angle ?? -0.04
    ctx.save()
    ctx.translate(x + w / 2, y + h / 2)
    ctx.rotate(angle)
    ctx.shadowColor = 'rgba(15, 23, 42, 0.22)'
    ctx.shadowBlur = 16
    ctx.shadowOffsetY = 8
    ctx.fillStyle = bg
    ctx.fillRect(-w / 2, -h / 2, w, h)
    ctx.shadowBlur = 0
    ctx.shadowOffsetY = 0
    ctx.fillStyle = 'rgba(0,0,0,0.06)'
    ctx.fillRect(-w / 2, -h / 2, w, 16)
    ctx.fillStyle = opts.color || PALETTE.ink
    ctx.font = opts.font || '400 28px "Patrick Hand", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 0, 8)
    ctx.restore()
  }

  // Felt-eraser wipe clearing the whiteboard left-to-right
  function eraserWipe(ctx, W, Hh, prog) {
    const p = H.ease.inOut(H.clamp(prog))
    if (p <= 0) return
    const x = W * p
    ctx.save()
    ctx.fillStyle = PALETTE.board
    ctx.fillRect(0, 0, x, Hh)
    ctx.fillStyle = 'rgba(160, 175, 195, 0.2)'
    ctx.fillRect(x - 14, 0, 20, Hh)
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.015, 551 + (Math.floor(t * 8) % 4))
    H.vignette(ctx, W, Hh, 0.1, '30,40,60')
  }

  window.WHITEBOARD = {
    PALETTE,
    board,
    markerPath,
    markerRect,
    markerCircle,
    markerArrow,
    highlight,
    stickyNote,
    eraserWipe,
    finish,
  }
})()
