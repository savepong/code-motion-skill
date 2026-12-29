// Art Deco / Golden Luxury style engine (1920s Gatsby / Cinema Title Card).
// Velvet obsidian & emerald-noir backdrops, radiating geometric gold sunbursts, symmetrical stepped
// Deco corner frames, brushed metallic gold display typography, and floating champagne shimmer motes.
;(function () {
  'use strict'
  const TAU = Math.PI * 2

  const PALETTE = {
    obsidian: '#0b0c10',
    emerald: '#0c2422',
    goldLight: '#fff0b8',
    gold: '#d4af37',
    goldDark: '#8b6914',
    cream: '#f7efe0',
    crimson: '#9e232b',
  }

  function goldGrad(ctx, x0, y0, x1, y1) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1)
    g.addColorStop(0, PALETTE.goldDark)
    g.addColorStop(0.28, PALETTE.gold)
    g.addColorStop(0.5, PALETTE.goldLight)
    g.addColorStop(0.74, PALETTE.gold)
    g.addColorStop(1, PALETTE.goldDark)
    return g
  }

  function backdrop(ctx, W, Hh, opts = {}) {
    const g = ctx.createRadialGradient(W / 2, Hh * 0.45, 20, W / 2, Hh / 2, Math.max(W, Hh) * 0.72)
    g.addColorStop(0, opts.emerald ? '#143c37' : '#1b1c24')
    g.addColorStop(0.65, opts.emerald ? PALETTE.emerald : '#0e0f14')
    g.addColorStop(1, '#050507')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, Hh)
  }

  // Radiating geometric Art Deco gold sunburst rays
  function sunburst(ctx, cx, cy, R, t = 0, opts = {}) {
    const rays = opts.rays ?? 24
    const rot = t * (opts.speed ?? 0.04)
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(rot)
    for (let i = 0; i < rays; i++) {
      const a0 = (i / rays) * TAU
      const a1 = a0 + (TAU / rays) * 0.32
      const g = ctx.createLinearGradient(0, 0, Math.cos(a0) * R, Math.sin(a0) * R)
      g.addColorStop(0, H.rgba(PALETTE.goldLight, opts.alpha ?? 0.22))
      g.addColorStop(0.6, H.rgba(PALETTE.gold, (opts.alpha ?? 0.22) * 0.45))
      g.addColorStop(1, H.rgba(PALETTE.gold, 0))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.arc(0, 0, R, a0, a1)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
  }

  // Symmetrical stepped Art Deco double metallic border frame
  function decoFrame(ctx, W, Hh, opts = {}) {
    const m = opts.margin ?? 34
    const step = opts.step ?? 22
    const g = goldGrad(ctx, m, m, W - m, Hh - m)

    ctx.save()
    ctx.strokeStyle = g
    ctx.lineWidth = 3
    ctx.strokeRect(m, m, W - m * 2, Hh - m * 2)
    ctx.lineWidth = 1.4
    ctx.strokeRect(m + 9, m + 9, W - (m + 9) * 2, Hh - (m + 9) * 2)

    // Stepped Deco corner chevrons
    const corners = [
      [m, m, 1, 1],
      [W - m, m, -1, 1],
      [m, Hh - m, 1, -1],
      [W - m, Hh - m, -1, -1],
    ]
    ctx.lineWidth = 2.4
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath()
      ctx.moveTo(cx + dx * step * 2.2, cy)
      ctx.lineTo(cx + dx * step * 2.2, cy + dy * step * 0.9)
      ctx.lineTo(cx + dx * step * 0.9, cy + dy * step * 0.9)
      ctx.lineTo(cx + dx * step * 0.9, cy + dy * step * 2.2)
      ctx.lineTo(cx, cy + dy * step * 2.2)
      ctx.stroke()
    }
    ctx.restore()
  }

  // Geometric diamond Art Deco divider rule
  function divider(ctx, cx, y, w, prog = 1) {
    const p = H.ease.out(H.clamp(prog))
    if (p <= 0) return
    const hw = (w * p) / 2
    ctx.save()
    const g = goldGrad(ctx, cx - hw, y, cx + hw, y)
    ctx.strokeStyle = g
    ctx.fillStyle = g
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.moveTo(cx - hw, y)
    ctx.lineTo(cx + hw, y)
    ctx.stroke()

    const d = 10 * p
    ctx.beginPath()
    ctx.moveTo(cx, y - d)
    ctx.lineTo(cx + d * 1.5, y)
    ctx.lineTo(cx, y + d)
    ctx.lineTo(cx - d * 1.5, y)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  // Brushed metallic gold Art Deco display title
  function goldText(ctx, text, cx, cy, opts = {}) {
    const size = opts.size || 68
    ctx.save()
    ctx.font = opts.font || `700 ${size}px Georgia, serif`
    ctx.textAlign = opts.align || 'center'
    ctx.textBaseline = 'middle'
    const g = goldGrad(ctx, cx - size * 3, cy - size * 0.5, cx + size * 3, cy + size * 0.5)
    ctx.shadowColor = 'rgba(212, 175, 55, 0.35)'
    ctx.shadowBlur = opts.glow ?? 16
    ctx.fillStyle = g
    ctx.fillText(text.toUpperCase(), cx, cy)
    ctx.restore()
  }

  // Rising champagne gold shimmer particles
  function shimmer(ctx, W, Hh, t = 0, opts = {}) {
    const count = opts.count ?? 40
    const r = H.rng(opts.seed ?? 1925)
    ctx.save()
    for (let i = 0; i < count; i++) {
      const x = (r() * W + Math.sin(t * 0.6 + i) * 18 + W) % W
      const y = ((Hh - (r() * Hh + t * r.range(14, 34))) % Hh + Hh) % Hh
      const rad = r.range(1.2, 3.2)
      const alpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 3 + i * 2.1))
      ctx.fillStyle = H.rgba(PALETTE.goldLight, alpha)
      ctx.beginPath()
      ctx.arc(x, y, rad, 0, TAU)
      ctx.fill()
    }
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.028, 1925 + (Math.floor(t * 10) % 4))
    H.vignette(ctx, W, Hh, 0.42, '4,4,6')
  }

  window.DECO = {
    PALETTE,
    goldGrad,
    backdrop,
    sunburst,
    decoFrame,
    divider,
    goldText,
    shimmer,
    finish,
  }
})()
