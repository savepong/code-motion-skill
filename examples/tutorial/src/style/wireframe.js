// Hidden-Line Wireframe style engine (Dimensional / Tactical Vector).
// Deep navy sky, yaw/pitch 3D camera, hidden-line occluded terrain heightfield, rotating wireframe
// spheres and boxes, chamfered HUD readouts, typewriter tags, and glowing vector arrows.
;(function () {
  'use strict'
  const TAU = Math.PI * 2

  const PALETTE = {
    bgTop: '#02051a',
    bgMid: '#081440',
    bgHorizon: '#0f2160',
    navy: '#050a22',
    cyan: '#7feaff',
    amber: '#ffd36b',
    red: '#ff5a6e',
    green: '#5dffb0',
    hudBg: 'rgba(3, 8, 30, 0.88)',
  }

  function makeCam(pos, yaw, pitch, f, cx, cy) {
    const cyw = Math.cos(yaw)
    const syw = Math.sin(yaw)
    const cp = Math.cos(pitch)
    const sp = Math.sin(pitch)
    const proj = (x, y, z) => {
      const dx0 = x - pos[0]
      const dy = y - pos[1]
      const dz0 = z - pos[2]
      const dx = dx0 * cyw - dz0 * syw
      const dz = dx0 * syw + dz0 * cyw
      const yc = dy * cp + dz * sp
      const zc = -dy * sp + dz * cp
      const safeZ = Math.max(0.15, zc)
      return [cx + (f * dx) / safeZ, cy - (f * yc) / safeZ, zc]
    }
    proj.horizonY = cy - f * Math.tan(pitch)
    return proj
  }

  function lerpCam(a, b, u) {
    const e = H.ease.inOut(H.clamp(u))
    return {
      pos: [H.lerp(a.pos[0], b.pos[0], e), H.lerp(a.pos[1], b.pos[1], e), H.lerp(a.pos[2], b.pos[2], e)],
      yaw: H.lerp(a.yaw, b.yaw, e),
      pitch: H.lerp(a.pitch, b.pitch, e),
    }
  }

  function sky(ctx, W, Hh, horizonY, seed = 7) {
    const hy = H.clamp(horizonY, 0, Hh)
    const g = ctx.createLinearGradient(0, 0, 0, hy + 40)
    g.addColorStop(0, PALETTE.bgTop)
    g.addColorStop(0.75, PALETTE.bgMid)
    g.addColorStop(1, PALETTE.bgHorizon)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, Hh)

    const r = H.rng(seed)
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = `rgba(190,240,255,${(r() * 0.72).toFixed(2)})`
      ctx.fillRect(r() * W, r() * Math.max(1, hy), 1.2, 1.2)
    }

    const ground = ctx.createLinearGradient(0, hy - 10, 0, hy + 130)
    ground.addColorStop(0, 'rgba(5,10,34,0)')
    ground.addColorStop(1, 'rgba(5,10,34,1)')
    ctx.fillStyle = ground
    ctx.fillRect(0, hy - 10, W, Hh - hy + 10)
  }

  // Hidden-line occluded terrain heightfield: back-to-front opaque quad fill + glowing grid lines
  function terrain(ctx, cam, heightFn, opts = {}) {
    const x0 = opts.x0 ?? -120
    const x1 = opts.x1 ?? 120
    const z0 = opts.z0 ?? 6
    const z1 = opts.z1 ?? 150
    const step = opts.step ?? 4
    const nx = Math.round((x1 - x0) / step)
    const nz = Math.round((z1 - z0) / step)
    const col = opts.color || PALETTE.cyan
    const fill = opts.fill || PALETTE.navy

    const rows = []
    for (let j = 0; j <= nz; j++) {
      const z = z0 + j * step
      const row = []
      for (let i = 0; i <= nx; i++) {
        const x = x0 + i * step
        const y = heightFn(x, z)
        row.push(cam(x, y, z))
      }
      rows.push(row)
    }

    ctx.save()
    ctx.lineWidth = opts.lineWidth || 1
    for (let j = nz - 1; j >= 0; j--) {
      const depthFade = H.clamp(1 - (j / nz) * 0.78, 0.15, 0.95)
      ctx.strokeStyle = H.rgba(col, depthFade)
      ctx.fillStyle = fill
      for (let i = 0; i < nx; i++) {
        const p00 = rows[j][i]
        const p10 = rows[j][i + 1]
        const p11 = rows[j + 1][i + 1]
        const p01 = rows[j + 1][i]
        if (p00[2] <= 1 || p10[2] <= 1 || p11[2] <= 1 || p01[2] <= 1) continue
        ctx.beginPath()
        ctx.moveTo(p00[0], p00[1])
        ctx.lineTo(p10[0], p10[1])
        ctx.lineTo(p11[0], p11[1])
        ctx.lineTo(p01[0], p01[1])
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      }
    }
    ctx.restore()
  }

  // Rotating 3D wireframe globe with backface dimming and outer halo
  function sphere(ctx, mx, my, R, spin = 0, opts = {}) {
    const tilt = opts.tilt ?? 0.42
    const color = opts.color || PALETTE.cyan
    const lc = H.hex(color)

    ctx.save()
    const halo = ctx.createRadialGradient(mx, my, R * 0.88, mx, my, R * 2.1)
    halo.addColorStop(0, H.rgba(lc, 0.25))
    halo.addColorStop(1, H.rgba(lc, 0))
    ctx.fillStyle = halo
    ctx.fillRect(mx - R * 2.2, my - R * 2.2, R * 4.4, R * 4.4)

    ctx.fillStyle = '#040a26'
    ctx.beginPath()
    ctx.arc(mx, my, R, 0, TAU)
    ctx.fill()

    const P = (lat, lon) => {
      const x = Math.cos(lat) * Math.cos(lon + spin)
      const y = Math.sin(lat)
      const z = Math.cos(lat) * Math.sin(lon + spin)
      return [
        mx + x * R,
        my - (y * Math.cos(tilt) - z * Math.sin(tilt)) * R,
        y * Math.sin(tilt) + z * Math.cos(tilt),
      ]
    }
    const drawSeg = (pts) => {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1]
        const b = pts[i]
        if (a[2] < 0 && b[2] < 0) continue
        ctx.strokeStyle = H.rgba(lc, 0.18 + 0.62 * H.clamp((a[2] + b[2]) / 2 + 0.25))
        ctx.lineWidth = opts.lineWidth || 1.1
        ctx.beginPath()
        ctx.moveTo(a[0], a[1])
        ctx.lineTo(b[0], b[1])
        ctx.stroke()
      }
    }

    for (let la = -75; la <= 75; la += 15) {
      const pts = []
      for (let lo = 0; lo <= 360; lo += 10) pts.push(P((la * Math.PI) / 180, (lo * Math.PI) / 180))
      drawSeg(pts)
    }
    for (let lo = 0; lo < 360; lo += 15) {
      const pts = []
      for (let la = -90; la <= 90; la += 10) pts.push(P((la * Math.PI) / 180, (lo * Math.PI) / 180))
      drawSeg(pts)
    }

    ctx.strokeStyle = H.rgba(lc, 0.95)
    ctx.lineWidth = opts.rimWidth || 1.8
    ctx.beginPath()
    ctx.arc(mx, my, R, 0, TAU)
    ctx.stroke()
    ctx.restore()
  }

  // Projected 3D wireframe box centered at [cx, cy, cz] with extents [sx, sy, sz]
  function wireBox(ctx, cam, center, size, color = PALETTE.cyan, lineWidth = 1.6) {
    const [cx, cy, cz] = center
    const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2]
    const v = [
      [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
      [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz],
    ].map(([dx, dy, dz]) => cam(cx + dx, cy + dy, cz + dz))
    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ]
    ctx.save()
    ctx.strokeStyle = color
    ctx.lineWidth = lineWidth
    ctx.shadowColor = color
    ctx.shadowBlur = 8
    ctx.beginPath()
    for (const [a, b] of edges) {
      if (v[a][2] <= 0.2 || v[b][2] <= 0.2) continue
      ctx.moveTo(v[a][0], v[a][1])
      ctx.lineTo(v[b][0], v[b][1])
    }
    ctx.stroke()
    ctx.restore()
  }

  function hudBox(ctx, x, y, w, h, prog = 1, accent = PALETTE.cyan) {
    const p = H.clamp(prog)
    if (p <= 0) return
    const ww = w * p
    ctx.save()
    ctx.fillStyle = PALETTE.hudBg
    ctx.fillRect(x, y, ww, h)
    ctx.strokeStyle = H.rgba(accent, 0.45)
    ctx.lineWidth = 1.2
    ctx.strokeRect(x + 0.5, y + 0.5, ww - 1, h - 1)
    ctx.fillStyle = accent
    ctx.fillRect(x, y, 4, h)
    const c = 12
    ctx.strokeStyle = accent
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(x + ww - c, y); ctx.lineTo(x + ww, y); ctx.lineTo(x + ww, y + c)
    ctx.moveTo(x + ww, y + h - c); ctx.lineTo(x + ww, y + h); ctx.lineTo(x + ww - c, y + h)
    ctx.stroke()
    ctx.restore()
  }

  function hudTag(ctx, x, y, text, opts = {}) {
    const k = opts.k ?? 1
    if (k <= 0) return
    ctx.save()
    ctx.font = opts.font || '600 24px "IBM Plex Mono", monospace'
    const shown = text.slice(0, Math.ceil(text.length * Math.min(1, k * 1.4)))
    const w = ctx.measureText(text).width + 28
    const h = opts.h || 42
    const col = opts.col || PALETTE.cyan
    const bx = opts.align === 'left' ? x : x - w / 2
    const bw = w * Math.min(1, k * 2)
    ctx.fillStyle = opts.bg || PALETTE.hudBg
    ctx.fillRect(bx, y - h / 2, bw, h)
    ctx.strokeStyle = H.rgba(col, 0.8)
    ctx.lineWidth = 1.5
    ctx.strokeRect(bx + 0.5, y - h / 2 + 0.5, bw - 1, h - 1)
    ctx.fillStyle = col
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(shown, bx + 14, y + 1)
    ctx.restore()
  }

  function arrow(ctx, pts, prog = 1, col = PALETTE.cyan, w = 2.5) {
    const p = H.clamp(prog)
    if (p <= 0 || !pts || pts.length < 2) return null
    const n = pts.length - 1
    const m = p * n
    const i0 = Math.floor(m)
    const f = m - i0
    const vis = pts.slice(0, i0 + 1)
    if (i0 < n) vis.push([H.lerp(pts[i0][0], pts[i0 + 1][0], f), H.lerp(pts[i0][1], pts[i0 + 1][1], f)])
    ctx.save()
    ctx.strokeStyle = col
    ctx.lineWidth = w
    ctx.shadowColor = col
    ctx.shadowBlur = 10
    ctx.setLineDash([10, 6])
    ctx.beginPath()
    vis.forEach((pt, i) => (i ? ctx.lineTo(pt[0], pt[1]) : ctx.moveTo(pt[0], pt[1])))
    ctx.stroke()
    ctx.setLineDash([])
    const e = vis[vis.length - 1]
    const e0 = vis[Math.max(0, vis.length - 2)]
    const ang = Math.atan2(e[1] - e0[1], e[0] - e0[0])
    ctx.translate(e[0], e[1])
    ctx.rotate(ang)
    ctx.beginPath()
    ctx.moveTo(4, 0); ctx.lineTo(-12, -8)
    ctx.moveTo(4, 0); ctx.lineTo(-12, 8)
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.restore()
    return e
  }

  function finish(ctx, W, Hh, t = 0) {
    ctx.save()
    ctx.fillStyle = 'rgba(0, 12, 32, 0.14)'
    for (let y = 0; y < Hh; y += 4) ctx.fillRect(0, y, W, 1)
    ctx.restore()
    H.grain(ctx, W, Hh, 0.025, 29 + (Math.floor(t * 12) % 4))
    H.vignette(ctx, W, Hh, 0.38, '1,4,18')
  }

  window.WIREFRAME = {
    PALETTE,
    makeCam,
    lerpCam,
    sky,
    terrain,
    sphere,
    wireBox,
    hudBox,
    hudTag,
    arrow,
    finish,
  }
})()
