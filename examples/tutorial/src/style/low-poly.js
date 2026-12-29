// Low-Poly Faceted style engine (Dimensional / Geometric 3D).
// Flat-shaded 3D triangles with directional sun + sky bounce lighting, geodesic crystals,
// jittered low-poly terrain meshes, chamfered cut-corner tags, and two-tone ribbon arrows.
;(function () {
  'use strict'

  const PALETTE = {
    skyTop: '#161b48',
    skyMid: '#3a3276',
    skyHorizon: '#f29f7d',
    cream: '#fff6f0',
    navy: '#1b2350',
    coral: '#ff7062',
    mint: '#4ae0b5',
    gold: '#ffce5c',
    violet: '#9c7aff',
  }

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
  const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k]
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
  const norm = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1
    return [a[0] / l, a[1] / l, a[2] / l]
  }
  const vec = { sub, add, scl, dot, cross, norm }

  function makeCam(pos, yaw, pitch, f, cx, cy) {
    const cyw = Math.cos(yaw)
    const syw = Math.sin(yaw)
    const cp = Math.cos(pitch)
    const sp = Math.sin(pitch)
    return {
      pos,
      proj(p) {
        const dx = p[0] - pos[0]
        const dy = p[1] - pos[1]
        const dz = p[2] - pos[2]
        const x1 = dx * cyw - dz * syw
        const z1 = dx * syw + dz * cyw
        const y2 = dy * cp + z1 * sp
        const z2 = -dy * sp + z1 * cp
        const safeZ = Math.max(0.2, z2)
        return [cx + (f * x1) / safeZ, cy - (f * y2) / safeZ, z2]
      },
    }
  }

  function icosahedron() {
    const t = (1 + Math.sqrt(5)) / 2
    const v = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ].map(norm)
    const f = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ]
    return { v, f }
  }

  // Subdivided geodesic faceted crystal
  function geodesic(subdivisions = 1, jitter = 0.04, seed = 17) {
    let { v, f } = icosahedron()
    const r = H.rng(seed)
    for (let s = 0; s < subdivisions; s++) {
      const vs = v.map((p) => p.slice())
      const fs = []
      const mid = {}
      const m = (a, b) => {
        const key = a < b ? `${a}_${b}` : `${b}_${a}`
        if (mid[key] == null) {
          const p = norm(add(vs[a], vs[b]))
          const rad = 1 - jitter * r()
          vs.push(scl(p, rad))
          mid[key] = vs.length - 1
        }
        return mid[key]
      }
      for (const [a, b, c] of f) {
        const ab = m(a, b)
        const bc = m(b, c)
        const ca = m(c, a)
        fs.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca])
      }
      v = vs
      f = fs
    }
    return { v, f }
  }

  // Render a flat-shaded 3D triangle mesh { v, f } with painter's algorithm
  function drawMesh(ctx, cam, mesh, opts = {}) {
    const pos = opts.pos || [0, 0, 0]
    const scale = opts.scale ?? 1
    const rotY = opts.rotY ?? 0
    const rotX = opts.rotX ?? 0
    const baseCol = Array.isArray(opts.color) ? opts.color : H.hex(opts.color || PALETTE.violet)
    const light = norm(opts.light || [-0.55, 0.72, -0.42])
    const cy = Math.cos(rotY), sy = Math.sin(rotY)
    const cx = Math.cos(rotX), sx = Math.sin(rotX)

    const world = mesh.v.map((p) => {
      const x1 = p[0] * cy - p[2] * sy
      const z1 = p[0] * sy + p[2] * cy
      const y2 = p[1] * cx - z1 * sx
      const z2 = p[1] * sx + z1 * cx
      return [pos[0] + x1 * scale, pos[1] + y2 * scale, pos[2] + z2 * scale]
    })

    const faces = []
    for (const tri of mesh.f) {
      const a = world[tri[0]], b = world[tri[1]], c = world[tri[2]]
      const pa = cam.proj(a), pb = cam.proj(b), pc = cam.proj(c)
      if (pa[2] <= 0.3 || pb[2] <= 0.3 || pc[2] <= 0.3) continue
      const n = norm(cross(sub(b, a), sub(c, a)))
      const avgZ = (pa[2] + pb[2] + pc[2]) / 3
      const ndl = Math.max(0, dot(n, light))
      const skyBounce = 0.26 + 0.14 * Math.max(0, n[1])
      const shade = H.clamp(skyBounce + ndl * 0.78, 0.22, 1.18)
      faces.push({ pa, pb, pc, avgZ, shade })
    }
    faces.sort((a, b) => b.avgZ - a.avgZ)

    ctx.save()
    ctx.lineJoin = 'round'
    for (const f of faces) {
      const r = Math.min(255, baseCol[0] * f.shade) | 0
      const g = Math.min(255, baseCol[1] * f.shade) | 0
      const b = Math.min(255, baseCol[2] * f.shade) | 0
      const col = `rgb(${r},${g},${b})`
      ctx.fillStyle = col
      ctx.strokeStyle = col
      ctx.lineWidth = 0.75
      ctx.beginPath()
      ctx.moveTo(f.pa[0], f.pa[1])
      ctx.lineTo(f.pb[0], f.pb[1])
      ctx.lineTo(f.pc[0], f.pc[1])
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()
  }

  // Twilight gradient sky backdrop
  function sky(ctx, W, Hh, colors = [PALETTE.skyTop, PALETTE.skyMid, PALETTE.skyHorizon]) {
    const g = ctx.createLinearGradient(0, 0, 0, Hh)
    colors.forEach((col, i) => g.addColorStop(i / Math.max(1, colors.length - 1), col))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, Hh)
  }

  // Cut-corner faceted label tag
  function tag(ctx, x, y, text, opts = {}) {
    const k = opts.k ?? 1
    if (k <= 0) return
    ctx.save()
    ctx.font = opts.font || '700 28px "Inter", sans-serif'
    const fsz = parseInt((ctx.font.match(/(\d+)px/) || [0, 28])[1], 10)
    const w = ctx.measureText(text).width + fsz * 1.35
    const h = opts.h || Math.round(fsz * 1.75)
    const ch = h * 0.32

    ctx.translate(x, y)
    ctx.scale(k, k)
    const pts = [
      [-w / 2 + ch, -h / 2], [w / 2, -h / 2], [w / 2, h / 2 - ch],
      [w / 2 - ch, h / 2], [-w / 2, h / 2], [-w / 2, -h / 2 + ch],
    ]

    ctx.fillStyle = opts.shadow || 'rgba(25,12,45,0.4)'
    ctx.beginPath()
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0] + 4, p[1] + 4) : ctx.moveTo(p[0] + 4, p[1] + 4)))
    ctx.closePath()
    ctx.fill()

    const bg = H.hex(opts.bg || PALETTE.cream)
    ctx.fillStyle = H.rgba(bg)
    ctx.beginPath()
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])))
    ctx.closePath()
    ctx.fill()

    ctx.fillStyle = H.rgba(H.mix(bg, [255, 255, 255], 0.45))
    ctx.beginPath()
    ctx.moveTo(pts[0][0], pts[0][1])
    ctx.lineTo(pts[1][0], pts[1][1])
    ctx.lineTo(w / 2 - h * 0.6, 0)
    ctx.lineTo(-w / 2, 0)
    ctx.lineTo(pts[5][0], pts[5][1])
    ctx.closePath()
    ctx.fill()

    ctx.fillStyle = opts.col || PALETTE.navy
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 0, 1)
    ctx.restore()
  }

  // Two-tone angular faceted ribbon arrow along quadratic curve a -> c -> b
  function arrow(ctx, a, c, b, prog = 1, colA = PALETTE.coral, w = 12) {
    const p = H.clamp(prog)
    if (p <= 0) return null
    const q = (u) => [
      (1 - u) * (1 - u) * a[0] + 2 * u * (1 - u) * c[0] + u * u * b[0],
      (1 - u) * (1 - u) * a[1] + 2 * u * (1 - u) * c[1] + u * u * b[1],
    ]
    const N = 8
    const pts = []
    for (let i = 0; i <= N; i++) pts.push(q((p * i) / N))
    const light = H.rgba(H.mix(colA, [255, 255, 255], 0.35))
    const dark = H.rgba(H.mix(colA, [30, 15, 50], 0.35))
    const end = pts.length - 1

    for (let i = 0; i < end; i++) {
      const p0 = pts[i], p1 = pts[i + 1]
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy) || 1
      const nx = (-dy / L) * (w / 2), ny = (dx / L) * (w / 2)
      ctx.fillStyle = light
      ctx.beginPath()
      ctx.moveTo(p0[0] + nx, p0[1] + ny); ctx.lineTo(p1[0] + nx, p1[1] + ny)
      ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p0[0], p0[1]); ctx.closePath(); ctx.fill()
      ctx.fillStyle = dark
      ctx.beginPath()
      ctx.moveTo(p0[0] - nx, p0[1] - ny); ctx.lineTo(p1[0] - nx, p1[1] - ny)
      ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p0[0], p0[1]); ctx.closePath(); ctx.fill()
    }
    const e = pts[end], e0 = pts[end - 1], ang = Math.atan2(e[1] - e0[1], e[0] - e0[0])
    ctx.save()
    ctx.translate(e[0], e[1])
    ctx.rotate(ang)
    ctx.fillStyle = light
    ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(-w * 1.5, -w * 1.2); ctx.lineTo(-w * 1.5, 0); ctx.closePath(); ctx.fill()
    ctx.fillStyle = dark
    ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(-w * 1.5, w * 1.2); ctx.lineTo(-w * 1.5, 0); ctx.closePath(); ctx.fill()
    ctx.restore()
    return q
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.025, 43 + (Math.floor(t * 10) % 4))
    H.vignette(ctx, W, Hh, 0.24, '18,12,38')
  }

  window.LOWPOLY = {
    PALETTE,
    vec,
    makeCam,
    icosahedron,
    geodesic,
    drawMesh,
    sky,
    tag,
    arrow,
    finish,
  }
})()
