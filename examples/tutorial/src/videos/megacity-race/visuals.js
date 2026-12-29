// "The World's Biggest City Is About to Change" — Data Chart / Leaderboard demo (window.STATS).
//
// Facts: UN DESA, World Urbanization Prospects 2018 (urban agglomerations, thousands):
//   2018: Tokyo 37,468 · Delhi 28,514 · Shanghai 25,582 · São Paulo 21,650 · Mexico City 21,581
//         Cairo 20,076 · Mumbai 19,980 · Dhaka 19,578
//   2030: Delhi 38,939 · Tokyo 36,574 · Shanghai 32,869 · Dhaka 28,076 · Cairo 25,517
//         Mumbai 24,572 · Mexico City 24,111 · São Paulo 23,824
//   2028 (UN projection quoted in the WUP 2018 launch): Delhi ≈ 37.2M passes Tokyo ≈ 36.8M.
// Years between 2018 and 2030 are straight-line interpolated (marked in the source note).
;(function () {
  'use strict'

  const timing = window.TIMING['megacity-race']
  const { B } = timing

  const Y2018 = {
    Tokyo: 37.468,
    Delhi: 28.514,
    Shanghai: 25.582,
    'São Paulo': 21.65,
    'Mexico City': 21.581,
    Cairo: 20.076,
    Mumbai: 19.98,
    Dhaka: 19.578,
  }
  const Y2030 = {
    Tokyo: 36.574,
    Delhi: 38.939,
    Shanghai: 32.869,
    'São Paulo': 23.824,
    'Mexico City': 24.111,
    Cairo: 25.517,
    Mumbai: 24.572,
    Dhaka: 28.076,
  }
  const Y2028 = { Delhi: 37.2, Tokyo: 36.8 }
  // Full 2028 keyframe: the UN figures for Delhi and Tokyo, the other six straight-line between 2018 and 2030.
  // With it the bars at the "2028" label show the same numbers as the cross scene.
  const Y2028_ALL = Object.fromEntries(
    Object.keys(Y2018).map((k) => [k, Y2028[k] ?? Y2018[k] + ((Y2030[k] - Y2018[k]) * 10) / 12]),
  )

  const raceOpts = { ease: 'linear', swap: 0.5 }
  const yearAt = (t) => H.clamp(2018 + (t - timing.timeOfYear(2018)) * timing.yearsPerSecond, 2018, 2030)

  // Leaderboard keyframes in local beat progress (0 → 1): rows slide from 2018 order into 2030 order.
  const boardFrames = [
    { t: 0, values: Y2018 },
    { t: 1, values: Y2030 },
  ]

  // Every time-based event is derived from the live beat table, so timing.shift() keeps picture and
  // sound together. Recomputed only when a beat boundary moves.
  let cacheKey = null
  let cache = null
  function events() {
    const key = timing.beats.map((b) => b.start + ':' + b.end).join('|')
    if (key === cacheKey) return cache
    // Bar-race keyframes in clock time: 2018 at the start of the race, 2030 twelve seconds later.
    const raceFrames = [
      { t: timing.timeOfYear(2018), values: Y2018 },
      { t: timing.timeOfYear(2028), values: Y2028_ALL },
      { t: timing.timeOfYear(2030), values: Y2030 },
    ]
    // Rank-swap moments inside the race (sampled every 1/60 s, deterministic).
    const swaps = []
    let prev = null
    for (let i = 0, t = B.race.start; t <= B.race.end; t = B.race.start + ++i / 60) {
      const order = Object.entries(window.STATS.interpolateFrames(raceFrames, t, raceOpts))
        .sort((a, b) => b[1] - a[1])
        .map((e) => e[0])
        .join('|')
      if (prev && order !== prev) swaps.push(Math.round(t * 1000) / 1000)
      prev = order
    }
    // The moment Delhi's bar passes Tokyo's (during 2027 on the straight line to the UN 2028 figures).
    const delhiPassesAt = swaps.find((s) => {
      const v = window.STATS.interpolateFrames(raceFrames, s, raceOpts)
      return v.Delhi > v.Tokyo
    })
    const countUps = [
      { at: B.hook.start + 0.4, len: 1.6 },
      { at: B.cross.start + 0.5, len: 1.4 },
      { at: B.outro.start + 0.4, len: 1.5 },
    ]
    cacheKey = key
    cache = { raceFrames, swaps, delhiPassesAt, countUps }
    return cache
  }
  timing.events = events

  const SOURCE = 'Source: UN DESA, World Urbanization Prospects 2018 · in-between years interpolated'
  const SOURCE_SHORT = 'Source: UN DESA, WUP 2018'
  const M = { decimals: 1, suffix: 'M' }

  const local = (t, beat) => t - beat.start
  const prog = (t, beat, delay, len) => H.clamp((local(t, beat) - delay) / len)

  // Draws one frame inside the platform safe area (overlays such as the CTA pill and watermark stay clear).
  function frame(ctx, W, Hh, t, inner) {
    const vp = window.LAYOUT ? window.LAYOUT.viewport(W, Hh) : null
    const th = window.STATS.canvas(ctx, W, Hh)
    if (!vp) return inner(ctx, W, Hh, th)
    ctx.save()
    ctx.translate(vp.safe.left, vp.safe.top)
    inner(ctx, vp.safe.w, vp.safe.h, th)
    ctx.restore()
  }

  function source(ctx, L, short) {
    window.STATS.sourceNote(ctx, L, L.vertical || short ? SOURCE_SHORT : SOURCE)
  }

  function drawHook(ctx, W, Hh, t) {
    const S = window.STATS
    const L = S.layout(W, Hh)
    S.title(ctx, L, "The world's biggest city", 'UN estimate, 2018', prog(t, B.hook, 0, 0.6))
    const size = Math.round(Math.min(W * (L.vertical ? 0.24 : 0.17), Hh * 0.3))
    const cu = events().countUps[0]
    S.bigStat(ctx, W / 2, L.plot.y + L.plot.h * 0.58, 37.468, 'people in greater Tokyo', H.clamp((t - cu.at) / cu.len), {
      size,
      format: M,
    })
    source(ctx, L, true)
  }

  function drawRace(ctx, W, Hh, t) {
    const S = window.STATS
    const L = S.layout(W, Hh)
    S.title(ctx, L, 'Biggest cities, 2018 → 2030', 'Urban area population, millions', prog(t, B.race, 0, 0.6))
    S.barRace(ctx, L.plot, events().raceFrames, t, {
      ...raceOpts,
      top: 8,
      highlight: 'Delhi',
      format: M,
      fixedMax: 40,
      period: (tt) => String(Math.floor(yearAt(tt) + 1e-6)),
    })
    source(ctx, L)
  }

  function drawCross(ctx, W, Hh, t) {
    const S = window.STATS
    const L = S.layout(W, Hh)
    S.title(ctx, L, 'By 2028, Delhi has passed Tokyo', 'UN projection, urban area population', prog(t, B.cross, 0, 0.6))
    const cu = events().countUps[1]
    const p = H.clamp((t - cu.at) / cu.len)
    const size = Math.round(Math.min(W * (L.vertical ? 0.2 : 0.12), Hh * 0.22))
    const pts = L.vertical
      ? [
          [W / 2, L.plot.y + L.plot.h * 0.38],
          [W / 2, L.plot.y + L.plot.h * 0.8],
        ]
      : [
          [L.plot.x + L.plot.w * 0.27, L.plot.y + L.plot.h * 0.62],
          [L.plot.x + L.plot.w * 0.73, L.plot.y + L.plot.h * 0.62],
        ]
    S.bigStat(ctx, pts[0][0], pts[0][1], Y2028.Delhi, 'Delhi', p, {
      size,
      from: Y2018.Delhi,
      format: M,
      color: S.PALETTE.highlight,
      delta: ((Y2028.Delhi - Y2018.Delhi) / Y2018.Delhi) * 100,
      deltaFormat: { suffix: '% since 2018', decimals: 0 },
    })
    S.bigStat(ctx, pts[1][0], pts[1][1], Y2028.Tokyo, 'Tokyo', p, {
      size,
      from: Y2018.Tokyo,
      format: M,
      delta: ((Y2028.Tokyo - Y2018.Tokyo) / Y2018.Tokyo) * 100,
      deltaFormat: { suffix: '% since 2018', decimals: 0 },
    })
    source(ctx, L, true)
  }

  function drawBoard(ctx, W, Hh, t) {
    const S = window.STATS
    const L = S.layout(W, Hh)
    S.title(ctx, L, 'The 2030 ranking', 'Arrows: places moved since 2018', prog(t, B.board, 0, 0.6))
    S.leaderboard(ctx, L.plot, boardFrames, prog(t, B.board, 0.6, 1.8), {
      top: 8,
      highlight: 'Delhi',
      format: M,
      swap: 0.22,
    })
    source(ctx, L)
  }

  function drawOutro(ctx, W, Hh, t) {
    const S = window.STATS
    const L = S.layout(W, Hh)
    S.title(ctx, L, 'Most people added of the eight', 'Delhi, 2018 → 2030', prog(t, B.outro, 0, 0.6))
    const cu = events().countUps[2]
    const size = Math.round(Math.min(W * (L.vertical ? 0.24 : 0.17), Hh * 0.3))
    S.bigStat(ctx, W / 2, L.plot.y + L.plot.h * 0.55, Y2030.Delhi - Y2018.Delhi, 'new residents in 12 years', H.clamp((t - cu.at) / cu.len), {
      size,
      format: { ...M, signed: true },
      color: S.PALETTE.highlight,
    })
    source(ctx, L, true)
  }

  const SCENES = [
    [B.hook, drawHook],
    [B.race, drawRace],
    [B.cross, drawCross],
    [B.board, drawBoard],
    [B.outro, drawOutro],
  ]

  function draw(ctx, W, Hh, t) {
    const tt = H.clamp(t, 0, timing.duration - 1e-6)
    const scene = SCENES.find(([b]) => tt >= b.start && tt < b.end) || SCENES.at(-1)
    frame(ctx, W, Hh, tt, (c, w, h) => scene[1](c, w, h, tt))
    window.STATS.finish(ctx, W, Hh, tt)
  }

  window.VIDEOS = window.VIDEOS || {}
  window.VIDEOS['megacity-race'] = {
    draw,
    // A getter, so timing.shift() lengthens the composition too.
    get duration() {
      return timing.duration
    },
    fps: 60,
    lang: 'en',
    captions: false,
    captionTheme: 'gold-editorial',
    highlightWords: ['Delhi', 'Tokyo'],
    progressBar: { enabled: true, position: 'top', color: '#ffb224' },
  }
  window.MEGACITY = { Y2018, Y2030, Y2028, boardFrames, yearAt, events }
})()
