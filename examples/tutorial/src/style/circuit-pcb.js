// Circuit PCB / Hardware Schematic style engine (Tech & Science).
// Emerald or matte-black solder-mask substrate with fiberglass weave, 45-degree routed copper traces
// carrying animated electric pulses, gold-plated vias, QFP/DIP IC packages, and live oscilloscope traces.
;(function () {
  'use strict'
  const TAU = Math.PI * 2
  const BOARD_CACHE = new Map()

  const PALETTE = {
    greenMask: '#0a3320',
    greenTrace: '#155e3b',
    blackMask: '#111418',
    blackTrace: '#262d36',
    copper: '#d99b38',
    gold: '#f5c85b',
    silk: '#eef5f0',
    pulse: '#5ef2ff',
    warn: '#ff5c5c',
    chipBody: '#16191e',
  }

  function buildBoard(W, Hh, dark) {
    const key = `${W}x${Hh}|${dark ? 'blk' : 'grn'}`
    if (BOARD_CACHE.has(key)) return BOARD_CACHE.get(key)
    const cv = H.layer(W, Hh)
    const ctx = cv.getContext('2d')
    if (!ctx) return cv

    ctx.fillStyle = dark ? PALETTE.blackMask : PALETTE.greenMask
    ctx.fillRect(0, 0, W, Hh)

    // Subtle FR-4 fiberglass diagonal micro-weave
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.03)' : 'rgba(130,255,180,0.045)'
    ctx.lineWidth = 1
    const step = 16
    for (let x = 0; x < W; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, Hh); ctx.stroke()
    }
    for (let y = 0; y < Hh; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke()
    }

    // Subtle background copper pour pads
    const r = H.rng(4004)
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.035)' : 'rgba(34,148,92,0.18)'
    for (let i = 0; i < 40; i++) {
      const gx = Math.round((r() * W) / 32) * 32
      const gy = Math.round((r() * Hh) / 32) * 32
      ctx.beginPath()
      ctx.arc(gx, gy, 3.5, 0, TAU)
      ctx.fill()
    }
    BOARD_CACHE.set(key, cv)
    return cv
  }

  function board(ctx, W, Hh, opts = {}) {
    ctx.drawImage(buildBoard(W, Hh, !!opts.black), 0, 0)
  }

  // Gold-plated through-hole via / solder pad
  function pad(ctx, x, y, r = 8, opts = {}) {
    ctx.save()
    ctx.fillStyle = opts.ringColor || PALETTE.gold
    ctx.beginPath()
    ctx.arc(x, y, r, 0, TAU)
    ctx.fill()
    ctx.fillStyle = opts.holeColor || '#08120c'
    ctx.beginPath()
    ctx.arc(x, y, r * 0.45, 0, TAU)
    ctx.fill()
    ctx.restore()
  }

  // Copper PCB trace polyline with progressive draw-on, end vias, and traveling signal pulse
  function trace(ctx, pts, t = 0, opts = {}) {
    if (!pts || pts.length < 2) return
    const prog = H.clamp(opts.prog ?? 1)
    if (prog <= 0) return

    const segLens = []
    let totalLen = 0
    for (let i = 0; i < pts.length - 1; i++) {
      const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1])
      segLens.push(l)
      totalLen += l
    }
    const pointAt = (dist) => {
      let acc = 0
      for (let i = 0; i < segLens.length; i++) {
        if (acc + segLens[i] >= dist || i === segLens.length - 1) {
          const u = segLens[i] > 1e-6 ? H.clamp((dist - acc) / segLens[i]) : 0
          return [H.lerp(pts[i][0], pts[i + 1][0], u), H.lerp(pts[i][1], pts[i + 1][1], u)]
        }
        acc += segLens[i]
      }
      return pts[pts.length - 1]
    }

    const drawDist = totalLen * prog
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = opts.color || PALETTE.copper
    ctx.lineWidth = opts.lineWidth || 5

    ctx.beginPath()
    let rem = drawDist
    ctx.moveTo(pts[0][0], pts[0][1])
    for (let i = 0; i < segLens.length && rem > 0; i++) {
      if (rem >= segLens[i]) {
        ctx.lineTo(pts[i + 1][0], pts[i + 1][1])
        rem -= segLens[i]
      } else {
        const u = rem / segLens[i]
        ctx.lineTo(H.lerp(pts[i][0], pts[i + 1][0], u), H.lerp(pts[i][1], pts[i + 1][1], u))
        rem = 0
      }
    }
    ctx.stroke()

    if (opts.pads !== false) {
      pad(ctx, pts[0][0], pts[0][1], (opts.lineWidth || 5) * 1.35)
      if (prog > 0.98) pad(ctx, pts[pts.length - 1][0], pts[pts.length - 1][1], (opts.lineWidth || 5) * 1.35)
    }

    // Animated signal pulse packet
    if (opts.pulse !== false && totalLen > 1) {
      const pCol = opts.pulseColor || PALETTE.pulse
      const speed = opts.speed ?? 220
      const pos = pointAt((t * speed) % Math.max(1, drawDist))
      const g = ctx.createRadialGradient(pos[0], pos[1], 0, pos[0], pos[1], 16)
      g.addColorStop(0, '#ffffff')
      g.addColorStop(0.35, H.rgba(pCol, 0.92))
      g.addColorStop(1, H.rgba(pCol, 0))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(pos[0], pos[1], 16, 0, TAU)
      ctx.fill()
    }
    ctx.restore()
  }

  // IC Chip package with metallic gull-wing pins, pin-1 notch, and silkscreen part label
  function chip(ctx, x, y, w, h, label, sub = '', opts = {}) {
    const pins = opts.pins ?? 6
    const pinLen = opts.pinLen ?? 14
    ctx.save()
    ctx.fillStyle = PALETTE.gold
    for (let i = 0; i < pins; i++) {
      const py = y + ((i + 0.5) / pins) * h
      ctx.fillRect(x - pinLen, py - 3, pinLen, 6)
      ctx.fillRect(x + w, py - 3, pinLen, 6)
    }

    ctx.shadowColor = 'rgba(0,0,0,0.45)'
    ctx.shadowBlur = 16
    ctx.shadowOffsetY = 6
    ctx.fillStyle = PALETTE.chipBody
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, 8)
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.shadowOffsetY = 0

    ctx.strokeStyle = 'rgba(255,255,255,0.16)'
    ctx.lineWidth = 1.6
    ctx.stroke()

    // Pin-1 alignment dot
    ctx.fillStyle = 'rgba(238,245,240,0.45)'
    ctx.beginPath()
    ctx.arc(x + 16, y + 16, 4.5, 0, TAU)
    ctx.fill()

    ctx.fillStyle = PALETTE.silk
    ctx.font = opts.font || '700 24px "Space Mono", monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, x + w / 2, y + h / 2 - (sub ? 12 : 0))
    if (sub) {
      ctx.fillStyle = PALETTE.copper
      ctx.font = '600 16px "IBM Plex Mono", monospace'
      ctx.fillText(sub, x + w / 2, y + h / 2 + 16)
    }
    ctx.restore()
  }

  // White silkscreen schematic callout box
  function silkBox(ctx, x, y, w, h, code, opts = {}) {
    ctx.save()
    ctx.strokeStyle = opts.color || 'rgba(238, 245, 240, 0.78)'
    ctx.lineWidth = 2
    ctx.strokeRect(x, y, w, h)
    if (code) {
      ctx.fillStyle = PALETTE.silk
      ctx.font = '600 18px "IBM Plex Mono", monospace'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'bottom'
      ctx.fillText(code, x + 4, y - 6)
    }
    ctx.restore()
  }

  // Oscilloscope waveform trace panel
  function scope(ctx, x, y, w, h, fn, t = 0, opts = {}) {
    const col = opts.color || PALETTE.pulse
    ctx.save()
    ctx.fillStyle = 'rgba(6, 16, 14, 0.92)'
    ctx.fillRect(x, y, w, h)
    ctx.strokeStyle = 'rgba(94, 242, 255, 0.16)'
    ctx.lineWidth = 1
    for (let i = 1; i < 8; i++) {
      const gx = x + (w * i) / 8
      ctx.beginPath(); ctx.moveTo(gx, y); ctx.lineTo(gx, y + h); ctx.stroke()
    }
    for (let j = 1; j < 4; j++) {
      const gy = y + (h * j) / 4
      ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + w, gy); ctx.stroke()
    }

    ctx.strokeStyle = col
    ctx.shadowColor = col
    ctx.shadowBlur = 10
    ctx.lineWidth = 2.5
    ctx.beginPath()
    const samples = opts.samples ?? 80
    for (let i = 0; i <= samples; i++) {
      const u = i / samples
      const v = H.clamp(fn(u, t), -1, 1)
      const px = x + u * w
      const py = y + h / 2 - v * (h * 0.4)
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.stroke()
    ctx.shadowBlur = 0
    ctx.strokeStyle = PALETTE.silk
    ctx.lineWidth = 1.6
    ctx.strokeRect(x, y, w, h)
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.025, 4004 + (Math.floor(t * 10) % 4))
    H.vignette(ctx, W, Hh, 0.34, '2,12,8')
  }

  window.PCB = {
    PALETTE,
    board,
    pad,
    trace,
    chip,
    silkBox,
    scope,
    finish,
  }
})()
