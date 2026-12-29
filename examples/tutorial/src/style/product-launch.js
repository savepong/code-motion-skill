// Product Launch Reveal style engine (Keynote / Studio Hardware Film).
// Dark glossy studio stage, perspective orbit camera, beveled hardware slab with specular sweeps,
// gradient key metrics, staggered word reveals, hairline spec callouts, and light-sweep stage wipes.
;(function () {
  'use strict'
  const PI = Math.PI
  const TAU = PI * 2

  const PALETTE = {
    bgDark: '#030304',
    bgLight: '#f4f4f7',
    ink: '#f5f5f7',
    inkDark: '#111115',
    grey: '#a1a1a6',
    red: '#ff453a',
    gradViolet: ['#b69cff', '#e879f9', '#ff9a4d'],
    gradTeal: ['#5eead4', '#38bdf8', '#6d7cff'],
    gradGreen: ['#7cf0b8', '#2dd4bf'],
  }

  const io = (x) => H.ease.inOut(H.clamp(x))
  const eo = (x) => H.ease.out(H.clamp(x))
  const gauss = (d, k) => Math.exp(-d * d * k)

  function poly(ctx, pts) {
    if (!pts || pts.length < 2) return
    ctx.beginPath()
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])))
    ctx.closePath()
  }

  // Rounded-square perimeter in XZ plane: returns [x, z, normalAngle]
  function roundedRect3D(half = 1, rad = 0.27, seg = 32) {
    const pts = []
    const cs = [
      [half - rad, half - rad],
      [-(half - rad), half - rad],
      [-(half - rad), -(half - rad)],
      [half - rad, -(half - rad)],
    ]
    cs.forEach(([cx, cz], k) => {
      for (let i = 0; i <= seg; i++) {
        const an = (k * PI) / 2 + (i / seg) * (PI / 2)
        pts.push([cx + rad * Math.cos(an), cz + rad * Math.sin(an), an])
      }
    })
    return pts
  }

  // Perspective orbit camera around origin
  function cam(c) {
    const cyw = Math.cos(c.yaw)
    const syw = Math.sin(c.yaw)
    const cp = Math.cos(c.pitch)
    const sp = Math.sin(c.pitch)
    const D = c.dist || 7
    const F = (c.s || 0.7) * 1900
    const P = (x, y, z) => {
      const X = x * cyw - z * syw
      const Z = x * syw + z * cyw
      const up = y * cp - Z * sp
      const dep = Z * cp + y * sp
      const k = F / Math.max(0.25, D - dep)
      return [c.cx + X * k, c.cy - up * k, dep]
    }
    const N = (nx, nz) => [nx * cyw - nz * syw, nx * syw + nz * cyw]
    return Object.assign({}, c, { P, N, unit: F / D })
  }

  // Smoothly interpolate camera keyframes [{ t, cx, cy, s, yaw, pitch }, ...]
  function keyed(keys, t) {
    if (t <= keys[0].t) return Object.assign({}, keys[0])
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i]
      const b = keys[i + 1]
      if (t <= b.t) {
        const e = io((t - a.t) / Math.max(1e-6, b.t - a.t))
        const o = {}
        for (const k in a) o[k] = H.lerp(a[k], b[k], e)
        return o
      }
    }
    return Object.assign({}, keys[keys.length - 1])
  }

  // Studio cyclorama backdrop (dark keynote or pristine white stage)
  function stage(ctx, W, Hh, c, L = {}, t = 0) {
    if (L.white) {
      ctx.fillStyle = '#e4e4e9'
      ctx.fillRect(0, 0, W, Hh)
      const g = ctx.createRadialGradient(c.cx, c.cy - 220, 40, c.cx, c.cy - 120, Math.max(W, Hh) * 0.75)
      g.addColorStop(0, '#ffffff')
      g.addColorStop(0.55, '#f4f4f7')
      g.addColorStop(1, '#dcdce2')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, W, Hh)
      return
    }

    ctx.fillStyle = PALETTE.bgDark
    ctx.fillRect(0, 0, W, Hh)
    const k = L.key ?? 1

    let g = ctx.createRadialGradient(c.cx, c.cy - c.unit * 0.9, 10, c.cx, c.cy - c.unit * 0.6, Math.max(W, Hh) * 0.68)
    g.addColorStop(0, `rgba(44,47,60,${0.9 * k})`)
    g.addColorStop(0.45, `rgba(20,21,28,${0.8 * k})`)
    g.addColorStop(1, 'rgba(3,3,4,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, Hh)

    // Floor reflection pool
    ctx.save()
    ctx.translate(c.cx, c.cy)
    ctx.scale(1, 0.24)
    g = ctx.createRadialGradient(0, 0, 0, 0, 0, c.unit * 2.6)
    g.addColorStop(0, `rgba(70,74,92,${0.42 * k})`)
    g.addColorStop(1, 'rgba(70,74,92,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, 0, c.unit * 2.6, 0, TAU)
    ctx.fill()
    ctx.restore()

    // Soft ambient studio bokeh orbs
    const r = H.rng(404)
    for (let i = 0; i < 6; i++) {
      const bx = r() * W + Math.sin(t * 0.2 + i) * 14 - (c.cx - W / 2) * 0.15
      const by = r.range(0.05, 0.5) * Hh
      const rad = r.range(40, 110)
      const hue = r.pick(['120,110,255', '255,140,90', '90,200,255'])
      const a = r.range(0.025, 0.05) * k
      g = ctx.createRadialGradient(bx, by, 0, bx, by, rad)
      g.addColorStop(0, `rgba(${hue},${a})`)
      g.addColorStop(0.6, `rgba(${hue},${a * 0.6})`)
      g.addColorStop(1, `rgba(${hue},0)`)
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(bx, by, rad, 0, TAU)
      ctx.fill()
    }
  }

  // Extruded glossy hardware slab with rim light, bevel shading, specular glide, and optional glowing ring
  function slab(ctx, c, L = {}, opts = {}) {
    const half = opts.half ?? 1
    const rad = opts.rad ?? 0.27
    const thick = opts.thick ?? 0.12
    const outline = opts.outline || roundedRect3D(half, rad, opts.seg ?? 28)
    const mirror = !!opts.mirror
    const hv = L.hover ?? 0.2
    const yT = hv + thick / 2
    const yB = hv - thick / 2
    const sc = c.unit / 271
    const P = mirror ? (a, y, b) => c.P(a, -y, b) : c.P
    const top = outline.map((p) => P(p[0], yT, p[1]))
    const bot = outline.map((p) => P(p[0], yB, p[1]))
    const key = L.key ?? 1
    const rimL = L.rim ?? 1
    const white = L.white ? 1 : 0

    for (let i = 0; i < outline.length; i++) {
      const j = (i + 1) % outline.length
      const a1 = outline[i][2]
      const a2 = outline[j][2]
      let nx = Math.cos(a1) + Math.cos(a2)
      let nz = Math.sin(a1) + Math.sin(a2)
      const nl = Math.hypot(nx, nz) || 1
      nx /= nl
      nz /= nl
      const [NX, NZ] = c.N(nx, nz)
      if (NZ < -0.03) continue

      const lam = Math.max(0, NX * -0.6 + NZ * 0.8)
      const sd = Math.max(0, NX * -0.25 + NZ * 0.97)
      const spec = Math.pow(sd, 18)
      const sheen = Math.pow(sd, 4)
      const rim = Math.pow(Math.max(0, NX), 3)
      let v = 14 + lam * 62 * key + Math.min(1, spec * 0.85 + sheen * 0.3) * 140 * key + rim * 120 * rimL + white * 40
      if (mirror) v *= 0.85

      const col = `rgb(${Math.min(255, v * 0.96) | 0},${Math.min(255, v * 0.98) | 0},${Math.min(255, v * 1.05 + 3) | 0})`
      ctx.fillStyle = col
      ctx.strokeStyle = col
      ctx.lineWidth = 0.8
      poly(ctx, [top[j], top[i], bot[i], bot[j]])
      ctx.fill()
      ctx.stroke()
    }

    if (mirror) {
      ctx.fillStyle = '#060608'
      poly(ctx, bot)
      ctx.fill()
      return
    }

    let minY = 1e9
    let maxY = -1e9
    top.forEach((p) => {
      minY = Math.min(minY, p[1])
      maxY = Math.max(maxY, p[1])
    })
    poly(ctx, top)
    let g = ctx.createLinearGradient(0, minY, 0, maxY)
    g.addColorStop(0, white ? '#2a2c33' : '#1d2028')
    g.addColorStop(1, '#08090c')
    ctx.fillStyle = g
    ctx.fill()

    // Specular highlight pass clipped to top glass
    ctx.save()
    poly(ctx, top)
    ctx.clip()
    g = ctx.createLinearGradient(0, minY, 0, maxY)
    g.addColorStop(0, `rgba(255,255,255,${0.16 * key})`)
    g.addColorStop(0.35, `rgba(255,255,255,${0.035 * key})`)
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, minY, ctx.canvas ? ctx.canvas.width : 1920, maxY - minY)

    if (typeof opts.onTop === 'function') {
      opts.onTop(ctx, P, yT, sc)
    }

    if (L.spec != null && L.spec > -0.3 && L.spec < 1.3) {
      const A = P(-half * 1.1, yT, half * 1.1)
      const B = P(half * 1.1, yT, -half * 1.1)
      const u = L.spec
      g = ctx.createLinearGradient(A[0], A[1], B[0], B[1])
      const stop = (off, a) => {
        const q = u + off
        if (q > 0 && q < 1) g.addColorStop(q, `rgba(255,255,255,${a})`)
      }
      g.addColorStop(0, 'rgba(255,255,255,0)')
      stop(-0.15, 0)
      stop(-0.04, 0.08 * key)
      stop(0, 0.42 * key)
      stop(0.03, 0.16 * key)
      stop(0.12, 0)
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, minY - 40, ctx.canvas ? ctx.canvas.width : 1920, maxY - minY + 80)
    }
    ctx.restore()

    // Glowing edge ring
    if ((L.ring ?? 0) > 0.01) {
      ctx.save()
      ctx.globalAlpha = L.ring
      const A = P(-half, yT, -half)
      const B = P(half, yT, half)
      const rg = ctx.createLinearGradient(A[0], A[1], B[0], B[1])
      PALETTE.gradViolet.forEach((col, i, arr) => rg.addColorStop(i / (arr.length - 1), col))
      ctx.strokeStyle = rg
      ctx.shadowColor = '#c084fc'
      ctx.shadowBlur = 18 * sc
      ctx.lineWidth = 2.6 * sc
      poly(ctx, top)
      ctx.stroke()
      ctx.restore()
    }
  }

  // Gradient hero display text with optional glow bloom
  function gradText(ctx, text, x, y, opts = {}) {
    const size = opts.size || 88
    const weight = opts.weight || 800
    const colors = opts.colors || PALETTE.gradViolet
    const align = opts.align || 'center'
    ctx.save()
    ctx.font = `${weight} ${size}px "Inter", sans-serif`
    ctx.textAlign = align
    ctx.textBaseline = opts.baseline || 'middle'
    const w = ctx.measureText(text).width
    const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x
    const g = ctx.createLinearGradient(x0, y - size * 0.4, x0 + w, y + size * 0.4)
    colors.forEach((col, i) => g.addColorStop(i / Math.max(1, colors.length - 1), col))
    if (opts.glow) {
      ctx.shadowColor = colors[Math.floor(colors.length / 2)]
      ctx.shadowBlur = opts.glow
    }
    ctx.fillStyle = g
    ctx.fillText(text, x, y)
    ctx.restore()
  }

  // Word-by-word keynote headline reveal
  function words(ctx, wordList, x, y, t, times, opts = {}) {
    const size = opts.size || 64
    const weight = opts.weight || 700
    const col = opts.color || PALETTE.ink
    const dur = opts.dur || 0.35
    const gap = opts.gap ?? size * 0.32
    ctx.save()
    ctx.font = `${weight} ${size}px "Inter", sans-serif`
    ctx.textBaseline = 'middle'
    const widths = wordList.map((w) => ctx.measureText(w).width)
    const totalW = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, wordList.length - 1)
    let curX = opts.align === 'left' ? x : opts.align === 'right' ? x - totalW : x - totalW / 2

    wordList.forEach((w, i) => {
      const start = Array.isArray(times) ? times[i] ?? 0 : times + i * 0.16
      const p = eo(H.clamp((t - start) / dur))
      if (p > 0.005) {
        ctx.save()
        ctx.globalAlpha = (opts.alpha ?? 1) * p
        ctx.fillStyle = Array.isArray(col) ? col[i % col.length] : col
        ctx.textAlign = 'left'
        ctx.fillText(w, curX, y + (1 - p) * 20)
        ctx.restore()
      }
      curX += widths[i] + gap
    })
    ctx.restore()
  }

  // Hairline keynote spec callout with dot anchor, elbow line, and title/sublabel
  function callout(ctx, anchor, elbow, label, sub, prog = 1, opts = {}) {
    const p = H.clamp(prog)
    if (p <= 0) return
    const col = opts.color || 'rgba(245,245,247,0.75)'
    const right = elbow[0] >= anchor[0]
    ctx.save()
    ctx.strokeStyle = col
    ctx.lineWidth = opts.lineWidth || 1.4
    const p1 = H.clamp(p * 2)
    const ex = H.lerp(anchor[0], elbow[0], p1)
    const ey = H.lerp(anchor[1], elbow[1], p1)
    ctx.beginPath()
    ctx.moveTo(anchor[0], anchor[1])
    ctx.lineTo(ex, ey)
    ctx.stroke()

    ctx.fillStyle = opts.dotColor || '#ffffff'
    ctx.beginPath()
    ctx.arc(anchor[0], anchor[1], 4, 0, TAU)
    ctx.fill()

    const p2 = eo(H.clamp((p - 0.35) / 0.65))
    if (p2 > 0) {
      ctx.globalAlpha = p2
      ctx.textAlign = right ? 'left' : 'right'
      ctx.textBaseline = 'bottom'
      const tx = elbow[0] + (right ? 12 : -12)
      ctx.font = `600 ${opts.size || 28}px "Inter", sans-serif`
      ctx.fillStyle = opts.textColor || PALETTE.ink
      ctx.fillText(label, tx, elbow[1] - 4)
      if (sub) {
        ctx.textBaseline = 'top'
        ctx.font = `400 ${opts.subSize || 20}px "IBM Plex Mono", monospace`
        ctx.fillStyle = opts.subColor || PALETTE.grey
        ctx.fillText(sub, tx, elbow[1] + 4)
      }
    }
    ctx.restore()
  }

  // Light-sweep wipe between dark and light keynote stages
  function sweepWipe(ctx, W, Hh, prog) {
    const p = H.clamp(prog)
    if (p <= 0 || p >= 1) return
    const x = H.lerp(-W * 0.25, W * 1.25, io(p))
    const g = ctx.createLinearGradient(x - 180, 0, x + 180, 0)
    g.addColorStop(0, 'rgba(255,255,255,0)')
    g.addColorStop(0.45, 'rgba(220,210,255,0.65)')
    g.addColorStop(0.5, 'rgba(255,255,255,0.98)')
    g.addColorStop(0.55, 'rgba(255,220,200,0.65)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.save()
    ctx.fillStyle = g
    ctx.fillRect(x - 180, 0, 360, Hh)
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0, opts = {}) {
    H.grain(ctx, W, Hh, opts.grain ?? 0.025, 11 + (Math.floor(t * 12) % 4))
    H.vignette(ctx, W, Hh, opts.vignette ?? 0.32, opts.white ? '20,20,30' : '0,0,0')
  }

  window.LAUNCH_STYLE = {
    PALETTE,
    roundedRect3D,
    cam,
    keyed,
    stage,
    slab,
    gradText,
    words,
    callout,
    sweepWipe,
    gauss,
    finish,
  }
})()
