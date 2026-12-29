// Hybrid Vector + Image Backdrop Cartography Engine for code-motion (window.MAP).
// Pure deterministic Canvas 2D: decodes Natural Earth TopoJSON (window.WORLD_ATLAS),
// supports Mercator, Equirectangular, and Orthographic 3D globe projections, smooth
// log-zoom camera keyframes, geo-aligned satellite/terrain image backdrops, country
// highlights with editorial hatching, animated multi-leg great-circle routes, pins,
// anchored callout cards, dynamic km scale bars, compass roses, and story timelines.
;(function () {
  'use strict'

  const DEG = Math.PI / 180
  const RAD = 180 / Math.PI
  const TAU = Math.PI * 2
  const EARTH_RADIUS_KM = 6371
  const MAX_MERC_LAT = 85.05112878

  // Common ISO-2 / ISO-3 / shorthand aliases -> Natural Earth 110m numeric IDs
  const ISO_ALIASES = {
    US: '840', USA: '840', AMERICA: '840', 'UNITED STATES': '840',
    CA: '124', CAN: '124', CANADA: '124',
    MX: '484', MEX: '484', MEXICO: '484',
    BR: '076', BRA: '076', BRAZIL: '076',
    AR: '032', ARG: '032', ARGENTINA: '032',
    PA: '591', PAN: '591', PANAMA: '591',
    GB: '826', UK: '826', GBR: '826', BRITAIN: '826', 'UNITED KINGDOM': '826',
    FR: '250', FRA: '250', FRANCE: '250',
    DE: '276', DEU: '276', GERMANY: '276',
    ES: '724', ESP: '724', SPAIN: '724',
    IT: '380', ITA: '380', ITALY: '380',
    NL: '528', NLD: '528', NETHERLANDS: '528', HOLLAND: '528',
    GR: '300', GRC: '300', GREECE: '300',
    TR: '792', TUR: '792', TURKEY: '792', TURKIYE: '792',
    RU: '643', RUS: '643', RUSSIA: '643',
    UA: '804', UKR: '804', UKRAINE: '804',
    EG: '818', EGY: '818', EGYPT: '818',
    SA: '682', SAU: '682', 'SAUDI ARABIA': '682',
    AE: '784', ARE: '784', UAE: '784',
    OM: '512', OMN: '512', OMAN: '512',
    YE: '887', YEM: '887', YEMEN: '887',
    ZA: '710', ZAF: '710', 'SOUTH AFRICA': '710',
    NG: '566', NGA: '566', NIGERIA: '566',
    KE: '404', KEN: '404', KENYA: '404',
    MA: '504', MAR: '504', MOROCCO: '504',
    IN: '356', IND: '356', INDIA: '356',
    CN: '156', CHN: '156', CHINA: '156',
    JP: '392', JPN: '392', JAPAN: '392',
    KR: '410', KOR: '410', 'SOUTH KOREA': '410', KOREA: '410',
    TW: '158', TWN: '158', TAIWAN: '158',
    TH: '764', THA: '764', THAILAND: '764',
    VN: '704', VNM: '704', VIETNAM: '704',
    MY: '458', MYS: '458', MALAYSIA: '458',
    ID: '360', IDN: '360', INDONESIA: '360',
    PH: '608', PHL: '608', PHILIPPINES: '608',
    AU: '036', AUS: '036', AUSTRALIA: '036',
    NZ: '554', NZL: '554', 'NEW ZEALAND': '554',
    AQ: '010', ATA: '010', ANTARCTICA: '010',
  }

  const TOPO_CACHE = new WeakMap()
  const RELIEF_CACHE = new Map()
  const HATCH_CACHE = new Map()

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v))
  }

  function lerp(a, b, t) {
    return a + (b - a) * t
  }

  function easeInOut(t) {
    t = clamp(t, 0, 1)
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
  }

  function easeOut(t) {
    t = clamp(t, 0, 1)
    return 1 - Math.pow(1 - t, 3)
  }

  // ---------- TopoJSON decoder (zero dependencies) ----------
  function decodeArcs(topology) {
    const scale = topology.transform ? topology.transform.scale : [1, 1]
    const translate = topology.transform ? topology.transform.translate : [0, 0]
    return topology.arcs.map((arc) => {
      let x = 0
      let y = 0
      const out = new Array(arc.length)
      for (let i = 0; i < arc.length; i++) {
        x += arc[i][0]
        y += arc[i][1]
        out[i] = [x * scale[0] + translate[0], y * scale[1] + translate[1]]
      }
      return out
    })
  }

  function stitchRing(arcIndices, decodedArcs) {
    const pts = []
    for (let k = 0; k < arcIndices.length; k++) {
      const idx = arcIndices[k]
      const raw = idx < 0 ? decodedArcs[~idx] : decodedArcs[idx]
      if (!raw || !raw.length) continue
      if (idx < 0) {
        const start = pts.length ? raw.length - 2 : raw.length - 1
        for (let i = start; i >= 0; i--) pts.push(raw[i])
      } else {
        const start = pts.length ? 1 : 0
        for (let i = start; i < raw.length; i++) pts.push(raw[i])
      }
    }
    return pts
  }

  // Unwrap longitudes continuously along a ring so antimeridian-crossing polygons (Fiji, Russia)
  // never produce horizontal streaks across the viewport.
  function unwrapRing(ring) {
    if (!ring.length) return { pts: [], minLng: 0, maxLng: 0, minLat: 0, maxLat: 0, polarSpan: false }
    const pts = new Array(ring.length)
    let prevLng = ring[0][0]
    let minLng = prevLng
    let maxLng = prevLng
    let minLat = ring[0][1]
    let maxLat = ring[0][1]
    pts[0] = [prevLng, ring[0][1]]
    for (let i = 1; i < ring.length; i++) {
      let lng = ring[i][0]
      const lat = ring[i][1]
      while (lng - prevLng > 180) lng -= 360
      while (lng - prevLng < -180) lng += 360
      pts[i] = [lng, lat]
      prevLng = lng
      if (lng < minLng) minLng = lng
      if (lng > maxLng) maxLng = lng
      if (lat < minLat) minLat = lat
      if (lat > maxLat) maxLat = lat
    }
    const polarSpan = Math.abs(pts[pts.length - 1][0] - pts[0][0]) > 300
    return { pts, minLng, maxLng, minLat, maxLat, polarSpan }
  }

  function computeFeatureMeta(polygons) {
    let bestArea = -1
    let centroidLng = 0
    let centroidLat = 0
    let minLng = Infinity
    let maxLng = -Infinity
    let minLat = Infinity
    let maxLat = -Infinity

    for (const poly of polygons) {
      const outer = poly[0]
      if (!outer || outer.pts.length < 3) continue
      if (outer.minLng < minLng) minLng = outer.minLng
      if (outer.maxLng > maxLng) maxLng = outer.maxLng
      if (outer.minLat < minLat) minLat = outer.minLat
      if (outer.maxLat > maxLat) maxLat = outer.maxLat

      // Shoelace area + centroid on outer ring
      let a2 = 0
      let cx = 0
      let cy = 0
      const pts = outer.pts
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i]
        const [x1, y1] = pts[i + 1]
        const cross = x0 * y1 - x1 * y0
        a2 += cross
        cx += (x0 + x1) * cross
        cy += (y0 + y1) * cross
      }
      const area = Math.abs(a2) * 0.5
      if (area > bestArea && Math.abs(a2) > 1e-6) {
        bestArea = area
        centroidLng = cx / (3 * a2)
        centroidLat = cy / (3 * a2)
      }
    }
    while (centroidLng > 180) centroidLng -= 360
    while (centroidLng < -180) centroidLng += 360
    return {
      centroid: [centroidLat, centroidLng],
      bbox: { west: minLng, east: maxLng, south: minLat, north: maxLat },
    }
  }

  function decodeTopo(topology, objectName = 'countries') {
    if (!topology || !topology.objects || !topology.objects[objectName]) {
      return { type: 'FeatureCollection', features: [] }
    }
    let cache = TOPO_CACHE.get(topology)
    if (!cache) {
      cache = {}
      TOPO_CACHE.set(topology, cache)
    }
    if (cache[objectName]) return cache[objectName]

    const decodedArcs = decodeArcs(topology)
    const obj = topology.objects[objectName]
    const geoms = obj.type === 'GeometryCollection' ? obj.geometries : [obj]
    const features = []

    for (const g of geoms) {
      let rawPolys = []
      if (g.type === 'Polygon') rawPolys = [g.arcs]
      else if (g.type === 'MultiPolygon') rawPolys = g.arcs
      else continue

      const polygons = rawPolys.map((polyArcs) =>
        polyArcs.map((ringArcs) => unwrapRing(stitchRing(ringArcs, decodedArcs)))
      )
      const meta = computeFeatureMeta(polygons)
      features.push({
        type: 'Feature',
        id: g.id != null ? String(g.id) : '',
        name: (g.properties && g.properties.name) || '',
        properties: g.properties || {},
        polygons,
        centroid: meta.centroid,
        bbox: meta.bbox,
      })
    }

    const fc = { type: 'FeatureCollection', features }
    cache[objectName] = fc
    return fc
  }

  function getWorldCountries() {
    if (!window.WORLD_ATLAS) return []
    return decodeTopo(window.WORLD_ATLAS, 'countries').features
  }

  function getWorldLand() {
    if (!window.WORLD_ATLAS) return []
    return decodeTopo(window.WORLD_ATLAS, 'land').features
  }

  function findCountry(query) {
    if (!query) return null
    if (typeof query === 'object' && query.polygons) return query
    const countries = getWorldCountries()
    const raw = String(query).trim()
    const upper = raw.toUpperCase()
    const aliasId = ISO_ALIASES[upper]
    if (aliasId) {
      const hit = countries.find((c) => c.id === aliasId)
      if (hit) return hit
    }
    const lower = raw.toLowerCase()
    return (
      countries.find((c) => c.id === raw || c.name.toLowerCase() === lower) ||
      countries.find((c) => c.name.toLowerCase().includes(lower)) ||
      null
    )
  }

  function getCountryCentroid(query) {
    const c = findCountry(query)
    return c ? c.centroid.slice() : null
  }

  function getCountryBBox(query) {
    const c = findCountry(query)
    return c ? { ...c.bbox } : null
  }

  // ---------- Geodesic math ----------
  function haversineKm(a, b) {
    const lat1 = a[0] * DEG
    const lat2 = b[0] * DEG
    const dLat = (b[0] - a[0]) * DEG
    const dLng = (b[1] - a[1]) * DEG
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
    return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(s)))
  }

  function routeDistanceKm(waypoints) {
    let total = 0
    for (let i = 1; i < waypoints.length; i++) total += haversineKm(waypoints[i - 1], waypoints[i])
    return total
  }

  // Spherical linear interpolation (great-circle arc) between two [lat, lng] coordinates
  function greatCirclePoints(a, b, steps = 40) {
    const lat1 = a[0] * DEG
    const lng1 = a[1] * DEG
    const lat2 = b[0] * DEG
    const lng2 = b[1] * DEG
    const x1 = Math.cos(lat1) * Math.cos(lng1)
    const y1 = Math.cos(lat1) * Math.sin(lng1)
    const z1 = Math.sin(lat1)
    const x2 = Math.cos(lat2) * Math.cos(lng2)
    const y2 = Math.cos(lat2) * Math.sin(lng2)
    const z2 = Math.sin(lat2)
    const dot = clamp(x1 * x2 + y1 * y2 + z1 * z2, -1, 1)
    const omega = Math.acos(dot)
    const sinO = Math.sin(omega)
    const out = []
    for (let i = 0; i <= steps; i++) {
      const f = i / steps
      let x, y, z
      if (sinO < 1e-6) {
        x = lerp(x1, x2, f)
        y = lerp(y1, y2, f)
        z = lerp(z1, z2, f)
      } else {
        const s1 = Math.sin((1 - f) * omega) / sinO
        const s2 = Math.sin(f * omega) / sinO
        x = s1 * x1 + s2 * x2
        y = s1 * y1 + s2 * y2
        z = s1 * z1 + s2 * z2
      }
      const lat = Math.atan2(z, Math.hypot(x, y)) * RAD
      const lng = Math.atan2(y, x) * RAD
      out.push([lat, lng])
    }
    return out
  }

  function buildRoutePoints(waypoints, stepsPerLeg = 28) {
    if (!waypoints || waypoints.length < 2) return waypoints || []
    const pts = []
    for (let i = 0; i < waypoints.length - 1; i++) {
      const seg = greatCirclePoints(waypoints[i], waypoints[i + 1], stepsPerLeg)
      for (let j = i === 0 ? 0 : 1; j < seg.length; j++) pts.push(seg[j])
    }
    return pts
  }

  // ---------- Camera Keyframe Interpolation (log-zoom + shortest longitude) ----------
  function cameraAt(keyframes, t) {
    if (!keyframes || !keyframes.length) return { lat: 20, lng: 0, zoom: 1 }
    if (t <= keyframes[0].t) {
      const k = keyframes[0]
      return { lat: k.lat, lng: k.lng, zoom: k.zoom, pitch: k.pitch || 0 }
    }
    const last = keyframes[keyframes.length - 1]
    if (t >= last.t) {
      return { lat: last.lat, lng: last.lng, zoom: last.zoom, pitch: last.pitch || 0 }
    }
    for (let i = 0; i < keyframes.length - 1; i++) {
      const a = keyframes[i]
      const b = keyframes[i + 1]
      if (t >= a.t && t <= b.t) {
        const span = Math.max(1e-6, b.t - a.t)
        const rawU = clamp((t - a.t) / span, 0, 1)
        const easeMap = { inOut: easeInOut, out: easeOut, in: (x) => x * x * x, linear: (x) => x }
        const easeFn = typeof b.ease === 'function' ? b.ease : easeMap[b.ease] || easeInOut
        const u = easeFn(rawU)
        // Shortest longitudinal delta across the antimeridian
        let dLng = ((b.lng - a.lng + 540) % 360) - 180
        const lng = a.lng + dLng * u
        const lat = lerp(a.lat, b.lat, u)
        // Logarithmic zoom interpolation for constant perceived camera velocity
        const z0 = Math.max(0.1, a.zoom)
        const z1 = Math.max(0.1, b.zoom)
        const zoom = Math.exp(lerp(Math.log(z0), Math.log(z1), u))
        const pitch = lerp(a.pitch || 0, b.pitch || 0, u)
        return { lat, lng, zoom, pitch }
      }
    }
    return { lat: last.lat, lng: last.lng, zoom: last.zoom, pitch: last.pitch || 0 }
  }

  // ---------- Map Projections ----------
  function mercatorY(lat) {
    const phi = clamp(lat, -MAX_MERC_LAT, MAX_MERC_LAT) * DEG
    return Math.log(Math.tan(Math.PI / 4 + phi / 2))
  }

  function invMercatorY(y) {
    return (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * RAD
  }

  function createProjection(opts = {}) {
    const mode = opts.mode || 'mercator'
    const width = opts.width || 1280
    const height = opts.height || 720
    const lat0 = opts.lat ?? 20
    const lng0 = opts.lng ?? 0
    const zoom = Math.max(0.1, opts.zoom ?? 1)
    const cx = opts.cx ?? width * 0.5 + (opts.offsetX || 0)
    const cy = opts.cy ?? height * 0.5 + (opts.offsetY || 0)

    if (mode === 'orthographic') {
      const radius = opts.radius ?? Math.min(width, height) * 0.41 * zoom
      const phi0 = lat0 * DEG
      const lam0 = lng0 * DEG
      const sinP0 = Math.sin(phi0)
      const cosP0 = Math.cos(phi0)

      function project(lat, lng) {
        const phi = lat * DEG
        const lam = lng * DEG
        const dLam = lam - lam0
        const cosP = Math.cos(phi)
        const sinP = Math.sin(phi)
        const cosC = sinP0 * sinP + cosP0 * cosP * Math.cos(dLam)
        const x = cx + radius * cosP * Math.sin(dLam)
        const y = cy - radius * (cosP0 * sinP - sinP0 * cosP * Math.cos(dLam))
        return [x, y, cosC >= -0.02]
      }

      function unproject(x, y) {
        const nx = (x - cx) / radius
        const ny = (cy - y) / radius
        const rho = Math.hypot(nx, ny)
        if (rho > 1) return null
        const c = Math.asin(rho)
        const sinC = Math.sin(c)
        const cosC = Math.cos(c)
        const phi = rho < 1e-6 ? phi0 : Math.asin(cosC * sinP0 + (ny * sinC * cosP0) / rho)
        const lam = lam0 + Math.atan2(nx * sinC, rho * cosP0 * cosC - ny * sinP0 * sinC)
        return [phi * RAD, lam * RAD]
      }

      return {
        mode, width, height, lat: lat0, lng: lng0, zoom, cx, cy, radius,
        scale: radius, worldW: radius * TAU,
        project, projectRaw: (lat, lng) => project(lat, lng), unproject,
      }
    }

    // Mercator or Equirectangular
    const worldW = (opts.baseWidth ?? width * 0.92) * zoom
    const pxPerRad = worldW / TAU
    const pxPerDegX = worldW / 360

    if (mode === 'equirectangular') {
      const pxPerDegY = pxPerDegX
      const projectRaw = (lat, lng, lngShift = 0) => [
        cx + (lng + lngShift - lng0) * pxPerDegX,
        cy - (lat - lat0) * pxPerDegY,
        true,
      ]
      const project = (lat, lng) => {
        const dlng = ((lng - lng0 + 540) % 360) - 180
        return [cx + dlng * pxPerDegX, cy - (lat - lat0) * pxPerDegY, true]
      }
      const unproject = (x, y) => [
        lat0 - (y - cy) / pxPerDegY,
        lng0 + (x - cx) / pxPerDegX,
      ]
      return {
        mode, width, height, lat: lat0, lng: lng0, zoom, cx, cy,
        scale: pxPerRad, worldW, project, projectRaw, unproject,
      }
    }

    // Default: Web Mercator
    const y0 = mercatorY(lat0)
    const projectRaw = (lat, lng, lngShift = 0) => [
      cx + (lng + lngShift - lng0) * pxPerDegX,
      cy - (mercatorY(lat) - y0) * pxPerRad,
      true,
    ]
    const project = (lat, lng) => {
      const dlng = ((lng - lng0 + 540) % 360) - 180
      return [cx + dlng * pxPerDegX, cy - (mercatorY(lat) - y0) * pxPerRad, true]
    }
    const unproject = (x, y) => [
      invMercatorY(y0 - (y - cy) / pxPerRad),
      lng0 + (x - cx) / pxPerDegX,
    ]
    return {
      mode: 'mercator', width, height, lat: lat0, lng: lng0, zoom, cx, cy,
      scale: pxPerRad, worldW, project, projectRaw, unproject,
    }
  }

  // ---------- Hybrid Image Backdrop + Procedural Topographic Relief ----------
  function resolveImage(imageOrKey) {
    if (!imageOrKey) return null
    if (typeof imageOrKey === 'string') {
      return (window.LOADED_IMAGES && window.LOADED_IMAGES[imageOrKey]) || null
    }
    return imageOrKey
  }

  // Draw a geo-referenced satellite, terrain, or archival map image aligned to projection bounds.
  function drawImageBackdrop(ctx, proj, imageOrKey, bounds = {}, opts = {}) {
    const img = resolveImage(imageOrKey)
    if (!img) return false
    const north = bounds.north ?? (proj.mode === 'equirectangular' ? 90 : MAX_MERC_LAT)
    const south = bounds.south ?? (proj.mode === 'equirectangular' ? -90 : -MAX_MERC_LAT)
    const west = bounds.west ?? -180
    const east = bounds.east ?? 180

    ctx.save()
    ctx.globalAlpha = opts.alpha ?? 1
    if (opts.blendMode) ctx.globalCompositeOperation = opts.blendMode
    if (proj.mode === 'orthographic') {
      ctx.beginPath()
      ctx.arc(proj.cx, proj.cy, proj.radius, 0, TAU)
      ctx.clip()
      const d = proj.radius * 2
      ctx.drawImage(img, proj.cx - proj.radius, proj.cy - proj.radius, d, d)
    } else {
      const shifts = opts.wrap === false ? [0] : [-360, 0, 360]
      for (const sh of shifts) {
        const [x0, y0] = proj.projectRaw(north, west, sh)
        const [x1, y1] = proj.projectRaw(south, east, sh)
        if (x1 < -20 || x0 > proj.width + 20 || y1 < -20 || y0 > proj.height + 20) continue
        ctx.drawImage(img, x0, y0, x1 - x0, y1 - y0)
      }
    }
    if (opts.tint) {
      ctx.globalCompositeOperation = opts.tintBlend || 'source-over'
      ctx.fillStyle = opts.tint
      ctx.fillRect(0, 0, proj.width, proj.height)
    }
    ctx.restore()
    return true
  }

  // Deterministic procedural topographic / bathymetric relief canvas (used when no PNG backdrop is supplied)
  function buildReliefBackdrop(W = 640, Hh = 360, opts = {}) {
    const seed = opts.seed ?? 42
    const base = opts.base || '#e6dfd1'
    const shade = opts.shade || '#cbbda4'
    const key = `${W}x${Hh}|${seed}|${base}|${shade}`
    if (RELIEF_CACHE.has(key)) return RELIEF_CACHE.get(key)
    const cv = H.layer(W, Hh)
    const ctx = cv.getContext('2d')
    if (!ctx) return cv
    const nz = H.makeNoise(seed)
    const [r0, g0, b0] = H.hex(base)
    const [r1, g1, b1] = H.hex(shade)
    const cell = 6
    for (let y = 0; y < Hh; y += cell) {
      for (let x = 0; x < W; x += cell) {
        const nx = (x / W) * 5.2
        const ny = (y / Hh) * 3.1
        const v = nz.fbm2(nx, ny, 4) * 0.5 + 0.5
        // Contour-like subtle banding for archival sea/terrain relief feel
        const band = Math.floor(v * 7) / 7
        const t = clamp(lerp(v, band, 0.35), 0, 1) * 0.55
        ctx.fillStyle = `rgb(${(r0 + (r1 - r0) * t) | 0},${(g0 + (g1 - g0) * t) | 0},${(b0 + (b1 - b0) * t) | 0})`
        ctx.fillRect(x, y, cell, cell)
      }
    }
    RELIEF_CACHE.set(key, cv)
    return cv
  }

  // ---------- Pattern helper for editorial hatched country highlights ----------
  function getHatchPattern(ctx, color = '#d93829', spacing = 9, lineWidth = 2.2) {
    const key = `${color}|${spacing}|${lineWidth}`
    if (HATCH_CACHE.has(key)) return HATCH_CACHE.get(key)
    const size = spacing * 2
    const cv = H.layer(size, size)
    const c = cv.getContext('2d')
    if (c) {
      c.strokeStyle = color
      c.lineWidth = lineWidth
      c.beginPath()
      c.moveTo(-size, size)
      c.lineTo(size, -size)
      c.moveTo(0, size * 2)
      c.lineTo(size * 2, 0)
      c.moveTo(-size, 0)
      c.lineTo(size, -size * 2)
      c.stroke()
    }
    const pat = ctx.createPattern(cv, 'repeat')
    HATCH_CACHE.set(key, pat)
    return pat
  }

  // ---------- Polygon Tracing ----------
  function traceRingMercator(ctx, ring, proj, shift) {
    const pts = ring.pts
    if (pts.length < 3) return false
    // Quick viewport horizontal cull
    const [minX] = proj.projectRaw(0, ring.minLng, shift)
    const [maxX] = proj.projectRaw(0, ring.maxLng, shift)
    if (maxX < -40 || minX > proj.width + 40) return false
    if (ring.polarSpan) {
      // Polar ring (Antarctica): close cleanly along southern boundary
      const [sx, sy] = proj.projectRaw(pts[0][1], pts[0][0], shift)
      ctx.moveTo(sx, sy)
      for (let i = 1; i < pts.length; i++) {
        const [x, y] = proj.projectRaw(pts[i][1], pts[i][0], shift)
        ctx.lineTo(x, y)
      }
      const [ex] = proj.projectRaw(-MAX_MERC_LAT, pts[pts.length - 1][0], shift)
      const [bx, by] = proj.projectRaw(-MAX_MERC_LAT, pts[0][0], shift)
      ctx.lineTo(ex, by)
      ctx.lineTo(bx, by)
      ctx.closePath()
      return true
    }
    const [x0, y0] = proj.projectRaw(pts[0][1], pts[0][0], shift)
    ctx.moveTo(x0, y0)
    for (let i = 1; i < pts.length; i++) {
      const [x, y] = proj.projectRaw(pts[i][1], pts[i][0], shift)
      ctx.lineTo(x, y)
    }
    ctx.closePath()
    return true
  }

  function traceRingOrtho(ctx, ring, proj) {
    const pts = ring.pts
    if (pts.length < 3) return false
    let anyVis = false
    for (let i = 0; i < pts.length; i++) {
      const p = proj.project(pts[i][1], pts[i][0])
      if (p[2]) { anyVis = true; break }
    }
    if (!anyVis) return false
    let started = false
    for (let i = 0; i < pts.length; i++) {
      const [x, y, vis] = proj.project(pts[i][1], pts[i][0])
      if (!vis) {
        started = false
        continue
      }
      if (!started) {
        ctx.moveTo(x, y)
        started = true
      } else {
        ctx.lineTo(x, y)
      }
    }
    if (started) ctx.closePath()
    return true
  }

  function traceFeature(ctx, feature, proj) {
    let drew = false
    if (proj.mode === 'orthographic') {
      for (const poly of feature.polygons) {
        for (const ring of poly) {
          if (traceRingOrtho(ctx, ring, proj)) drew = true
        }
      }
      return drew
    }
    const shifts = [-360, 0, 360]
    for (const shift of shifts) {
      for (const poly of feature.polygons) {
        for (const ring of poly) {
          if (traceRingMercator(ctx, ring, proj, shift)) drew = true
        }
      }
    }
    return drew
  }

  // ---------- Graticule (Lat/Lng Grid) ----------
  function drawGraticule(ctx, proj, opts = {}) {
    const stepLat = opts.stepLat || (proj.zoom >= 4 ? 10 : proj.zoom >= 2 ? 15 : 30)
    const stepLng = opts.stepLng || stepLat
    const color = opts.color || 'rgba(42, 52, 65, 0.14)'
    const eqColor = opts.equatorColor || 'rgba(42, 52, 65, 0.28)'
    const lineWidth = opts.lineWidth ?? 1

    ctx.save()
    if (proj.mode === 'orthographic') {
      ctx.beginPath()
      ctx.arc(proj.cx, proj.cy, proj.radius, 0, TAU)
      ctx.clip()
    }
    ctx.lineWidth = lineWidth
    if (opts.dash) ctx.setLineDash(opts.dash)

    // Parallels (latitude)
    for (let lat = -75; lat <= 75; lat += stepLat) {
      ctx.strokeStyle = lat === 0 ? eqColor : color
      ctx.beginPath()
      let pen = false
      const step = proj.mode === 'orthographic' ? 4 : 6
      for (let lng = -180; lng <= 180; lng += step) {
        const [x, y, vis] = proj.mode === 'orthographic'
          ? proj.project(lat, lng)
          : proj.projectRaw(lat, lng, 0)
        if (!vis) { pen = false; continue }
        if (!pen) { ctx.moveTo(x, y); pen = true } else ctx.lineTo(x, y)
      }
      if (proj.mode !== 'orthographic') {
        for (const sh of [-360, 360]) {
          let pen2 = false
          for (let lng = -180; lng <= 180; lng += step) {
            const [x, y] = proj.projectRaw(lat, lng, sh)
            if (x < -40 || x > proj.width + 40) { pen2 = false; continue }
            if (!pen2) { ctx.moveTo(x, y); pen2 = true } else ctx.lineTo(x, y)
          }
        }
      }
      ctx.stroke()
    }

    // Meridians (longitude)
    ctx.strokeStyle = color
    for (let lng = -180; lng < 180; lng += stepLng) {
      const shifts = proj.mode === 'orthographic' ? [0] : [-360, 0, 360]
      for (const sh of shifts) {
        ctx.beginPath()
        let pen = false
        for (let lat = -80; lat <= 80; lat += 4) {
          const [x, y, vis] = proj.mode === 'orthographic'
            ? proj.project(lat, lng)
            : proj.projectRaw(lat, lng, sh)
          if (!vis || (proj.mode !== 'orthographic' && (x < -40 || x > proj.width + 40))) {
            pen = false
            continue
          }
          if (!pen) { ctx.moveTo(x, y); pen = true } else ctx.lineTo(x, y)
        }
        ctx.stroke()
      }
    }

    // Optional coordinate tick labels along canvas edges
    if (opts.labels && proj.mode !== 'orthographic') {
      ctx.setLineDash([])
      ctx.font = opts.labelFont || '600 13px "IBM Plex Mono", monospace'
      ctx.fillStyle = opts.labelColor || 'rgba(42, 52, 65, 0.5)'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      for (let lat = -60; lat <= 60; lat += stepLat) {
        const [, y] = proj.projectRaw(lat, proj.lng, 0)
        if (y > 42 && y < proj.height - 42) {
          const lbl = lat === 0 ? '0°' : `${Math.abs(lat)}°${lat > 0 ? 'N' : 'S'}`
          ctx.fillText(lbl, 14, y - 8)
        }
      }
    }
    ctx.restore()
  }

  // ---------- World Base Map & Country Highlights ----------
  function drawWorld(ctx, proj, opts = {}) {
    const countries = getWorldCountries()
    const hideAntarctica = opts.hideAntarctica !== false
    const oceanColor = opts.oceanColor ?? '#dbe4e3'
    const landColor = opts.landColor ?? '#f3ede0'
    const borderColor = opts.borderColor ?? 'rgba(38, 44, 52, 0.34)'
    const coastColor = opts.coastColor ?? 'rgba(38, 44, 52, 0.52)'
    const borderWidth = opts.borderWidth ?? Math.max(0.7, Math.min(1.8, 0.85 * Math.sqrt(proj.zoom)))

    ctx.save()
    if (proj.mode === 'orthographic') {
      // Globe ocean sphere with gentle radial limb shading
      ctx.beginPath()
      ctx.arc(proj.cx, proj.cy, proj.radius, 0, TAU)
      const g = ctx.createRadialGradient(
        proj.cx - proj.radius * 0.28, proj.cy - proj.radius * 0.25, proj.radius * 0.1,
        proj.cx, proj.cy, proj.radius
      )
      g.addColorStop(0, oceanColor)
      g.addColorStop(1, opts.oceanEdgeColor || '#b7c7c8')
      ctx.fillStyle = g
      ctx.fill()
      ctx.clip()
    } else if (oceanColor !== 'transparent') {
      ctx.fillStyle = oceanColor
      ctx.fillRect(0, 0, proj.width, proj.height)
    }

    // Optional hybrid geo-image backdrop (satellite / terrain / archival texture)
    if (opts.backdropImage) {
      drawImageBackdrop(ctx, proj, opts.backdropImage, opts.backdropBounds || {}, {
        alpha: opts.backdropAlpha ?? 0.65,
        blendMode: opts.backdropBlendMode || 'source-over',
        tint: opts.backdropTint,
      })
    } else if (opts.relief) {
      const rel = buildReliefBackdrop(640, 360, opts.reliefOpts || {})
      ctx.save()
      ctx.globalAlpha = opts.reliefAlpha ?? 0.38
      ctx.drawImage(rel, 0, 0, proj.width, proj.height)
      ctx.restore()
    }

    if (opts.graticule !== false) {
      drawGraticule(ctx, proj, typeof opts.graticule === 'object' ? opts.graticule : {})
    }

    // Subtle coastline halo / drop shadow for editorial depth
    if (opts.coastShadow !== false) {
      ctx.save()
      ctx.beginPath()
      for (const c of countries) {
        if (hideAntarctica && c.id === '010') continue
        traceFeature(ctx, c, proj)
      }
      ctx.shadowColor = opts.coastShadowColor || 'rgba(26, 36, 48, 0.20)'
      ctx.shadowBlur = opts.coastShadowBlur ?? 10
      ctx.shadowOffsetX = opts.coastShadowOffsetX ?? 2
      ctx.shadowOffsetY = opts.coastShadowOffsetY ?? 3
      ctx.fillStyle = landColor
      ctx.fill()
      ctx.restore()
    }

    // Main land fill + borders
    ctx.beginPath()
    for (const c of countries) {
      if (hideAntarctica && c.id === '010') continue
      traceFeature(ctx, c, proj)
    }
    if (landColor !== 'transparent') {
      ctx.fillStyle = landColor
      ctx.fill()
    }
    ctx.strokeStyle = borderColor
    ctx.lineWidth = borderWidth
    ctx.lineJoin = 'round'
    ctx.stroke()

    // Crisp outer landmass coastline pass
    if (coastColor && coastColor !== borderColor) {
      const land = getWorldLand()
      if (land.length) {
        ctx.beginPath()
        for (const l of land) traceFeature(ctx, l, proj)
        ctx.strokeStyle = coastColor
        ctx.lineWidth = borderWidth * 1.15
        ctx.stroke()
      }
    }

    // Globe rim stroke for orthographic mode
    if (proj.mode === 'orthographic') {
      ctx.strokeStyle = opts.rimColor || 'rgba(26, 32, 44, 0.45)'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(proj.cx, proj.cy, proj.radius, 0, TAU)
      ctx.stroke()
    }
    ctx.restore()
  }

  function drawCountry(ctx, proj, countryOrQuery, opts = {}) {
    const feature = findCountry(countryOrQuery)
    if (!feature) return false
    const prog = clamp(opts.progress ?? 1, 0, 1)
    if (prog <= 0) return false
    const alpha = (opts.alpha ?? 1) * easeOut(prog)

    ctx.save()
    if (proj.mode === 'orthographic') {
      ctx.beginPath()
      ctx.arc(proj.cx, proj.cy, proj.radius, 0, TAU)
      ctx.clip()
    }
    ctx.globalAlpha = alpha
    ctx.beginPath()
    const drew = traceFeature(ctx, feature, proj)
    if (!drew) { ctx.restore(); return false }

    if (opts.shadow) {
      ctx.save()
      ctx.shadowColor = opts.shadowColor || 'rgba(217, 56, 41, 0.35)'
      ctx.shadowBlur = opts.shadowBlur ?? 18
      ctx.fillStyle = opts.fill || '#d93829'
      ctx.fill()
      ctx.restore()
    }

    if (opts.fill) {
      ctx.fillStyle = opts.fill
      ctx.fill()
    }
    if (opts.hatch) {
      const pat = getHatchPattern(ctx, opts.hatchColor || 'rgba(24, 24, 27, 0.25)', opts.hatchSpacing || 9, opts.hatchWidth || 2)
      if (pat) {
        ctx.fillStyle = pat
        ctx.fill()
      }
    }
    if (opts.stroke !== false) {
      ctx.strokeStyle = opts.stroke || '#1a202c'
      ctx.lineWidth = opts.lineWidth ?? Math.max(1.6, 1.8 * Math.sqrt(proj.zoom))
      ctx.lineJoin = 'round'
      ctx.stroke()
    }
    ctx.restore()
    return true
  }

  function drawCountries(ctx, proj, highlights = [], defaults = {}) {
    for (const item of highlights) {
      if (typeof item === 'string') {
        drawCountry(ctx, proj, item, defaults)
      } else if (item && (item.country || item.query)) {
        drawCountry(ctx, proj, item.country || item.query, { ...defaults, ...item })
      }
    }
  }

  // ---------- Animated Great-Circle Routes & Vehicles ----------
  function drawRoute(ctx, proj, waypoints, progress = 1, opts = {}) {
    const p = clamp(progress, 0, 1)
    const totalKm = routeDistanceKm(waypoints)
    if (!waypoints || waypoints.length < 2 || p <= 0) {
      return { head: null, angle: 0, distanceKm: 0, totalKm, visible: false }
    }

    const geoPts = buildRoutePoints(waypoints, opts.stepsPerLeg || 28)
    const screenPts = []
    let prevX = null
    for (const [lat, lng] of geoPts) {
      const [x, y, vis] = proj.project(lat, lng)
      if (!vis) continue
      // Break segments that jump across wrapped world edge
      const jump = prevX !== null && Math.abs(x - prevX) > proj.worldW * 0.45
      screenPts.push({ x, y, jump })
      prevX = x
    }
    if (screenPts.length < 2) {
      return { head: null, angle: 0, distanceKm: 0, totalKm, visible: false }
    }

    // Optional graceful parabolic arc lift perpendicular to overall chord (great for hub-and-spoke trade arcs)
    if (opts.arcLift && screenPts.length > 2) {
      const first = screenPts[0]
      const last = screenPts[screenPts.length - 1]
      const dx = last.x - first.x
      const dy = last.y - first.y
      const chord = Math.hypot(dx, dy) || 1
      let nx = -dy / chord
      let ny = dx / chord
      // Prefer lifting northward/upward on screen
      if (ny > 0) { nx = -nx; ny = -ny }
      for (let i = 1; i < screenPts.length - 1; i++) {
        const u = i / (screenPts.length - 1)
        const lift = Math.sin(Math.PI * u) * opts.arcLift
        screenPts[i] = { x: screenPts[i].x + nx * lift, y: screenPts[i].y + ny * lift, jump: screenPts[i].jump }
      }
    }

    // Cumulative screen-space arc lengths for constant-speed draw-on
    const cum = [0]
    for (let i = 1; i < screenPts.length; i++) {
      const segLen = screenPts[i].jump
        ? 0
        : Math.hypot(screenPts[i].x - screenPts[i - 1].x, screenPts[i].y - screenPts[i - 1].y)
      cum.push(cum[i - 1] + segLen)
    }
    const totalLen = cum[cum.length - 1]
    const targetLen = totalLen * p

    const drawn = [screenPts[0]]
    let head = [screenPts[0].x, screenPts[0].y]
    let angle = 0
    for (let i = 1; i < screenPts.length; i++) {
      if (cum[i] <= targetLen) {
        drawn.push(screenPts[i])
        head = [screenPts[i].x, screenPts[i].y]
        if (!screenPts[i].jump) {
          angle = Math.atan2(screenPts[i].y - screenPts[i - 1].y, screenPts[i].x - screenPts[i - 1].x)
        }
      } else {
        const seg = cum[i] - cum[i - 1]
        const u = seg > 1e-6 ? (targetLen - cum[i - 1]) / seg : 0
        const hx = lerp(screenPts[i - 1].x, screenPts[i].x, u)
        const hy = lerp(screenPts[i - 1].y, screenPts[i].y, u)
        drawn.push({ x: hx, y: hy, jump: screenPts[i].jump })
        head = [hx, hy]
        if (!screenPts[i].jump) {
          angle = Math.atan2(screenPts[i].y - screenPts[i - 1].y, screenPts[i].x - screenPts[i - 1].x)
        }
        break
      }
    }

    const tracePath = () => {
      ctx.beginPath()
      ctx.moveTo(drawn[0].x, drawn[0].y)
      for (let i = 1; i < drawn.length; i++) {
        if (drawn[i].jump) ctx.moveTo(drawn[i].x, drawn[i].y)
        else ctx.lineTo(drawn[i].x, drawn[i].y)
      }
    }

    ctx.save()
    if (proj.mode === 'orthographic') {
      ctx.beginPath()
      ctx.arc(proj.cx, proj.cy, proj.radius, 0, TAU)
      ctx.clip()
    }
    ctx.globalAlpha = opts.alpha ?? 1
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    const color = opts.color || '#d93829'
    const width = opts.width ?? 4.5

    // Optional outer casing (classic cartography crisp contrast over land & sea)
    if (opts.casing !== false && opts.shadow !== false) {
      tracePath()
      ctx.strokeStyle = opts.casingColor || 'rgba(248, 244, 234, 0.92)'
      ctx.lineWidth = width + (opts.casingWidth ?? 4)
      ctx.stroke()
    }

    // Optional soft glow
    if (opts.glow) {
      ctx.save()
      tracePath()
      ctx.shadowColor = typeof opts.glow === 'string' ? opts.glow : color
      ctx.shadowBlur = typeof opts.glow === 'number' ? opts.glow : 14
      ctx.strokeStyle = color
      ctx.lineWidth = width
      if (opts.dash) ctx.setLineDash(opts.dash)
      ctx.stroke()
      ctx.restore()
    }

    tracePath()
    ctx.strokeStyle = color
    ctx.lineWidth = width
    if (opts.dash) ctx.setLineDash(opts.dash)
    if (opts.dashOffset) ctx.lineDashOffset = opts.dashOffset
    ctx.stroke()
    ctx.setLineDash([])

    // Route head marker
    const rawMarker = opts.marker !== undefined ? opts.marker : opts.head
    const marker = rawMarker === false ? 'none' : rawMarker ?? 'arrow'
    if (marker !== 'none' && p > 0.02) {
      const sz = opts.markerSize ?? opts.headSize ?? Math.max(9, width * 2.4)
      ctx.save()
      ctx.translate(head[0], head[1])
      ctx.rotate(angle)
      if (marker === 'arrow') {
        ctx.fillStyle = color
        ctx.strokeStyle = opts.casingColor || '#f8f4ea'
        ctx.lineWidth = 2.2
        ctx.beginPath()
        ctx.moveTo(sz * 0.95, 0)
        ctx.lineTo(-sz * 0.65, -sz * 0.62)
        ctx.lineTo(-sz * 0.3, 0)
        ctx.lineTo(-sz * 0.65, sz * 0.62)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      } else if (marker === 'ship') {
        ctx.fillStyle = opts.headColor || '#1a202c'
        ctx.strokeStyle = '#f8f4ea'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(sz * 1.05, 0)
        ctx.lineTo(sz * 0.25, -sz * 0.45)
        ctx.lineTo(-sz * 0.95, -sz * 0.42)
        ctx.lineTo(-sz * 0.95, sz * 0.42)
        ctx.lineTo(sz * 0.25, sz * 0.45)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
        // Tiny cargo blocks
        ctx.fillStyle = color
        ctx.fillRect(-sz * 0.65, -sz * 0.22, sz * 0.55, sz * 0.44)
      } else if (marker === 'plane') {
        ctx.fillStyle = opts.headColor || '#1a202c'
        ctx.strokeStyle = '#f8f4ea'
        ctx.lineWidth = 1.8
        ctx.beginPath()
        ctx.moveTo(sz, 0)
        ctx.lineTo(sz * 0.1, -sz * 0.22)
        ctx.lineTo(-sz * 0.35, -sz * 0.9)
        ctx.lineTo(-sz * 0.55, -sz * 0.82)
        ctx.lineTo(-sz * 0.25, -sz * 0.18)
        ctx.lineTo(-sz * 0.85, -sz * 0.15)
        ctx.lineTo(-sz * 1.0, -sz * 0.42)
        ctx.lineTo(-sz * 1.1, -sz * 0.35)
        ctx.lineTo(-sz * 0.95, 0)
        ctx.lineTo(-sz * 1.1, sz * 0.35)
        ctx.lineTo(-sz * 1.0, sz * 0.42)
        ctx.lineTo(-sz * 0.85, sz * 0.15)
        ctx.lineTo(-sz * 0.25, sz * 0.18)
        ctx.lineTo(-sz * 0.55, sz * 0.82)
        ctx.lineTo(-sz * 0.35, sz * 0.9)
        ctx.lineTo(sz * 0.1, sz * 0.22)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      } else if (marker === 'dot') {
        ctx.fillStyle = color
        ctx.strokeStyle = '#f8f4ea'
        ctx.lineWidth = 2.5
        ctx.beginPath()
        ctx.arc(0, 0, sz * 0.55, 0, TAU)
        ctx.fill()
        ctx.stroke()
      }
      ctx.restore()
    }

    ctx.restore()
    return { head, angle, distanceKm: totalKm * p, totalKm, visible: true }
  }

  // ---------- Location Pins & Pulses ----------
  function drawPin(ctx, proj, lat, lng, opts = {}) {
    const [x, y, vis] = proj.project(lat, lng)
    if (!vis) return null
    const prog = clamp(opts.progress ?? 1, 0, 1)
    if (prog <= 0) return [x, y]
    const s = easeOut(prog)
    const color = opts.color || '#d93829'
    const ink = opts.ink || '#1a202c'
    const r = (opts.radius ?? 7.5) * s
    const style = opts.variant || opts.style || 'editorial'
    const t = opts.t ?? 0

    ctx.save()
    // Animated concentric radar / editorial pulse ring
    if (opts.pulse) {
      const rings = opts.pulseRings ?? 2
      for (let i = 0; i < rings; i++) {
        const ph = (t * 0.95 + i / rings) % 1
        const pr = r + ph * (opts.pulseRadius ?? 34)
        ctx.strokeStyle = H.rgba(color, (1 - ph) * 0.65 * s)
        ctx.lineWidth = 2.2
        ctx.beginPath()
        ctx.arc(x, y, pr, 0, TAU)
        ctx.stroke()
      }
    }

    if (style === 'target') {
      const tr = (opts.radius ?? 18) * s
      ctx.strokeStyle = color
      ctx.lineWidth = 2.4
      ctx.beginPath()
      ctx.arc(x, y, tr, 0, TAU)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(x - tr * 1.45, y); ctx.lineTo(x - tr * 0.55, y)
      ctx.moveTo(x + tr * 0.55, y); ctx.lineTo(x + tr * 1.45, y)
      ctx.moveTo(x, y - tr * 1.45); ctx.lineTo(x, y - tr * 0.55)
      ctx.moveTo(x, y + tr * 0.55); ctx.lineTo(x, y + tr * 1.45)
      ctx.stroke()
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(x, y, 4 * s, 0, TAU)
      ctx.fill()
    } else if (style === 'city') {
      ctx.fillStyle = '#fffdf8'
      ctx.strokeStyle = ink
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(x, y, r, 0, TAU)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(x, y, r * 0.48, 0, TAU)
      ctx.fill()
    } else {
      // 'editorial' default: crisp ringed pin with subtle drop shadow
      ctx.shadowColor = 'rgba(24, 24, 27, 0.28)'
      ctx.shadowBlur = 8
      ctx.shadowOffsetY = 3
      ctx.fillStyle = color
      ctx.strokeStyle = '#fffdf8'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(x, y, r, 0, TAU)
      ctx.fill()
      ctx.stroke()
      ctx.shadowColor = 'transparent'
      ctx.fillStyle = '#fffdf8'
      ctx.beginPath()
      ctx.arc(x, y, r * 0.32, 0, TAU)
      ctx.fill()
    }

    // Optional attached pin label pill
    if (opts.label) {
      const defaultDx = opts.labelAlign === 'left' ? -14 : 14
      const dx = opts.labelOffsetX ?? defaultDx
      const dy = opts.labelOffsetY ?? -12
      const font = opts.labelFont || '600 18px "IBM Plex Mono", monospace'
      ctx.font = font
      const tw = ctx.measureText(opts.label).width
      const padX = 10
      const boxW = tw + padX * 2
      const boxH = 28
      const alignRightOfPin = opts.labelAlign ? opts.labelAlign !== 'left' : dx >= 0
      const bx = alignRightOfPin ? x + Math.abs(dx) : x - Math.abs(dx) - boxW
      const by = y + dy - boxH / 2
      ctx.globalAlpha = s
      ctx.fillStyle = opts.labelBg || 'rgba(255, 253, 248, 0.94)'
      ctx.strokeStyle = opts.labelBorder || ink
      ctx.lineWidth = 1.8
      ctx.fillRect(bx, by, boxW, boxH)
      ctx.strokeRect(bx, by, boxW, boxH)
      ctx.fillStyle = opts.labelColor || ink
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(opts.label, bx + padX, by + boxH / 2 + 0.5)
    }

    ctx.restore()
    return [x, y]
  }

  // ---------- Anchored Editorial Callout Card ----------
  function drawCallout(ctx, proj, lat, lng, opts = {}) {
    const [ax, ay, vis] = proj.project(lat, lng)
    if (!vis) return null
    const prog = clamp(opts.progress ?? 1, 0, 1)
    if (prog <= 0) return null
    const e = easeOut(prog)

    const titleFont = opts.titleFont || '800 22px "Inter", sans-serif'
    const subtitleFont = opts.subtitleFont || '400 16px "IBM Plex Mono", monospace'
    const statFont = opts.statFont || '400 38px "Archivo Black", sans-serif'
    const badgeFont = '600 14px "IBM Plex Mono", monospace'
    const badgeText = opts.kicker || opts.badge

    // Auto-expand card width so callout copy never overflows its border
    ctx.save()
    let neededW = 0
    if (badgeText) { ctx.font = badgeFont; neededW = Math.max(neededW, ctx.measureText(badgeText.toUpperCase()).width) }
    if (opts.stat) { ctx.font = statFont; neededW = Math.max(neededW, ctx.measureText(opts.stat).width) }
    if (opts.title) { ctx.font = titleFont; neededW = Math.max(neededW, ctx.measureText(opts.title).width) }
    if (opts.subtitle) { ctx.font = subtitleFont; neededW = Math.max(neededW, ctx.measureText(opts.subtitle).width) }
    ctx.restore()

    const cardW = Math.max(opts.width ?? 290, neededW + 44)
    const cardH = opts.height ?? (opts.stat ? 128 : 96)
    const margin = opts.margin ?? 54
    const ox = opts.offsetX ?? 120
    const oy = opts.offsetY ?? -110

    let cx = ax + ox - (ox < 0 ? cardW : 0)
    let cy = ay + oy - cardH * 0.5
    if (opts.clamp !== false) {
      cx = clamp(cx, margin, proj.width - margin - cardW)
      cy = clamp(cy, margin, proj.height - margin - cardH)
    }

    const accent = opts.accent || '#d93829'
    const ink = opts.ink || '#1a202c'
    const bg = opts.bg || '#fffdf8'

    // Leader line from geo anchor to nearest card side
    const attachX = ax < cx ? cx : ax > cx + cardW ? cx + cardW : clamp(ax, cx + 18, cx + cardW - 18)
    const attachY = clamp(ay, cy + 18, cy + cardH - 18)
    const elbowX = lerp(ax, attachX, 0.45)

    ctx.save()
    ctx.globalAlpha = e
    ctx.strokeStyle = opts.lineColor || opts.leaderColor || ink
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.moveTo(ax, ay)
    ctx.lineTo(lerp(ax, elbowX, e), lerp(ay, attachY, e))
    ctx.lineTo(lerp(ax, attachX, e), lerp(ay, attachY, e))
    ctx.stroke()

    // Anchor dot
    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.arc(ax, ay, 5, 0, TAU)
    ctx.fill()

    // Card lift entrance
    const slideY = (1 - e) * 14
    ctx.translate(0, slideY)

    // Editorial directional drop shadow
    ctx.fillStyle = 'rgba(24, 24, 27, 0.22)'
    ctx.fillRect(cx + 8, cy + 8, cardW, cardH)

    // Paper card body
    ctx.fillStyle = bg
    ctx.fillRect(cx, cy, cardW, cardH)
    ctx.strokeStyle = ink
    ctx.lineWidth = 2.4
    ctx.strokeRect(cx, cy, cardW, cardH)

    // Left accent bar
    ctx.fillStyle = accent
    ctx.fillRect(cx, cy, 7, cardH)

    // Optional translucent masking tape strip across top corner
    if (opts.tape) {
      ctx.save()
      ctx.translate(cx + cardW * 0.5, cy)
      ctx.rotate(opts.tapeAngle ?? -0.06)
      ctx.fillStyle = 'rgba(240, 219, 165, 0.80)'
      ctx.fillRect(-44, -11, 88, 22)
      ctx.restore()
    }

    let ty = cy + 20
    const tx = cx + 22
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'

    if (badgeText) {
      ctx.font = badgeFont
      ctx.fillStyle = accent
      ctx.fillText(badgeText.toUpperCase(), tx, ty)
      ty += 20
    }
    if (opts.stat) {
      ctx.font = statFont
      ctx.fillStyle = ink
      ctx.fillText(opts.stat, tx, ty)
      ty += 42
    }
    if (opts.title) {
      ctx.font = titleFont
      ctx.fillStyle = ink
      ctx.fillText(opts.title, tx, ty)
      ty += 26
    }
    if (opts.subtitle) {
      ctx.font = subtitleFont
      ctx.fillStyle = opts.subtitleColor || 'rgba(26, 32, 44, 0.72)'
      ctx.fillText(opts.subtitle, tx, ty)
    }

    ctx.restore()
    return { x: cx, y: cy, w: cardW, h: cardH }
  }

  // ---------- Dynamic Kilometers Scale Bar ----------
  function drawScaleBar(ctx, proj, x, y, opts = {}) {
    const maxPx = opts.maxPx ?? 140
    const ink = opts.ink || '#1a202c'
    const bg = opts.bg || 'rgba(255, 253, 248, 0.86)'
    // Ground km per pixel at current center latitude
    const cosLat = Math.max(0.15, Math.cos(proj.lat * DEG))
    const kmPerPx = (40075.016686 * cosLat) / Math.max(1, proj.worldW)
    const rawKm = kmPerPx * maxPx
    const niceSteps = [10, 25, 50, 100, 200, 500, 1000, 2000, 2500, 5000]
    let chosenKm = niceSteps[0]
    for (const s of niceSteps) {
      if (s <= rawKm * 1.15) chosenKm = s
    }
    const barPx = clamp(chosenKm / kmPerPx, 48, maxPx + 24)
    const label = chosenKm >= 1000 ? `${(chosenKm / 1000).toFixed(chosenKm % 1000 === 0 ? 0 : 1)}k km` : `${chosenKm} km`

    ctx.save()
    ctx.fillStyle = bg
    ctx.fillRect(x - 10, y - 24, barPx + 20, 38)
    ctx.strokeStyle = 'rgba(26, 32, 44, 0.25)'
    ctx.lineWidth = 1.2
    ctx.strokeRect(x - 10, y - 24, barPx + 20, 38)

    ctx.fillStyle = ink
    ctx.font = '600 14px "IBM Plex Mono", monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'bottom'
    ctx.fillText('0', x, y - 6)
    ctx.textAlign = 'right'
    ctx.fillText(label, x + barPx, y - 6)

    // Alternating cartographic bar segments
    const segs = 4
    const sw = barPx / segs
    for (let i = 0; i < segs; i++) {
      ctx.fillStyle = i % 2 === 0 ? ink : '#fffdf8'
      ctx.fillRect(x + i * sw, y, sw, 6)
    }
    ctx.strokeStyle = ink
    ctx.lineWidth = 1.4
    ctx.strokeRect(x, y, barPx, 6)
    ctx.restore()
  }

  // ---------- Minimal Editorial Compass Rose ----------
  function drawCompass(ctx, cx, cy, r = 24, opts = {}) {
    const ink = opts.ink || '#1a202c'
    const accent = opts.accent || '#d93829'
    ctx.save()
    ctx.translate(cx, cy)
    ctx.fillStyle = opts.bg || 'rgba(255, 253, 248, 0.88)'
    ctx.strokeStyle = ink
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, TAU)
    ctx.fill()
    ctx.stroke()

    // North needle
    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.moveTo(0, -r * 0.72)
    ctx.lineTo(r * 0.2, 0)
    ctx.lineTo(-r * 0.2, 0)
    ctx.closePath()
    ctx.fill()

    // South needle
    ctx.fillStyle = ink
    ctx.beginPath()
    ctx.moveTo(0, r * 0.72)
    ctx.lineTo(r * 0.2, 0)
    ctx.lineTo(-r * 0.2, 0)
    ctx.closePath()
    ctx.fill()

    ctx.font = '600 12px "IBM Plex Mono", monospace'
    ctx.fillStyle = ink
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.fillText('N', 0, -r - 3)
    ctx.restore()
  }

  // ---------- Story Chapter Timeline Bar ----------
  function drawTimeline(ctx, W, Hh, progress = 0, stops = [], opts = {}) {
    const p = clamp(progress, 0, 1)
    const padX = opts.padX ?? 76
    const y = opts.y ?? Hh - 44
    const barW = W - padX * 2
    const ink = opts.ink || '#1a202c'
    const accent = opts.accent || '#d93829'
    const bg = opts.bg || 'rgba(248, 244, 234, 0.92)'

    ctx.save()
    // Backing ribbon
    ctx.fillStyle = bg
    ctx.fillRect(padX - 18, y - 22, barW + 36, 44)
    ctx.strokeStyle = 'rgba(26, 32, 44, 0.25)'
    ctx.lineWidth = 1.5
    ctx.strokeRect(padX - 18, y - 22, barW + 36, 44)

    // Track
    ctx.strokeStyle = 'rgba(26, 32, 44, 0.24)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(padX, y + 6)
    ctx.lineTo(padX + barW, y + 6)
    ctx.stroke()

    // Active progress
    ctx.strokeStyle = accent
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(padX, y + 6)
    ctx.lineTo(padX + barW * p, y + 6)
    ctx.stroke()

    // Chapter stops
    ctx.font = '600 14px "IBM Plex Mono", monospace'
    ctx.textBaseline = 'bottom'
    for (let i = 0; i < stops.length; i++) {
      const st = stops[i]
      const u = st.at != null ? st.at : st.u != null ? st.u : stops.length > 1 ? i / (stops.length - 1) : 0
      const sx = padX + barW * u
      const reached = p + 0.005 >= u
      ctx.fillStyle = reached ? accent : '#fffdf8'
      ctx.strokeStyle = ink
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(sx, y + 6, reached ? 5.5 : 4.2, 0, TAU)
      ctx.fill()
      ctx.stroke()

      if (st.label) {
        ctx.fillStyle = reached ? ink : 'rgba(26, 32, 44, 0.5)'
        ctx.textAlign = i === 0 ? 'left' : i === stops.length - 1 ? 'right' : 'center'
        ctx.fillText(st.label, sx, y - 2)
      }
    }
    ctx.restore()
  }

  window.MAP = {
    ISO_ALIASES,
    decodeTopo,
    getWorldCountries,
    getWorldLand,
    findCountry,
    getCountryCentroid,
    getCountryBBox,
    haversineKm,
    routeDistanceKm,
    greatCirclePoints,
    buildRoutePoints,
    cameraAt,
    createProjection,
    drawImageBackdrop,
    buildReliefBackdrop,
    drawGraticule,
    drawWorld,
    drawCountry,
    drawCountries,
    drawRoute,
    drawPin,
    drawCallout,
    drawScaleBar,
    drawCompass,
    drawTimeline,
  }
})()
