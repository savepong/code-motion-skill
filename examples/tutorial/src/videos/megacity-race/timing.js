// Shared beat timing table for "The World's Biggest City Is About to Change" (megacity-race).
// Read by visuals.js and score.js so bar-race rank swaps, count-ups and sounds land on the same frames.
;(function () {
  'use strict'

  const beats = [
    { id: 'hook', len: 4.0, label: 'TOKYO TODAY' },
    { id: 'race', len: 12.5, label: '2018 → 2030' },
    { id: 'cross', len: 5.0, label: 'DELHI PASSES TOKYO' },
    { id: 'board', len: 6.0, label: '2030 RANKING' },
    { id: 'outro', len: 4.5, label: 'MOST ADDED' },
  ]

  const timing = Object.assign(window.BEATS.table(beats), {
    // The race runs 2018 → 2030 at one year per second, starting this long into its beat.
    raceLead: 0.3,
    yearsPerSecond: 1,
  })
  const { B } = timing
  // Clock time (s) at which the bar race shows a given (fractional) year.
  timing.timeOfYear = (year) => B.race.start + timing.raceLead + (year - 2018) / timing.yearsPerSecond

  window.TIMING = window.TIMING || {}
  window.TIMING['megacity-race'] = timing
})()
