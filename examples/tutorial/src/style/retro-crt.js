// Retro CRT / Terminal style engine (Phosphor Monitor / 80s Computer Display).
// Switchable phosphor themes (green, amber, ice, dos), curved CRT backdrop, typewriter terminal stream,
// ASCII block progress bars, RGB chromatic aberration text, sync-tear glitch slices, and scanline finish.
;(function () {
  'use strict'

  const THEMES = {
    green: { bg: '#040d06', glow: '#14381c', fg: '#4dff88', dim: '#1f7a3e', accent: '#c9ffd9', warn: '#ffcf5c' },
    amber: { bg: '#100902', glow: '#3a2208', fg: '#ffb338', dim: '#8c5a14', accent: '#ffe7b3', warn: '#ff5e4d' },
    ice: { bg: '#040a14', glow: '#10294a', fg: '#6be6ff', dim: '#246b8c', accent: '#e0fbff', warn: '#ff7096' },
    dos: { bg: '#000084', glow: '#0000b8', fg: '#f4f4f4', dim: '#9ca8ff', accent: '#ffff55', warn: '#ff5555' },
  }

  function theme(name = 'green') {
    return THEMES[name] || THEMES.green
  }

  // CRT phosphor screen glass backdrop
  function screen(ctx, W, Hh, opts = {}) {
    const th = theme(opts.theme)
    ctx.fillStyle = th.bg
    ctx.fillRect(0, 0, W, Hh)
    const g = ctx.createRadialGradient(W / 2, Hh / 2, Math.min(W, Hh) * 0.1, W / 2, Hh / 2, Math.hypot(W, Hh) * 0.58)
    g.addColorStop(0, th.glow)
    g.addColorStop(0.65, th.bg)
    g.addColorStop(1, '#000000')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, Hh)
  }

  // Double-line ASCII/box-drawing terminal frame
  function box(ctx, x, y, w, h, title = '', opts = {}) {
    const th = theme(opts.theme)
    const col = opts.color || th.fg
    ctx.save()
    ctx.fillStyle = opts.fill || H.rgba(th.bg, 0.85)
    ctx.fillRect(x, y, w, h)
    ctx.strokeStyle = col
    ctx.shadowColor = col
    ctx.shadowBlur = opts.glow ?? 10
    ctx.lineWidth = 2
    ctx.strokeRect(x, y, w, h)
    ctx.lineWidth = 1
    ctx.strokeRect(x + 5, y + 5, w - 10, h - 10)

    if (title) {
      ctx.font = opts.titleFont || '700 22px "Space Mono", monospace'
      const tw = ctx.measureText(title).width + 24
      ctx.shadowBlur = 0
      ctx.fillStyle = th.bg
      ctx.fillRect(x + 22, y - 14, tw, 28)
      ctx.fillStyle = th.accent
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(title, x + 34, y)
    }
    ctx.restore()
  }

  // Deterministic typewriter terminal text with blinking block cursor
  function typeLines(ctx, x, y, lines, prog = 1, t = 0, opts = {}) {
    const th = theme(opts.theme)
    const lineH = opts.lineHeight || 38
    const total = lines.reduce((sum, l) => sum + l.length, 0)
    let budget = Math.floor(total * H.clamp(prog))

    ctx.save()
    ctx.font = opts.font || '400 32px "VT323", "IBM Plex Mono", monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillStyle = opts.color || th.fg
    ctx.shadowColor = opts.color || th.fg
    ctx.shadowBlur = opts.glow ?? 8

    let lastX = x
    let lastY = y
    for (let i = 0; i < lines.length; i++) {
      if (budget <= 0 && i > 0) break
      const full = lines[i]
      const shown = full.slice(0, Math.max(0, budget))
      budget -= full.length
      const ly = y + i * lineH
      ctx.fillText(shown, x, ly)
      lastX = x + ctx.measureText(shown).width + 4
      lastY = ly
    }

    // Blinking phosphor cursor
    if (opts.cursor !== false && Math.floor(t * 2.5) % 2 === 0) {
      ctx.fillStyle = th.accent
      ctx.fillRect(lastX, lastY + 4, 14, lineH * 0.72)
    }
    ctx.restore()
  }

  // Segmented ASCII/phosphor progress bar
  function bar(ctx, x, y, w, h, ratio, label = '', opts = {}) {
    const th = theme(opts.theme)
    const segs = opts.segments ?? 20
    const filled = Math.round(H.clamp(ratio) * segs)
    const gap = 4
    const segW = (w - gap * (segs - 1)) / segs
    ctx.save()
    if (label) {
      ctx.font = '600 22px "IBM Plex Mono", monospace'
      ctx.fillStyle = th.accent
      ctx.textAlign = 'left'
      ctx.textBaseline = 'bottom'
      ctx.fillText(label, x, y - 8)
    }
    for (let i = 0; i < segs; i++) {
      ctx.fillStyle = i < filled ? opts.color || th.fg : H.rgba(th.dim, 0.25)
      ctx.fillRect(x + i * (segW + gap), y, segW, h)
    }
    ctx.restore()
  }

  // RGB phosphor chromatic aberration headline
  function chromaText(ctx, text, x, y, opts = {}) {
    const shift = opts.shift ?? 3
    ctx.save()
    ctx.font = opts.font || '400 72px "VT323", "Space Mono", monospace'
    ctx.textAlign = opts.align || 'center'
    ctx.textBaseline = 'middle'
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = 'rgba(255, 60, 80, 0.72)'
    ctx.fillText(text, x - shift, y)
    ctx.fillStyle = 'rgba(60, 255, 140, 0.85)'
    ctx.fillText(text, x, y)
    ctx.fillStyle = 'rgba(60, 170, 255, 0.72)'
    ctx.fillText(text, x + shift, y)
    ctx.restore()
  }

  // Horizontal sync-tear glitch bars (deterministic from time t)
  function glitchBars(ctx, W, Hh, t, intensity = 0.6, opts = {}) {
    if (intensity <= 0.01) return
    const th = theme(opts.theme)
    const r = H.rng(`crt-glitch-${Math.floor(t * 24)}`)
    const count = Math.max(2, Math.round(intensity * 10))
    ctx.save()
    for (let i = 0; i < count; i++) {
      const y = r() * Hh
      const bh = r.range(3, 24)
      ctx.fillStyle = r.chance(0.5) ? H.rgba(th.fg, 0.16 * intensity) : H.rgba(th.accent, 0.22 * intensity)
      ctx.fillRect(0, y, W, bh)
    }
    ctx.restore()
  }

  // Scanlines + subtle rolling refresh bar + phosphor flicker + curved monitor bezel vignette
  function finish(ctx, W, Hh, t = 0, opts = {}) {
    ctx.save()
    const scanStep = opts.scanStep ?? 3
    ctx.fillStyle = `rgba(0, 0, 0, ${opts.scanAlpha ?? 0.28})`
    for (let y = 0; y < Hh; y += scanStep) ctx.fillRect(0, y, W, 1)

    // Subtle rolling CRT refresh band
    const bandY = ((t * 140) % (Hh + 160)) - 80
    const bg = ctx.createLinearGradient(0, bandY - 50, 0, bandY + 50)
    bg.addColorStop(0, 'rgba(255,255,255,0)')
    bg.addColorStop(0.5, 'rgba(255,255,255,0.035)')
    bg.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = bg
    ctx.fillRect(0, bandY - 50, W, 100)
    ctx.restore()

    H.grain(ctx, W, Hh, opts.grain ?? 0.035, 808 + (Math.floor(t * 15) % 6))
    H.vignette(ctx, W, Hh, opts.vignette ?? 0.52, '0,0,0')
  }

  window.CRT = {
    THEMES,
    theme,
    screen,
    box,
    typeLines,
    bar,
    chromaText,
    glitchBars,
    finish,
  }
})()
