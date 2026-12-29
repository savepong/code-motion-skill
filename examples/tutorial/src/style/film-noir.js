// Film Noir Documentary style engine (Investigative Archive / 16mm Chiaroscuro).
// High-contrast monochrome lighting, Venetian-blind shadow bands, animated black redaction bars,
// archival evidence dossier cards, impact rubber stamps, and 16mm scratches, flicker & grain.
;(function () {
  'use strict'

  const PALETTE = {
    black: '#0c0c0e',
    charcoal: '#1b1b1f',
    silver: '#d8d5cc',
    paper: '#ece7da',
    ink: '#141416',
    crimson: '#c92a2a',
    amber: '#d99b26',
  }

  // Chiaroscuro spotlight backdrop
  function backdrop(ctx, W, Hh, opts = {}) {
    const cx = opts.lightX ?? W * 0.5
    const cy = opts.lightY ?? Hh * 0.42
    ctx.fillStyle = PALETTE.black
    ctx.fillRect(0, 0, W, Hh)
    const g = ctx.createRadialGradient(cx, cy, 20, cx, cy, Math.max(W, Hh) * 0.72)
    g.addColorStop(0, opts.centerColor || '#2c2c32')
    g.addColorStop(0.55, '#141418')
    g.addColorStop(1, '#050507')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, Hh)
  }

  // Diagonal Venetian-blind noir shadow bars
  function blinds(ctx, W, Hh, opts = {}) {
    const count = opts.count ?? 9
    const angle = opts.angle ?? -0.22
    const alpha = opts.alpha ?? 0.34
    const diag = Math.hypot(W, Hh)
    const step = diag / count
    ctx.save()
    ctx.translate(W / 2, Hh / 2)
    ctx.rotate(angle)
    ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`
    for (let y = -diag; y < diag; y += step) {
      ctx.fillRect(-diag, y, diag * 2, step * 0.46)
    }
    ctx.restore()
  }

  // Animated black redaction bar (prog 0..1 sweeps across or peels away if reveal=true)
  function redaction(ctx, x, y, w, h, prog = 1, opts = {}) {
    const p = H.ease.out(H.clamp(prog))
    ctx.save()
    ctx.fillStyle = opts.color || PALETTE.black
    if (opts.reveal) {
      const rx = x + w * p
      const rw = w * (1 - p)
      if (rw > 0.5) ctx.fillRect(rx, y, rw, h)
    } else {
      if (p > 0.005) ctx.fillRect(x, y, w * p, h)
    }
    ctx.restore()
  }

  // Archival case-file / evidence dossier card
  function evidenceCard(ctx, x, y, w, h, title, lines = [], opts = {}) {
    ctx.save()
    ctx.translate(x + w / 2, y + h / 2)
    ctx.rotate(opts.angle ?? -0.02)

    ctx.shadowColor = 'rgba(0,0,0,0.65)'
    ctx.shadowBlur = 24
    ctx.shadowOffsetY = 10
    ctx.fillStyle = opts.bg || PALETTE.paper
    ctx.fillRect(-w / 2, -h / 2, w, h)
    ctx.shadowBlur = 0
    ctx.shadowOffsetY = 0

    // Top classification bar
    ctx.fillStyle = PALETTE.ink
    ctx.fillRect(-w / 2, -h / 2, w, 46)
    ctx.fillStyle = PALETTE.paper
    ctx.font = '700 22px "Space Mono", monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(title.toUpperCase(), -w / 2 + 18, -h / 2 + 23)

    // Typewriter body lines
    ctx.fillStyle = PALETTE.ink
    const baseFont = opts.font || '400 22px "IBM Plex Mono", monospace'
    const szMatch = /(^|\s)(\d+(?:\.\d+)?)px\b/i.exec(baseFont)
    let baseSz = szMatch ? Number(szMatch[2]) : 22
    const hasThai = lines.some((l) => /[\u0E00-\u0E7F]/.test(l))
    const lineMult = hasThai ? 1.85 : 1.55
    const minLineMult = hasThai ? 1.35 : 1.15
    const availH = Math.max(24, h - 76)
    const maxLineH = lines.length > 0 ? Math.floor(availH / lines.length) : 44
    if (!opts.lineHeight && lines.length > 1 && maxLineH < Math.ceil(baseSz * minLineMult)) {
      baseSz = Math.max(12, Math.floor(maxLineH / minLineMult))
    }
    const minLineH = Math.ceil(baseSz * minLineMult)
    const desiredLineH = Math.max(minLineH, Math.round(baseSz * lineMult))
    const lineH = opts.lineHeight || Math.max(minLineH, Math.min(maxLineH, desiredLineH))
    const sizedBaseFont = baseFont.replace(/(^|\s)(\d+(?:\.\d+)?)px\b/i, `$1${baseSz}px`)
    ctx.textBaseline = 'top'
    lines.forEach((line, i) => {
      let sz = baseSz
      ctx.font = sizedBaseFont
      while (sz > 12 && ctx.measureText(line).width > w - 44) {
        sz -= 1
        ctx.font = baseFont.replace(/(^|\s)(\d+(?:\.\d+)?)px\b/i, `$1${sz}px`)
      }
      ctx.fillText(line, -w / 2 + 22, -h / 2 + 64 + i * lineH)
    })
    ctx.restore()
  }

  // Rotated rubber-stamp impact ("CLASSIFIED", "REDACTED", "VERIFIED")
  function stamp(ctx, cx, cy, text, prog = 1, opts = {}) {
    const p = H.clamp(prog)
    if (p <= 0) return
    const scale = H.lerp(1.75, 1.0, H.ease.out(p))
    const col = opts.color || PALETTE.crimson
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(opts.angle ?? -0.14)
    ctx.scale(scale, scale)
    ctx.globalAlpha = Math.min(0.92, p * 1.4)
    ctx.font = opts.font || '400 42px "Archivo Black", sans-serif'
    const w = ctx.measureText(text).width + 34
    const h = opts.h || 62

    ctx.strokeStyle = col
    ctx.lineWidth = 5
    ctx.strokeRect(-w / 2, -h / 2, w, h)
    ctx.lineWidth = 1.6
    ctx.strokeRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10)
    ctx.fillStyle = col
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 0, 2)
    ctx.restore()
  }

  // 16mm film scratches, subtle gate flicker, letterbox bars (optional), heavy grain & vignette
  function finish(ctx, W, Hh, t = 0, opts = {}) {
    const frame = Math.floor(t * 24)
    const r = H.rng(`noir-${frame}`)
    ctx.save()
    // Subtle projector exposure flicker
    const flicker = (r() - 0.5) * 0.045
    if (flicker > 0) {
      ctx.fillStyle = `rgba(255,250,240,${flicker.toFixed(3)})`
      ctx.fillRect(0, 0, W, Hh)
    }
    // Vertical 16mm emulsion scratches
    const scratches = opts.scratches ?? 3
    for (let i = 0; i < scratches; i++) {
      if (r.chance(0.45)) {
        const sx = r() * W
        ctx.strokeStyle = `rgba(240,238,230,${r.range(0.06, 0.2).toFixed(2)})`
        ctx.lineWidth = r.range(0.6, 1.6)
        ctx.beginPath()
        ctx.moveTo(sx, 0)
        ctx.lineTo(sx + r.range(-3, 3), Hh)
        ctx.stroke()
      }
    }
    if (opts.letterbox) {
      const barH = Math.round(Hh * 0.085)
      ctx.fillStyle = '#000000'
      ctx.fillRect(0, 0, W, barH)
      ctx.fillRect(0, Hh - barH, W, barH)
    }
    ctx.restore()
    H.grain(ctx, W, Hh, opts.grain ?? 0.065, 1600 + (frame % 12))
    H.vignette(ctx, W, Hh, opts.vignette ?? 0.55, '0,0,0')
  }

  window.NOIR = {
    PALETTE,
    backdrop,
    blinds,
    redaction,
    evidenceCard,
    stamp,
    finish,
  }
})()
