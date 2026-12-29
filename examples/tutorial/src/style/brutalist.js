// Neo-Brutalist Social Reels style engine (High-Retention Shorts / TikTok / Reels).
// Acid-lime, electric-yellow, hot-magenta, and stark monochrome blocks with hard offset drop shadows,
// kinetic word-slam impact headlines, scrolling marquee ribbons, starburst sticker badges, and chunky bars.
;(function () {
  'use strict'
  const TAU = Math.PI * 2

  const PALETTE = {
    bg: '#f7f5ed',
    black: '#0c0c0e',
    white: '#ffffff',
    lime: '#d9ff00',
    yellow: '#ffe600',
    magenta: '#ff2e93',
    cyan: '#00e5ff',
    orange: '#ff5c00',
  }

  function backdrop(ctx, W, Hh, opts = {}) {
    ctx.fillStyle = opts.bg || PALETTE.bg
    ctx.fillRect(0, 0, W, Hh)
    if (opts.dots !== false) {
      const step = opts.dotStep || 28
      ctx.fillStyle = opts.dotColor || 'rgba(12, 12, 14, 0.12)'
      for (let y = step / 2; y < Hh; y += step) {
        for (let x = step / 2; x < W; x += step) {
          ctx.beginPath()
          ctx.arc(x, y, 2, 0, TAU)
          ctx.fill()
        }
      }
    }
  }

  // Neo-brutalist thick-bordered card with solid hard offset shadow
  function card(ctx, x, y, w, h, opts = {}) {
    const off = opts.shadow ?? 8
    const r = opts.radius ?? 0
    ctx.save()
    ctx.fillStyle = opts.shadowColor || PALETTE.black
    ctx.beginPath()
    ctx.roundRect(x + off, y + off, w, h, r)
    ctx.fill()

    ctx.fillStyle = opts.bg || PALETTE.white
    ctx.strokeStyle = opts.border || PALETTE.black
    ctx.lineWidth = opts.lineWidth ?? 4
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }

  // High-impact word slam with overshoot bounce and hard shadow offset
  function wordSlam(ctx, text, cx, cy, prog = 1, opts = {}) {
    const p = H.clamp(prog)
    if (p <= 0) return
    const scale = H.lerp(1.65, 1.0, H.ease.back(p))
    const size = opts.size || 78
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(opts.angle ?? 0)
    ctx.scale(scale, scale)
    ctx.font = opts.font || `400 ${size}px "Archivo Black", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    if (opts.pill) {
      const tw = ctx.measureText(text).width + 44
      const th = size * 1.3
      card(ctx, -tw / 2, -th / 2, tw, th, { bg: opts.pillBg || PALETTE.lime, shadow: 8 })
    }

    ctx.fillStyle = PALETTE.black
    ctx.fillText(text, 5, 5)
    ctx.lineWidth = 6
    ctx.strokeStyle = PALETTE.black
    ctx.strokeText(text, 0, 0)
    ctx.fillStyle = opts.color || (opts.pill ? PALETTE.black : PALETTE.lime)
    ctx.fillText(text, 0, 0)
    ctx.restore()
  }

  // Continuous scrolling marquee tape ribbon (horizontal or tilted)
  function marquee(ctx, W, y, h, phrase, t = 0, opts = {}) {
    const speed = opts.speed ?? 140
    const bg = opts.bg || PALETTE.black
    const fg = opts.color || PALETTE.lime
    ctx.save()
    ctx.translate(W / 2, y + h / 2)
    ctx.rotate(opts.angle ?? 0)
    const span = W * 1.4
    ctx.fillStyle = bg
    ctx.fillRect(-span / 2, -h / 2, span, h)
    ctx.strokeStyle = PALETTE.black
    ctx.lineWidth = 4
    ctx.strokeRect(-span / 2, -h / 2, span, h)

    ctx.font = opts.font || `400 ${Math.round(h * 0.56)}px "Archivo Black", sans-serif`
    ctx.fillStyle = fg
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const token = `${phrase.toUpperCase()}  ★  `
    const tw = Math.max(80, ctx.measureText(token).width)
    const off = ((t * speed) % tw + tw) % tw
    for (let x = -span / 2 - tw; x < span / 2 + tw; x += tw) {
      ctx.fillText(token, x - off, 2)
    }
    ctx.restore()
  }

  // Starburst spiky sticker badge ("NEW!", "10X", "FREE")
  function sticker(ctx, cx, cy, r, text, opts = {}) {
    const spikes = opts.spikes ?? 12
    const inner = r * 0.78
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(opts.angle ?? -0.15)

    const traceStar = (ox, oy) => {
      ctx.beginPath()
      for (let i = 0; i < spikes * 2; i++) {
        const rad = i % 2 === 0 ? r : inner
        const a = (i * Math.PI) / spikes
        const px = ox + Math.cos(a) * rad
        const py = oy + Math.sin(a) * rad
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
    }

    traceStar(6, 6)
    ctx.fillStyle = PALETTE.black
    ctx.fill()

    traceStar(0, 0)
    ctx.fillStyle = opts.bg || PALETTE.magenta
    ctx.fill()
    ctx.strokeStyle = PALETTE.black
    ctx.lineWidth = 4
    ctx.stroke()

    ctx.fillStyle = opts.color || PALETTE.white
    ctx.font = opts.font || `400 ${Math.round(r * 0.42)}px "Archivo Black", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 0, 2)
    ctx.restore()
  }

  // Chunky outlined neo-brutalist progress bar
  function chunkyBar(ctx, x, y, w, h, ratio, opts = {}) {
    const v = H.clamp(ratio)
    card(ctx, x, y, w, h, { bg: PALETTE.white, shadow: 6 })
    if (v > 0.005) {
      ctx.save()
      ctx.fillStyle = opts.color || PALETTE.cyan
      ctx.fillRect(x + 3, y + 3, (w - 6) * v, h - 6)
      ctx.restore()
    }
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.025, 2026 + (Math.floor(t * 12) % 4))
  }

  window.BRUTAL = {
    PALETTE,
    backdrop,
    card,
    wordSlam,
    marquee,
    sticker,
    chunkyBar,
    finish,
  }
})()
