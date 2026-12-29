// Web Audio sound score for "Asia's $28.8T Engine" (asia-gdp-map).
// Synced to window.TIMING['asia-gdp-map'] with voiceover-safe minor flags.
;(function () {
  'use strict'

  window.VIDEOS['asia-gdp-map'].score = (k0) => {
    const sn = (t) => (Math.round(t * 48000) + 0.25) / 48000
    const k = {
      ...k0,
      play: (n, t, o) => k0.play(n, sn(t), o),
      tone: (t, o) => k0.tone(sn(t), o),
      noise: (t, o) => k0.noise(sn(t), o),
    }
    const { B, duration: D } = window.TIMING['asia-gdp-map']

    // Subtle ambient bed (automatically omitted when voiceover: true)
    k0.bed('room', 0, D, { gain: 0.2 })
    if (k.sfx) {
      k.sfx.whoosh(B.globe.start + 0.05, { dur: 0.35, dir: 'up', gain: 0.16 })
      k.sfx.pop(B.data.start + 0.2, { f: 680, gain: 0.14 })
    }

    // Beat 1: 3D Earth dive into East Asia + cover headline
    k.play('whoosh', B.globe.start + 0.08, { dur: 0.65, gain: 0.42, minor: true })
    k.play('stamp', B.globe.start + 0.2, { gain: 0.48, pan: -0.2 })
    k.play('tick', B.globe.start + 2.8, { f: 2200, gain: 0.34, minor: true })

    // Beat 2: Flag flight across Japan -> South Korea -> India
    k.play('whoosh', B.tour.start, { dur: 0.55, gain: 0.4, minor: true })
    k.play('pop', B.tour.start + 0.4, { f: 360, gain: 0.42, pan: 0.25, minor: true })
    k.play('pop', B.tour.start + 2.6, { f: 420, gain: 0.42, pan: 0.0, minor: true })
    k.play('pop', B.tour.start + 4.8, { f: 480, gain: 0.44, pan: -0.25, minor: true })

    // Beat 3: Parchment map reveal + India $3.8T stat card
    k.play('paper', B.paper.start + 0.04, { dur: 0.24, gain: 0.46 })
    k.play('stroke', B.paper.start + 0.4, { material: 'marker', dur: 0.4, gain: 0.38, pan: -0.2, minor: true })
    k.play('stamp', B.paper.start + 0.85, { gain: 0.5, pan: -0.2 })

    // Beat 4: Choropleth GDP data map + final summary chime
    k.play('whoosh', B.data.start, { dur: 0.5, gain: 0.4, minor: true })
    k.play('tick', B.data.start + 0.55, { f: 2500, gain: 0.35, minor: true })
    k.play('ding', B.data.start + 1.1, { gain: 0.46 })
  }
  if (window.VIDEOS['asia-gdp-map-vertical']) {
    window.VIDEOS['asia-gdp-map-vertical'].score = window.VIDEOS['asia-gdp-map'].score
  }
  if (window.VIDEOS['asia-gdp-map-square']) {
    window.VIDEOS['asia-gdp-map-square'].score = window.VIDEOS['asia-gdp-map'].score
  }
})()
