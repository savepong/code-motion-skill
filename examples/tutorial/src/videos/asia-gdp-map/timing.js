// Shared beat timing table for "Asia's $28.8T Engine" (mapcast + code-motion demo).
// Read by visuals.js and score.js so mapcast clips, Canvas HUD, narration, and SFX stay locked.
;(function () {
  'use strict'

  const beats = [
    { id: 'globe', len: 7.0, label: 'GLOBE DIVE' },
    { id: 'tour', len: 7.0, label: 'FLAG FLIGHT' },
    { id: 'paper', len: 5.0, label: 'INDIA $3.8T' },
    { id: 'data', len: 5.0, label: '2024 GDP MAP' },
  ]

  const timing = window.BEATS.table(beats)

  window.TIMING = window.TIMING || {}
  window.TIMING['asia-gdp-map'] = timing
})()
