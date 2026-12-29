// Web Audio sound score for "The World's Biggest City Is About to Change" (megacity-race).
// Every event time comes from window.TIMING['megacity-race'] (beats, rank swaps, count-ups).
;(function () {
  'use strict'

  function score(k0) {
    const sn = (t) => (Math.round(t * 48000) + 0.25) / 48000
    const k = {
      ...k0,
      play: (n, t, o) => k0.play(n, sn(t), o),
    }
    const timing = window.TIMING['megacity-race']
    const { B, duration: D } = timing
    const ev = timing.events()

    // Quiet procedural bed (left out automatically when a voiceover is present)
    k0.music('pulse', 0, D, { bpm: 104, gain: 0.3 })

    // Count-ups: soft ticks that speed up with the ease-out, then a tock as the number lands
    for (const cu of ev.countUps) {
      for (let i = 0; i < 10; i++) {
        const f = 1 - Math.pow(1 - i / 10, 1 / 3) // inverse of the cubic ease-out: denser early
        k.play('count', cu.at + f * cu.len, { gain: 0.45, minor: true })
      }
      k.play('tock', cu.at + cu.len, { gain: 0.5 })
    }

    // Hook
    k.play('tock', B.hook.start + 0.05, { gain: 0.45 })

    // Race: whoosh in, a tick each year, a click on every rank swap, success when Delhi takes first
    k.play('whoosh', B.race.start, { dur: 0.45, gain: 0.4, minor: true })
    for (let y = 2019; y <= 2030; y++) k.play('tick', timing.timeOfYear(y), { gain: 0.3, minor: true })
    for (const s of ev.swaps) {
      if (s === ev.delhiPassesAt) continue
      k.play('click', s, { gain: 0.55, pan: 0.15 })
    }
    if (ev.delhiPassesAt != null) k.play('success', ev.delhiPassesAt, { gain: 0.5 })

    // Crossover
    k.play('whoosh', B.cross.start, { dur: 0.4, gain: 0.38, minor: true })
    k.play('ding', B.cross.start + 2.0, { gain: 0.42 })

    // Leaderboard: rows slide into the 2030 order
    k.play('whoosh', B.board.start, { dur: 0.4, gain: 0.38, minor: true })
    k.play('click', B.board.start + 0.6, { gain: 0.45, pan: -0.15 })
    k.play('tock', B.board.start + 2.4, { gain: 0.45 })

    // Outro
    k.play('whoosh', B.outro.start, { dur: 0.4, gain: 0.38, minor: true })
    k.play('ding', B.outro.start + 2.0, { gain: 0.45 })
  }

  window.VIDEOS['megacity-race'].score = score
  if (window.VIDEOS['megacity-race-vertical']) window.VIDEOS['megacity-race-vertical'].score = score
})()
