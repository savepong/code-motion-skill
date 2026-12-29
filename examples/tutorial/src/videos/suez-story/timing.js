// Shared beat timing table for the Suez Canal Editorial Documentary Map demo video.
// Read by visuals.js and score.js so camera keyframes, overlays, narration, and SFX stay locked.
;(function () {
  'use strict'

  const beats = [
    { id: 'cover', len: 3.5, label: 'INTRO' },
    { id: 'detour', len: 5.3, label: 'PRE-1869' },
    { id: 'shortcut', len: 5.4, label: '1869' },
    { id: 'chokepoint', len: 5.0, label: '193 KM' },
    { id: 'ripple', len: 4.4, label: 'TRADE' },
    { id: 'outro', len: 3.4, label: 'TODAY' },
  ]

  const timing = window.BEATS.table(beats)

  window.TIMING = window.TIMING || {}
  window.TIMING['suez-story'] = timing
})()
