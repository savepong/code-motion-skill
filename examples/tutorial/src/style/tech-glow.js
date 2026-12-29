// Tech Glow HUD style engine (Modern SaaS / AI / Developer Explainer).
// Obsidian dark canvas with ambient neon blooms, perspective floor grid, frosted glassmorphism cards,
// luminous bezier data pipes with traveling light packets, terminal/code chrome, and metric bars.
;(function () {
  'use strict'
  const TAU = Math.PI * 2

  const PALETTE = {
    bg: '#060811',
    panel: 'rgba(15, 21, 40, 0.82)',
    cyan: '#22d3ee',
    blue: '#3b82f6',
    violet: '#a855f7',
    emerald: '#34d399',
    amber: '#fbbf24',
    rose: '#fb7185',
    ink: '#f8fafc',
    muted: '#94a3b8',
  }

  function backdrop(ctx, W, Hh, opts = {}) {
    ctx.fillStyle = opts.bg || PALETTE.bg
    ctx.fillRect(0, 0, W, Hh)
    const blooms = opts.blooms || [
      [W * 0.22, Hh * 0.25, Math.max(W, Hh) * 0.45, PALETTE.cyan, 0.14],
      [W * 0.78, Hh * 0.72, Math.max(W, Hh) * 0.48, PALETTE.violet, 0.16],
    ]
    for (const [bx, by, rad, col, alpha] of blooms) {
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, rad)
      g.addColorStop(0, H.rgba(col, alpha))
      g.addColorStop(1, H.rgba(col, 0))
      ctx.fillStyle = g
      ctx.fillRect(bx - rad, by - rad, rad * 2, rad * 2)
    }
  }

  // Perspective glowing floor grid receding to horizonY
  function gridFloor(ctx, W, Hh, t = 0, opts = {}) {
    const hy = opts.horizonY ?? Hh * 0.62
    const col = opts.color || PALETTE.cyan
    const speed = opts.speed ?? 1.2
    const cols = opts.cols ?? 16
    const rows = opts.rows ?? 10
    ctx.save()
    ctx.strokeStyle = H.rgba(col, opts.alpha ?? 0.22)
    ctx.lineWidth = 1.2

    const vpX = W / 2
    for (let i = -cols; i <= cols; i++) {
      const bx = vpX + i * (W / 6)
      ctx.beginPath()
      ctx.moveTo(vpX + i * 24, hy)
      ctx.lineTo(bx, Hh)
      ctx.stroke()
    }
    const scroll = (t * speed) % 1
    for (let j = 0; j < rows; j++) {
      const u = (j + scroll) / rows
      const y = hy + (Hh - hy) * (u * u)
      ctx.strokeStyle = H.rgba(col, (opts.alpha ?? 0.25) * u)
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(W, y)
      ctx.stroke()
    }
    ctx.restore()
  }

  // Frosted dark glassmorphism card with luminous border and top inner highlight
  function glassCard(ctx, x, y, w, h, opts = {}) {
    const r = opts.radius ?? 18
    const accent = opts.accent || PALETTE.cyan
    ctx.save()
    ctx.shadowColor = H.rgba(accent, opts.glowAlpha ?? 0.22)
    ctx.shadowBlur = opts.glow ?? 24
    ctx.fillStyle = opts.bg || PALETTE.panel
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fill()
    ctx.shadowBlur = 0

    const border = ctx.createLinearGradient(x, y, x + w, y + h)
    border.addColorStop(0, H.rgba(accent, 0.72))
    border.addColorStop(0.5, 'rgba(255,255,255,0.16)')
    border.addColorStop(1, H.rgba(opts.accent2 || PALETTE.violet, 0.55))
    ctx.strokeStyle = border
    ctx.lineWidth = opts.lineWidth ?? 1.5
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.stroke()

    const sheen = ctx.createLinearGradient(x, y, x, y + h * 0.4)
    sheen.addColorStop(0, 'rgba(255,255,255,0.08)')
    sheen.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = sheen
    ctx.beginPath()
    ctx.roundRect(x + 1, y + 1, w - 2, h * 0.4, [r, r, 0, 0])
    ctx.fill()
    ctx.restore()
  }

  // Cubic bezier data pipe with traveling glowing data packets
  function dataStream(ctx, p0, p1, p2, p3, t = 0, opts = {}) {
    const col = opts.color || PALETTE.cyan
    const prog = H.clamp(opts.prog ?? 1)
    if (prog <= 0) return
    const pt = (u) => {
      const m = 1 - u
      return [
        m * m * m * p0[0] + 3 * m * m * u * p1[0] + 3 * m * u * u * p2[0] + u * u * u * p3[0],
        m * m * m * p0[1] + 3 * m * m * u * p1[1] + 3 * m * u * u * p2[1] + u * u * u * p3[1],
      ]
    }
    const steps = 32
    ctx.save()
    ctx.strokeStyle = H.rgba(col, 0.42)
    ctx.lineWidth = opts.lineWidth || 3
    ctx.lineCap = 'round'
    ctx.beginPath()
    for (let i = 0; i <= steps; i++) {
      const p = pt((prog * i) / steps)
      if (i === 0) ctx.moveTo(p[0], p[1])
      else ctx.lineTo(p[0], p[1])
    }
    ctx.stroke()

    // Traveling luminous packets
    const packets = opts.packets ?? 2
    for (let k = 0; k < packets; k++) {
      const u = ((t * (opts.speed ?? 0.55) + k / packets) % 1) * prog
      const pos = pt(u)
      const g = ctx.createRadialGradient(pos[0], pos[1], 0, pos[0], pos[1], 14)
      g.addColorStop(0, '#ffffff')
      g.addColorStop(0.35, H.rgba(col, 0.9))
      g.addColorStop(1, H.rgba(col, 0))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(pos[0], pos[1], 14, 0, TAU)
      ctx.fill()
    }
    ctx.restore()
  }

  // Code / terminal glass window with traffic-light dots and progressive syntax lines
  function codeCard(ctx, x, y, w, h, title, lines = [], prog = 1, opts = {}) {
    glassCard(ctx, x, y, w, h, { accent: opts.accent || PALETTE.cyan, radius: 14 })
    ctx.save()
    const headerH = 42
    ctx.fillStyle = 'rgba(255,255,255,0.04)'
    ctx.beginPath()
    ctx.roundRect(x + 1, y + 1, w - 2, headerH, [14, 14, 0, 0])
    ctx.fill()

    const dots = ['#fb7185', '#fbbf24', '#34d399']
    dots.forEach((c, i) => {
      ctx.fillStyle = c
      ctx.beginPath()
      ctx.arc(x + 22 + i * 20, y + headerH / 2, 5.5, 0, TAU)
      ctx.fill()
    })

    ctx.fillStyle = PALETTE.muted
    ctx.font = '600 18px "IBM Plex Mono", monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(title, x + w / 2, y + headerH / 2)

    const lineH = opts.lineHeight || 34
    ctx.font = opts.font || '400 22px "IBM Plex Mono", monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    const totalChars = lines.reduce((sum, l) => sum + l.length, 0)
    let budget = Math.floor(totalChars * H.clamp(prog))
    lines.forEach((line, idx) => {
      if (budget <= 0) return
      const shown = line.slice(0, budget)
      budget -= line.length
      ctx.fillStyle = idx === 0 ? PALETTE.cyan : PALETTE.ink
      ctx.fillText(shown, x + 22, y + headerH + 18 + idx * lineH)
    })
    ctx.restore()
  }

  // Glowing horizontal metric progress bar
  function metricBar(ctx, x, y, w, h, value, label, opts = {}) {
    const v = H.clamp(value)
    const c0 = opts.color || PALETTE.cyan
    const c1 = opts.color2 || PALETTE.violet
    ctx.save()
    if (label) {
      ctx.font = '600 22px "Inter", sans-serif'
      ctx.fillStyle = PALETTE.ink
      ctx.textAlign = 'left'
      ctx.textBaseline = 'bottom'
      ctx.fillText(label, x, y - 8)
    }
    ctx.fillStyle = 'rgba(148, 163, 184, 0.16)'
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, h / 2)
    ctx.fill()

    if (v > 0.005) {
      const g = ctx.createLinearGradient(x, y, x + w * v, y)
      g.addColorStop(0, c0)
      g.addColorStop(1, c1)
      ctx.shadowColor = c0
      ctx.shadowBlur = 14
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.roundRect(x, y, Math.max(h, w * v), h, h / 2)
      ctx.fill()
    }
    ctx.restore()
  }

  function pill(ctx, cx, cy, text, opts = {}) {
    const col = opts.accent || PALETTE.cyan
    ctx.save()
    ctx.font = opts.font || '600 22px "IBM Plex Mono", monospace'
    const w = ctx.measureText(text).width + 32
    const h = opts.h || 42
    ctx.fillStyle = H.rgba(col, 0.14)
    ctx.strokeStyle = H.rgba(col, 0.72)
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.roundRect(cx - w / 2, cy - h / 2, w, h, h / 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = opts.color || PALETTE.ink
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, cx, cy + 1)
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.02, 207 + (Math.floor(t * 12) % 4))
    H.vignette(ctx, W, Hh, 0.34, '2,4,12')
  }

  window.TECH_GLOW = {
    PALETTE,
    backdrop,
    gridFloor,
    glassCard,
    dataStream,
    codeCard,
    metricBar,
    pill,
    finish,
  }
})()
