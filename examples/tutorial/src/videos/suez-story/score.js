// Web Audio sound score for the Suez Canal Editorial Documentary Map demo.
// Synced to window.TIMING['suez-story']. Uses voiceover-safe minor flags so SFX duck cleanly.
;(function () {
  'use strict'

  window.VIDEOS['suez-story'].score = (k0) => {
    const sn = (t) => (Math.round(t * 48000) + 0.25) / 48000
    const k = {
      ...k0,
      play: (n, t, o) => k0.play(n, sn(t), o),
      tone: (t, o) => k0.tone(sn(t), o),
      noise: (t, o) => k0.noise(sn(t), o),
    }
    const { B, duration: D } = window.TIMING['suez-story']

    // Subtle paper room bed (automatically dropped by sound.js when voiceover: true)
    k0.bed('room', 0, D, { gain: 0.22 })
    if (k.sfx) {
      k.sfx.whoosh(B.cover.start + 0.04, { dur: 0.32, dir: 'up', gain: 0.16 })
      k.sfx.pop(B.outro.start + 0.2, { f: 640, gain: 0.14 })
    }

    // Beat 1: Cover map reveal + highlighter sweep
    k.play('paper', B.cover.start + 0.06, { dur: 0.24, gain: 0.42 })
    k.play('stroke', B.cover.start + 0.35, { material: 'marker', dur: 0.32, gain: 0.4, minor: true })

    // Beat 2: Camera glide to Cape detour + dashed route + dossier callout
    k.play('whoosh', B.detour.start, { dur: 0.45, gain: 0.36, minor: true })
    k.play('pop', B.detour.start + 0.28, { f: 340, gain: 0.45, pan: -0.35, minor: true })
    k.play('stroke', B.detour.start + 0.65, { material: 'marker', dur: 0.55, gain: 0.35, minor: true })
    k.play('paper', B.detour.start + 1.85, { dur: 0.2, gain: 0.42, pan: 0.2 })
    k.play('stamp', B.detour.start + 2.25, { gain: 0.55, pan: 0.2 })

    // Beat 3: Zoom to Egypt + Suez shortcut + −6,400 KM stat card
    k.play('whoosh', B.shortcut.start, { dur: 0.5, gain: 0.4, minor: true })
    k.play('stamp', B.shortcut.start + 0.35, { gain: 0.5, pan: -0.1 })
    k.play('stroke', B.shortcut.start + 0.65, { material: 'marker', dur: 0.5, gain: 0.38, minor: true })
    k.play('paper', B.shortcut.start + 1.9, { dur: 0.2, gain: 0.44, pan: 0.35 })
    k.play('stroke', B.shortcut.start + 2.3, { material: 'marker', dur: 0.35, gain: 0.4, pan: 0.35, minor: true })

    // Beat 4: Deep zoom into Suez Isthmus + pulsing target ticks + 193 KM card
    k.play('whoosh', B.chokepoint.start, { dur: 0.6, gain: 0.42, minor: true })
    k.play('tick', B.chokepoint.start + 0.8, { f: 2400, gain: 0.35, pan: -0.15, minor: true })
    k.play('tick', B.chokepoint.start + 1.1, { f: 2800, gain: 0.35, pan: -0.1, minor: true })
    k.play('paper', B.chokepoint.start + 1.25, { dur: 0.22, gain: 0.44, pan: 0.25 })
    k.play('stamp', B.chokepoint.start + 1.65, { gain: 0.58, pan: 0.25 })

    // Beat 5: Pull out to Eurasia trade arcs + ~12% stat reveal
    k.play('whoosh', B.ripple.start, { dur: 0.55, gain: 0.4, minor: true })
    for (let i = 0; i < 4; i++) {
      k.play('pop', B.ripple.start + 0.45 + i * 0.28, { f: 320 + i * 65, gain: 0.38, pan: -0.3 + i * 0.2, minor: true })
    }
    k.play('paper', B.ripple.start + 1.0, { dur: 0.2, gain: 0.42, pan: -0.3 })
    k.play('stroke', B.ripple.start + 1.45, { material: 'marker', dur: 0.35, gain: 0.4, pan: -0.3, minor: true })

    // Beat 6: 3D Globe outro + clean bell chime
    k.play('whoosh', B.outro.start, { dur: 0.5, gain: 0.38, minor: true })
    k.play('ding', B.outro.start + 0.55, { gain: 0.45 })
    k.play('stroke', B.outro.start + 0.8, { material: 'marker', dur: 0.35, gain: 0.35, minor: true })
  }
})()
