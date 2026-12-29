// Data Chart style engine (Data & Finance).
// Clean broadcast-grade data graphics: bar races with smooth rank swaps, leaderboard tables,
// progressive line charts, count-up hero stats, nice-number axes and source notes.
// No glow, no particles, no crossfades: values grow, rows slide, lines draw.
// Pure deterministic Canvas 2D helpers (time-driven only, no randomness).
;(function () {
  'use strict'
  const TAU = Math.PI * 2

  const PALETTE = {
    bg: '#0d1117',
    panel: '#151b23',
    paper: '#f6f5f1',
    ink: '#f2f4f7',
    inkDark: '#14171c',
    muted: '#8b949e',
    mutedDark: '#5f6670',
    grid: 'rgba(242, 244, 247, 0.08)',
    gridDark: 'rgba(20, 23, 28, 0.09)',
    up: '#2fbf71',
    down: '#e5484d',
    highlight: '#ffb224',
  }

  // Categorical series colours, ordered for maximum adjacent contrast on both backgrounds.
  const SERIES = ['#3e8bff', '#ffb224', '#2fbf71', '#e5484d', '#a879f2', '#18b5c9', '#f2705a', '#9aa4b1']

  function theme(opts = {}) {
    const dark = opts.dark !== false
    return {
      dark,
      bg: opts.bg || (dark ? PALETTE.bg : PALETTE.paper),
      ink: dark ? PALETTE.ink : PALETTE.inkDark,
      muted: dark ? PALETTE.muted : PALETTE.mutedDark,
      grid: dark ? PALETTE.grid : PALETTE.gridDark,
      track: dark ? 'rgba(242,244,247,0.05)' : 'rgba(20,23,28,0.05)',
    }
  }

  function colorFor(name, i, opts = {}) {
    if (opts.colors && opts.colors[name]) return opts.colors[name]
    return SERIES[((i % SERIES.length) + SERIES.length) % SERIES.length]
  }

  // ---------- layout ----------

  // Safe plot rectangles for 16:9 and 9:16. Title band on top, source band at the bottom.
  function layout(W, Hh) {
    const vertical = Hh > W
    const m = Math.round(Math.min(W, Hh) * (vertical ? 0.07 : 0.06))
    const titleH = Math.round(Hh * (vertical ? 0.17 : 0.2))
    const footH = Math.round(Hh * (vertical ? 0.06 : 0.08))
    return {
      vertical,
      margin: m,
      title: { x: m, y: m, w: W - m * 2, h: titleH },
      plot: { x: m, y: m + titleH, w: W - m * 2, h: Hh - m * 2 - titleH - footH },
      foot: { x: m, y: Hh - m - footH, w: W - m * 2, h: footH },
    }
  }

  function canvas(ctx, W, Hh, opts = {}) {
    const th = theme(opts)
    ctx.fillStyle = th.bg
    ctx.fillRect(0, 0, W, Hh)
    return th
  }

  // ---------- numbers ----------

  // 1234567 -> "1.2M" (compact) or "1,234,567"; prefix/suffix for currency and units.
  function formatValue(v, opts = {}) {
    const decimals = opts.decimals ?? 0
    const prefix = opts.prefix || ''
    const suffix = opts.suffix || ''
    const sign = v < 0 ? '-' : opts.signed && v > 0 ? '+' : ''
    const a = Math.abs(v)
    let body
    if (opts.compact) {
      const units = [
        [1e12, 'T'],
        [1e9, 'B'],
        [1e6, 'M'],
        [1e3, 'K'],
      ]
      const u = units.find(([n]) => a >= n)
      body = u ? (a / u[0]).toFixed(opts.compactDecimals ?? 1).replace(/\.0+$/, '') + u[1] : a.toFixed(decimals)
    } else {
      const fixed = a.toFixed(decimals)
      const [int, frac] = fixed.split('.')
      body = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (frac ? '.' + frac : '')
    }
    return sign + prefix + body + suffix
  }

  function countUp(from, to, prog) {
    return H.lerp(from, to, H.ease.out(H.clamp(prog)))
  }

  // Human-friendly axis bounds and tick step (1, 2, 2.5, 5 x 10^n).
  function niceScale(min, max, ticks = 5) {
    if (max === min) max = min + 1
    const raw = (max - min) / Math.max(1, ticks)
    const mag = Math.pow(10, Math.floor(Math.log10(raw)))
    const norm = raw / mag
    const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag
    const lo = Math.floor(min / step) * step
    const hi = Math.ceil(max / step) * step
    const list = []
    for (let v = lo; v <= hi + step * 1e-9; v += step) list.push(+v.toFixed(10))
    return { min: lo, max: hi, step, ticks: list }
  }

  // ---------- keyframed data ----------

  // frames: [{ t, values: { name: number } }] sorted by t. Returns values at time t.
  // Eased per segment by default; pass { ease: 'linear' } for an even pace (e.g. one year per second).
  function interpolateFrames(frames, t, opts = {}) {
    if (!frames.length) return {}
    if (t <= frames[0].t) return { ...frames[0].values }
    const last = frames[frames.length - 1]
    if (t >= last.t) return { ...last.values }
    let i = 0
    while (i < frames.length - 2 && t >= frames[i + 1].t) i++
    const a = frames[i]
    const b = frames[i + 1]
    const f = H.clamp((t - a.t) / (b.t - a.t))
    const k = opts.ease === 'linear' ? f : H.ease.inOut(f)
    const out = {}
    const names = new Set([...Object.keys(a.values), ...Object.keys(b.values)])
    for (const n of names) out[n] = H.lerp(a.values[n] ?? 0, b.values[n] ?? 0, k)
    return out
  }

  function rankOf(values) {
    const names = Object.keys(values).sort((x, y) => values[y] - values[x] || (x < y ? -1 : 1))
    const r = {}
    names.forEach((n, i) => (r[n] = i))
    return r
  }

  // Sorted rows with a continuous `pos` (fractional rank) so rows slide instead of jumping.
  // `swap` is how long (seconds) a rank change takes once the order flips.
  function rankedRows(frames, t, opts = {}) {
    const swap = opts.swap ?? 0.45
    const values = interpolateFrames(frames, t, opts)
    const now = rankOf(values)
    const order = Object.keys(frames[0]?.values || values)
    for (const n of Object.keys(values)) if (!order.includes(n)) order.push(n)
    const rows = Object.keys(values).map((name) => ({
      name,
      value: values[name],
      rank: now[name],
      pos: slidePos(frames, t, name, swap, opts),
      index: order.indexOf(name), // stable colour index, independent of rank
    }))
    rows.sort((a, b) => a.pos - b.pos)
    return rows
  }

  // Average the rank over the trailing `swap` window: continuous, deterministic, settles on integers.
  function slidePos(frames, t, name, swap, opts = {}) {
    if (swap <= 0) return rankOf(interpolateFrames(frames, t, opts))[name]
    const N = 8
    let sum = 0
    for (let i = 0; i < N; i++) sum += rankOf(interpolateFrames(frames, t - (swap * i) / (N - 1), opts))[name]
    return sum / N
  }

  // ---------- text ----------

  function title(ctx, L, text, sub, prog = 1, opts = {}) {
    const th = theme(opts)
    const p = H.ease.out(H.clamp(prog))
    if (p <= 0) return
    const r = L.title
    let size = opts.size || Math.round(r.h * (L.vertical ? 0.34 : 0.36))
    const subSize = Math.max(22, Math.round(size * 0.42))
    ctx.save()
    ctx.font = `800 ${size}px "Inter", sans-serif`
    const tw = ctx.measureText(text).width
    if (tw > r.w) size = Math.max(24, Math.floor((size * r.w) / tw))
    ctx.beginPath()
    ctx.rect(r.x - 4, r.y, r.w + 8, r.h)
    ctx.clip()
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillStyle = th.ink
    ctx.font = `800 ${size}px "Inter", sans-serif`
    ctx.fillText(text, r.x, r.y + (1 - p) * size * 1.3, r.w)
    if (sub) {
      ctx.globalAlpha = H.smooth(0.4, 1, p)
      ctx.fillStyle = th.muted
      ctx.font = `600 ${subSize}px "Inter", sans-serif`
      ctx.fillText(sub, r.x, r.y + size * 1.22, r.w)
    }
    ctx.restore()
  }

  function sourceNote(ctx, L, text, opts = {}) {
    const th = theme(opts)
    const r = L.foot
    ctx.save()
    ctx.fillStyle = th.muted
    ctx.font = `400 ${opts.size || Math.max(18, Math.round(Math.min(r.h * 0.36, r.w * 0.03)))}px "IBM Plex Mono", monospace`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'bottom'
    ctx.fillText(text, r.x, r.y + r.h, opts.handle ? r.w * 0.58 : r.w)
    if (opts.handle) {
      ctx.textAlign = 'right'
      ctx.fillText(opts.handle, r.x + r.w, r.y + r.h)
    }
    ctx.restore()
  }

  // Big hero number with a count-up and a caption underneath.
  function bigStat(ctx, x, y, value, label, prog = 1, opts = {}) {
    const th = theme(opts)
    const p = H.clamp(prog)
    if (p <= 0) return
    const size = opts.size || 140
    const shown = countUp(opts.from ?? 0, value, p)
    ctx.save()
    ctx.textAlign = opts.align || 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = opts.color || th.ink
    ctx.font = `800 ${size}px "Inter", sans-serif`
    ctx.fillText(formatValue(shown, opts.format), x, y)
    if (label) {
      ctx.globalAlpha = H.smooth(0.5, 1, p)
      ctx.fillStyle = th.muted
      ctx.font = `600 ${Math.max(24, Math.round(size * 0.22))}px "Inter", sans-serif`
      ctx.fillText(label, x, y + size * 0.42)
    }
    if (opts.delta != null) {
      ctx.globalAlpha = H.smooth(0.7, 1, p)
      const up = opts.delta >= 0
      ctx.fillStyle = up ? PALETTE.up : PALETTE.down
      ctx.font = `700 ${Math.max(24, Math.round(size * 0.24))}px "IBM Plex Mono", monospace`
      ctx.fillText((up ? '▲ ' : '▼ ') + formatValue(Math.abs(opts.delta), opts.deltaFormat || { suffix: '%', decimals: 1 }), x, y - size * 0.95)
    }
    ctx.restore()
  }

  // ---------- axes ----------

  // Hairline value gridlines with tick labels; orientation 'x' (bar race) or 'y' (line chart).
  function valueAxis(ctx, rect, scale, opts = {}) {
    const th = theme(opts)
    const base = opts.axisFormat || opts.format || { compact: true }
    const fmt = opts.axisFormat ? base : { ...base, decimals: Number.isInteger(scale.step) ? 0 : base.decimals }
    const horizontal = (opts.orientation || 'y') === 'x'
    ctx.save()
    ctx.strokeStyle = th.grid
    ctx.lineWidth = 1
    ctx.fillStyle = th.muted
    ctx.font = `400 ${opts.size || 20}px "IBM Plex Mono", monospace`
    for (const v of scale.ticks) {
      const f = (v - scale.min) / (scale.max - scale.min)
      ctx.beginPath()
      if (horizontal) {
        const x = rect.x + f * rect.w
        ctx.moveTo(x, rect.y)
        ctx.lineTo(x, rect.y + rect.h)
        ctx.stroke()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'bottom'
        ctx.fillText(formatValue(v, fmt), x, rect.y - 6)
      } else {
        const y = rect.y + rect.h - f * rect.h
        ctx.moveTo(rect.x, y)
        ctx.lineTo(rect.x + rect.w, y)
        ctx.stroke()
        ctx.textAlign = 'left'
        ctx.textBaseline = 'bottom'
        ctx.fillText(formatValue(v, fmt), rect.x, y - 4)
      }
    }
    ctx.restore()
  }

  // ---------- charts ----------

  // Horizontal bar race. Bars grow with the data, rows slide when ranks swap, the axis rescales smoothly.
  function barRace(ctx, rect, frames, t, opts = {}) {
    const th = theme(opts)
    const top = opts.top || 8
    const rows = rankedRows(frames, t, opts)
    const visible = rows.filter((r) => r.pos < top + 0.999)
    const maxV = Math.max(1, ...rows.map((r) => r.value))
    const scale = opts.fixedMax ? niceScale(0, opts.fixedMax, 4) : niceScale(0, maxV * 1.05, 4)
    const tall = rect.h > rect.w
    const tick = opts.size || Math.max(20, Math.round(rect.w * (tall ? 0.03 : 0.022)))
    const labelW = Math.round(rect.w * (opts.labelRatio ?? (tall ? 0.3 : 0.22)))
    const head = tick + 12
    const periodSize = Math.round(Math.min(rect.h * 0.14, rect.w * (tall ? 0.18 : 0.13)))
    const band = opts.period && tall ? Math.round(periodSize * 1.15) : 0
    const plot = { x: rect.x + labelW, y: rect.y + head, w: rect.w - labelW - Math.round(rect.w * (tall ? 0.17 : 0.12)), h: rect.h - head - band }
    const rowH = plot.h / top
    const barH = rowH * (tall ? 0.6 : 0.7)
    if (opts.axis !== false) valueAxis(ctx, plot, scale, { ...opts, size: tick, orientation: 'x' })

    // Big period label sits behind the bars (drawn first), bottom-right, as in broadcast bar races.
    if (opts.period) drawPeriod(ctx, rect, opts.period, t, { size: periodSize, alpha: tall ? 0.8 : 0.55, color: th.muted })

    const labelSize = opts.labelSize || Math.max(22, Math.round(Math.min(barH * 0.42, labelW * 0.16)))
    // With a period band reserved (tall frames), keep rows leaving the top-N out of the band.
    ctx.save()
    if (band) {
      ctx.beginPath()
      ctx.rect(rect.x, rect.y, rect.w, head + plot.h)
      ctx.clip()
    }
    const bar = { plot, barH, labelW, labelSize, ink: th.ink }
    for (const r of visible) {
      const y = plot.y + r.pos * rowH + (rowH - barH) / 2
      const w = Math.max(0, (r.value / scale.max) * plot.w)
      drawBarRow(ctx, r, y, w, H.clamp(top - r.pos), bar, opts)
    }
    ctx.restore()
    return rows
  }

  // Big period label (e.g. the year), bottom-right of rect.
  function drawPeriod(ctx, rect, period, t, o) {
    const label = typeof period === 'function' ? period(t) : String(period)
    ctx.save()
    ctx.fillStyle = o.color
    ctx.globalAlpha = o.alpha
    ctx.font = `800 ${o.size}px "Inter", sans-serif`
    ctx.textAlign = 'right'
    ctx.textBaseline = 'bottom'
    ctx.fillText(label, rect.x + rect.w, rect.y + rect.h)
    ctx.restore()
  }

  // One bar-race row: the bar, its name to the left and its value at the bar's end.
  function drawBarRow(ctx, r, y, w, fade, bar, opts) {
    const { plot, barH, labelW, labelSize, ink } = bar
    ctx.save()
    ctx.globalAlpha = fade
    ctx.fillStyle = colorFor(r.name, r.index, opts)
    ctx.beginPath()
    ctx.roundRect(plot.x, y, w, barH, Math.min(6, barH / 4))
    ctx.fill()
    if (opts.highlight === r.name) {
      ctx.strokeStyle = ink
      ctx.lineWidth = 3
      ctx.stroke()
    }
    ctx.fillStyle = ink
    ctx.font = `700 ${labelSize}px "Inter", sans-serif`
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillText(r.name, plot.x - 14, y + barH / 2, labelW - 20)
    ctx.textAlign = 'left'
    ctx.font = `600 ${labelSize}px "IBM Plex Mono", monospace`
    ctx.fillText(formatValue(r.value, opts.format || { compact: true }), plot.x + w + 12, y + barH / 2)
    ctx.restore()
  }

  // Leaderboard table: rank, name, value, movement arrow. Same ranking engine as barRace.
  function leaderboard(ctx, rect, frames, t, opts = {}) {
    const th = theme(opts)
    const top = opts.top || 6
    const rows = rankedRows(frames, t, opts)
    const startRank = rankOf(frames[0].values)
    const rowH = rect.h / top
    const size = opts.size || Math.max(24, Math.round(Math.min(rowH * 0.42, rect.w * 0.06)))
    for (const r of rows) {
      if (r.pos >= top + 0.999) continue
      const y = rect.y + r.pos * rowH
      const fade = H.clamp(top - r.pos)
      ctx.save()
      ctx.globalAlpha = fade
      ctx.fillStyle = opts.highlight === r.name ? H.rgba(PALETTE.highlight, 0.16) : th.track
      ctx.beginPath()
      ctx.roundRect(rect.x, y + rowH * 0.08, rect.w, rowH * 0.84, 10)
      ctx.fill()
      const cy = y + rowH / 2
      ctx.textBaseline = 'middle'
      ctx.fillStyle = th.muted
      ctx.font = `700 ${size}px "IBM Plex Mono", monospace`
      ctx.textAlign = 'left'
      ctx.fillText(String(r.rank + 1).padStart(2, '0'), rect.x + 20, cy)
      ctx.fillStyle = colorFor(r.name, r.index, opts)
      ctx.beginPath()
      ctx.arc(rect.x + 20 + size * 2.1, cy, size * 0.22, 0, TAU)
      ctx.fill()
      ctx.fillStyle = th.ink
      ctx.font = `700 ${size}px "Inter", sans-serif`
      ctx.fillText(r.name, rect.x + 20 + size * 2.7, cy, rect.w - size * 9)
      ctx.textAlign = 'right'
      ctx.font = `600 ${size}px "IBM Plex Mono", monospace`
      ctx.fillText(formatValue(r.value, opts.format || { compact: true }), rect.x + rect.w - 20 - size * 1.4, cy)
      const moved = startRank[r.name] - r.rank
      if (moved !== 0) {
        ctx.fillStyle = moved > 0 ? PALETTE.up : PALETTE.down
        ctx.fillText(moved > 0 ? '▲' : '▼', rect.x + rect.w - 20, cy)
      }
      ctx.restore()
    }
    return rows
  }

  // Progressive line chart. series: [{ name, points: [[x, y], ...] }]; prog 0..1 draws left to right.
  function lineChart(ctx, rect, series, prog = 1, opts = {}) {
    const th = theme(opts)
    const p = H.clamp(prog)
    const xs = series.flatMap((s) => s.points.map((q) => q[0]))
    const ys = series.flatMap((s) => s.points.map((q) => q[1]))
    const xMin = Math.min(...xs)
    const xMax = Math.max(...xs)
    const ys0 = opts.zero === false ? Math.min(...ys) : Math.min(0, ...ys)
    const scale = niceScale(ys0, Math.max(...ys), opts.ticks || 4)
    const plot = { x: rect.x, y: rect.y, w: rect.w - Math.round(rect.w * 0.14), h: rect.h }
    if (opts.axis !== false) valueAxis(ctx, plot, scale, { ...opts, orientation: 'y' })
    const px = (x) => plot.x + ((x - xMin) / (xMax - xMin || 1)) * plot.w
    const py = (y) => plot.y + plot.h - ((y - scale.min) / (scale.max - scale.min)) * plot.h
    const xCut = H.lerp(xMin, xMax, H.ease.inOut(p))
    const ends = []
    series.forEach((s, i) => {
      const col = s.color || colorFor(s.name, i, opts)
      ctx.save()
      ctx.strokeStyle = col
      ctx.lineWidth = opts.lineWidth || 5
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      ctx.beginPath()
      let end = null
      for (let k = 0; k < s.points.length; k++) {
        const [x, y] = s.points[k]
        if (x <= xCut) {
          k === 0 ? ctx.moveTo(px(x), py(y)) : ctx.lineTo(px(x), py(y))
          end = [x, y]
        } else {
          const [x0, y0] = s.points[k - 1] || s.points[k]
          const f = (xCut - x0) / (x - x0 || 1)
          const yi = H.lerp(y0, y, f)
          if (k > 0) ctx.lineTo(px(xCut), py(yi))
          end = [xCut, yi]
          break
        }
      }
      ctx.stroke()
      if (end && p > 0) {
        ctx.fillStyle = col
        ctx.beginPath()
        ctx.arc(px(end[0]), py(end[1]), (opts.lineWidth || 5) * 1.6, 0, TAU)
        ctx.fill()
        ctx.font = `700 ${opts.labelSize || 22}px "Inter", sans-serif`
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        ctx.fillText(`${s.name} ${formatValue(end[1], opts.format || { compact: true })}`, px(end[0]) + 14, py(end[1]))
      }
      ctx.restore()
      ends.push(end)
    })
    if (opts.xLabels) {
      ctx.save()
      ctx.fillStyle = th.muted
      ctx.font = `400 ${opts.size || 18}px "IBM Plex Mono", monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      for (const [x, label] of opts.xLabels) ctx.fillText(label, px(x), plot.y + plot.h + 8)
      ctx.restore()
    }
    return { scale, ends, px, py }
  }

  // Subtle print grain only; data graphics stay crisp.
  function finish(ctx, W, Hh, t = 0, opts = {}) {
    H.grain(ctx, W, Hh, opts.grain ?? 0.012, 4211 + (Math.floor(t * 8) % 4))
  }

  window.STATS = {
    PALETTE,
    SERIES,
    theme,
    colorFor,
    layout,
    canvas,
    formatValue,
    countUp,
    niceScale,
    interpolateFrames,
    rankOf,
    rankedRows,
    title,
    sourceNote,
    bigStat,
    valueAxis,
    barRace,
    leaderboard,
    lineChart,
    finish,
  }
})()
