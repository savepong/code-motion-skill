// Pixel Art / 16-Bit RPG style engine (Tech & Retro Gaming).
// Switchable retro palettes (snes, gameboy, pico8), Bayer-dithered pixel skies, double-bordered RPG
// dialog windows with typewriter text & bouncing cursor, retro stat bars, bitmap sprites, and pixel wipes.
;(function () {
  'use strict'

  const PALETTES = {
    snes: { bg: '#161733', sky: '#2a3366', panel: '#18245c', border: '#f4f6ff', ink: '#ffffff', gold: '#ffd94a', hp: '#46e06b', mp: '#3cc5ff', alert: '#ff5268' },
    gameboy: { bg: '#0f380f', sky: '#306230', panel: '#0f380f', border: '#9bbc0f', ink: '#9bbc0f', gold: '#8bac0f', hp: '#9bbc0f', mp: '#8bac0f', alert: '#306230' },
    pico8: { bg: '#1d2b53', sky: '#29adff', panel: '#000000', border: '#fff1e8', ink: '#fff1e8', gold: '#ffec27', hp: '#00e436', mp: '#29adff', alert: '#ff004d' },
  }

  const BAYER4 = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
  ]

  function palette(name = 'snes') {
    return PALETTES[name] || PALETTES.snes
  }

  // Ordered Bayer-dithered pixel-art sky gradient
  function ditherSky(ctx, W, Hh, opts = {}) {
    const pal = palette(opts.palette)
    const px = opts.pixelSize ?? 8
    const cTop = H.hex(opts.top || pal.bg)
    const cBot = H.hex(opts.bottom || pal.sky)
    const topStr = H.rgba(cTop)
    const botStr = H.rgba(cBot)

    ctx.save()
    ctx.fillStyle = topStr
    ctx.fillRect(0, 0, W, Hh)
    ctx.fillStyle = botStr
    const cols = Math.ceil(W / px)
    const rows = Math.ceil(Hh / px)
    for (let ry = 0; ry < rows; ry++) {
      const grad = ry / Math.max(1, rows - 1)
      for (let rx = 0; rx < cols; rx++) {
        const thresh = (BAYER4[ry & 3][rx & 3] + 0.5) / 16
        if (grad > thresh) ctx.fillRect(rx * px, ry * px, px, px)
      }
    }
    ctx.restore()
  }

  // Classic 16-bit RPG double-bordered dialog box with speaker tag & typewriter text
  function dialogBox(ctx, x, y, w, h, lines = [], prog = 1, t = 0, opts = {}) {
    const pal = palette(opts.palette)
    const px = opts.pixelSize ?? 4
    ctx.save()
    // Outer black shadow
    ctx.fillStyle = 'rgba(0,0,0,0.45)'
    ctx.fillRect(x + px * 2, y + px * 2, w, h)

    // Panel body & crisp pixel double border
    ctx.fillStyle = opts.bg || pal.panel
    ctx.fillRect(x, y, w, h)
    ctx.strokeStyle = pal.border
    ctx.lineWidth = px
    ctx.strokeRect(x + px / 2, y + px / 2, w - px, h - px)
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'
    ctx.strokeRect(x + px * 1.5, y + px * 1.5, w - px * 3, h - px * 3)

    if (opts.speaker) {
      ctx.font = '400 24px "Silkscreen", monospace'
      const sw = ctx.measureText(opts.speaker).width + 32
      ctx.fillStyle = pal.panel
      ctx.fillRect(x + 20, y - 22, sw, 36)
      ctx.strokeStyle = pal.border
      ctx.lineWidth = px
      ctx.strokeRect(x + 20, y - 22, sw, 36)
      ctx.fillStyle = pal.gold
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(opts.speaker, x + 36, y - 4)
    }

    const total = lines.reduce((sum, l) => sum + l.length, 0)
    let budget = Math.floor(total * H.clamp(prog))
    ctx.font = opts.font || '400 28px "Silkscreen", "VT323", monospace'
    ctx.fillStyle = pal.ink
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    const lineH = opts.lineHeight || 40
    lines.forEach((line, i) => {
      if (budget <= 0 && i > 0) return
      const shown = line.slice(0, Math.max(0, budget))
      budget -= line.length
      ctx.fillText(shown, x + 28, y + 26 + i * lineH)
    })

    // Bouncing triangle continue indicator
    if (prog >= 0.99) {
      const bob = Math.floor(Math.sin(t * 7) * 2) * 3
      const cx = x + w - 28
      const cy = y + h - 22 + bob
      ctx.fillStyle = pal.gold
      ctx.beginPath()
      ctx.moveTo(cx - 10, cy - 6)
      ctx.lineTo(cx + 10, cy - 6)
      ctx.lineTo(cx, cy + 8)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
  }

  // Pixel-art RPG HP/XP stat bar
  function statBar(ctx, x, y, w, h, ratio, label = '', opts = {}) {
    const pal = palette(opts.palette)
    const v = H.clamp(ratio)
    ctx.save()
    if (label) {
      ctx.fillStyle = pal.gold
      ctx.font = '400 20px "Silkscreen", monospace'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'bottom'
      ctx.fillText(label, x, y - 6)
    }
    ctx.fillStyle = '#080a12'
    ctx.fillRect(x, y, w, h)
    ctx.strokeStyle = pal.border
    ctx.lineWidth = 3
    ctx.strokeRect(x, y, w, h)
    const innerW = Math.floor((w - 8) * v)
    if (innerW > 0) {
      ctx.fillStyle = opts.color || pal.hp
      ctx.fillRect(x + 4, y + 4, innerW, h - 8)
      ctx.fillStyle = 'rgba(255,255,255,0.28)'
      ctx.fillRect(x + 4, y + 4, innerW, Math.max(2, (h - 8) * 0.3))
    }
    ctx.restore()
  }

  // Render a string-grid pixel sprite: grid = string[], colorMap = { '#': '#ff004d', ... }
  function sprite(ctx, x, y, grid, colorMap, scale = 8) {
    if (!grid || !grid.length) return
    ctx.save()
    for (let row = 0; row < grid.length; row++) {
      const line = grid[row]
      for (let col = 0; col < line.length; col++) {
        const ch = line[col]
        const color = colorMap[ch]
        if (!color) continue
        ctx.fillStyle = color
        ctx.fillRect(Math.round(x + col * scale), Math.round(y + row * scale), scale, scale)
      }
    }
    ctx.restore()
  }

  // Checkerboard pixel wipe transition (prog 0..1)
  function pixelWipe(ctx, W, Hh, prog, opts = {}) {
    const p = H.clamp(prog)
    if (p <= 0) return
    const cell = opts.cell ?? 40
    ctx.save()
    ctx.fillStyle = opts.color || '#000000'
    for (let y = 0; y < Hh; y += cell) {
      for (let x = 0; x < W; x += cell) {
        const delay = ((x / W) * 0.55 + (y / Hh) * 0.25)
        const s = H.clamp((p - delay) / 0.35)
        if (s <= 0) continue
        const sz = cell * s
        ctx.fillRect(x + (cell - sz) / 2, y + (cell - sz) / 2, sz, sz)
      }
    }
    ctx.restore()
  }

  function finish(ctx, W, Hh, opts = {}) {
    if (opts.scanlines !== false) {
      ctx.save()
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)'
      for (let y = 0; y < Hh; y += 4) ctx.fillRect(0, y, W, 1)
      ctx.restore()
    }
    H.vignette(ctx, W, Hh, opts.vignette ?? 0.25, '0,0,0')
  }

  window.PIXEL = {
    PALETTES,
    palette,
    ditherSky,
    dialogBox,
    statBar,
    sprite,
    pixelWipe,
    finish,
  }
})()
