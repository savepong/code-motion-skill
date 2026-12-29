// Web Audio sound score for "Firsts in Orbit" (orbit-firsts).
// Every event time comes from window.TIMING['orbit-firsts'] (beats, event pops, counter, versus rows).
;(function () {
  'use strict'

  function score(k0) {
    const sn = (t) => (Math.round(t * 48000) + 0.25) / 48000
    const k = {
      ...k0,
      play: (n, t, o) => k0.play(n, sn(t), o),
    }
    const timing = window.TIMING['orbit-firsts']
    const { B, duration: D } = timing
    const ev = timing.events()

    // Quiet procedural bed (left out automatically when a voiceover is present)
    k0.music('pulse', 0, D, { bpm: 92, gain: 0.3 })

    // Hook: the rule draws itself
    k.play('tock', B.hook.start + 0.05, { gain: 0.45 })
    k.play('whoosh', B.hook.start + 1.0, { dur: 1.2, gain: 0.38, minor: true })

    // Story: a paper pop as each event card lands, a ding on the highlighted one
    for (const p of ev.pops) {
      if (p.at === ev.apolloAt) k.play('ding', p.at, { gain: 0.5 })
      else k.play('paper', p.at, { gain: 0.5, pan: 0.1 })
    }

    // Streak: odometer ticks that thin out with the ease-out, then success as it lands
    k.play('whoosh', B.streak.start, { dur: 0.4, gain: 0.38, minor: true })
    const c = ev.counter
    for (let i = 0; i < 14; i++) {
      const f = 1 - Math.pow(1 - i / 14, 1 / 3) // inverse of the cubic ease-out: denser early
      k.play('count', c.at + f * c.len, { gain: 0.42, minor: true })
    }
    k.play('success', c.at + c.len, { gain: 0.5 })

    // Versus: a click as each row resolves
    k.play('whoosh', B.versus.start, { dur: 0.4, gain: 0.38, minor: true })
    for (const at of ev.versusRows) k.play('click', at, { gain: 0.5, pan: -0.15 })

    // Outro
    k.play('whoosh', B.outro.start, { dur: 0.4, gain: 0.38, minor: true })
    const o = ev.outroCount
    for (let i = 0; i < 6; i++) k.play('tick', o.at + (i / 6) * o.len * 0.7, { gain: 0.35, minor: true })
    k.play('ding', o.at + o.len, { gain: 0.48 })
  }

  window.VIDEOS['orbit-firsts'].score = score
  if (window.VIDEOS['orbit-firsts-vertical']) window.VIDEOS['orbit-firsts-vertical'].score = score
})()
