// Shared timing table for launch ("Introducing code-motion")
;(function () {
  "use strict"

  const beats = [
    { id: "hook", start: 0.4, end: 2.12, dur: 1.72, at: [0.4, 1.11, 1.39] },
    { id: "code", start: 2.9, end: 9.22, dur: 6.32, at: [2.9, 3.97, 5.61, 7.68] },
    { id: "styles", start: 10.0, end: 13.39, dur: 3.39, at: [10.0, 10.63, 11.86] },
    { id: "agent", start: 14.1, end: 19.81, dur: 5.71, at: [14.1, 15.17, 16.85, 18.49] },
    { id: "git", start: 20.6, end: 26.27, dur: 5.67, at: [20.6, 22.36, 24.51] },
    { id: "tag", start: 27.4, end: 31.67, dur: 4.27, at: [27.4, 29.0, 30.43] },
  ]
  const T = Object.fromEntries(beats.map((b) => [b.id, b]))
  const duration = 32.77

  const shift = (fromId, dt) => {
    let on = false
    for (const b of beats) {
      if (b.id === fromId) on = true
      if (on) {
        b.start = Number((b.start + dt).toFixed(3))
        b.end = Number((b.end + dt).toFixed(3))
        b.at = b.at.map((x) => Number((x + dt).toFixed(3)))
      }
    }
  }

  window.TIMING = window.TIMING || {}
  window.TIMING.launch = { beats, T, shift, duration }
})()
