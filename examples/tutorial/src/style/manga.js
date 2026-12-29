// Manga Page style helpers for Canvas 2D rendering.
;(function () {
  const TAU = Math.PI * 2
  const TONES = new Map()
  const GTONES = new Map()
  const PAPERS = new Map()

  const makeCanvas = (w = 100, h = 100) => {
    const c = typeof document !== 'undefined' ? document.createElement('canvas') : { width: w, height: h }
    c.width = w
    c.height = h
    return c
  }

  function poly(c, pts) {
    if (!pts || pts.length === 0) return
    c.beginPath()
    c.moveTo(pts[0][0], pts[0][1])
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1])
    c.closePath()
  }

  function bz(p0, p1, p2, p3, n = 16) {
    const pts = []
    for (let i = 0; i <= n; i++) {
      const u = i / n
      const v = 1 - u
      pts.push([
        v * v * v * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u * u * u * p3[0],
        v * v * v * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u * u * u * p3[1],
      ])
    }
    return pts
  }

  function catmull(pts, n = 12) {
    if (!pts || pts.length < 2) return pts || []
    const out = []
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)]
      const p1 = pts[i]
      const p2 = pts[i + 1]
      const p3 = pts[Math.min(pts.length - 1, i + 2)]
      for (let j = 0; j < n; j++) {
        const t = j / n
        const t2 = t * t
        const t3 = t2 * t
        out.push([
          0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
        ])
      }
    }
    out.push(pts[pts.length - 1])
    return out
  }

  function rrPts(x, y, w, h, r = 10, step = 4) {
    const rad = Math.max(0, Math.min(r, w / 2, h / 2))
    const pts = []
    const corners = [
      [x + w - rad, y + rad, -Math.PI / 2, 0],
      [x + w - rad, y + h - rad, 0, Math.PI / 2],
      [x + rad, y + h - rad, Math.PI / 2, Math.PI],
      [x + rad, y + rad, Math.PI, Math.PI * 1.5],
    ]
    const n = Math.max(3, Math.ceil((rad * Math.PI * 0.5) / Math.max(2, step)))
    corners.forEach(([cx, cy, a0, a1]) => {
      for (let i = 0; i <= n; i++) {
        const a = a0 + ((a1 - a0) * i) / n
        pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad])
      }
    })
    return pts
  }

  function ellPts(cx, cy, rx, ry, n = 36) {
    const pts = []
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU
      pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry])
    }
    return pts
  }

  function brush(c, pts, w = 4) {
    if (!pts || pts.length < 2) return
    c.save()
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.strokeStyle = c.fillStyle || '#000'
    for (let i = 1; i < pts.length; i++) {
      const u = i / pts.length
      const taper = Math.sin(u * Math.PI) * 0.65 + 0.45
      c.lineWidth = Math.max(0.8, w * taper)
      c.beginPath()
      c.moveTo(pts[i - 1][0], pts[i - 1][1])
      c.lineTo(pts[i][0], pts[i][1])
      c.stroke()
    }
    c.restore()
  }

  function inkLoop(c, pts, lw = 4, r) {
    if (!pts || pts.length < 3) return
    const rng = r || H.rng(pts.length * 131 + Math.round(pts[0][0] * 7 + pts[0][1] * 11))
    c.save()
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.strokeStyle = typeof c.fillStyle === 'string' ? c.fillStyle : '#000'
    const n = pts.length
    for (let i = 0; i < n; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % n]
      const jitter = 0.72 + 0.56 * (0.5 + 0.5 * Math.sin(i * 1.7 + rng() * 0.6))
      c.lineWidth = Math.max(1.2, lw * jitter)
      c.beginPath()
      c.moveTo(a[0], a[1])
      c.lineTo(b[0], b[1])
      c.stroke()
    }
    c.restore()
  }

  function pencilRough(c, P) {
    if (!P || P.length < 2) return
    c.save()
    c.strokeStyle = 'rgba(80,75,68,0.28)'
    c.lineWidth = 1.6
    c.setLineDash([7, 5])
    for (let i = 0; i < P.length; i++) {
      const a = P[i]
      const b = P[(i + 1) % P.length]
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const len = Math.hypot(dx, dy) || 1
      const ext = 8 / len
      c.beginPath()
      c.moveTo(a[0] - dx * ext, a[1] - dy * ext)
      c.lineTo(b[0] + dx * ext, b[1] + dy * ext)
      c.stroke()
    }
    c.restore()
  }

  function tone(c, density = 0.25) {
    const d = Math.max(0.05, Math.min(0.85, Math.round(density * 20) / 20))
    let pat = TONES.get(d)
    if (!pat) {
      const step = 10
      const tile = makeCanvas(step * 2, step * 2)
      const tc = tile.getContext('2d')
      const rad = Math.sqrt(d) * (step * 0.44)
      tc.fillStyle = 'rgba(18,16,14,0.88)'
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 2; col++) {
          const ox = col * step + (row % 2 ? step * 0.5 : 0)
          const oy = row * step + step * 0.5
          tc.beginPath()
          tc.arc(ox % (step * 2), oy, rad, 0, TAU)
          tc.fill()
        }
      }
      pat = c && c.createPattern ? c.createPattern(tile, 'repeat') : '#ddd'
      TONES.set(d, pat)
    }
    return pat
  }

  function gradTone(w, h, d0, d1, x0, y0, x1, y1) {
    const key = [w, h, d0, d1, x0, y0, x1, y1].join('|')
    let cv = GTONES.get(key)
    if (cv) return cv
    cv = makeCanvas(w, h)
    const c = cv.getContext('2d')
    const step = 10
    const vx = x1 - x0
    const vy = y1 - y0
    const len2 = vx * vx + vy * vy || 1
    c.fillStyle = 'rgba(18,16,14,0.88)'
    for (let y = 0; y < h; y += step) {
      const shift = ((y / step) | 0) % 2 ? step * 0.5 : 0
      for (let x = shift; x < w; x += step) {
        const u = H.clamp(((x - x0) * vx + (y - y0) * vy) / len2)
        const d = H.lerp(d0, d1, u)
        if (d <= 0.01) continue
        const rad = Math.sqrt(d) * (step * 0.45)
        c.beginPath()
        c.arc(x, y, rad, 0, TAU)
        c.fill()
      }
    }
    GTONES.set(key, cv)
    return cv
  }

  function focusLines(c, cx, cy, r0, r1, n = 80, r, maxW = 3) {
    const rng = r || H.rng(42 + n)
    c.save()
    c.fillStyle = typeof c.fillStyle === 'string' ? c.fillStyle : '#000'
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + (rng() - 0.5) * (TAU / n) * 0.7
      const ri = r0 * (0.9 + rng() * 0.28)
      const hw = (0.3 + rng() * 0.7) * maxW
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      const nx = -sa
      const ny = ca
      c.beginPath()
      c.moveTo(cx + ca * ri, cy + sa * ri)
      c.lineTo(cx + ca * r1 + nx * hw, cy + sa * r1 + ny * hw)
      c.lineTo(cx + ca * r1 - nx * hw, cy + sa * r1 - ny * hw)
      c.closePath()
      c.fill()
    }
    c.restore()
  }

  function sfx(c, ch, x, y, size, rot = 0, skew = 0, lw = 6) {
    c.save()
    c.translate(x, y)
    c.rotate(rot)
    if (skew) c.transform(1, 0, skew, 1, 0, 0)
    c.font = `900 ${size}px "Archivo Black", "Hiragino Sans", sans-serif`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.lineJoin = 'round'
    c.lineWidth = lw
    c.strokeStyle = '#fff'
    c.strokeText(ch, 0, 0)
    c.fillStyle = '#000'
    c.fillText(ch, 0, 0)
    c.restore()
  }

  function bubble(c, cx, cy, rx, ry, tail, lines, font, lineH, r) {
    c.save()
    const pts = ellPts(cx, cy, rx, ry, 44)
    c.fillStyle = '#000'
    c.save()
    c.translate(5, 6)
    poly(c, pts)
    c.fill()
    c.restore()

    c.fillStyle = '#fff'
    poly(c, pts)
    c.fill()

    if (tail && tail.length === 2) {
      const ang = Math.atan2(tail[1] - cy, tail[0] - cx)
      const baseL = [cx + Math.cos(ang - 0.16) * (rx * 0.92), cy + Math.sin(ang - 0.16) * (ry * 0.92)]
      const baseR = [cx + Math.cos(ang + 0.16) * (rx * 0.92), cy + Math.sin(ang + 0.16) * (ry * 0.92)]
      c.beginPath()
      c.moveTo(baseL[0], baseL[1])
      c.lineTo(tail[0], tail[1])
      c.lineTo(baseR[0], baseR[1])
      c.closePath()
      c.fill()
      c.strokeStyle = '#000'
      c.lineWidth = 3.2
      c.beginPath()
      c.moveTo(baseL[0], baseL[1])
      c.lineTo(tail[0], tail[1])
      c.lineTo(baseR[0], baseR[1])
      c.stroke()
    }

    c.fillStyle = '#000'
    inkLoop(c, pts, 3.6, r)
    if (lines && lines.length) {
      c.font = font
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      lines.forEach((l, i) => {
        c.fillText(l, cx, cy + (i - (lines.length - 1) / 2) * lineH)
      })
    }
    c.restore()
  }

  function paper(w = 1280, h = 720) {
    const key = `${w}x${h}`
    let cv = PAPERS.get(key)
    if (cv) return cv
    cv = makeCanvas(w, h)
    const c = cv.getContext('2d')
    c.fillStyle = '#f8f5ec'
    c.fillRect(0, 0, w, h)
    const r = H.rng(991)
    for (let i = 0; i < Math.round((w * h) / 420); i++) {
      c.fillStyle = r.chance(0.55) ? 'rgba(80,70,55,0.06)' : 'rgba(255,255,255,0.22)'
      c.fillRect(r.range(0, w), r.range(0, h), r.range(1, 3.5), r.range(1, 2))
    }
    PAPERS.set(key, cv)
    return cv
  }

  function robot(c, x, y, scale = 0.5, mood = 'happy', t = 0) {
    c.save()
    c.translate(x, y)
    c.scale(scale, scale)
    const bob = Math.sin(t * 5) * 4
    c.translate(0, bob)

    // Antenna
    c.strokeStyle = '#000'
    c.lineWidth = 6
    c.beginPath()
    c.moveTo(0, -108)
    c.lineTo(0, -148)
    c.stroke()
    c.fillStyle = '#fff'
    c.beginPath()
    c.arc(0, -158, 12, 0, TAU)
    c.fill()
    c.stroke()

    // Body
    c.fillStyle = '#fff'
    c.beginPath()
    c.roundRect(-58, 8, 116, 84, 18)
    c.fill()
    c.lineWidth = 6
    c.stroke()
    c.fillStyle = tone(c, 0.25)
    c.fillRect(-38, 28, 76, 44)
    c.strokeRect(-38, 28, 76, 44)

    // Waving arms
    const wave = mood === 'happy' ? Math.sin(t * 10) * 0.45 - 0.5 : 0.25
    c.save()
    c.translate(-58, 30)
    c.rotate(-0.3)
    c.beginPath()
    c.moveTo(0, 0)
    c.lineTo(-34, 28)
    c.stroke()
    c.restore()
    c.save()
    c.translate(58, 30)
    c.rotate(wave)
    c.beginPath()
    c.moveTo(0, 0)
    c.lineTo(36, -24)
    c.stroke()
    c.restore()

    // Head
    c.fillStyle = '#fff'
    c.beginPath()
    c.roundRect(-84, -108, 168, 112, 28)
    c.fill()
    c.lineWidth = 7
    c.stroke()

    // Visor
    c.fillStyle = '#111'
    c.beginPath()
    c.roundRect(-64, -88, 128, 72, 18)
    c.fill()

    // Eyes
    c.strokeStyle = '#fff'
    c.fillStyle = '#fff'
    c.lineWidth = 6
    c.lineCap = 'round'
    if (mood === 'think') {
      c.beginPath()
      c.moveTo(-40, -52)
      c.lineTo(-16, -52)
      c.moveTo(16, -56)
      c.arc(28, -56, 12, 0, TAU)
      c.stroke()
    } else {
      c.beginPath()
      c.arc(-28, -46, 16, Math.PI * 1.1, Math.PI * 1.9)
      c.stroke()
      c.beginPath()
      c.arc(28, -46, 16, Math.PI * 1.1, Math.PI * 1.9)
      c.stroke()
    }
    c.restore()
  }

  function narr(c, x, y, lines, font, size = 28) {
    c.save()
    c.font = font || `400 ${size}px "Patrick Hand"`
    const w = Math.max(...lines.map((l) => c.measureText(l).width)) + size
    const h = lines.length * size * 1.3 + size * 0.4
    c.fillStyle = '#fff'
    c.strokeStyle = '#000'
    c.lineWidth = 2.6
    c.fillRect(x, y, w, h)
    c.strokeRect(x, y, w, h)
    c.fillStyle = '#000'
    c.textBaseline = 'middle'
    lines.forEach((l, i) => c.fillText(l, x + size * 0.5, y + (i + 0.65) * size * 1.3))
    c.restore()
  }

  function mArrow(c, pts, head = 16, prog = 1) {
    if (!pts || pts.length < 2 || prog <= 0) return
    const p = H.clamp(prog)
    const segs = []
    let total = 0
    for (let i = 1; i < pts.length; i++) {
      const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
      segs.push(d)
      total += d
    }
    let rem = total * p
    if (rem < 1) return
    let last = pts[0]
    let prev = pts[0]
    c.save()
    c.strokeStyle = '#000'
    c.fillStyle = '#000'
    c.lineWidth = Math.max(3, head * 0.28)
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.beginPath()
    c.moveTo(pts[0][0], pts[0][1])
    for (let i = 1; i < pts.length && rem > 0; i++) {
      const a = pts[i - 1]
      const b = pts[i]
      const d = segs[i - 1] || 1
      const f = Math.min(1, rem / d)
      const nx = H.lerp(a[0], b[0], f)
      const ny = H.lerp(a[1], b[1], f)
      prev = a
      last = [nx, ny]
      c.lineTo(nx, ny)
      rem -= d
    }
    c.stroke()
    const ang = Math.atan2(last[1] - prev[1], last[0] - prev[0])
    c.beginPath()
    c.moveTo(last[0] + Math.cos(ang) * head * 0.55, last[1] + Math.sin(ang) * head * 0.55)
    c.lineTo(last[0] - Math.cos(ang - 0.55) * head, last[1] - Math.sin(ang - 0.55) * head)
    c.lineTo(last[0] - Math.cos(ang + 0.55) * head, last[1] - Math.sin(ang + 0.55) * head)
    c.closePath()
    c.fill()
    c.restore()
  }

  window.MANGA = {
    TAU,
    poly,
    catmull,
    brush,
    bz,
    focusLines,
    KANA: {},
    kanaStrokes: {},
    sfx,
    bubble,
    tone,
    gradTone,
    inkLoop,
    rrPts,
    ellPts,
    pencilRough,
    paper,
    robot,
    narr,
    mArrow,
  }
})()
