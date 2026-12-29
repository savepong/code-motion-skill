// Medical X-Ray / Thermal Scan style engine (Tech & Science Diagnostics).
// Radiograph ice-cyan or FLIR thermal-heatmap imaging, translucent luminous density silhouettes,
// sweeping diagnostic laser scan beams, DICOM clinical corner telemetry, and precision calipers.
;(function () {
  'use strict'
  const TAU = Math.PI * 2

  const PALETTE = {
    bg: '#02070d',
    glow: '#092438',
    xray: '#8deeff',
    bone: '#e6fbff',
    scan: '#00ffd5',
    alert: '#ff4d6d',
    amber: '#ffbe3b',
    hud: 'rgba(141, 238, 255, 0.78)',
  }

  // Maps normalized heat value v in [0..1] to an ironbow FLIR thermal RGB array
  function thermalColor(v) {
    const x = H.clamp(v)
    const stops = [
      [10, 6, 36],
      [88, 16, 130],
      [196, 44, 110],
      [246, 136, 32],
      [255, 246, 168],
    ]
    const scaled = x * (stops.length - 1)
    const i = Math.min(stops.length - 2, Math.floor(scaled))
    const f = scaled - i
    return [
      Math.round(H.lerp(stops[i][0], stops[i + 1][0], f)),
      Math.round(H.lerp(stops[i][1], stops[i + 1][1], f)),
      Math.round(H.lerp(stops[i][2], stops[i + 1][2], f)),
    ]
  }

  // Radiographic lightbox backdrop with fine calibration ruler grid
  function screen(ctx, W, Hh, opts = {}) {
    ctx.fillStyle = PALETTE.bg
    ctx.fillRect(0, 0, W, Hh)
    const g = ctx.createRadialGradient(W / 2, Hh / 2, 30, W / 2, Hh / 2, Math.max(W, Hh) * 0.65)
    g.addColorStop(0, opts.thermal ? '#16082a' : PALETTE.glow)
    g.addColorStop(1, PALETTE.bg)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, Hh)

    if (opts.grid !== false) {
      ctx.save()
      ctx.strokeStyle = opts.thermal ? 'rgba(255,180,80,0.08)' : 'rgba(141,238,255,0.08)'
      ctx.lineWidth = 1
      const step = opts.step || 64
      for (let x = step; x < W; x += step) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, Hh); ctx.stroke()
      }
      for (let y = step; y < Hh; y += step) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke()
      }
      ctx.restore()
    }
  }

  // Translucent X-ray density polygon with glowing outer cortex rim
  function radiographPoly(ctx, pts, opts = {}) {
    if (!pts || pts.length < 3) return
    const col = opts.color || PALETTE.xray
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.beginPath()
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])))
    ctx.closePath()
    ctx.fillStyle = H.rgba(col, opts.fillAlpha ?? 0.18)
    ctx.fill()
    ctx.strokeStyle = H.rgba(opts.rimColor || PALETTE.bone, opts.strokeAlpha ?? 0.85)
    ctx.shadowColor = col
    ctx.shadowBlur = opts.glow ?? 16
    ctx.lineWidth = opts.lineWidth ?? 2.4
    ctx.stroke()
    ctx.restore()
  }

  // Sweeping diagnostic scan beam (horizontal or vertical)
  function scanBeam(ctx, W, Hh, pos, opts = {}) {
    const vertical = !!opts.vertical
    const col = opts.color || PALETTE.scan
    const spread = opts.spread ?? 64
    ctx.save()
    if (vertical) {
      const g = ctx.createLinearGradient(pos - spread, 0, pos + spread, 0)
      g.addColorStop(0, H.rgba(col, 0))
      g.addColorStop(0.5, H.rgba(col, 0.35))
      g.addColorStop(1, H.rgba(col, 0))
      ctx.fillStyle = g
      ctx.fillRect(pos - spread, 0, spread * 2, Hh)
      ctx.strokeStyle = '#ffffff'
      ctx.shadowColor = col
      ctx.shadowBlur = 14
      ctx.lineWidth = 2.5
      ctx.beginPath(); ctx.moveTo(pos, 0); ctx.lineTo(pos, Hh); ctx.stroke()
    } else {
      const g = ctx.createLinearGradient(0, pos - spread, 0, pos + spread)
      g.addColorStop(0, H.rgba(col, 0))
      g.addColorStop(0.5, H.rgba(col, 0.35))
      g.addColorStop(1, H.rgba(col, 0))
      ctx.fillStyle = g
      ctx.fillRect(0, pos - spread, W, spread * 2)
      ctx.strokeStyle = '#ffffff'
      ctx.shadowColor = col
      ctx.shadowBlur = 14
      ctx.lineWidth = 2.5
      ctx.beginPath(); ctx.moveTo(0, pos); ctx.lineTo(W, pos); ctx.stroke()
    }
    ctx.restore()
  }

  // Clinical DICOM corner telemetry overlay (top-left metadata, top-right series, side ruler)
  function dicomHud(ctx, W, Hh, meta = {}) {
    const m = meta.margin ?? 34
    const col = meta.color || PALETTE.hud
    ctx.save()
    ctx.fillStyle = col
    ctx.strokeStyle = col
    ctx.font = '600 18px "IBM Plex Mono", monospace'

    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ;(meta.topLeft || ['SCAN // LIVE', '120 kV · 240 mA']).forEach((line, i) => {
      ctx.fillText(line, m, m + i * 24)
    })

    ctx.textAlign = 'right'
    ;(meta.topRight || ['SLICE 042/128', 'FOV 320mm']).forEach((line, i) => {
      ctx.fillText(line, W - m, m + i * 24)
    })

    // Right-edge millimeter scale bar
    const rx = W - m - 8
    const ry0 = Hh * 0.3
    const ry1 = Hh * 0.7
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(rx, ry0)
    ctx.lineTo(rx, ry1)
    for (let i = 0; i <= 10; i++) {
      const ty = H.lerp(ry0, ry1, i / 10)
      const len = i % 5 === 0 ? 14 : 7
      ctx.moveTo(rx - len, ty)
      ctx.lineTo(rx, ty)
    }
    ctx.stroke()
    ctx.restore()
  }

  // Diagnostic distance caliper between point a and point b with measurement readout
  function caliper(ctx, a, b, label, prog = 1, opts = {}) {
    const p = H.ease.out(H.clamp(prog))
    if (p <= 0) return
    const col = opts.color || PALETTE.amber
    const mx = H.lerp(a[0], b[0], p)
    const my = H.lerp(a[1], b[1], p)
    ctx.save()
    ctx.strokeStyle = col
    ctx.fillStyle = col
    ctx.lineWidth = 2
    ctx.setLineDash([6, 4])
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(mx, my); ctx.stroke()
    ctx.setLineDash([])

    for (const pt of [a, [mx, my]]) {
      ctx.beginPath(); ctx.arc(pt[0], pt[1], 4.5, 0, TAU); ctx.fill()
    }
    if (label && p > 0.5) {
      ctx.globalAlpha = H.smooth(0.5, 1, p)
      ctx.font = '700 22px "IBM Plex Mono", monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'bottom'
      ctx.fillText(label, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 10)
    }
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.032, 950 + (Math.floor(t * 14) % 6))
    H.vignette(ctx, W, Hh, 0.44, '0,4,10')
  }

  window.XRAY = {
    PALETTE,
    thermalColor,
    screen,
    radiographPoly,
    scanBeam,
    dicomHud,
    caliper,
    finish,
  }
})()
