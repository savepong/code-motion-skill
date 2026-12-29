// "Firsts in Orbit" — Timeline / Day Counter demo (window.TIMELINE).
//
// Facts (all dates UTC, from NASA / Roscosmos history and SpaceX):
//   Sputnik 1 launched 4 Oct 1957 · Vostok 1 (Gagarin) 12 Apr 1961 · Apollo 11 landed 20 Jul 1969
//   Salyut 1 launched 19 Apr 1971 · STS-1 Columbia 12 Apr 1981 · Zarya (first ISS module) 20 Nov 1998
//   Expedition 1 boarded the ISS 2 Nov 2000; people have lived aboard without a break since
//   Falcon 9 first-stage landing (ORBCOMM-2) 21 Dec 2015
//   Eras: Apollo-Soyuz 1975 ends the race; Shuttle flew Apr 1981 to Jul 2011; first Dragon to ISS May 2012
// Versus (NASA Saturn V fact sheets; SpaceX Falcon Heavy):
//   Height 110.6 m vs 70 m · max payload to LEO 140 t vs 63.8 t (expendable) · liftoff thrust 34.5 MN vs 22.8 MN
// Day counter: 2 Nov 2000 → 2 Nov 2025 (the 25th anniversary) = 9,131 days.
;(function () {
  'use strict'

  const timing = window.TIMING['orbit-firsts']
  const { B } = timing

  const EVENTS = [
    { date: '1957-10-04', label: 'Sputnik 1', sub: 'First satellite' },
    { date: '1961-04-12', label: 'Gagarin', sub: 'First human in orbit' },
    { date: '1969-07-20', label: 'Apollo 11', sub: 'First Moon landing', highlight: true },
    { date: '1971-04-19', label: 'Salyut 1', sub: 'First space station' },
    { date: '1981-04-12', label: 'Columbia', sub: 'First Shuttle flight' },
    { date: '1998-11-20', label: 'Zarya', sub: 'First ISS module' },
    { date: '2000-11-02', label: 'Expedition 1', sub: 'ISS crewed for good' },
    { date: '2015-12-21', label: 'Falcon 9', sub: 'First booster landing' },
  ]
  const ERAS = [
    { from: '1957-10-04', to: 1975, label: 'Space race' },
    { from: 1981.28, to: 2011.55, label: 'Shuttle era' },
    { from: 2012.4, to: 2020, label: 'Commercial' },
  ]
  const STREAK = { from: '2000-11-02', to: '2025-11-02' }
  const SATURN = { name: 'Saturn V', values: { height: 110.6, leo: 140, thrust: 34.5 } }
  const HEAVY = { name: 'Falcon Heavy', values: { height: 70, leo: 63.8, thrust: 22.8 } }
  const ROWS = [
    { key: 'height', label: 'Height', format: (v) => `${v.toFixed(0)} m` },
    { key: 'leo', label: 'Payload to low orbit', format: (v) => `${v.toFixed(0)} t` },
    { key: 'thrust', label: 'Liftoff thrust', format: (v) => `${v.toFixed(1)} MN` },
  ]
  const SOURCE = 'Sources: NASA, Roscosmos, SpaceX'

  // Every time-based event comes from the live beat table, so timing.shift() keeps picture and sound
  // together. Recomputed only when a beat boundary moves.
  let cacheKey = ''
  let cache = null
  function events() {
    const key = timing.beats.map((b) => b.start + ':' + b.end).join('|')
    if (key === cacheKey) return cache
    const T = window.TIMELINE
    const pops = T.eventTimes(EVENTS, timing.fromYear, timing.toYear, timing.playStart(), timing.playEnd())
    cacheKey = key
    cache = {
      pops,
      apolloAt: pops.find((p) => p.label === 'Apollo 11').at,
      counter: { at: B.streak.start + 0.8, len: 3.2 },
      versusRows: ROWS.map((_, i) => B.versus.start + 0.6 + (0.2 + (i / ROWS.length) * 0.55 + 0.25) * 4.2),
      outroCount: { at: B.outro.start + 0.5, len: 1.4 },
    }
    return cache
  }
  timing.events = events

  const local = (t, beat) => t - beat.start
  const prog = (t, beat, delay, len) => H.clamp((local(t, beat) - delay) / len)

  // Draws one frame inside the platform safe area (overlays such as the CTA pill and watermark stay clear).
  function frame(ctx, W, Hh, t, inner) {
    const vp = window.LAYOUT ? window.LAYOUT.viewport(W, Hh) : null
    window.TIMELINE.canvas(ctx, W, Hh)
    if (!vp) return inner(ctx, W, Hh)
    ctx.save()
    ctx.translate(vp.safe.left, vp.safe.top)
    inner(ctx, vp.safe.w, vp.safe.h)
    ctx.restore()
  }

  // The visible window: the whole range in 9:16; in 16:9 a 36-year window that scrolls with the playhead.
  function viewRange(L, year) {
    const T = window.TIMELINE
    const full = T.range(timing.fromYear, timing.toYear)
    return L.vertical ? full : T.follow(full, year, 36 * 365.2425, 0.6)
  }

  function drawRule(ctx, L, t, year, ruleP) {
    const T = window.TIMELINE
    const rg = viewRange(L, year)
    // In 16:9 the scrolling window never needs a second lane of cards, so the cards can be larger
    // than the engine's two-lane default.
    const eventSize = L.vertical ? undefined : Math.round(L.track.w * 0.02)
    T.eras(ctx, L.track, rg, ERAS, ruleP, { eventSize })
    T.axis(ctx, L.track, rg, ruleP, { maxTicks: L.vertical ? 7 : 6, eventSize })
    T.events(ctx, L.track, rg, EVENTS, year, { reveal: 1.2, size: eventSize })
    if (ruleP >= 1) T.playhead(ctx, L.track, rg, year)
  }

  function drawHook(ctx, W, Hh, t) {
    const T = window.TIMELINE
    const L = T.layout(W, Hh)
    T.title(ctx, L, 'Firsts in orbit', 'Seventy years of spaceflight on one line', prog(t, B.hook, 0, 0.6))
    drawRule(ctx, L, t, timing.fromYear, prog(t, B.hook, 1.0, 2.4))
    T.sourceNote(ctx, L, SOURCE)
  }

  function drawStory(ctx, W, Hh, t) {
    const T = window.TIMELINE
    const L = T.layout(W, Hh)
    T.title(ctx, L, 'Firsts in orbit', 'Seventy years of spaceflight on one line', 1)
    drawRule(ctx, L, t, timing.yearAt(t), 1)
    T.sourceNote(ctx, L, SOURCE)
  }

  function drawStreak(ctx, W, Hh, t) {
    const T = window.TIMELINE
    const L = T.layout(W, Hh)
    T.title(ctx, L, 'Not one day empty', 'People aboard the ISS without a break: the first 25 years', prog(t, B.streak, 0, 0.6))
    const c = events().counter
    const size = Math.round(Math.min(W * (L.vertical ? 0.2 : 0.13), Hh * 0.22))
    T.dayCounter(ctx, W / 2, L.body.y + L.body.h * 0.55, STREAK.from, STREAK.to, H.clamp((t - c.at) / c.len), {
      size,
      label: 'days with people in orbit',
    })
    T.sourceNote(ctx, L, 'Source: NASA')
  }

  function drawVersus(ctx, W, Hh, t) {
    const T = window.TIMELINE
    const L = T.layout(W, Hh)
    T.title(ctx, L, 'Saturn V still out-lifts it', 'But Falcon Heavy flies its side boosters home', prog(t, B.versus, 0, 0.6))
    T.versus(ctx, L.body, SATURN, { ...HEAVY, color: T.PALETTE.accent }, ROWS, prog(t, B.versus, 0.6, 4.2))
    T.sourceNote(ctx, L, L.vertical ? 'NASA, SpaceX · LEO payload: expendable' : 'Sources: NASA, SpaceX · payload to low Earth orbit, expendable configuration')
  }

  function drawOutro(ctx, W, Hh, t) {
    const T = window.TIMELINE
    const L = T.layout(W, Hh)
    T.title(ctx, L, 'Sputnik to a landed booster', 'First satellite → first booster landing', prog(t, B.outro, 0, 0.6))
    const c = events().outroCount
    const p = H.ease.out(H.clamp((t - c.at) / c.len))
    const size = Math.round(Math.min(W * (L.vertical ? 0.3 : 0.18), Hh * 0.28))
    const cy = L.body.y + L.body.h * 0.55
    T.odometer(ctx, W / 2, cy, 58 * p, { size, digits: 2, color: T.PALETTE.accent })
    ctx.save()
    ctx.globalAlpha = H.smooth(0.3, 0.9, p)
    ctx.fillStyle = T.PALETTE.muted
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.font = `700 ${Math.max(24, Math.round(size * 0.24))}px "Inter", sans-serif`
    ctx.fillText('years', W / 2, cy + size * 0.36)
    ctx.font = `600 ${Math.max(20, Math.round(size * 0.17))}px "IBM Plex Mono", monospace`
    ctx.fillStyle = T.PALETTE.accent
    ctx.fillText('4 Oct 1957  →  21 Dec 2015', W / 2, cy + size * 0.36 + size * 0.38)
    ctx.restore()
    T.sourceNote(ctx, L, SOURCE)
  }

  const SCENES = [
    [B.hook, drawHook],
    [B.story, drawStory],
    [B.streak, drawStreak],
    [B.versus, drawVersus],
    [B.outro, drawOutro],
  ]

  function draw(ctx, W, Hh, t) {
    const tt = H.clamp(t, 0, timing.duration - 1e-6)
    const scene = SCENES.find(([b]) => tt >= b.start && tt < b.end) || SCENES.at(-1)
    frame(ctx, W, Hh, tt, (c, w, h) => scene[1](c, w, h, tt))
    window.TIMELINE.finish(ctx, W, Hh, tt)
  }

  window.VIDEOS = window.VIDEOS || {}
  window.VIDEOS['orbit-firsts'] = {
    draw,
    // A getter, so timing.shift() lengthens the composition too.
    get duration() {
      return timing.duration
    },
    fps: 60,
    lang: 'en',
    captions: false,
    captionTheme: 'default',
    highlightWords: ['Apollo', 'ISS'],
    progressBar: { enabled: true, position: 'top', color: '#d9472b' },
  }
  window.ORBIT_FIRSTS = { EVENTS, ERAS, STREAK, SATURN, HEAVY, ROWS, events }
})()
