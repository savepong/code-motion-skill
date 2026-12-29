// Claymation / Isometric Pastel style engine (Dimensional Tactile Stop-Motion).
// Soft pastel studio cyclorama, true 30-degree isometric projection, bevelled waxy plasticine blocks
// & spheres with soft floor AO shadows, stop-motion frame-stepping, chunky 3D pastel tags, and dotted trails.
;(function () {
  'use strict'
  const TAU = Math.PI * 2
  const COS30 = Math.cos(Math.PI / 6)
  const SIN30 = 0.5

  const PALETTE = {
    studioTop: '#fdf6ee',
    studioBot: '#efe1d1',
    coral: '#ff8a7a',
    peach: '#ffb570',
    butter: '#ffe074',
    mint: '#6ee0b8',
    sky: '#7cc6fe',
    lavender: '#b59cff',
    cocoa: '#4c352f',
    cream: '#fffaf2',
  }

  // Stop-motion stepped time (e.g. 12 fps tactile clay feel)
  function stepT(t, fps = 12) {
    return Math.floor(t * fps) / fps
  }

  // True 30-degree isometric projection centered at (cx, cy) with unit scale s
  function makeIso(cx, cy, s = 32) {
    const proj = (x, y, z = 0) => [
      cx + (x - y) * COS30 * s,
      cy + (x + y) * SIN30 * s - z * s,
    ]
    const depth = (x, y, z = 0) => x + y + z * 0.01
    return { proj, depth, cx, cy, s }
  }

  function backdrop(ctx, W, Hh, top = PALETTE.studioTop, bot = PALETTE.studioBot) {
    const g = ctx.createLinearGradient(0, 0, 0, Hh)
    g.addColorStop(0, top)
    g.addColorStop(1, bot)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, Hh)
  }

  // Soft pastel isometric clay block with 3-tone waxy shading, top specular pill & floor drop shadow
  function clayBox(ctx, iso, x, y, z, sx = 1, sy = 1, sz = 1, color = PALETTE.mint, opts = {}) {
    const base = Array.isArray(color) ? color : H.hex(color)
    const P = iso.proj
    const topCol = H.rgba(H.mix(base, [255, 252, 245], 0.24))
    const leftCol = H.rgba(H.mix(base, [70, 50, 75], 0.12))
    const rightCol = H.rgba(H.mix(base, [55, 38, 65], 0.28))

    const p000 = P(x, y, z)
    const p100 = P(x + sx, y, z)
    const p110 = P(x + sx, y + sy, z)
    const p010 = P(x, y + sy, z)
    const p001 = P(x, y, z + sz)
    const p101 = P(x + sx, y, z + sz)
    const p111 = P(x + sx, y + sy, z + sz)
    const p011 = P(x, y + sy, z + sz)

    ctx.save()
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'

    // Soft ambient-occlusion shadow on floor plane z = 0
    if (opts.shadow !== false) {
      const sh = [P(x + 0.15, y + 0.15, 0), P(x + sx + 0.3, y + 0.15, 0), P(x + sx + 0.3, y + sy + 0.3, 0), P(x + 0.15, y + sy + 0.3, 0)]
      ctx.fillStyle = 'rgba(76, 53, 47, 0.13)'
      ctx.beginPath()
      sh.forEach((pt, i) => (i ? ctx.lineTo(pt[0], pt[1]) : ctx.moveTo(pt[0], pt[1])))
      ctx.closePath()
      ctx.fill()
    }

    const face = (pts, fill) => {
      ctx.fillStyle = fill
      ctx.strokeStyle = fill
      ctx.lineWidth = opts.bevel ?? 4
      ctx.beginPath()
      pts.forEach((pt, i) => (i ? ctx.lineTo(pt[0], pt[1]) : ctx.moveTo(pt[0], pt[1])))
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    }

    // Left face (y + sy)
    face([p010, p110, p111, p011], leftCol)
    // Right face (x + sx)
    face([p100, p110, p111, p101], rightCol)
    // Top face (z + sz)
    face([p001, p101, p111, p011], topCol)

    // Subtle waxy rim highlight along top front edges
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(p011[0], p011[1])
    ctx.lineTo(p111[0], p111[1])
    ctx.lineTo(p101[0], p101[1])
    ctx.stroke()
    ctx.restore()
  }

  // Tactile rounded plasticine sphere/blob with soft studio highlight & contact shadow
  function claySphere(ctx, cx, cy, r, color = PALETTE.coral, opts = {}) {
    const base = Array.isArray(color) ? color : H.hex(color)
    ctx.save()
    if (opts.shadow !== false) {
      ctx.fillStyle = 'rgba(76, 53, 47, 0.16)'
      ctx.beginPath()
      ctx.ellipse(cx + r * 0.08, cy + r * 0.92, r * 0.85, r * 0.32, 0, 0, TAU)
      ctx.fill()
    }

    const g = ctx.createRadialGradient(cx - r * 0.32, cy - r * 0.34, r * 0.1, cx, cy, r * 1.05)
    g.addColorStop(0, H.rgba(H.mix(base, [255, 255, 255], 0.42)))
    g.addColorStop(0.55, H.rgba(base))
    g.addColorStop(1, H.rgba(H.mix(base, [76, 53, 47], 0.35)))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, TAU)
    ctx.fill()

    // Soft matte clay specular dot
    ctx.fillStyle = 'rgba(255,255,255,0.45)'
    ctx.beginPath()
    ctx.ellipse(cx - r * 0.32, cy - r * 0.34, r * 0.22, r * 0.13, -0.5, 0, TAU)
    ctx.fill()
    ctx.restore()
  }

  // Chunky extruded clay pill badge
  function clayTag(ctx, cx, cy, text, opts = {}) {
    const scale = opts.scale ?? 1
    if (scale <= 0) return
    const bg = H.hex(opts.bg || PALETTE.butter)
    ctx.save()
    ctx.translate(cx, cy)
    ctx.scale(scale, scale)
    ctx.font = opts.font || '700 28px "Fredoka", sans-serif'
    const w = ctx.measureText(text).width + 48
    const h = opts.h || 58
    const d = opts.depth || 7

    ctx.fillStyle = 'rgba(76, 53, 47, 0.18)'
    ctx.beginPath()
    ctx.roundRect(-w / 2 + 4, -h / 2 + d + 6, w, h, h / 2)
    ctx.fill()

    // Extruded underside
    ctx.fillStyle = H.rgba(H.mix(bg, [76, 53, 47], 0.25))
    ctx.beginPath()
    ctx.roundRect(-w / 2, -h / 2 + d, w, h, h / 2)
    ctx.fill()

    // Top pillowy clay face
    ctx.fillStyle = H.rgba(bg)
    ctx.beginPath()
    ctx.roundRect(-w / 2, -h / 2, w, h, h / 2)
    ctx.fill()

    ctx.fillStyle = 'rgba(255,255,255,0.38)'
    ctx.beginPath()
    ctx.roundRect(-w / 2 + 12, -h / 2 + 6, w - 24, 10, 5)
    ctx.fill()

    ctx.fillStyle = opts.color || PALETTE.cocoa
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 0, 1)
    ctx.restore()
  }

  // Playful dotted clay-bead motion trail along quadratic curve
  function trail(ctx, a, c, b, prog = 1, opts = {}) {
    const p = H.clamp(prog)
    if (p <= 0) return
    const dots = opts.dots ?? 14
    const col = opts.color || PALETTE.coral
    const vis = Math.floor(dots * p)
    ctx.save()
    for (let i = 0; i <= vis; i++) {
      const u = i / dots
      const x = (1 - u) * (1 - u) * a[0] + 2 * u * (1 - u) * c[0] + u * u * b[0]
      const y = (1 - u) * (1 - u) * a[1] + 2 * u * (1 - u) * c[1] + u * u * b[1]
      claySphere(ctx, x, y, opts.radius || 6, col, { shadow: false })
    }
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0) {
    const frame = Math.floor(t * 12)
    H.grain(ctx, W, Hh, 0.028, 612 + (frame % 6))
    H.vignette(ctx, W, Hh, 0.16, '80,55,38')
  }

  window.CLAY = {
    PALETTE,
    stepT,
    makeIso,
    backdrop,
    clayBox,
    claySphere,
    clayTag,
    trail,
    finish,
  }
})()
