// Visual Parable style engine (Cinema & Social / Wordless Emotional 2D Storytelling).
// Letterboxed pure-black 9:16 stage with feathered vignette curtains, two-tier hillside geography,
// expressive stick-figure pantomime with snap-cut facial states, emotional aura/weather telemetry,
// late typographic thesis cascade, trim-path curved CTA arrow, and emotional music + Foley scoring.
// Pure deterministic Canvas 2D (H.rng / H.ease only — never Math.random or Date.now).
;(function () {
  'use strict'

  const TAU = Math.PI * 2
  const THAI_RE = /[\u0E00-\u0E7F]/

  const PALETTE = {
    void: '#000000',
    skyTop: '#050712',
    skyMid: '#0c1226',
    skyBot: '#181f38',
    skyRainTop: '#04060d',
    skyRainBot: '#111624',
    slopeFar: '#121728',
    slopeNear: '#1a2034',
    slopeRim: 'rgba(155, 175, 222, 0.26)',
    goldBright: '#ffbe3d',
    goldWarm: '#ff8a2b',
    goldDim: '#73563c',
    accentPink: '#f03e74',
    companionHair: '#b34d3d',
    companionRim: '#f45d8f',
    companionBody: '#d9dfe9',
    npcBody: '#9aa7be',
    boulderLight: '#80889c',
    boulderMid: '#585f72',
    boulderDark: '#303544',
    white: '#f8fafc',
    muted: 'rgba(248, 250, 252, 0.72)',
    sweat: '#7ad7ff',
    rain: 'rgba(184, 212, 248, 0.34)',
  }

  // Deterministic stage geometry inside 1000x1000 normalized world space
  function slopeY(x, tier = 'lower') {
    const u = x / 1000
    if (tier === 'upper') {
      // Elevated background ridge rising gently left-to-right
      return 505 - u * 185 + Math.sin(u * 5.2 + 0.6) * 8
    }
    // Primary foreground slope rising left-to-right
    return 820 - u * 235 + Math.sin(u * 4.4 - 0.4) * 10
  }

  function slopeAngle(x, tier = 'lower') {
    const dx = 12
    return Math.atan2(slopeY(x + dx, tier) - slopeY(x - dx, tier), dx * 2)
  }

  // Responsive stage + letterbox layout respecting LAYOUT.viewport safe zones
  function stageLayout(W, Hh) {
    const vp = window.LAYOUT ? window.LAYOUT.viewport(W, Hh) : null
    const vertical = Hh > W * 1.1
    const square = !vertical && W <= Hh * 1.1
    const safe = vp
      ? vp.safe
      : {
          left: W * 0.06,
          top: Hh * (vertical ? 0.1 : 0.06),
          right: W * (vertical ? 0.86 : 0.94),
          bottom: Hh * (vertical ? 0.8 : 0.9),
          w: W * (vertical ? 0.8 : 0.88),
          h: Hh * (vertical ? 0.7 : 0.84),
          cx: W * 0.5,
          cy: Hh * 0.5,
        }

    if (vertical) {
      // Centered cinematic window framed by pure black top header & bottom thesis zones,
      // keeping both header and 3-line thesis + curved arrow strictly inside safe.top..safe.bottom.
      const stageW = W
      const stageH = Math.round(Hh * 0.445)
      const stageY = Math.round(safe.top + 206)
      return {
        W,
        H: Hh,
        vertical: true,
        square: false,
        wide: false,
        safe,
        cx: safe.cx,
        stage: { x: 0, y: stageY, w: stageW, h: stageH },
        headerY: safe.top + 6,
        thesisY: stageY + stageH + 14,
        feather: Math.round(stageH * 0.11),
      }
    }

    if (square) {
      const stageW = W
      const stageH = Math.round(Hh * 0.62)
      const stageY = Math.round(Hh * 0.19)
      return {
        W,
        H: Hh,
        vertical: false,
        square: true,
        wide: false,
        safe,
        cx: safe.cx,
        stage: { x: 0, y: stageY, w: stageW, h: stageH },
        headerY: safe.top + 6,
        thesisY: stageY + stageH + 18,
        feather: Math.round(stageH * 0.1),
      }
    }

    // 16:9 widescreen: full-width panoramic stage with slim cinematic letterbox bands
    const stageW = W
    const stageH = Math.round(Hh * 0.66)
    const stageY = Math.round(Hh * 0.16)
    return {
      W,
      H: Hh,
      vertical: false,
      square: false,
      wide: true,
      safe,
      cx: safe.cx,
      stage: { x: 0, y: stageY, w: stageW, h: stageH },
      headerY: safe.top - 4,
      thesisY: stageY + stageH + 14,
      feather: Math.round(stageH * 0.11),
    }
  }

  // Keyframed camera: keyframes = [{ t, x, y, zoom, cut?: boolean }, ...] in 0..1000 world coords
  function cameraAt(keyframes, t) {
    if (!keyframes || !keyframes.length) return { x: 500, y: 550, zoom: 1 }
    if (t <= keyframes[0].t) return { x: keyframes[0].x, y: keyframes[0].y, zoom: keyframes[0].zoom ?? 1 }
    for (let i = 0; i < keyframes.length - 1; i++) {
      const a = keyframes[i]
      const b = keyframes[i + 1]
      if (t <= b.t) {
        if (b.cut) {
          return t >= b.t - 1e-4 ? { x: b.x, y: b.y, zoom: b.zoom ?? 1 } : { x: a.x, y: a.y, zoom: a.zoom ?? 1 }
        }
        const span = Math.max(1e-4, b.t - a.t)
        const u = H.ease.inOut(H.clamp((t - a.t) / span))
        return {
          x: H.lerp(a.x, b.x, u),
          y: H.lerp(a.y, b.y, u),
          zoom: H.lerp(a.zoom ?? 1, b.zoom ?? 1, u),
        }
      }
    }
    const last = keyframes[keyframes.length - 1]
    return { x: last.x, y: last.y, zoom: last.zoom ?? 1 }
  }

  // Pure black canvas + clipped camera-transformed 1000x1000 world stage
  function beginStage(ctx, W, Hh, cam, layout) {
    const L = layout || stageLayout(W, Hh)
    ctx.fillStyle = PALETTE.void
    ctx.fillRect(0, 0, W, Hh)

    const s = L.stage
    ctx.save()
    ctx.beginPath()
    ctx.rect(s.x, s.y, s.w, s.h)
    ctx.clip()

    const zoom = cam?.zoom ?? 1
    const cx = cam?.x ?? 500
    const cy = cam?.y ?? 550
    const baseScale = Math.min(s.w / 1000, s.h / 1000) * (L.wide ? 1.24 : 1.0)
    ctx.translate(s.x + s.w * 0.5, s.y + s.h * 0.5)
    ctx.scale(baseScale * zoom, baseScale * zoom)
    ctx.translate(-cx, -cy)
    return L
  }

  // Restores stage transform and paints soft top/bottom black feather curtains into the letterbox bars
  function endStage(ctx, W, Hh, layout) {
    const L = layout || stageLayout(W, Hh)
    ctx.restore()

    const s = L.stage
    const f = L.feather
    ctx.save()
    // Top feather curtain
    const gTop = ctx.createLinearGradient(0, s.y, 0, s.y + f)
    gTop.addColorStop(0, 'rgba(0,0,0,1)')
    gTop.addColorStop(0.45, 'rgba(0,0,0,0.58)')
    gTop.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = gTop
    ctx.fillRect(s.x, s.y - 2, s.w, f + 2)

    // Bottom feather curtain
    const gBot = ctx.createLinearGradient(0, s.y + s.h - f, 0, s.y + s.h)
    gBot.addColorStop(0, 'rgba(0,0,0,0)')
    gBot.addColorStop(0.55, 'rgba(0,0,0,0.62)')
    gBot.addColorStop(1, 'rgba(0,0,0,1)')
    ctx.fillStyle = gBot
    ctx.fillRect(s.x, s.y + s.h - f, s.w, f + 2)

    // Subtle side edge framing for cinematic depth
    const gSideL = ctx.createLinearGradient(s.x, 0, s.x + s.w * 0.08, 0)
    gSideL.addColorStop(0, 'rgba(0,0,0,0.55)')
    gSideL.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = gSideL
    ctx.fillRect(s.x, s.y, s.w * 0.08, s.h)

    const gSideR = ctx.createLinearGradient(s.x + s.w * 0.92, 0, s.x + s.w, 0)
    gSideR.addColorStop(0, 'rgba(0,0,0,0)')
    gSideR.addColorStop(1, 'rgba(0,0,0,0.55)')
    ctx.fillStyle = gSideR
    ctx.fillRect(s.x + s.w * 0.92, s.y, s.w * 0.08, s.h)
    ctx.restore()
  }

  // Starry night sky inside 1000x1000 world coordinates (extends overscan for wide/zoomed cameras)
  function nightSky(ctx, t, opts = {}) {
    const rainAmt = H.clamp(opts.rainIntensity ?? 0)
    const topCol = H.rgba(H.mix(PALETTE.skyTop, PALETTE.skyRainTop, rainAmt))
    const midCol = H.rgba(H.mix(PALETTE.skyMid, '#0b101d', rainAmt))
    const botCol = H.rgba(H.mix(PALETTE.skyBot, PALETTE.skyRainBot, rainAmt))

    const g = ctx.createLinearGradient(0, -300, 0, 1100)
    g.addColorStop(0, topCol)
    g.addColorStop(0.55, midCol)
    g.addColorStop(1, botCol)
    ctx.fillStyle = g
    ctx.fillRect(-500, -300, 2000, 1600)

    // Subtle atmospheric horizon mist
    const mist = ctx.createRadialGradient(540, 480, 60, 540, 480, 680)
    mist.addColorStop(0, `rgba(92, 118, 178, ${0.14 * (1 - rainAmt * 0.55)})`)
    mist.addColorStop(1, 'rgba(12, 18, 38, 0)')
    ctx.fillStyle = mist
    ctx.fillRect(-500, -300, 2000, 1600)

    // Deterministic twinkling starfield (dims softly when rain clouds roll in)
    const starAlpha = 1 - rainAmt * 0.68
    if (starAlpha > 0.04) {
      const r = H.rng(opts.seed ?? 901)
      const count = opts.stars ?? 90
      ctx.save()
      for (let i = 0; i < count; i++) {
        const sx = r.range(-360, 1360)
        const sy = r.range(-140, 580)
        const sr = r.range(0.9, 2.5)
        const phase = r.range(0, TAU)
        const spd = r.range(0.9, 2.4)
        const tw = 0.45 + 0.55 * Math.sin(t * spd + phase)
        ctx.fillStyle = `rgba(235, 242, 255, ${(0.28 + 0.62 * tw) * starAlpha})`
        ctx.beginPath()
        ctx.arc(sx, sy, sr, 0, TAU)
        ctx.fill()
      }
      ctx.restore()
    }
  }

  // Two parallel inclined slopes (upper background ridge + lower foreground path)
  function twoTierSlope(ctx, opts = {}) {
    const rainAmt = H.clamp(opts.rainIntensity ?? 0)
    const farTop = H.rgba(H.mix('#1a223a', '#131826', rainAmt))
    const farBot = '#090c16'
    const nearTop = H.rgba(H.mix('#222b44', '#161b29', rainAmt))
    const nearBot = '#070910'

    // Upper ridge
    ctx.save()
    const gFar = ctx.createLinearGradient(0, 260, 0, 860)
    gFar.addColorStop(0, farTop)
    gFar.addColorStop(1, farBot)
    ctx.fillStyle = gFar
    ctx.beginPath()
    ctx.moveTo(-450, 1200)
    for (let x = -450; x <= 1450; x += 40) {
      ctx.lineTo(x, slopeY(x, 'upper'))
    }
    ctx.lineTo(1450, 1200)
    ctx.closePath()
    ctx.fill()

    // Upper ridge soft moonlit rim line
    ctx.strokeStyle = `rgba(170, 192, 238, ${0.22 - rainAmt * 0.08})`
    ctx.lineWidth = 3
    ctx.beginPath()
    for (let x = -450; x <= 1450; x += 30) {
      const y = slopeY(x, 'upper')
      if (x === -450) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()

    // Soft valley mist separating upper ridge and lower path
    const valley = ctx.createLinearGradient(0, 420, 0, 760)
    valley.addColorStop(0, 'rgba(6, 9, 20, 0)')
    valley.addColorStop(0.55, 'rgba(6, 9, 20, 0.56)')
    valley.addColorStop(1, 'rgba(6, 9, 20, 0)')
    ctx.fillStyle = valley
    ctx.fillRect(-450, 420, 1900, 340)

    // Lower foreground path
    const gNear = ctx.createLinearGradient(0, 560, 0, 1180)
    gNear.addColorStop(0, nearTop)
    gNear.addColorStop(1, nearBot)
    ctx.fillStyle = gNear
    ctx.beginPath()
    ctx.moveTo(-450, 1300)
    for (let x = -450; x <= 1450; x += 40) {
      ctx.lineTo(x, slopeY(x, 'lower'))
    }
    ctx.lineTo(1450, 1300)
    ctx.closePath()
    ctx.fill()

    // Foreground rim highlight + subtle pebble texture
    ctx.strokeStyle = `rgba(190, 210, 250, ${0.28 - rainAmt * 0.09})`
    ctx.lineWidth = 3.5
    ctx.beginPath()
    for (let x = -450; x <= 1450; x += 30) {
      const y = slopeY(x, 'lower')
      if (x === -450) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()

    const r = H.rng(opts.seed ?? 404)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.07)'
    for (let i = 0; i < 42; i++) {
      const px = r.range(-200, 1200)
      const py = slopeY(px, 'lower') + r.range(10, 95)
      ctx.beginPath()
      ctx.ellipse(px, py, r.range(3, 11), r.range(1.5, 4), -0.22, 0, TAU)
      ctx.fill()
    }
    ctx.restore()
  }

  // Deterministic angled rain streaks + tiny splash ticks along slope surfaces
  function rain(ctx, t, intensity = 1, opts = {}) {
    const amt = H.clamp(intensity)
    if (amt <= 0.01) return
    const count = Math.round((opts.count ?? 120) * amt)
    const r = H.rng(opts.seed ?? 777)
    const dx = -34
    const dy = 110

    ctx.save()
    ctx.lineCap = 'round'
    for (let i = 0; i < count; i++) {
      const baseX = r.range(-300, 1450)
      const speed = r.range(680, 1080)
      const phase = r.range(0, 1)
      const len = r.range(0.55, 1.15)
      const prog = (phase + (t * speed) / 1350) % 1
      const y = -220 + prog * 1350
      const x = baseX - prog * 360
      const alpha = r.range(0.14, 0.42) * amt

      ctx.strokeStyle = `rgba(190, 218, 255, ${alpha})`
      ctx.lineWidth = r.range(1.1, 2.3)
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + dx * len, y + dy * len)
      ctx.stroke()
    }

    // Tiny raindrop splash ticks on the lower slope
    const splashCount = Math.round(18 * amt)
    for (let i = 0; i < splashCount; i++) {
      const sx = r.range(-60, 1060)
      const sy = slopeY(sx, i % 3 === 0 ? 'upper' : 'lower')
      const cycle = (t * 3.4 + r.range(0, 1)) % 1
      if (cycle < 0.35) {
        const u = cycle / 0.35
        const a = (1 - u) * 0.4 * amt
        ctx.strokeStyle = `rgba(204, 228, 255, ${a})`
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.moveTo(sx - 5 * u, sy - 4 * u)
        ctx.lineTo(sx - 9 * u, sy - 9 * u)
        ctx.moveTo(sx + 4 * u, sy - 4 * u)
        ctx.lineTo(sx + 8 * u, sy - 8 * u)
        ctx.stroke()
      }
    }
    ctx.restore()
  }

  // Massive faceted rock boulder with contact shadow and strain jitter
  function boulder(ctx, x, y, r, opts = {}) {
    const shake = opts.shake ?? 0
    const t = opts.t ?? 0
    const jx = shake ? Math.sin(t * 48) * shake * 2.2 : 0
    const jy = shake ? Math.cos(t * 53) * shake * 1.4 : 0
    const cx = x + jx
    const cy = y - r * 0.88 + jy
    const rng = H.rng(opts.seed ?? 31)
    const sides = 10
    const pts = []
    for (let i = 0; i < sides; i++) {
      const ang = (i / sides) * TAU
      const rad = r * (0.86 + rng() * 0.24)
      pts.push([cx + Math.cos(ang) * rad * 1.08, cy + Math.sin(ang) * rad * 0.94])
    }

    ctx.save()
    // Ground contact shadow
    ctx.fillStyle = 'rgba(2, 4, 10, 0.56)'
    ctx.beginPath()
    ctx.ellipse(cx + 6, y + 4, r * 1.08, r * 0.24, opts.slopeAngle ?? -0.22, 0, TAU)
    ctx.fill()

    // Base boulder silhouette
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.42, r * 0.1, cx, cy, r * 1.2)
    g.addColorStop(0, opts.light || PALETTE.boulderLight)
    g.addColorStop(0.55, opts.mid || PALETTE.boulderMid)
    g.addColorStop(1, opts.dark || PALETTE.boulderDark)
    ctx.fillStyle = g
    ctx.beginPath()
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])))
    ctx.closePath()
    ctx.fill()

    // Faceted rock shade planes & cracks
    ctx.strokeStyle = 'rgba(18, 22, 34, 0.55)'
    ctx.lineWidth = Math.max(2, r * 0.032)
    ctx.beginPath()
    ctx.moveTo(pts[1][0], pts[1][1])
    ctx.lineTo(cx + r * 0.1, cy + r * 0.05)
    ctx.lineTo(pts[5][0], pts[5][1])
    ctx.moveTo(cx + r * 0.1, cy + r * 0.05)
    ctx.lineTo(pts[8][0], pts[8][1])
    ctx.stroke()

    // Top moonlight edge highlight
    ctx.strokeStyle = 'rgba(220, 232, 255, 0.32)'
    ctx.lineWidth = Math.max(2, r * 0.035)
    ctx.beginPath()
    ctx.moveTo(pts[6][0], pts[6][1])
    ctx.lineTo(pts[7][0], pts[7][1])
    ctx.lineTo(pts[8][0], pts[8][1])
    ctx.lineTo(pts[9][0], pts[9][1])
    ctx.stroke()

    // Rope harness wrap around boulder when requested
    if (opts.harness) {
      ctx.strokeStyle = '#c8a97e'
      ctx.lineWidth = Math.max(3, r * 0.052)
      ctx.beginPath()
      ctx.moveTo(cx - r * 0.45, cy - r * 0.72)
      ctx.quadraticCurveTo(cx + r * 0.18, cy + r * 0.06, cx + r * 0.58, cy + r * 0.56)
      ctx.stroke()
    }
    ctx.restore()

    return {
      cx,
      cy,
      anchorRight: [cx + r * 0.78, cy - r * 0.08],
      anchorLeft: [cx - r * 0.78, cy + r * 0.04],
    }
  }

  // Taut vibrating rope (slack=0) or sagging abandoned rope resting on slope (slack=1)
  function rope(ctx, p1, p2, opts = {}) {
    const slack = H.clamp(opts.slack ?? 0)
    const tenseVib = slack < 0.15 ? Math.sin((opts.t ?? 0) * 58) * (opts.vibrate ?? 1.8) : 0
    const mx = (p1[0] + p2[0]) * 0.5
    const my = (p1[1] + p2[1]) * 0.5 + slack * 72 + tenseVib

    ctx.save()
    ctx.strokeStyle = opts.color || '#d5b78c'
    ctx.lineWidth = opts.lineWidth ?? 5.5
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(p1[0], p1[1])
    ctx.quadraticCurveTo(mx, my, p2[0], p2[1])
    ctx.stroke()
    ctx.restore()
  }

  // Crisp vector zodiac glyph renderer (all 12 signs — zero emoji/font dependency)
  function zodiacGlyph(ctx, sign, cx, cy, r, opts = {}) {
    const col = opts.color || PALETTE.accentPink
    const lw = opts.lineWidth ?? Math.max(3, r * 0.16)
    ctx.save()
    ctx.translate(cx, cy)
    ctx.strokeStyle = col
    ctx.fillStyle = col
    ctx.lineWidth = lw
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    if (opts.glow) {
      ctx.shadowColor = col
      ctx.shadowBlur = opts.glow
    }

    const s = String(sign || 'leo').toLowerCase()
    ctx.beginPath()
    if (s === 'leo') {
      // Classic Leo loop-and-tail glyph (♌)
      ctx.arc(-r * 0.42, r * 0.22, r * 0.28, 0, TAU)
      ctx.moveTo(-r * 0.24, 0)
      ctx.bezierCurveTo(-r * 0.42, -r * 0.92, r * 0.58, -r * 0.92, r * 0.48, -r * 0.05)
      ctx.bezierCurveTo(r * 0.42, r * 0.58, r * 0.18, r * 0.84, r * 0.58, r * 0.74)
      ctx.bezierCurveTo(r * 0.76, r * 0.69, r * 0.84, r * 0.52, r * 0.76, r * 0.36)
    } else if (s === 'aries') {
      ctx.moveTo(0, r * 0.82)
      ctx.lineTo(0, -r * 0.15)
      ctx.bezierCurveTo(0, -r * 0.85, -r * 0.88, -r * 0.85, -r * 0.72, -r * 0.18)
      ctx.moveTo(0, -r * 0.15)
      ctx.bezierCurveTo(0, -r * 0.85, r * 0.88, -r * 0.85, r * 0.72, -r * 0.18)
    } else if (s === 'libra') {
      ctx.moveTo(-r * 0.8, r * 0.58)
      ctx.lineTo(r * 0.8, r * 0.58)
      ctx.moveTo(-r * 0.8, r * 0.18)
      ctx.lineTo(-r * 0.34, r * 0.18)
      ctx.arc(0, r * 0.18, r * 0.34, Math.PI, 0, false)
      ctx.lineTo(r * 0.8, r * 0.18)
    } else if (s === 'virgo') {
      ctx.moveTo(-r * 0.72, -r * 0.52)
      ctx.lineTo(-r * 0.72, r * 0.45)
      ctx.moveTo(-r * 0.72, -r * 0.22)
      ctx.quadraticCurveTo(-r * 0.44, -r * 0.72, -r * 0.22, -r * 0.2)
      ctx.lineTo(-r * 0.22, r * 0.45)
      ctx.moveTo(-r * 0.22, -r * 0.22)
      ctx.quadraticCurveTo(r * 0.06, -r * 0.72, r * 0.28, -r * 0.2)
      ctx.lineTo(r * 0.28, r * 0.52)
      ctx.bezierCurveTo(r * 0.28, r * 0.9, r * 0.82, r * 0.32, r * 0.72, -r * 0.16)
      ctx.quadraticCurveTo(r * 0.62, -r * 0.52, r * 0.28, r * 0.08)
    } else if (s === 'scorpio') {
      ctx.moveTo(-r * 0.72, -r * 0.5)
      ctx.lineTo(-r * 0.72, r * 0.45)
      ctx.moveTo(-r * 0.72, -r * 0.22)
      ctx.quadraticCurveTo(-r * 0.46, -r * 0.7, -r * 0.22, -r * 0.2)
      ctx.lineTo(-r * 0.22, r * 0.45)
      ctx.moveTo(-r * 0.22, -r * 0.22)
      ctx.quadraticCurveTo(r * 0.04, -r * 0.7, r * 0.28, -r * 0.2)
      ctx.lineTo(r * 0.28, r * 0.42)
      ctx.quadraticCurveTo(r * 0.32, r * 0.8, r * 0.76, r * 0.58)
      ctx.lineTo(r * 0.58, r * 0.44)
      ctx.moveTo(r * 0.76, r * 0.58)
      ctx.lineTo(r * 0.66, r * 0.78)
    } else if (s === 'taurus') {
      ctx.arc(0, r * 0.26, r * 0.46, 0, TAU)
      ctx.moveTo(-r * 0.65, -r * 0.68)
      ctx.quadraticCurveTo(0, r * 0.04, r * 0.65, -r * 0.68)
    } else if (s === 'cancer') {
      ctx.arc(-r * 0.42, -r * 0.24, r * 0.22, 0, TAU)
      ctx.moveTo(-r * 0.42, -r * 0.46)
      ctx.quadraticCurveTo(r * 0.3, -r * 0.68, r * 0.65, -r * 0.14)
      ctx.moveTo(r * 0.64, r * 0.24)
      ctx.arc(r * 0.42, r * 0.24, r * 0.22, 0, TAU)
      ctx.moveTo(r * 0.42, r * 0.46)
      ctx.quadraticCurveTo(-r * 0.3, r * 0.68, -r * 0.65, r * 0.14)
    } else if (s === 'sagittarius') {
      ctx.moveTo(-r * 0.65, r * 0.65)
      ctx.lineTo(r * 0.65, -r * 0.65)
      ctx.moveTo(r * 0.15, -r * 0.65)
      ctx.lineTo(r * 0.65, -r * 0.65)
      ctx.lineTo(r * 0.65, -r * 0.15)
      ctx.moveTo(-r * 0.45, r * 0.05)
      ctx.lineTo(r * 0.05, r * 0.55)
    } else if (s === 'pisces') {
      ctx.moveTo(-r * 0.58, -r * 0.72)
      ctx.quadraticCurveTo(-r * 0.08, 0, -r * 0.58, r * 0.72)
      ctx.moveTo(r * 0.58, -r * 0.72)
      ctx.quadraticCurveTo(r * 0.08, 0, r * 0.58, r * 0.72)
      ctx.moveTo(-r * 0.72, 0)
      ctx.lineTo(r * 0.72, 0)
    } else if (s === 'aquarius') {
      for (const oy of [-r * 0.24, r * 0.26]) {
        ctx.moveTo(-r * 0.74, oy)
        ctx.lineTo(-r * 0.37, oy - r * 0.22)
        ctx.lineTo(0, oy)
        ctx.lineTo(r * 0.37, oy - r * 0.22)
        ctx.lineTo(r * 0.74, oy)
      }
    } else if (s === 'gemini') {
      ctx.moveTo(-r * 0.68, -r * 0.68)
      ctx.quadraticCurveTo(0, -r * 0.42, r * 0.68, -r * 0.68)
      ctx.moveTo(-r * 0.68, r * 0.68)
      ctx.quadraticCurveTo(0, r * 0.42, r * 0.68, r * 0.68)
      ctx.moveTo(-r * 0.26, -r * 0.56)
      ctx.lineTo(-r * 0.26, r * 0.56)
      ctx.moveTo(r * 0.26, -r * 0.56)
      ctx.lineTo(r * 0.26, r * 0.56)
    } else {
      // Capricorn or fallback constellation star
      ctx.moveTo(-r * 0.68, -r * 0.5)
      ctx.lineTo(-r * 0.22, r * 0.42)
      ctx.lineTo(r * 0.24, -r * 0.42)
      ctx.lineTo(r * 0.24, r * 0.34)
      ctx.arc(r * 0.48, r * 0.38, r * 0.24, Math.PI, TAU * 1.15)
    }
    ctx.stroke()
    ctx.restore()
  }

  // Internal helper: draw archetype headwear/aura behind & around head
  function drawArchetypeHalo(ctx, archetype, hx, hy, headR, aura, t) {
    const a = H.clamp(aura)
    const maneCol = H.rgba(H.mix(PALETTE.goldDim, PALETTE.goldBright, a))
    const rimCol = H.rgba(H.mix('#927152', '#ffe699', a))

    // Radial emotional aura bloom (acts as protagonist's energy meter)
    if (a > 0.03) {
      const bloomR = headR * (2.6 + a * 2.2)
      const g = ctx.createRadialGradient(hx, hy, headR * 0.4, hx, hy, bloomR)
      g.addColorStop(0, `rgba(255, 186, 62, ${0.42 * a})`)
      g.addColorStop(0.45, `rgba(255, 134, 42, ${0.18 * a})`)
      g.addColorStop(1, 'rgba(255, 134, 42, 0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(hx, hy, bloomR, 0, TAU)
      ctx.fill()
    }

    if (archetype === 'leo') {
      // Fluffy scalloped lion mane tufts + rounded lion ears
      const tufts = 11
      const pulse = 1 + Math.sin(t * 3.0) * 0.025 * a
      ctx.save()
      ctx.fillStyle = maneCol
      ctx.strokeStyle = rimCol
      ctx.lineWidth = 2.4
      ctx.beginPath()
      for (let i = 0; i < tufts; i++) {
        const a0 = (i / tufts) * TAU - Math.PI / 2
        const a1 = ((i + 0.5) / tufts) * TAU - Math.PI / 2
        const a2 = ((i + 1) / tufts) * TAU - Math.PI / 2
        const rIn = headR * 1.18 * pulse
        const rOut = headR * 1.66 * pulse
        const p0x = hx + Math.cos(a0) * rIn
        const p0y = hy + Math.sin(a0) * rIn
        const cpx = hx + Math.cos(a1) * rOut
        const cpy = hy + Math.sin(a1) * rOut
        const p2x = hx + Math.cos(a2) * rIn
        const p2y = hy + Math.sin(a2) * rIn
        if (i === 0) ctx.moveTo(p0x, p0y)
        ctx.quadraticCurveTo(cpx, cpy, p2x, p2y)
      }
      ctx.closePath()
      ctx.fill()
      ctx.stroke()

      // Rounded lion ears peeking above mane
      for (const side of [-1, 1]) {
        const ex = hx + side * headR * 0.78
        const ey = hy - headR * 0.96
        ctx.beginPath()
        ctx.arc(ex, ey, headR * 0.3, 0, TAU)
        ctx.fill()
        ctx.stroke()
        ctx.fillStyle = H.rgba(H.mix('#3a271b', '#ffdf9e', a), 0.7)
        ctx.beginPath()
        ctx.arc(ex, ey, headR * 0.14, 0, TAU)
        ctx.fill()
        ctx.fillStyle = maneCol
      }
      ctx.restore()
    } else if (archetype === 'aries') {
      ctx.save()
      ctx.strokeStyle = maneCol
      ctx.lineWidth = headR * 0.22
      ctx.lineCap = 'round'
      for (const side of [-1, 1]) {
        ctx.beginPath()
        ctx.moveTo(hx + side * headR * 0.45, hy - headR * 0.75)
        ctx.bezierCurveTo(
          hx + side * headR * 1.4,
          hy - headR * 1.5,
          hx + side * headR * 1.7,
          hy - headR * 0.25,
          hx + side * headR * 1.05,
          hy - headR * 0.15
        )
        ctx.stroke()
      }
      ctx.restore()
    } else if (archetype === 'libra' || archetype === 'virgo') {
      ctx.save()
      ctx.strokeStyle = rimCol
      ctx.lineWidth = 3.2
      ctx.beginPath()
      ctx.ellipse(hx, hy - headR * 1.45, headR * 0.95, headR * 0.28, 0, 0, TAU)
      ctx.stroke()
      ctx.restore()
    }
  }

  // Expressive snap-cut face expressions (4 core + 3 supporting states)
  function drawFace(ctx, hx, hy, r, expression, facing, t, sweat, inkCol) {
    ctx.save()
    ctx.translate(hx + facing * r * 0.14, hy)
    ctx.strokeStyle = inkCol
    ctx.fillStyle = inkCol
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    const eyeY = -r * 0.14
    const eyeSpan = r * 0.34
    const lw = Math.max(2.2, r * 0.11)
    ctx.lineWidth = lw

    if (expression === 'strained') {
      // Squeezed >< eyes + gritted teeth rectangle
      ctx.beginPath()
      ctx.moveTo(-eyeSpan - r * 0.14, eyeY - r * 0.12)
      ctx.lineTo(-eyeSpan + r * 0.12, eyeY)
      ctx.lineTo(-eyeSpan - r * 0.14, eyeY + r * 0.12)
      ctx.moveTo(eyeSpan + r * 0.14, eyeY - r * 0.12)
      ctx.lineTo(eyeSpan - r * 0.12, eyeY)
      ctx.lineTo(eyeSpan + r * 0.14, eyeY + r * 0.12)
      ctx.stroke()

      // Clenched gritting teeth
      const mw = r * 0.54
      const mh = r * 0.24
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(-mw / 2, r * 0.18, mw, mh)
      ctx.strokeRect(-mw / 2, r * 0.18, mw, mh)
      ctx.lineWidth = lw * 0.65
      ctx.beginPath()
      ctx.moveTo(-mw / 2, r * 0.18 + mh * 0.5)
      ctx.lineTo(mw / 2, r * 0.18 + mh * 0.5)
      for (const gx of [-mw * 0.18, mw * 0.18]) {
        ctx.moveTo(gx, r * 0.18)
        ctx.lineTo(gx, r * 0.18 + mh)
      }
      ctx.stroke()
    } else if (expression === 'maskSmile') {
      // Wide cheerful ^^ eyes + open D-smile ("I'm totally fine!")
      ctx.beginPath()
      ctx.arc(-eyeSpan, eyeY + r * 0.06, r * 0.18, Math.PI * 1.12, Math.PI * 1.88)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(eyeSpan, eyeY + r * 0.06, r * 0.18, Math.PI * 1.12, Math.PI * 1.88)
      ctx.stroke()

      ctx.beginPath()
      ctx.arc(0, r * 0.15, r * 0.34, 0, Math.PI)
      ctx.closePath()
      ctx.fillStyle = inkCol
      ctx.fill()
      ctx.stroke()
    } else if (expression === 'warmSmile') {
      // Soft genuine eyes with tiny white eye sparkle + bashful gentle curve
      for (const ex of [-eyeSpan, eyeSpan]) {
        ctx.fillStyle = inkCol
        ctx.beginPath()
        ctx.arc(ex, eyeY, r * 0.12, 0, TAU)
        ctx.fill()
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.arc(ex - r * 0.04, eyeY - r * 0.04, r * 0.045, 0, TAU)
        ctx.fill()
      }
      ctx.beginPath()
      ctx.arc(0, r * 0.14, r * 0.28, Math.PI * 0.15, Math.PI * 0.85)
      ctx.stroke()
    } else if (expression === 'sad') {
      // Drooping brows + downcast eyes + deep heavy frown
      for (const ex of [-eyeSpan, eyeSpan]) {
        ctx.beginPath()
        ctx.arc(ex, eyeY + r * 0.04, r * 0.1, 0, TAU)
        ctx.fill()
      }
      ctx.lineWidth = lw * 0.85
      ctx.beginPath()
      ctx.moveTo(-eyeSpan - r * 0.16, eyeY - r * 0.12)
      ctx.lineTo(-eyeSpan + r * 0.12, eyeY - r * 0.24)
      ctx.moveTo(eyeSpan + r * 0.16, eyeY - r * 0.12)
      ctx.lineTo(eyeSpan - r * 0.12, eyeY - r * 0.24)
      ctx.stroke()

      ctx.lineWidth = lw
      ctx.beginPath()
      ctx.arc(0, r * 0.56, r * 0.28, Math.PI * 1.18, Math.PI * 1.82)
      ctx.stroke()
    } else if (expression === 'surprised') {
      for (const ex of [-eyeSpan, eyeSpan]) {
        ctx.beginPath()
        ctx.arc(ex, eyeY, r * 0.12, 0, TAU)
        ctx.fill()
      }
      ctx.beginPath()
      ctx.arc(0, r * 0.28, r * 0.15, 0, TAU)
      ctx.stroke()
    } else if (expression === 'concerned') {
      for (const ex of [-eyeSpan, eyeSpan]) {
        ctx.beginPath()
        ctx.arc(ex, eyeY, r * 0.1, 0, TAU)
        ctx.fill()
      }
      ctx.lineWidth = lw * 0.8
      ctx.beginPath()
      ctx.moveTo(-eyeSpan - r * 0.14, eyeY - r * 0.15)
      ctx.lineTo(-eyeSpan + r * 0.1, eyeY - r * 0.24)
      ctx.moveTo(eyeSpan + r * 0.14, eyeY - r * 0.15)
      ctx.lineTo(eyeSpan - r * 0.1, eyeY - r * 0.24)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(0, r * 0.44, r * 0.2, Math.PI * 1.2, Math.PI * 1.8)
      ctx.stroke()
    } else {
      // 'watchful' / neutral
      for (const ex of [-eyeSpan, eyeSpan]) {
        ctx.beginPath()
        ctx.arc(ex, eyeY, r * 0.11, 0, TAU)
        ctx.fill()
      }
      ctx.beginPath()
      ctx.moveTo(-r * 0.18, r * 0.28)
      ctx.lineTo(r * 0.18, r * 0.28)
      ctx.stroke()
    }

    // Flying blue sweat drops when straining
    if (sweat > 0.05) {
      const drops = sweat > 0.55 ? 2 : 1
      for (let i = 0; i < drops; i++) {
        const cycle = (t * 2.1 + i * 0.48) % 1
        const dx = -facing * (r * 0.95 + cycle * r * 0.65) - i * r * 0.28
        const dy = -r * 0.55 + cycle * cycle * r * 0.95
        const a = (1 - cycle) * sweat
        ctx.fillStyle = `rgba(122, 215, 255, ${a})`
        ctx.beginPath()
        ctx.moveTo(dx, dy - r * 0.18)
        ctx.quadraticCurveTo(dx + r * 0.14, dy + r * 0.08, dx, dy + r * 0.16)
        ctx.quadraticCurveTo(dx - r * 0.14, dy + r * 0.08, dx, dy - r * 0.18)
        ctx.fill()
      }
    }
    ctx.restore()
  }

  // Expressive articulated stick-figure actor (protagonist, translucent NPC, or colored companion)
  function character(ctx, opts = {}) {
    const x = opts.x ?? 500
    const y = opts.y ?? 650
    const scale = opts.scale ?? 1
    const facing = opts.facing ?? 1
    const role = opts.role || 'protagonist'
    const archetype = opts.archetype || (role === 'protagonist' ? 'leo' : 'none')
    const aura = opts.aura ?? (role === 'protagonist' ? 0.85 : 0)
    const pose = opts.pose || 'standing'
    const expression = opts.expression || 'watchful'
    const t = opts.t ?? 0
    const alpha = H.clamp(opts.alpha ?? (role === 'npc' ? 0.46 : 1))
    const sweat = H.clamp(opts.sweat ?? (expression === 'strained' ? 0.9 : 0))
    const tremble = H.clamp(opts.tremble ?? (pose === 'pulling' && expression === 'strained' ? 0.8 : 0))
    if (alpha <= 0.01) return { handFront: [x, y], handBack: [x, y], shoulder: [x, y], headTop: [x, y] }

    const headR = 26 * scale
    const torsoH = 54 * scale
    const legH = 52 * scale
    const lw = 7.5 * scale

    // Posture offsets based on pose
    let lean = 0
    let bob = Math.sin(t * 2.4) * 1.8 * scale
    let stride = 0
    if (pose === 'pulling') {
      lean = 0.42 * facing
      stride = Math.sin(t * 4.2) * 16 * scale
      bob = Math.abs(Math.sin(t * 4.2)) * 4 * scale
    } else if (pose === 'running') {
      lean = 0.34 * facing
      stride = Math.sin(t * 11.5) * 28 * scale
      bob = Math.abs(Math.sin(t * 11.5)) * 10 * scale
    } else if (pose === 'pushing') {
      lean = 0.48 * facing
      stride = Math.sin(t * 5.2) * 14 * scale
      bob = Math.abs(Math.sin(t * 5.2)) * 3.5 * scale
    } else if (pose === 'walkingSad') {
      lean = 0.16 * facing
      stride = Math.sin(t * 3.6) * 14 * scale
      bob = Math.abs(Math.sin(t * 3.6)) * 2.5 * scale
    } else if (pose === 'celebrating') {
      bob = -Math.abs(Math.sin(t * 6.5)) * 14 * scale
    }

    const jx = tremble ? Math.sin(t * 54) * tremble * 1.8 * scale : 0
    const hipX = x + jx
    const hipY = y - legH - bob
    const shX = hipX + Math.sin(lean) * torsoH
    const shY = hipY - Math.cos(lean) * torsoH
    const headX = shX + Math.sin(lean * 0.7) * (headR * 1.18)
    const headY = shY - Math.cos(lean * 0.7) * (headR * 1.18)

    // Limb targets
    const foot1 = [hipX + stride, y]
    const foot2 = [hipX - stride * 0.85 - facing * 12 * scale, y + 3 * scale]

    let handFront = [shX + facing * 34 * scale, shY + 24 * scale]
    let handBack = [shX - facing * 20 * scale, shY + 26 * scale]
    if (pose === 'pulling') {
      handFront = [shX + facing * 18 * scale, shY - 8 * scale]
      handBack = [shX + facing * 28 * scale, shY + 6 * scale]
    } else if (pose === 'waving') {
      const wave = Math.sin(t * 12) * 14 * scale
      handFront = [shX + facing * 42 * scale + wave * 0.4, shY - 38 * scale + wave * 0.25]
      handBack = [shX - facing * 18 * scale, shY + 28 * scale]
    } else if (pose === 'reaching') {
      handFront = [shX + facing * 50 * scale, shY - 6 * scale]
      handBack = [shX - facing * 14 * scale, shY + 30 * scale]
    } else if (pose === 'pushing') {
      handFront = [shX + facing * 44 * scale, shY - 12 * scale]
      handBack = [shX + facing * 38 * scale, shY + 8 * scale]
    } else if (pose === 'running') {
      handFront = [shX + facing * 34 * scale + Math.cos(t * 11.5) * 14 * scale, shY - 6 * scale]
      handBack = [shX - facing * 28 * scale - Math.cos(t * 11.5) * 14 * scale, shY + 14 * scale]
    } else if (pose === 'celebrating') {
      const cheer = Math.sin(t * 10) * 8 * scale
      handFront = [shX + 36 * scale, shY - 46 * scale + cheer]
      handBack = [shX - 36 * scale, shY - 46 * scale - cheer]
    } else if (pose === 'walkingSad') {
      handFront = [shX + facing * 10 * scale, shY + 38 * scale]
      handBack = [shX - facing * 8 * scale, shY + 40 * scale]
    }

    const bodyCol =
      role === 'npc'
        ? PALETTE.npcBody
        : role === 'companion'
          ? opts.bodyColor || PALETTE.companionBody
          : opts.bodyColor || PALETTE.white
    const rimCol =
      role === 'companion'
        ? opts.rimColor || PALETTE.companionRim
        : role === 'protagonist'
          ? H.rgba(H.mix(PALETTE.goldDim, PALETTE.goldWarm, H.clamp(aura)))
          : 'rgba(200, 212, 232, 0.35)'
    const faceInk = role === 'npc' ? '#1e2536' : '#141724'

    ctx.save()
    ctx.globalAlpha = alpha

    // Subtle ground contact shadow
    ctx.fillStyle = 'rgba(2, 4, 10, 0.44)'
    ctx.beginPath()
    ctx.ellipse(x, y + 3 * scale, 24 * scale, 6 * scale, 0, 0, TAU)
    ctx.fill()

    // Archetype mane / glow behind head
    if (role === 'protagonist' && archetype !== 'none') {
      drawArchetypeHalo(ctx, archetype, headX, headY, headR, aura, t)
    }

    // Companion auburn hair back silhouette (breaks translucent gray NPC convention!)
    if (role === 'companion') {
      const hairCol = opts.hairColor || PALETTE.companionHair
      ctx.save()
      // Soft magenta rim glow
      const cg = ctx.createRadialGradient(headX, headY, headR * 0.4, headX, headY, headR * 2.4)
      cg.addColorStop(0, 'rgba(244, 93, 143, 0.22)')
      cg.addColorStop(1, 'rgba(244, 93, 143, 0)')
      ctx.fillStyle = cg
      ctx.beginPath()
      ctx.arc(headX, headY, headR * 2.4, 0, TAU)
      ctx.fill()

      ctx.fillStyle = hairCol
      ctx.strokeStyle = rimCol
      ctx.lineWidth = 2.4 * scale
      ctx.beginPath()
      ctx.arc(headX - facing * headR * 0.18, headY - headR * 0.08, headR * 1.18, 0, TAU)
      // Flowing ponytail / shoulder hair
      ctx.moveTo(headX - facing * headR * 0.7, headY + headR * 0.1)
      ctx.quadraticCurveTo(
        headX - facing * headR * 1.55,
        headY + headR * 0.75,
        headX - facing * headR * 0.9,
        headY + headR * 1.45
      )
      ctx.quadraticCurveTo(
        headX - facing * headR * 0.3,
        headY + headR * 1.1,
        headX - facing * headR * 0.2,
        headY + headR * 0.4
      )
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }

    // Stick limbs + torso
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const drawLimbs = (stroke, width) => {
      ctx.strokeStyle = stroke
      ctx.lineWidth = width
      ctx.beginPath()
      // Torso
      ctx.moveTo(hipX, hipY)
      ctx.lineTo(shX, shY)
      // Legs with slight knee bend
      const knee1 = [(hipX + foot1[0]) * 0.5 + facing * 6 * scale, (hipY + foot1[1]) * 0.5]
      const knee2 = [(hipX + foot2[0]) * 0.5 + facing * 5 * scale, (hipY + foot2[1]) * 0.5]
      ctx.moveTo(hipX, hipY)
      ctx.quadraticCurveTo(knee1[0], knee1[1], foot1[0], foot1[1])
      ctx.moveTo(hipX, hipY)
      ctx.quadraticCurveTo(knee2[0], knee2[1], foot2[0], foot2[1])
      // Arms
      ctx.moveTo(shX, shY)
      ctx.lineTo(handFront[0], handFront[1])
      ctx.moveTo(shX, shY)
      ctx.lineTo(handBack[0], handBack[1])
      ctx.stroke()
    }

    // Subtle colored rim outline behind protagonist & companion
    if (role !== 'npc') {
      drawLimbs(rimCol, lw + 3.4 * scale)
    }
    drawLimbs(bodyCol, lw)

    // Head circle
    ctx.fillStyle = bodyCol
    ctx.strokeStyle = rimCol
    ctx.lineWidth = role === 'npc' ? 2 * scale : 3.2 * scale
    ctx.beginPath()
    ctx.arc(headX, headY, headR, 0, TAU)
    ctx.fill()
    ctx.stroke()

    // Companion bangs across top forehead
    if (role === 'companion') {
      ctx.fillStyle = opts.hairColor || PALETTE.companionHair
      ctx.beginPath()
      ctx.arc(headX, headY, headR * 1.02, Math.PI * 1.08, Math.PI * 1.92)
      ctx.quadraticCurveTo(headX + facing * headR * 0.1, headY - headR * 0.35, headX - headR * 0.95, headY - headR * 0.25)
      ctx.fill()
    }

    // Facial acting
    drawFace(ctx, headX, headY, headR, expression, facing, t, sweat, faceInk)

    // Tiny tremble ticks beside straining hands
    if (tremble > 0.2) {
      ctx.strokeStyle = `rgba(248, 250, 252, ${0.5 * tremble})`
      ctx.lineWidth = 2.2 * scale
      for (const sgn of [-1, 1]) {
        const tx = handFront[0] + sgn * 14 * scale
        const ty = handFront[1] - 6 * scale
        ctx.beginPath()
        ctx.moveTo(tx, ty - 6 * scale)
        ctx.lineTo(tx + sgn * 5 * scale, ty + 6 * scale)
        ctx.stroke()
      }
    }

    ctx.restore()

    return {
      handFront,
      handBack,
      shoulder: [shX, shY],
      headTop: [headX, headY - headR],
    }
  }

  // Persistent top series header inside safe zone (handle + pink zodiac glyph + bold title)
  function header(ctx, W, Hh, layout, opts = {}) {
    const L = layout || stageLayout(W, Hh)
    const cx = L.cx
    const y0 = L.headerY
    const handle = opts.handle || '@รหัสดาว 2570'
    const title = opts.title || 'LEO'
    const subtitle = opts.subtitle || ''
    const sign = opts.sign || 'leo'
    const accent = opts.accent || PALETTE.accentPink

    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'

    if (L.vertical) {
      // Handle
      const handleFont = THAI_RE.test(handle)
        ? '600 24px "Kanit", "Inter", sans-serif'
        : '600 22px "Inter", sans-serif'
      ctx.font = handleFont
      ctx.fillStyle = 'rgba(248, 250, 252, 0.56)'
      ctx.fillText(handle, cx, y0)

      // Glowing vector zodiac glyph
      zodiacGlyph(ctx, sign, cx, y0 + 62, 26, { color: accent, glow: 14, lineWidth: 5.0 })

      // Bold sign title
      const isThai = THAI_RE.test(title)
      let sz = isThai ? 56 : 62
      ctx.font = isThai ? `800 ${sz}px "Kanit", sans-serif` : `800 ${sz}px "Inter", sans-serif`
      while (sz > 30 && ctx.measureText(title).width > L.safe.w - 24) {
        sz -= 2
        ctx.font = isThai ? `800 ${sz}px "Kanit", sans-serif` : `800 ${sz}px "Inter", sans-serif`
      }
      ctx.fillStyle = PALETTE.white
      ctx.fillText(title, cx, y0 + 96)

      if (subtitle) {
        ctx.font = THAI_RE.test(subtitle)
          ? '600 22px "Kanit", "Inter", sans-serif'
          : '600 20px "Inter", sans-serif'
        ctx.fillStyle = 'rgba(255, 190, 61, 0.88)'
        ctx.fillText(subtitle, cx, y0 + 96 + sz + 8)
      }
    } else {
      // Compact horizontal header for 16:9 / 1:1
      zodiacGlyph(ctx, sign, cx - 120, y0 + 26, 19, { color: accent, glow: 10, lineWidth: 4 })
      const isThai = THAI_RE.test(title)
      ctx.font = isThai ? '800 38px "Kanit", sans-serif' : '800 38px "Inter", sans-serif'
      ctx.fillStyle = PALETTE.white
      ctx.fillText(title, cx + 10, y0 + 6)
      ctx.font = '600 18px "Inter", "Kanit", sans-serif'
      ctx.fillStyle = 'rgba(248, 250, 252, 0.52)'
      ctx.fillText(handle, cx + 10, y0 + 50)
    }
    ctx.restore()
  }

  // Late-reveal typographic thesis & share CTA cascade in bottom black letterbox
  function thesisReveal(ctx, W, Hh, layout, lines, t, opts = {}) {
    const L = layout || stageLayout(W, Hh)
    const cx = L.cx
    const maxW = L.safe.w - 24
    let curY = opts.y ?? L.thesisY
    const defaultSize = L.vertical ? 46 : L.square ? 34 : 32

    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'

    let lastBottom = curY
    for (const item of lines || []) {
      const local = t - (item.at ?? 0)
      if (local <= 0) continue
      const p = H.ease.out(H.clamp(local / (item.dur ?? 0.45)))
      const dy = (1 - p) * 14
      const text = item.text || ''
      const isThai = THAI_RE.test(text)
      let sz = item.size ?? defaultSize
      const weight = item.weight ?? 800
      const makeFont = (s) => (isThai ? `${weight} ${s}px "Kanit", sans-serif` : `${weight} ${s}px "Inter", sans-serif`)
      ctx.font = makeFont(sz)
      while (sz > 20 && ctx.measureText(text).width > maxW) {
        sz -= 1
        ctx.font = makeFont(sz)
      }

      // Clamp cleanly inside bottom safe area
      if (curY + sz > L.safe.bottom - 6) break

      ctx.save()
      ctx.globalAlpha = p
      ctx.fillStyle = item.color || PALETTE.white
      if (item.glow) {
        ctx.shadowColor = item.color || PALETTE.accentPink
        ctx.shadowBlur = 14
      }
      ctx.fillText(text, cx, curY + dy)
      ctx.restore()

      curY += sz * (item.lineHeight ?? 1.2) + (item.gapAfter ?? 4)
      lastBottom = curY
    }
    ctx.restore()
    return lastBottom
  }

  // Glowing golden hand-drawn curved arrow with trim-path draw-on animation
  function curvedArrow(ctx, x0, y0, cx, cy, x1, y1, prog = 1, opts = {}) {
    const p = H.ease.out(H.clamp(prog))
    if (p <= 0.01) return
    const col = opts.color || PALETTE.goldBright
    const lw = opts.lineWidth ?? 5.5
    const steps = 36
    const maxStep = Math.max(1, Math.floor(steps * p))

    const ptAt = (u) => {
      const inv = 1 - u
      return [
        inv * inv * x0 + 2 * inv * u * cx + u * u * x1,
        inv * inv * y0 + 2 * inv * u * cy + u * u * y1,
      ]
    }

    ctx.save()
    ctx.strokeStyle = col
    ctx.lineWidth = lw
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.shadowColor = col
    ctx.shadowBlur = opts.glow ?? 16

    ctx.beginPath()
    for (let i = 0; i <= maxStep; i++) {
      const [px, py] = ptAt((i / steps) * p)
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.stroke()

    // Draw hand-drawn arrowhead once shaft passes 75%
    if (p > 0.72) {
      const hp = H.clamp((p - 0.72) / 0.28)
      const tip = ptAt(p)
      const prev = ptAt(Math.max(0, p - 0.06))
      const ang = Math.atan2(tip[1] - prev[1], tip[0] - prev[0])
      const headLen = (opts.headSize ?? 22) * hp
      ctx.beginPath()
      ctx.moveTo(tip[0] - Math.cos(ang - 0.52) * headLen, tip[1] - Math.sin(ang - 0.52) * headLen)
      ctx.lineTo(tip[0], tip[1])
      ctx.lineTo(tip[0] - Math.cos(ang + 0.52) * headLen, tip[1] - Math.sin(ang + 0.52) * headLen)
      ctx.stroke()
    }
    ctx.restore()
  }

  // Follow CTA pill that lands at the tip of the curved arrow in the final seconds.
  // Lives in the bottom letterbox (clear of the top series header and the built-in brand CTA slot)
  // and must fit between opts.y and layout.safe.bottom (Shorts/Reels title overlay). The font shrinks to the
  // space available; below 18px it is skipped rather than drawn over the text above it.
  // opts: { handle (required), at (seconds), y (top, usually just under the arrow), lang: 'th'|'en',
  //         label, teaser, accent }. Returns the pill's bottom y (or the requested y when hidden).
  function followCta(ctx, W, Hh, layout, t, opts = {}) {
    const L = layout || stageLayout(W, Hh)
    const handle = (opts.handle || '').trim()
    const y0 = opts.y ?? L.thesisY
    const local = t - (opts.at ?? 0)
    if (!handle || local <= 0) return y0

    const th = (opts.lang ?? 'th') === 'th'
    const label = opts.label ?? (th ? 'ติดตาม' : 'Follow')
    const teaser = opts.teaser ?? (th ? 'ราศีถัดไปมาพรุ่งนี้ ✨' : 'your sign is next ✨')
    const accent = opts.accent || PALETTE.goldBright
    const enter = H.ease.back(H.clamp(local / 0.5))
    const alpha = H.clamp(local / 0.3)

    const maxW = L.safe.w - 16
    const PILL_H = 1.9 // pill height as a multiple of the font size
    const room = L.safe.bottom - 4 - y0
    let baseSize = 22
    if (L.vertical) baseSize = 30
    else if (L.square) baseSize = 24
    let sz = Math.min(baseSize, Math.floor(room / PILL_H))
    if (sz < 18) return y0
    const mainText = `${label} ${handle}`
    const subSz = () => Math.round(sz * 0.72)
    const fontMain = (s) => `800 ${s}px "Kanit", "Inter", sans-serif`
    const fontSub = (s) => `600 ${s}px "Kanit", "Inter", sans-serif`
    const padX = () => Math.round(sz * 0.9)
    const gap = () => Math.round(sz * 0.55)
    const measure = () => {
      ctx.font = fontMain(sz)
      const mw = ctx.measureText(mainText).width
      ctx.font = fontSub(subSz())
      const sw = teaser ? ctx.measureText(teaser).width : 0
      return { mw, sw, total: padX() * 2 + mw + (teaser ? gap() + sw : 0) }
    }
    let m = measure()
    while (sz > 18 && m.total > maxW) {
      sz -= 1
      m = measure()
    }

    const h = Math.round(sz * PILL_H)
    const y = y0
    const w = m.total
    const x = L.cx - w / 2
    const pulse = local > 0.6 ? 0.5 + 0.5 * Math.sin((local - 0.6) * 4.2) : 0

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(L.cx, y + h / 2)
    ctx.scale(0.86 + 0.14 * enter, 0.86 + 0.14 * enter)
    ctx.translate(-L.cx, -(y + h / 2))

    ctx.beginPath()
    ctx.roundRect(x, y, w, h, h / 2)
    ctx.fillStyle = 'rgba(255, 190, 61, 0.12)'
    ctx.fill()
    ctx.lineWidth = L.vertical ? 3 : 2
    ctx.strokeStyle = accent
    ctx.shadowColor = accent
    ctx.shadowBlur = 10 + 10 * pulse
    ctx.stroke()
    ctx.shadowBlur = 0

    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    const cy = y + h / 2 + 1
    ctx.font = fontMain(sz)
    ctx.fillStyle = PALETTE.white
    ctx.fillText(mainText, x + padX(), cy)
    if (teaser) {
      ctx.font = fontSub(subSz())
      ctx.fillStyle = accent
      ctx.fillText(teaser, x + padX() + m.mw + gap(), cy)
    }
    ctx.restore()
    return y + h
  }

  // Reusable emotional music + Foley sound designer for wordless visual parables.
  // NOT silent: layers intimate felt-piano/strings, dynamic rain bed, and timed character Foley cues.
  function scoreParable(k, opts = {}) {
    const D = opts.duration ?? 26
    const rainStart = opts.rainStart ?? 5.0
    const turnStart = opts.turnStart ?? 12.0
    const returnStart = opts.returnStart ?? 18.0
    const thesisTimes = opts.thesisTimes || [21.0, 22.3, 23.6]
    const arrowAt = opts.arrowAt ?? 24.4

    // Subtle starry room-air bed throughout
    k.bed('room', 0, D, { gain: 0.45 })

    // Dynamic rain bed enters exactly when the weather shifts
    if (rainStart < D - 1) {
      k.bed('rain', rainStart, D, { gain: opts.rainGain ?? 0.85 })
    }

    // Intimate felt-piano + warm cello/strings harmonic progression across the emotional arc
    // Act 1 (Lonely weight): Dm -> Bb -> Gm -> A7sus
    // Act 2 (Selfless warmth): F -> C -> Bbmaj7 -> C
    // Act 3 (Quiet gut-punch): Dm -> Bb -> F/C -> Dm9
    const bars = [
      { t: 0.0, notes: ['D3', 'A3', 'F4'], bass: 'D2', mood: 'lonely' },
      { t: 3.0, notes: ['Bb2', 'F3', 'D4'], bass: 'Bb1', mood: 'lonely' },
      { t: 6.0, notes: ['G2', 'D3', 'Bb3', 'F4'], bass: 'G1', mood: 'rain' },
      { t: 9.0, notes: ['A2', 'E3', 'C#4', 'E4'], bass: 'A1', mood: 'rain' },
      { t: 12.0, notes: ['F3', 'C4', 'A4', 'C5'], bass: 'F2', mood: 'warm' },
      { t: 15.0, notes: ['C3', 'G3', 'E4', 'G4'], bass: 'C2', mood: 'warm' },
      { t: 18.0, notes: ['Bb2', 'F3', 'D4', 'A4'], bass: 'Bb1', mood: 'ache' },
      { t: 21.0, notes: ['D3', 'A3', 'F4', 'E5'], bass: 'D2', mood: 'thesis' },
      { t: 23.5, notes: ['D3', 'A3', 'D4', 'F4'], bass: 'D2', mood: 'resolve' },
    ]

    for (const bar of bars) {
      if (bar.t >= D - 0.2) break
      const len = Math.min(3.4, D - bar.t)
      const isWarm = bar.mood === 'warm'
      const isThesis = bar.mood === 'thesis' || bar.mood === 'resolve'

      // Warm sustained low cello / pad root
      k.tone(bar.t, {
        f: bar.bass,
        type: 'triangle',
        dur: len + 0.5,
        a: 0.55,
        hold: Math.max(0.2, len - 0.7),
        gain: isWarm ? 0.14 : 0.11,
        filter: 'lowpass',
        f2: isWarm ? 420 : 300,
        verb: 0.45,
        bus: 'music',
      })

      // Felt-piano arpeggiated chord tones
      bar.notes.forEach((n, idx) => {
        const nt = bar.t + idx * (isWarm ? 0.22 : 0.34)
        if (nt >= D - 0.15) return
        const f = window.SOUND ? window.SOUND.hz(n) : 440
        k.tone(nt, {
          f: n,
          type: 'triangle',
          dur: Math.min(2.6, D - nt),
          a: 0.015,
          gain: (isWarm ? 0.095 : isThesis ? 0.1 : 0.075) * (idx === 0 ? 1.1 : 0.88),
          filter: 'lowpass',
          f2: isWarm ? 1750 : 1250,
          pan: (idx - 1.5) * 0.22,
          verb: 0.52,
          bus: 'music',
        })
        // Soft bell overtone for felt-piano shimmer
        k.tone(nt, {
          f: f * 2,
          type: 'sine',
          dur: 0.55,
          a: 0.008,
          gain: isWarm ? 0.026 : 0.014,
          pan: (idx - 1.5) * 0.22,
          verb: 0.45,
          bus: 'music',
        })
      })
    }

    // Tender top melody notes synchronized to emotional story beats
    const melody = opts.melody || [
      [0.6, 'A4', 1.4, 0.06],
      [1.8, 'F4', 1.2, 0.055],
      [4.2, 'G4', 1.1, 0.05],
      [7.4, 'F4', 1.4, 0.055],
      [10.4, 'E4', 1.2, 0.055],
      [12.4, 'A4', 1.2, 0.085],
      [13.4, 'C5', 1.3, 0.09],
      [14.6, 'D5', 1.4, 0.095],
      [16.2, 'C5', 1.5, 0.09],
      [18.4, 'A4', 1.6, 0.075],
      [19.8, 'F4', 1.5, 0.07],
      [21.4, 'E4', 1.6, 0.08],
      [23.2, 'D4', 2.4, 0.085],
    ]
    for (const [mt, note, mdur, mgain] of melody) {
      if (mt >= D - 0.1) continue
      k.tone(mt, {
        f: note,
        type: 'sine',
        dur: Math.min(mdur, D - mt),
        a: 0.02,
        gain: mgain,
        verb: 0.58,
        bus: 'music',
      })
    }

    // Timed character Foley & emotional cues
    const cues = opts.cues || {}
    for (const ts of cues.maskSnaps || []) {
      k.play('pop', ts, { f: 760, gain: 0.46 })
      k.play('ding', ts + 0.03, { f: 'G5', gain: 0.22 })
    }
    for (const ts of cues.maskDrops || []) {
      k.play('thud', ts, { f: 96, gain: 0.36 })
    }
    for (const ts of cues.steps || []) {
      k.play('thud', ts, { f: 78, gain: 0.2 })
    }
    if (cues.dash != null) {
      k.play('whoosh', cues.dash, { dur: 0.42, gain: 0.56 })
      k.play('sparkle', cues.dash + 0.15, { gain: 0.42 })
    }
    if (cues.celebrate != null) {
      k.play('success', cues.celebrate, { f: 'C6', gain: 0.46 })
      k.play('sparkle', cues.celebrate + 0.08, { gain: 0.48 })
    }
    if (cues.returnAlone != null) {
      if (k.sfx) k.sfx.subDrop(cues.returnAlone, { dur: 1.1, gain: 0.34 })
      else k.play('thud', cues.returnAlone, { f: 75, gain: 0.42 })
    }
    if (turnStart < D && cues.dash == null) {
      k.play('whoosh', turnStart, { dur: 0.4, gain: 0.48 })
    }
    if (returnStart < D && cues.returnAlone == null) {
      k.play('thud', returnStart, { f: 82, gain: 0.38 })
    }

    // Late-reveal punchline text impacts + hand-drawn arrow stroke
    thesisTimes.forEach((ts, idx) => {
      if (ts >= D - 0.1) return
      k.play(idx === thesisTimes.length - 1 ? 'ding' : 'thud', ts, {
        f: idx === thesisTimes.length - 1 ? 'A5' : 108,
        gain: idx === thesisTimes.length - 1 ? 0.36 : 0.34,
      })
    })
    if (arrowAt < D - 0.1) {
      k.play('stroke', arrowAt, { dur: 0.65, material: 'brush', gain: 0.58 })
    }
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.022, 619 + (Math.floor(t * 8) % 4))
  }

  window.PARABLE = {
    PALETTE,
    slopeY,
    slopeAngle,
    stageLayout,
    cameraAt,
    beginStage,
    endStage,
    nightSky,
    twoTierSlope,
    rain,
    boulder,
    rope,
    zodiacGlyph,
    character,
    header,
    thesisReveal,
    curvedArrow,
    followCta,
    scoreParable,
    finish,
  }
})()
