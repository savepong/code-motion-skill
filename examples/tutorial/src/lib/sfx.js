// Micro-SFX built only on the score API (k.tone / k.noise), so they go through the master
// compressor and seeded noise like everything else, and survive `bun run setup-style`.
// Root.tsx hands every score `k.sfx = window.SFX(k)`:
//   k.sfx.pop(t, { f, gain, pan })              item appears
//   k.sfx.click(t, { f, gain, pan })            typing, ticking counters
//   k.sfx.whoosh(t, { dur, dir, gain, pan })    camera moves and cuts; dir "up" | "down"
//   k.sfx.subDrop(t, { dur, gain })             big reveal, stat lands
//   k.sfx.riser(t, { dur, gain, f0, f1 })       tension into a payoff; ends at t + dur
;(function () {
  window.SFX = (k) => {
    const pop = (t, o = {}) => {
      const f = o.f ?? 600
      k.tone(t, { f: [[0, f], [0.04, f * 1.8], [0.09, f * 0.3]], type: "sine", dur: 0.1, gain: o.gain ?? 0.3, pan: o.pan })
    }

    const click = (t, o = {}) => {
      k.tone(t, { f: o.f ?? 1200, type: "triangle", dur: 0.025, gain: o.gain ?? 0.18, pan: o.pan })
      k.noise(t, { color: "white", filter: "highpass", f: 4000, dur: 0.015, gain: (o.gain ?? 0.18) * 0.5, pan: o.pan })
    }

    const whoosh = (t, o = {}) => {
      const dur = o.dur ?? 0.35
      const [a, b] = o.dir === "down" ? [2500, 150] : [200, 3000]
      k.noise(t, {
        color: "pink", filter: "bandpass", q: 3.5, f: [[0, a], [dur, b]],
        dur, gain: o.gain ?? 0.7, env: "pad", attack: dur * 0.4, pan: o.pan,
      })
    }

    const subDrop = (t, o = {}) => {
      const dur = o.dur ?? 1.2
      const g = o.gain ?? 0.6
      k.tone(t, { f: [[0, 120], [dur, 32]], type: "sine", dur, gain: g })
      k.noise(t, { color: "brown", filter: "lowpass", f: 180, dur: 0.3, gain: g * 0.5 })
    }

    // The engine's envelopes only decay or plateau, so the crescendo is built from overlapping
    // segments with rising gain, each continuing the same exponential pitch sweep.
    const riser = (t, o = {}) => {
      const dur = o.dur ?? 2
      const g = o.gain ?? 0.22
      const f0 = o.f0 ?? 100
      const f1 = o.f1 ?? 1200
      const n = Math.max(4, Math.round(dur * 4))
      const step = dur / n
      const freq = (x) => f0 * Math.pow(f1 / f0, Math.min(1, x))
      for (let i = 0; i < n; i++) {
        const len = Math.min(step * 2, dur - i * step)
        const x0 = (i * step) / dur
        const x1 = (i * step + len) / dur
        const level = g * ((i + 1) / n)
        k.tone(t + i * step, { f: [[0, freq(x0)], [len, freq(x1)]], type: "sawtooth", dur: len, gain: level * 0.6, env: "pad", attack: len * 0.35 })
        k.noise(t + i * step, { color: "white", filter: "bandpass", q: 1.5, f: [[0, freq(x0) * 4], [len, freq(x1) * 4]], dur: len, gain: level * 0.4, env: "pad", attack: len * 0.35 })
      }
    }

    return { pop, click, whoosh, subDrop, riser }
  }
})()
