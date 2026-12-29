// Timeline style engine (Data & Finance).
// Almanac-style history graphics: a dated axis that draws itself, a "now" playhead, events that
// pop off the rule as the playhead reaches them, shaded eras, a rolling odometer day counter,
// and a mirrored versus board. Warm paper, ink rules, one vermilion accent.
// Pure deterministic Canvas 2D helpers (time-driven only, no randomness).
;(function () {
  'use strict'
  const TAU = Math.PI * 2
  const DAY_MS = 86400000

  const PALETTE = {
    paper: '#f3eee4',
    night: '#15140f',
    ink: '#1c1b19',
    inkLight: '#f1ece2',
    muted: '#6f6a60',
    mutedLight: '#a29c90',
    rule: 'rgba(28, 27, 25, 0.16)',
    ruleLight: 'rgba(241, 236, 226, 0.16)',
    accent: '#d9472b',
    blue: '#2c5d8a',
    green: '#3a7d44',
    gold: '#c8922a',
  }

  // Era tints and event colours, ordered so neighbours differ clearly on paper and on night.
  const SERIES = ['#2c5d8a', '#d9472b', '#3a7d44', '#c8922a', '#7a4e8c', '#2a8a86']

  function theme(opts = {}) {
    const dark = !!opts.dark
    return {
      dark,
      bg: opts.bg || (dark ? PALETTE.night : PALETTE.paper),
      ink: dark ? PALETTE.inkLight : PALETTE.ink,
      muted: dark ? PALETTE.mutedLight : PALETTE.muted,
      rule: dark ? PALETTE.ruleLight : PALETTE.rule,
      card: dark ? 'rgba(241,236,226,0.06)' : 'rgba(255,255,255,0.72)',
      accent: opts.accent || PALETTE.accent,
    }
  }

  // ---------- layout ----------

  // 16:9 runs the axis left to right across the middle; 9:16 runs it top to bottom on the left.
  function layout(W, Hh) {
    const vertical = Hh > W
    const m = Math.round(Math.min(W, Hh) * (vertical ? 0.07 : 0.06))
    const titleH = Math.round(Hh * (vertical ? 0.14 : 0.19))
    const footH = Math.round(Hh * (vertical ? 0.05 : 0.08))
    const body = { x: m, y: m + titleH, w: W - m * 2, h: Hh - m * 2 - titleH - footH }
    return {
      vertical,
      margin: m,
      title: { x: m, y: m, w: W - m * 2, h: titleH },
      body,
      // The rule itself: a horizontal line through the body, or a vertical one near its left edge.
      // room: space beside the rule for event cards (each side in 16:9, the right side in 9:16).
      track: vertical
        ? { x: body.x + Math.round(body.w * 0.2), y: body.y, w: 0, h: body.h, room: Math.round(body.w * 0.8) }
        : { x: body.x, y: body.y + Math.round(body.h * 0.5), w: body.w, h: 0, room: Math.round(body.h * 0.5) },
      foot: { x: m, y: Hh - m - footH, w: W - m * 2, h: footH },
    }
  }

  function canvas(ctx, W, Hh, opts = {}) {
    const th = theme(opts)
    ctx.fillStyle = th.bg
    ctx.fillRect(0, 0, W, Hh)
    // Faint ledger lines, like an almanac page.
    const step = Math.round(Math.min(W, Hh) * 0.05)
    ctx.save()
    ctx.strokeStyle = th.dark ? 'rgba(241,236,226,0.025)' : 'rgba(28,27,25,0.035)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let y = step; y < Hh; y += step) {
      ctx.moveTo(0, y + 0.5)
      ctx.lineTo(W, y + 0.5)
    }
    ctx.stroke()
    ctx.restore()
    return th
  }

  // ---------- dates ----------

  // Day numbers (days since 1970-01-01, UTC) make every date comparable and interpolable.
  // Accepts a year (2028 or 2027.5), 'YYYY', 'YYYY-MM', 'YYYY-MM-DD', or { y, m, d }.
  function toDay(v) {
    if (typeof v === 'number') {
      const y = Math.floor(v)
      const start = Date.UTC(y, 0, 1) / DAY_MS
      const len = Date.UTC(y + 1, 0, 1) / DAY_MS - start
      return start + (v - y) * len
    }
    if (v && typeof v === 'object') return Date.UTC(v.y, (v.m || 1) - 1, v.d || 1) / DAY_MS
    const m = /^(-?\d{1,4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/.exec(String(v).trim())
    if (!m) throw new Error('TIMELINE.toDay: unreadable date ' + v)
    const d = new Date(0)
    d.setUTCFullYear(+m[1], (+m[2] || 1) - 1, +m[3] || 1)
    return d.getTime() / DAY_MS
  }

  function daysBetween(a, b) {
    return Math.round(toDay(b) - toDay(a))
  }

  // Fractional year for a day number (2027.5 is mid-2027).
  function yearOf(day) {
    const d = new Date(Math.floor(day) * DAY_MS)
    const y = d.getUTCFullYear()
    const start = Date.UTC(y, 0, 1) / DAY_MS
    const len = Date.UTC(y + 1, 0, 1) / DAY_MS - start
    return y + (day - start) / len
  }

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

  // style: 'year' (2028), 'month' (Mar 2028), 'day' (3 Mar 2028). Negative years print as BCE.
  function formatDate(day, style = 'year') {
    const d = new Date(Math.floor(day) * DAY_MS)
    const y = d.getUTCFullYear()
    const ys = y < 0 ? `${-y} BCE` : String(y)
    if (style === 'month') return `${MONTHS[d.getUTCMonth()]} ${ys}`
    if (style === 'day') return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${ys}`
    return ys
  }

  function formatCount(n) {
    const r = Math.round(n)
    const digits = String(Math.abs(r))
    let out = ''
    for (let i = 0; i < digits.length; i++) {
      if (i > 0 && (digits.length - i) % 3 === 0) out += ','
      out += digits[i]
    }
    return (r < 0 ? '-' : '') + out
  }

  // Year tick label: 1969, or 500 BCE for negative years.
  function yearLabel(y) {
    return y < 0 ? `${-y} BCE` : String(y)
  }

  // ---------- range and mapping ----------

  // A visible window of dates. range(from, to) takes any toDay() input.
  function range(from, to) {
    return { from: toDay(from), to: toDay(to) }
  }

  function lerpRange(a, b, p) {
    const e = H.ease.inOut(H.clamp(p))
    return { from: H.lerp(a.from, b.from, e), to: H.lerp(a.to, b.to, e) }
  }

  // A window of `span` days that keeps `now` at `lead` (0..1) across, clamped inside `full`.
  function follow(full, now, span, lead = 0.62) {
    const total = full.to - full.from
    if (span >= total) return { from: full.from, to: full.to }
    const from = H.clamp(toDay(now) - span * lead, full.from, full.to - span)
    return { from, to: from + span }
  }

  // Screen position (x for 16:9, y for 9:16) of a date on the track.
  // Plain numbers are years here (2027.5), as everywhere in the public API; day numbers stay internal.
  function posOf(track, rg, date) {
    return posDay(track, rg, toDay(date))
  }

  function posDay(track, rg, day) {
    const f = (day - rg.from) / (rg.to - rg.from || 1)
    return track.w ? track.x + f * track.w : track.y + f * track.h
  }

  // Year tick step for a visible span, in years: 1, 2, 5, 10, 20, 25, 50, 100...
  function yearStep(spanYears, maxTicks = 8) {
    const raw = Math.max(spanYears / maxTicks, 1e-9)
    const mag = Math.pow(10, Math.floor(Math.log10(raw)))
    for (const m of [1, 2, 2.5, 5, 10]) {
      const s = m * mag
      if (s >= raw) return Math.max(1, Math.round(s))
    }
    return Math.max(1, Math.round(10 * mag))
  }

  // ---------- text ----------

  function title(ctx, L, text, sub, prog = 1, opts = {}) {
    const th = theme(opts)
    const p = H.ease.out(H.clamp(prog))
    if (p <= 0) return
    const r = L.title
    let size = opts.size || Math.round(r.h * 0.36)
    const subSize = Math.max(22, Math.round(size * 0.42))
    ctx.save()
    ctx.font = `800 ${size}px "Inter", sans-serif`
    const tw = ctx.measureText(text).width
    if (tw > r.w) size = Math.max(24, Math.floor((size * r.w) / tw))
    ctx.beginPath()
    ctx.rect(r.x - 4, r.y, r.w + 8, r.h)
    ctx.clip()
    // Vermilion kicker rule above the headline.
    ctx.fillStyle = th.accent
    ctx.fillRect(r.x, r.y, Math.round(Math.min(r.w * 0.08, 72) * p), Math.max(4, Math.round(size * 0.07)))
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillStyle = th.ink
    ctx.font = `800 ${size}px "Inter", sans-serif`
    const ty = r.y + size * 0.32
    ctx.fillText(text, r.x, ty + (1 - p) * size * 1.3, r.w)
    if (sub) {
      ctx.globalAlpha = H.smooth(0.4, 1, p)
      ctx.fillStyle = th.muted
      ctx.font = `600 ${subSize}px "Inter", sans-serif`
      ctx.fillText(sub, r.x, ty + size * 1.2, r.w)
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

  // ---------- the axis ----------

  // The rule draws itself (prog 0 -> 1) with year ticks for the visible range.
  function axis(ctx, track, rg, prog = 1, opts = {}) {
    const th = theme(opts)
    const p = H.ease.inOut(H.clamp(prog))
    if (p <= 0) return []
    const horiz = !!track.w
    const len = horiz ? track.w : track.h
    const size = opts.size || Math.max(18, Math.round(len * (horiz ? 0.022 : 0.02)))
    ctx.save()
    ctx.strokeStyle = th.ink
    ctx.lineWidth = opts.lineWidth || 3
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(track.x, track.y)
    if (horiz) ctx.lineTo(track.x + len * p, track.y)
    else ctx.lineTo(track.x, track.y + len * p)
    ctx.stroke()

    const y0 = yearOf(rg.from)
    const y1 = yearOf(rg.to)
    const step = opts.step || yearStep(y1 - y0, opts.maxTicks || (horiz ? 8 : 7))
    const ticks = []
    ctx.font = `600 ${size}px "IBM Plex Mono", monospace`
    ctx.fillStyle = th.muted
    ctx.strokeStyle = th.ink
    ctx.lineWidth = 2
    // Vertical labels sit clear of the era band and its rotated label, just left of the rule.
    const m = eventMetrics(track, { size: opts.eventSize })
    const labelX = track.x - m.size * 0.6 - Math.max(14, m.size * 0.62) - 18
    const format = opts.format || yearLabel
    for (let y = Math.ceil(y0 / step) * step; y <= y1 + 1e-9; y += step) {
      const at = posOf(track, rg, y)
      const f = ((horiz ? at - track.x : at - track.y)) / len
      if (f < -0.001 || f > p + 0.001) continue
      ctx.globalAlpha = H.smooth(0, 0.04, p - f)
      drawTick(ctx, track, at, format(y), horiz, labelX)
      ticks.push({ year: y, at })
    }
    ctx.restore()
    return ticks
  }

  function drawTick(ctx, track, at, label, horiz, labelX) {
    ctx.beginPath()
    if (horiz) {
      ctx.moveTo(at, track.y - 7)
      ctx.lineTo(at, track.y + 7)
    } else {
      ctx.moveTo(track.x - 7, at)
      ctx.lineTo(track.x + 7, at)
    }
    ctx.stroke()
    ctx.textAlign = horiz ? 'center' : 'right'
    ctx.textBaseline = horiz ? 'top' : 'middle'
    if (horiz) ctx.fillText(label, at, track.y + 14)
    else ctx.fillText(label, labelX, at)
  }

  // Shaded eras behind the rule: [{ from, to, label, color }].
  function eras(ctx, track, rg, list, prog = 1, opts = {}) {
    const p = H.clamp(prog)
    if (p <= 0) return
    const horiz = !!track.w
    const m = eventMetrics(track, { size: opts.eventSize })
    const thick = opts.thickness || Math.round(m.size * (horiz ? 1 : 1.2))
    const size = Math.max(14, Math.round(m.size * 0.62))
    ctx.save()
    list.forEach((e, i) => {
      const a = posOf(track, rg, e.from)
      const b = posOf(track, rg, e.to)
      const lo = Math.max(Math.min(a, b), horiz ? track.x : track.y)
      const hi = Math.min(Math.max(a, b), horiz ? track.x + track.w : track.y + track.h)
      if (hi <= lo) return
      const col = e.color || SERIES[i % SERIES.length]
      ctx.globalAlpha = 0.16 * p
      ctx.fillStyle = col
      if (horiz) ctx.fillRect(lo, track.y - thick / 2, hi - lo, thick)
      else ctx.fillRect(track.x - thick / 2, lo, thick, hi - lo)
      if (e.label) {
        ctx.globalAlpha = 0.9 * p
        ctx.fillStyle = col
        ctx.font = `700 ${size}px "Inter", sans-serif`
        if (horiz) {
          ctx.textAlign = 'left'
          ctx.textBaseline = 'bottom'
          ctx.fillText(e.label.toUpperCase(), lo + 10, track.y - thick / 2 - 4, hi - lo - 16)
        } else {
          ctx.save()
          ctx.translate(track.x - thick / 2 - 6, lo + 6)
          ctx.rotate(-Math.PI / 2)
          ctx.textAlign = 'right'
          ctx.textBaseline = 'bottom'
          ctx.fillText(e.label.toUpperCase(), 0, 0, hi - lo - 12)
          ctx.restore()
        }
      }
    })
    ctx.restore()
  }

  // ---------- playhead ----------

  // The "now" marker: a vermilion date pill riding on the rule.
  function playhead(ctx, track, rg, now, opts = {}) {
    const th = theme(opts)
    const horiz = !!track.w
    const at = posOf(track, rg, now)
    const size = opts.size || Math.max(20, Math.round((horiz ? track.w : track.h) * 0.022))
    const label = opts.label ?? formatDate(toDay(now), opts.dateStyle || 'year')
    ctx.save()
    ctx.font = `700 ${size}px "IBM Plex Mono", monospace`
    const tw = ctx.measureText(label).width
    const pad = size * 0.45
    const bw = tw + pad * 2
    const bh = size * 1.5
    const px = horiz ? at : track.x
    const py = horiz ? track.y : at
    ctx.fillStyle = th.accent
    ctx.strokeStyle = th.bg
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.roundRect(px - bw / 2, py - bh / 2, bw, bh, bh / 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, px, py + 1)
    ctx.restore()
    return at
  }

  // ---------- events ----------

  // Text size and card geometry for events on this track, fitted to the room beside the rule.
  function eventMetrics(track, opts = {}) {
    const horiz = !!track.w
    const len = horiz ? track.w : track.h
    const room = track.room || len * 0.4
    // 16:9: two lanes of cards must fit on the side below the rule, under the tick labels.
    const size = opts.size || Math.max(18, Math.round(horiz ? Math.min(len * 0.024, room / 10) : Math.min(len * 0.03, room * 0.055)))
    const stem = size * (horiz ? 1.2 : 1.6)
    const cardW = opts.cardWidth || Math.round(horiz ? len * 0.2 : room - stem - size)
    // Above the rule, cards start clear of the era band and its label (eras() uses the same size).
    return { horiz, len, room, size, stem, cardW, ticks: horiz ? size * 1.6 : 0, eraClear: horiz ? size * 1.9 : 0 }
  }

  // 16:9: alternate above/below the rule, two lanes a side, the outer lane only on a collision.
  // 9:16: cards to the right of the rule, pushed down so they never overlap, with a bent leader.
  function placeEvents(track, rg, list, m) {
    const sorted = list.map((e, i) => ({ ...e, i, day: toDay(e.date) })).sort((a, b) => a.day - b.day)
    const lastEnd = { a: [-Infinity, -Infinity], b: [-Infinity, -Infinity] }
    let lastBottom = -Infinity
    sorted.forEach((e, k) => {
      e.at = posDay(track, rg, e.day)
      e.blockH = m.size * (e.sub ? 3.3 : 2.2)
      if (m.horiz) placeAcross(track, e, k, m, lastEnd)
      else lastBottom = placeDown(track, e, m, lastBottom)
    })
    return sorted
  }

  // 16:9 card: pick a side and lane; lastEnd[side][lane] is the right edge of the last card there.
  function placeAcross(track, e, k, m, lastEnd) {
    e.side = e.side || (k % 2 ? 'b' : 'a')
    const ends = lastEnd[e.side]
    const x = H.clamp(e.at - m.cardW * 0.15, track.x, track.x + track.w - m.cardW)
    let lane = 0
    if (ends[0] > x) lane = ends[1] > x && ends[1] >= ends[0] ? 0 : 1
    ends[lane] = x + m.cardW + m.size * 0.4
    e.lane = lane
    e.x = x
    const base = e.side === 'b' ? m.stem + m.ticks : Math.max(m.stem, m.eraClear)
    e.stemLen = base + lane * m.size * 3.8
    e.y = e.side === 'b' ? track.y + e.stemLen : track.y - e.stemLen - e.blockH
  }

  // 9:16 card: to the right of the rule, pushed below the previous card. Returns the new bottom.
  function placeDown(track, e, m, lastBottom) {
    e.side = 'a'
    e.lane = 0
    e.x = track.x + m.stem + m.size * 0.5
    e.y = Math.max(e.at - m.size * 1.05, lastBottom + m.size * 0.45)
    e.stemLen = m.stem
    return e.y + e.blockH
  }

  function drawEventStem(ctx, track, e, m, stemP) {
    ctx.beginPath()
    if (m.horiz) {
      const dir = e.side === 'b' ? 1 : -1
      ctx.moveTo(e.at, track.y)
      ctx.lineTo(e.at, track.y + dir * e.stemLen * stemP)
    } else {
      // Out from the dot, then bend to the card's date line if the card was pushed down.
      const ty = e.y + m.size * 0.45
      ctx.moveTo(track.x, e.at)
      ctx.lineTo(track.x + m.stem * 0.45 * H.clamp(stemP / 0.5), e.at)
      if (stemP > 0.5) ctx.lineTo(track.x + m.stem * 0.45 + m.stem * 0.55 * H.clamp((stemP - 0.5) / 0.5), H.lerp(e.at, ty, H.clamp((stemP - 0.5) / 0.5)))
    }
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(m.horiz ? e.at : track.x, m.horiz ? track.y : e.at, e.highlight ? 9 : 6, 0, TAU)
    ctx.fill()
  }

  function drawEventCard(ctx, e, m, th, cardP, opts) {
    const s = m.size
    const nudge = (1 - cardP) * s * 0.6
    const dir = e.side === 'b' ? 1 : -1
    const x = m.horiz ? e.x : e.x + nudge
    const y = m.horiz ? e.y + dir * nudge : e.y
    ctx.globalAlpha = cardP
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillStyle = e.highlight ? th.accent : th.muted
    ctx.font = `700 ${Math.round(s * 0.82)}px "IBM Plex Mono", monospace`
    ctx.fillText(e.dateLabel || formatDate(e.day, e.dateStyle || opts.dateStyle || 'year'), x, y, m.cardW)
    ctx.fillStyle = e.highlight ? th.accent : th.ink
    ctx.font = `800 ${s}px "Inter", sans-serif`
    ctx.fillText(e.label, x, y + s * 1.05, m.cardW)
    if (e.sub) {
      ctx.fillStyle = th.muted
      ctx.font = `500 ${Math.round(s * 0.78)}px "Inter", sans-serif`
      ctx.fillText(e.sub, x, y + s * 2.25, m.cardW)
    }
    return { x, y }
  }

  // Events pop off the rule once the playhead reaches them: stem grows, dot lands, card slides in.
  // list: [{ date, label, sub, highlight, color, side: 'a' | 'b', dateLabel, dateStyle }].
  // `now` is a date (a plain number is a year). Keep about 6 events on screen at once; use
  // follow() to scroll a longer history. Returns the placed cards for tests and sound cues.
  function events(ctx, track, rg, list, now, opts = {}) {
    const th = theme(opts)
    const m = eventMetrics(track, opts)
    const nowDay = toDay(now)
    const reveal = opts.reveal ?? 0.5 // years of playhead travel for one event to fully appear
    const lo = m.horiz ? track.x : track.y
    const hi = lo + m.len
    const placed = []
    ctx.save()
    ctx.lineWidth = 2
    for (const e of placeEvents(track, rg, list, m)) {
      const p = H.clamp((nowDay - e.day) / 365.2425 / reveal)
      if (e.at < lo - 2 || e.at > hi + 2 || p <= 0) continue
      const col = e.color || (e.highlight ? th.accent : th.ink)
      ctx.globalAlpha = 1
      ctx.strokeStyle = col
      ctx.fillStyle = col
      drawEventStem(ctx, track, e, m, H.ease.out(H.clamp(p / 0.45)))
      const cardP = H.ease.out(H.clamp((p - 0.3) / 0.7))
      if (cardP <= 0) continue
      const pos = drawEventCard(ctx, e, m, th, cardP, opts)
      placed.push({ label: e.label, day: e.day, at: e.at, side: e.side, lane: e.lane, x: pos.x, y: pos.y, h: e.blockH, w: m.cardW, prog: p })
    }
    ctx.restore()
    return placed
  }

  // Clock time (s) at which the playhead reaches each event, for a playhead that moves linearly
  // from `from` at t0 to `to` at t1. Use it to put a sound on every event.
  function eventTimes(list, from, to, t0, t1) {
    const a = toDay(from)
    const b = toDay(to)
    return list
      .map((e) => {
        const d = toDay(e.date)
        return { label: e.label, at: t0 + ((d - a) / (b - a || 1)) * (t1 - t0) }
      })
      .filter((e) => e.at >= t0 - 1e-9 && e.at <= t1 + 1e-9)
      .sort((x, y) => x.at - y.at)
  }

  // ---------- day counter ----------

  // Odometer digits: each column rolls into the next digit as the value carries, so a count-up
  // looks mechanical rather than flickering. value may be fractional while counting.
  function odometer(ctx, x, y, value, opts = {}) {
    const th = theme(opts)
    const size = opts.size || 140
    const v = Math.max(0, value)
    const digits = Math.max(opts.digits || 1, String(Math.floor(v)).length)
    const cw = size * 0.62
    const gap = size * 0.08
    const groupGap = opts.groups === false ? 0 : size * 0.22
    const groups = Math.floor((digits - 1) / 3)
    const totalW = digits * cw + (digits - 1) * gap + groups * groupGap
    const anchor = { left: 0, right: 1 }[opts.align] ?? 0.5
    let left = x - totalW * anchor
    const top = y - size
    ctx.save()
    ctx.font = `700 ${size}px "Oswald", "Inter", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let i = digits - 1; i >= 0; i--) {
      const place = Math.pow(10, i)
      const raw = v / place
      const base = Math.floor(raw) % 10
      // Roll only while every lower column is passing 9 -> 0.
      const lower = v % place
      const roll = i === 0 ? raw - Math.floor(raw) : H.clamp((lower - (place - 1)) / 1)
      const frac = H.ease.inOut(H.clamp(roll))
      ctx.fillStyle = th.dark ? 'rgba(241,236,226,0.07)' : 'rgba(28,27,25,0.06)'
      ctx.beginPath()
      ctx.roundRect(left, top, cw, size * 1.18, 6)
      ctx.fill()
      ctx.save()
      ctx.beginPath()
      ctx.rect(left, top, cw, size * 1.18)
      ctx.clip()
      ctx.fillStyle = opts.color || th.ink
      const mid = top + size * 0.6
      // Only a rolling column draws the incoming digit, so a settled counter has no hidden text.
      if (frac < 1) ctx.fillText(String(base), left + cw / 2, mid - frac * size * 1.18)
      if (frac > 0) ctx.fillText(String((base + 1) % 10), left + cw / 2, mid + (1 - frac) * size * 1.18)
      ctx.restore()
      left += cw + gap
      if (i > 0 && i % 3 === 0) left += groupGap
    }
    ctx.restore()
    return { width: totalW, digits }
  }

  // Count-up day counter between two dates with a caption: "1,461 days since launch".
  function dayCounter(ctx, x, y, from, to, prog = 1, opts = {}) {
    const th = theme(opts)
    const p = H.clamp(prog)
    const total = daysBetween(from, to)
    const shown = total * H.ease.out(p)
    const size = opts.size || 140
    const digits = String(Math.abs(total)).length
    const r = odometer(ctx, x, y, shown, { ...opts, size, digits })
    ctx.save()
    ctx.textAlign = opts.align || 'center'
    ctx.textBaseline = 'top'
    ctx.fillStyle = th.muted
    ctx.font = `700 ${Math.max(22, Math.round(size * 0.26))}px "Inter", sans-serif`
    ctx.globalAlpha = H.smooth(0.2, 0.8, p)
    ctx.fillText(opts.label ?? 'days', x, y + size * 0.36)
    if (opts.range !== false) {
      ctx.fillStyle = th.accent
      ctx.font = `600 ${Math.max(18, Math.round(size * 0.19))}px "IBM Plex Mono", monospace`
      const ds = opts.dateStyle || 'day'
      ctx.fillText(`${formatDate(toDay(from), ds)}  →  ${formatDate(toDay(to), ds)}`, x, y + size * 0.36 + size * 0.4)
    }
    ctx.restore()
    return { total, shown: Math.round(shown), width: r.width }
  }

  // ---------- versus ----------

  // Mirrored head-to-head board. left/right: { name, color, values: { [row]: number } };
  // rows: [{ key, label, format, lowerWins }]. Bars grow out from the centre spine one row at a
  // time; the winner of each row is drawn in its colour, the loser in muted ink.
  function versus(ctx, rect, left, right, rows, prog = 1, opts = {}) {
    const th = theme(opts)
    const p = H.clamp(prog)
    const tall = rect.h > rect.w
    const head = Math.round(rect.h * (tall ? 0.12 : 0.2))
    const nameSize = opts.nameSize || Math.max(28, Math.round(Math.min(head * 0.5, rect.w * (tall ? 0.07 : 0.05))))
    const cx = rect.x + rect.w / 2
    const rowH = (rect.h - head) / Math.max(1, rows.length)
    const size = opts.size || Math.max(20, Math.round(Math.min(rowH * 0.24, rect.w * (tall ? 0.045 : 0.026))))
    const half = rect.w / 2 - size * 0.5
    const lc = left.color || PALETTE.blue
    const rc = right.color || th.accent
    ctx.save()
    // Names and the "VS" seal.
    const hp = H.ease.out(H.clamp(p / 0.25))
    ctx.globalAlpha = hp
    ctx.textBaseline = 'middle'
    ctx.font = `800 ${nameSize}px "Inter", sans-serif`
    ctx.fillStyle = lc
    ctx.textAlign = 'right'
    ctx.fillText(left.name, cx - nameSize * 1.1 - (1 - hp) * 40, rect.y + head * 0.45, half - nameSize)
    ctx.fillStyle = rc
    ctx.textAlign = 'left'
    ctx.fillText(right.name, cx + nameSize * 1.1 + (1 - hp) * 40, rect.y + head * 0.45, half - nameSize)
    ctx.fillStyle = th.ink
    ctx.beginPath()
    ctx.arc(cx, rect.y + head * 0.45, nameSize * 0.72 * hp, 0, TAU)
    ctx.fill()
    ctx.fillStyle = th.bg
    ctx.textAlign = 'center'
    ctx.font = `800 ${Math.round(nameSize * 0.56)}px "Inter", sans-serif`
    ctx.fillText('VS', cx, rect.y + head * 0.45 + 1)
    // Spine.
    ctx.globalAlpha = 1
    ctx.strokeStyle = th.rule
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(cx, rect.y + head)
    ctx.lineTo(cx, rect.y + head + (rect.h - head) * H.ease.out(H.clamp(p / 0.3)))
    ctx.stroke()

    const results = []
    rows.forEach((row, i) => {
      const a = left.values[row.key]
      const b = right.values[row.key]
      const max = Math.max(Math.abs(a), Math.abs(b)) || 1
      const start = 0.2 + (i / Math.max(1, rows.length)) * 0.55
      const rp = H.ease.out(H.clamp((p - start) / 0.25))
      let winner = null
      if (a !== b) winner = (a > b) !== !!row.lowerWins ? 'left' : 'right'
      results.push({ key: row.key, winner })
      if (rp <= 0) return
      const y = rect.y + head + i * rowH
      const barY = y + rowH * 0.5
      const barH = Math.max(6, rowH * 0.16)
      const fmt = row.format || ((v) => formatCount(v))
      const loserFill = th.dark ? 'rgba(241,236,226,0.22)' : 'rgba(28,27,25,0.18)'
      // Row label centred over the spine.
      ctx.globalAlpha = rp
      ctx.fillStyle = th.muted
      ctx.font = `700 ${Math.round(size * 0.78)}px "Inter", sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'bottom'
      ctx.fillText(row.label.toUpperCase(), cx, barY - barH - size * 0.25, rect.w * 0.5)
      const draw = (val, side, col, won) => {
        const w = (Math.abs(val) / max) * (half - size * 3.6) * rp
        ctx.fillStyle = won ? col : loserFill
        ctx.beginPath()
        if (side < 0) ctx.roundRect(cx - 4 - w, barY - barH / 2, w, barH, 3)
        else ctx.roundRect(cx + 4, barY - barH / 2, w, barH, 3)
        ctx.fill()
        ctx.fillStyle = won ? col : th.muted
        ctx.font = `${won ? 800 : 600} ${size}px "IBM Plex Mono", monospace`
        ctx.textBaseline = 'middle'
        ctx.textAlign = side < 0 ? 'right' : 'left'
        ctx.fillText(fmt(val * rp + (1 - rp) * 0), side < 0 ? cx - 4 - w - size * 0.4 : cx + 4 + w + size * 0.4, barY)
      }
      draw(a, -1, lc, winner === 'left')
      draw(b, 1, rc, winner === 'right')
    })
    ctx.restore()
    return results
  }

  // ---------- finish ----------

  // Paper tooth plus a soft vignette on paper; plain grain on night.
  function finish(ctx, W, Hh, t = 0, opts = {}) {
    const th = theme(opts)
    H.grain(ctx, W, Hh, opts.grain ?? (th.dark ? 0.02 : 0.03), 7310 + (Math.floor(t * 8) % 4))
    if (!th.dark && opts.vignette !== false) H.vignette(ctx, W, Hh, 0.14, '70,50,30')
  }

  window.TIMELINE = {
    PALETTE,
    SERIES,
    theme,
    layout,
    canvas,
    toDay,
    daysBetween,
    yearOf,
    formatDate,
    formatCount,
    range,
    lerpRange,
    follow,
    posOf,
    yearStep,
    title,
    sourceNote,
    axis,
    eras,
    playhead,
    events,
    eventTimes,
    odometer,
    dayCounter,
    versus,
    finish,
  }
})()
