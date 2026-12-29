// Financial Data Journal style engine (FT / Economist / WSJ Data Journalism).
// Salmon-tinted or ivory broadsheet paper, authoritative editorial mastheads with signature red tab,
// animated bar & line charts with callout pins, scrolling market ticker tape, and editorial pull quotes.
;(function () {
  'use strict'
  const TAU = Math.PI * 2
  const PAGE_CACHE = new Map()

  const PALETTE = {
    salmon: '#fff1e5',
    ivory: '#faf7f0',
    ink: '#1a1918',
    muted: '#66605c',
    rule: '#d6cbc0',
    crimson: '#d62828',
    navy: '#0d4f8b',
    teal: '#0d7680',
    amber: '#c87d1a',
    green: '#168a53',
  }

  function buildPage(W, Hh, bg) {
    const key = `${W}x${Hh}|${bg}`
    if (PAGE_CACHE.has(key)) return PAGE_CACHE.get(key)
    const cv = H.layer(W, Hh)
    const ctx = cv.getContext('2d')
    if (!ctx) return cv
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, W, Hh)
    const r = H.rng(1888)
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle = `rgba(90,72,54,${r.range(0.02, 0.06)})`
      ctx.fillRect(r() * W, r() * Hh, r.range(1, 2.2), r.range(1, 1.8))
    }
    PAGE_CACHE.set(key, cv)
    return cv
  }

  function page(ctx, W, Hh, opts = {}) {
    const bg = opts.ivory ? PALETTE.ivory : opts.bg || PALETTE.salmon
    ctx.drawImage(buildPage(W, Hh, bg), 0, 0)
  }

  // Editorial masthead header with Economist-style crimson tab + double hairline rule
  function masthead(ctx, W, title, section = 'MARKETS & DATA', dateStr = '', opts = {}) {
    const m = opts.margin ?? 56
    const y = opts.y ?? 42
    ctx.save()
    ctx.fillStyle = opts.accent || PALETTE.crimson
    ctx.fillRect(m, y, 72, 10)

    ctx.fillStyle = opts.accent || PALETTE.crimson
    ctx.font = '700 18px "IBM Plex Mono", monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(section.toUpperCase(), m + 86, y - 4)

    if (dateStr) {
      ctx.fillStyle = PALETTE.muted
      ctx.textAlign = 'right'
      ctx.fillText(dateStr, W - m, y - 4)
    }

    ctx.fillStyle = PALETTE.ink
    ctx.font = opts.font || '700 44px Georgia, serif'
    ctx.textAlign = 'left'
    ctx.fillText(title, m, y + 22)

    const ruleY = y + 80
    ctx.fillStyle = PALETTE.ink
    ctx.fillRect(m, ruleY, W - m * 2, 2.5)
    ctx.fillStyle = PALETTE.rule
    ctx.fillRect(m, ruleY + 6, W - m * 2, 1)
    ctx.restore()
  }

  // Animated editorial bar chart: items = [{ label, value, color? }, ...]
  function barChart(ctx, x, y, w, h, items, prog = 1, opts = {}) {
    if (!items || items.length === 0) return
    const p = H.ease.out(H.clamp(prog))
    const maxVal = opts.maxVal || Math.max(...items.map((it) => Math.abs(it.value)), 1)
    const gap = opts.gap ?? 18
    const barW = (w - gap * (items.length - 1)) / items.length
    const baseY = y + h - 36

    ctx.save()
    // Subtle horizontal gridlines
    ctx.strokeStyle = PALETTE.rule
    ctx.lineWidth = 1
    for (let i = 0; i <= 4; i++) {
      const gy = y + ((baseY - y) * i) / 4
      ctx.beginPath()
      ctx.moveTo(x, gy)
      ctx.lineTo(x + w, gy)
      ctx.stroke()
    }

    items.forEach((it, idx) => {
      const bx = x + idx * (barW + gap)
      const bh = ((Math.max(0, it.value) / maxVal) * (baseY - y - 24)) * p
      ctx.fillStyle = it.color || (idx === items.length - 1 ? PALETTE.crimson : PALETTE.navy)
      ctx.fillRect(bx, baseY - bh, barW, bh)

      ctx.fillStyle = PALETTE.ink
      ctx.font = '600 18px "IBM Plex Mono", monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'bottom'
      const valText = opts.format ? opts.format(it.value * p) : `${Math.round(it.value * p)}`
      ctx.fillText(valText, bx + barW / 2, baseY - bh - 6)

      ctx.fillStyle = PALETTE.muted
      ctx.textBaseline = 'top'
      ctx.fillText(it.label, bx + barW / 2, baseY + 10)
    })

    ctx.strokeStyle = PALETTE.ink
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(x, baseY)
    ctx.lineTo(x + w, baseY)
    ctx.stroke()
    ctx.restore()
  }

  // Animated editorial line + soft area trend chart: values = number[]
  function lineChart(ctx, x, y, w, h, values, prog = 1, opts = {}) {
    if (!values || values.length < 2) return null
    const p = H.clamp(prog)
    if (p <= 0) return null
    const minV = opts.minVal ?? Math.min(...values)
    const maxV = opts.maxVal ?? Math.max(...values)
    const span = Math.max(1e-6, maxV - minV)
    const col = opts.color || PALETTE.crimson

    const pts = values.map((v, i) => [
      x + (w * i) / (values.length - 1),
      y + h - ((v - minV) / span) * h,
    ])
    const segs = pts.length - 1
    const exact = p * segs
    const i0 = Math.floor(exact)
    const frac = exact - i0
    const vis = pts.slice(0, i0 + 1)
    if (i0 < segs) {
      vis.push([H.lerp(pts[i0][0], pts[i0 + 1][0], frac), H.lerp(pts[i0][1], pts[i0 + 1][1], frac)])
    }

    ctx.save()
    // Gridlines
    ctx.strokeStyle = PALETTE.rule
    ctx.lineWidth = 1
    for (let i = 0; i <= 3; i++) {
      const gy = y + (h * i) / 3
      ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + w, gy); ctx.stroke()
    }

    // Soft tinted area fill
    if (opts.area !== false && vis.length >= 2) {
      const g = ctx.createLinearGradient(0, y, 0, y + h)
      g.addColorStop(0, H.rgba(col, 0.24))
      g.addColorStop(1, H.rgba(col, 0))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(vis[0][0], y + h)
      vis.forEach((pt) => ctx.lineTo(pt[0], pt[1]))
      ctx.lineTo(vis[vis.length - 1][0], y + h)
      ctx.closePath()
      ctx.fill()
    }

    ctx.strokeStyle = col
    ctx.lineWidth = opts.lineWidth || 4
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.beginPath()
    vis.forEach((pt, i) => (i ? ctx.lineTo(pt[0], pt[1]) : ctx.moveTo(pt[0], pt[1])))
    ctx.stroke()

    const tip = vis[vis.length - 1]
    ctx.fillStyle = col
    ctx.beginPath()
    ctx.arc(tip[0], tip[1], 6.5, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = PALETTE.salmon
    ctx.lineWidth = 2.5
    ctx.stroke()
    ctx.restore()
    return tip
  }

  // Scrolling bottom financial ticker tape: items = [{ sym, val, delta }, ...]
  function ticker(ctx, W, y, h, items, t = 0, opts = {}) {
    if (!items || items.length === 0) return
    const speed = opts.speed ?? 110
    ctx.save()
    ctx.fillStyle = opts.bg || PALETTE.ink
    ctx.fillRect(0, y, W, h)
    ctx.font = '700 20px "IBM Plex Mono", monospace'
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'

    const unitW = opts.itemWidth || 260
    const totalW = unitW * items.length
    const shift = (t * speed) % totalW
    for (let rep = -1; rep <= Math.ceil(W / totalW) + 1; rep++) {
      items.forEach((it, idx) => {
        const ix = rep * totalW + idx * unitW - shift
        if (ix + unitW < -20 || ix > W + 20) return
        const pos = String(it.delta || '').startsWith('+')
        ctx.fillStyle = '#ffffff'
        ctx.fillText(it.sym, ix + 16, y + h / 2)
        ctx.fillStyle = PALETTE.rule
        ctx.fillText(it.val, ix + 96, y + h / 2)
        ctx.fillStyle = pos ? '#4ade80' : '#f87171'
        ctx.fillText(it.delta || '', ix + 178, y + h / 2)
      })
    }
    ctx.restore()
  }

  // Authoritative editorial pull-quote / stat callout box
  function pullQuote(ctx, x, y, w, h, headline, sub = '', opts = {}) {
    ctx.save()
    ctx.fillStyle = opts.bg || '#ffffff'
    ctx.fillRect(x, y, w, h)
    ctx.fillStyle = opts.accent || PALETTE.crimson
    ctx.fillRect(x, y, 7, h)
    ctx.strokeStyle = PALETTE.rule
    ctx.lineWidth = 1.2
    ctx.strokeRect(x, y, w, h)

    ctx.fillStyle = PALETTE.ink
    ctx.font = opts.font || '700 32px Georgia, serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(headline, x + 24, y + 18)
    if (sub) {
      ctx.fillStyle = PALETTE.muted
      ctx.font = '600 20px "IBM Plex Mono", monospace'
      ctx.fillText(sub, x + 24, y + 66)
    }
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.024, 1888 + (Math.floor(t * 8) % 4))
    H.vignette(ctx, W, Hh, 0.14, '50,36,22')
  }

  window.JOURNAL = {
    PALETTE,
    page,
    masthead,
    barChart,
    lineChart,
    ticker,
    pullQuote,
    finish,
  }
})()
