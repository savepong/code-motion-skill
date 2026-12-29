// Shared beat timing table for "Firsts in Orbit" (orbit-firsts).
// Read by visuals.js and score.js so each event pop, the odometer and every sound land on the same frames.
;(function () {
  'use strict'

  const beats = [
    { id: 'hook', len: 4.0, label: 'FIRSTS IN ORBIT' },
    { id: 'story', len: 15.0, label: '1957 → 2015' },
    { id: 'streak', len: 6.5, label: 'NONSTOP SINCE 2000' },
    { id: 'versus', len: 6.5, label: 'THEN VS NOW' },
    { id: 'outro', len: 4.5, label: '58 YEARS' },
  ]

  const timing = Object.assign(window.BEATS.table(beats), {
    // The playhead runs from fromYear to toYear across the story beat, after a short lead-in and
    // stopping a little before the beat ends so the last card can settle.
    fromYear: 1955,
    toYear: 2020,
    storyLead: 0.4,
    storyTail: 1.2,
  })
  const { B } = timing
  // Playhead start and end (clock seconds).
  timing.playStart = () => B.story.start + timing.storyLead
  timing.playEnd = () => B.story.end - timing.storyTail
  // Fractional year the playhead shows at clock time t (clamped to the story).
  timing.yearAt = (t) => {
    const f = Math.max(0, Math.min(1, (t - timing.playStart()) / (timing.playEnd() - timing.playStart())))
    return timing.fromYear + f * (timing.toYear - timing.fromYear)
  }

  window.TIMING = window.TIMING || {}
  window.TIMING['orbit-firsts'] = timing
})()
