// Swiss Grid / Bauhaus Kinetic style engine (Design & Editorial).
// International Typographic Style: modular gridlines, Bauhaus primary geometry (vermilion, cobalt,
// cadmium yellow), hard-clipped kinetic type reveals, mechanical split-flap counters, and Swiss poster rules.
;(function () {
  'use strict'
  const TAU = Math.PI * 2

  const PALETTE = {
    paper: '#f4f1ea',
    dark: '#111215',
    ink: '#121316',
    red: '#e52521',
    blue: '#1548c7',
    yellow: '#f6c700',
    muted: '#6c6a63',
    grid: 'rgba(18, 19, 22, 0.11)',
    gridDark: 'rgba(244, 241, 234, 0.12)',
  }

  function canvas(ctx, W, Hh, opts = {}) {
    const dark = !!opts.dark
    ctx.fillStyle = opts.bg || (dark ? PALETTE.dark : PALETTE.paper)
    ctx.fillRect(0, 0, W, Hh)
    if (opts.grid !== false) {
      grid(ctx, W, Hh, {
        cols: opts.cols || 12,
        rows: opts.rows || 6,
        margin: opts.margin ?? 48,
        color: dark ? PALETTE.gridDark : PALETTE.grid,
      })
    }
  }

  function grid(ctx, W, Hh, opts = {}) {
    const cols = opts.cols || 12
    const rows = opts.rows || 6
    const m = opts.margin ?? 48
    const gw = W - m * 2
    const gh = Hh - m * 2
    ctx.save()
    ctx.strokeStyle = opts.color || PALETTE.grid
    ctx.lineWidth = 1
    for (let i = 0; i <= cols; i++) {
      const x = m + (gw * i) / cols
      ctx.beginPath()
      ctx.moveTo(x, m)
      ctx.lineTo(x, Hh - m)
      ctx.stroke()
    }
    for (let j = 0; j <= rows; j++) {
      const y = m + (gh * j) / rows
      ctx.beginPath()
      ctx.moveTo(m, y)
      ctx.lineTo(W - m, y)
      ctx.stroke()
    }
    ctx.restore()
  }

  // Bauhaus primary geometric block: 'circle' | 'rect' | 'triangle' | 'quarter'
  function geoBlock(ctx, kind, x, y, size, color = PALETTE.red, opts = {}) {
    const prog = H.ease.out(H.clamp(opts.prog ?? 1))
    if (prog <= 0) return
    const rot = opts.rot ?? 0
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(rot)
    ctx.scale(prog, prog)
    ctx.fillStyle = color
    if (kind === 'circle') {
      ctx.beginPath()
      ctx.arc(0, 0, size / 2, 0, TAU)
      ctx.fill()
    } else if (kind === 'triangle') {
      ctx.beginPath()
      ctx.moveTo(0, -size / 2)
      ctx.lineTo(size / 2, size / 2)
      ctx.lineTo(-size / 2, size / 2)
      ctx.closePath()
      ctx.fill()
    } else if (kind === 'quarter') {
      ctx.beginPath()
      ctx.moveTo(-size / 2, size / 2)
      ctx.arc(-size / 2, size / 2, size, -Math.PI / 2, 0)
      ctx.closePath()
      ctx.fill()
    } else {
      ctx.fillRect(-size / 2, -size / 2, size, opts.height ?? size)
    }
    ctx.restore()
  }

  // Hard-clipped Swiss kinetic type mask (text slides up cleanly from behind an invisible baseline)
  function kineticMask(ctx, text, x, y, prog = 1, opts = {}) {
    const p = H.ease.out(H.clamp(prog))
    if (p <= 0) return
    const size = opts.size || 72
    const weight = opts.weight || 800
    const align = opts.align || 'left'
    ctx.save()
    ctx.font = opts.font || `${weight} ${size}px "Inter", sans-serif`
    const tw = ctx.measureText(text).width + 24
    const clipX = align === 'center' ? x - tw / 2 : align === 'right' ? x - tw : x - 8
    const boxH = size * 1.25
    ctx.beginPath()
    ctx.rect(clipX, y - boxH * 0.55, tw + 16, boxH)
    ctx.clip()

    ctx.fillStyle = opts.color || PALETTE.ink
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.fillText(text, x, y + (1 - p) * boxH)
    ctx.restore()
  }

  // Mechanical split-flap numeric/text counter cell
  function splitFlap(ctx, cx, cy, w, h, label, opts = {}) {
    const bg = opts.bg || PALETTE.dark
    const fg = opts.color || PALETTE.paper
    ctx.save()
    ctx.translate(cx, cy)
    ctx.fillStyle = bg
    ctx.beginPath()
    ctx.roundRect(-w / 2, -h / 2, w, h, 8)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.06)'
    ctx.beginPath()
    ctx.roundRect(-w / 2, -h / 2, w, h / 2, [8, 8, 0, 0])
    ctx.fill()

    ctx.fillStyle = fg
    ctx.font = opts.font || `800 ${Math.round(h * 0.58)}px "IBM Plex Mono", monospace`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(label), 0, 2)

    // Center mechanical split hinge line
    ctx.strokeStyle = 'rgba(0,0,0,0.65)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(-w / 2, 0)
    ctx.lineTo(w / 2, 0)
    ctx.stroke()
    ctx.restore()
  }

  // Heavy Swiss typographic rule bar with optional index number and caption
  function ruleBar(ctx, x, y, w, indexText = '', label = '', prog = 1, opts = {}) {
    const p = H.ease.out(H.clamp(prog))
    if (p <= 0) return
    const col = opts.color || PALETTE.ink
    ctx.save()
    ctx.fillStyle = col
    ctx.fillRect(x, y, w * p, opts.thickness || 6)
    if (p > 0.35) {
      ctx.globalAlpha = H.smooth(0.35, 1, p)
      ctx.font = '700 20px "IBM Plex Mono", monospace'
      ctx.textBaseline = 'top'
      if (indexText) {
        ctx.fillStyle = opts.accent || PALETTE.red
        ctx.textAlign = 'left'
        ctx.fillText(indexText, x, y + 12)
      }
      if (label) {
        ctx.fillStyle = col
        ctx.textAlign = 'right'
        ctx.fillText(label.toUpperCase(), x + w, y + 12)
      }
    }
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.022, 1923 + (Math.floor(t * 8) % 4))
    H.vignette(ctx, W, Hh, 0.12, '20,18,15')
  }

  window.SWISS = {
    PALETTE,
    canvas,
    grid,
    geoBlock,
    kineticMask,
    splitFlap,
    ruleBar,
    finish,
  }
})()
