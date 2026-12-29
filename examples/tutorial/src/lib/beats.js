// Shared beat table for a video's timing.js: back-to-back beats with start/end times (rounded to
// the microsecond), a lookup by id (B), the total duration, and shift(id, dt), which lengthens one
// beat and moves every later beat with it. visuals.js and score.js both read the same table.
;(function () {
  'use strict'

  const r6 = (x) => Math.round(x * 1e6) / 1e6

  // beats: [{ id, len, label }]. Adds start/end to each beat in place and returns the table.
  function table(beats) {
    const layout = () => {
      let cur = 0
      for (const b of beats) {
        b.start = r6(cur)
        b.end = cur = r6(cur + b.len)
      }
      return cur
    }
    const B = Object.fromEntries(beats.map((b) => [b.id, b]))
    const timing = { beats, B, duration: layout() }
    timing.shift = (id, dt) => {
      B[id].len = r6(B[id].len + dt)
      timing.duration = layout()
    }
    return timing
  }

  window.BEATS = { table }
})()
