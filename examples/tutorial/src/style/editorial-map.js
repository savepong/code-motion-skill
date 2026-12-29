// Editorial Documentary Map style engine (Vox / Johnny Harris Cartography Explainer).
// Built on top of window.MAP (hybrid Natural Earth vector + optional geo-referenced image backdrop)
// and window.H. Features warm archival map paper, subtle bathymetric relief, vermilion/ochre highlights,
// hatched territories, double-cased great-circle routes, taped cutout callout cards, dynamic km scale bars,
// compass roses, highlighter sweeps, and chapter timelines.
;(function () {
  'use strict'

  const PAPER_CACHE = new Map()

  const THEMES = {
    editorial: {
      ocean: '#d4dfde',
      deepOcean: '#bccdcd',
      space: '#ece5d6',
      land: '#f4eee1',
      border: 'rgba(34, 42, 54, 0.30)',
      coast: 'rgba(34, 42, 54, 0.56)',
      landShadow: 'rgba(26, 40, 54, 0.16)',
      graticule: 'rgba(34, 42, 54, 0.11)',
      equator: 'rgba(34, 42, 54, 0.25)',
      ink: '#181c24',
      inkSoft: 'rgba(24, 28, 36, 0.72)',
      cardBg: '#fffdf8',
      accent: '#d93829',
      accentDark: '#8f1d14',
      secondary: '#2b5b84',
      gold: '#f4c430',
      casing: 'rgba(255, 253, 248, 0.94)',
      vignette: '34,28,20',
      grain: 0.032,
      dark: false,
    },
    archival: {
      ocean: '#dfd5c0',
      deepOcean: '#c8b89a',
      space: '#e8dec9',
      land: '#f6efe0',
      border: 'rgba(54, 40, 26, 0.34)',
      coast: 'rgba(54, 40, 26, 0.62)',
      landShadow: 'rgba(54, 40, 26, 0.18)',
      graticule: 'rgba(54, 40, 26, 0.13)',
      equator: 'rgba(130, 50, 32, 0.30)',
      ink: '#241b12',
      inkSoft: 'rgba(36, 27, 18, 0.74)',
      cardBg: '#fbf6ea',
      accent: '#b83227',
      accentDark: '#751a14',
      secondary: '#4a5d6e',
      gold: '#dfa832',
      casing: 'rgba(251, 246, 234, 0.94)',
      vignette: '48,34,18',
      grain: 0.045,
      dark: false,
    },
    tactical: {
      ocean: '#0d1520',
      deepOcean: '#162538',
      space: '#080d14',
      land: '#1b2838',
      border: 'rgba(148, 178, 210, 0.24)',
      coast: 'rgba(148, 188, 224, 0.52)',
      landShadow: 'rgba(0, 0, 0, 0.42)',
      graticule: 'rgba(120, 165, 210, 0.12)',
      equator: 'rgba(56, 189, 248, 0.28)',
      ink: '#f1f5f9',
      inkSoft: 'rgba(226, 232, 240, 0.76)',
      cardBg: 'rgba(15, 23, 36, 0.94)',
      accent: '#ff4f42',
      accentDark: '#b91c1c',
      secondary: '#38bdf8',
      gold: '#fbbf24',
      casing: 'rgba(13, 21, 32, 0.9)',
      vignette: '0,0,0',
      grain: 0.028,
      dark: true,
    },
    satellite: {
      ocean: '#122230',
      deepOcean: '#1d3548',
      space: '#0b141c',
      land: 'rgba(244, 238, 225, 0.14)',
      border: 'rgba(255, 253, 248, 0.35)',
      coast: 'rgba(255, 253, 248, 0.65)',
      landShadow: 'rgba(0, 0, 0, 0.35)',
      graticule: 'rgba(255, 253, 248, 0.14)',
      equator: 'rgba(244, 196, 48, 0.32)',
      ink: '#fffdf8',
      inkSoft: 'rgba(255, 253, 248, 0.78)',
      cardBg: 'rgba(18, 24, 34, 0.92)',
      accent: '#ff5245',
      accentDark: '#991b1b',
      secondary: '#60a5fa',
      gold: '#f4c430',
      casing: 'rgba(14, 20, 28, 0.88)',
      vignette: '0,0,0',
      grain: 0.025,
      dark: true,
    },
  }

  function theme(name = 'editorial') {
    return THEMES[name] || THEMES.editorial
  }

  function buildPaperOverlay(W, Hh, dark) {
    const key = `${W}x${Hh}|${dark ? 1 : 0}`
    if (PAPER_CACHE.has(key)) return PAPER_CACHE.get(key)
    const cv = H.layer(W, Hh)
    const ctx = cv.getContext('2d')
    if (!ctx) return cv
    const r = H.rng(919)
    for (let i = 0; i < 950; i++) {
      ctx.fillStyle = dark
        ? `rgba(255,255,255,${r.range(0.015, 0.045)})`
        : r.chance(0.65)
          ? `rgba(74,62,46,${r.range(0.025, 0.065)})`
          : `rgba(255,255,255,${r.range(0.08, 0.18)})`
      ctx.fillRect(r() * W, r() * Hh, r.range(1, 2.6), r.range(1, 1.8))
    }
    PAPER_CACHE.set(key, cv)
    return cv
  }

  // Create projection and render full hybrid base map; returns the projection for overlays.
  function renderMap(ctx, W, Hh, cam = {}, opts = {}) {
    const th = theme(opts.theme)
    const mode = opts.mode || 'mercator'
    const proj = window.MAP.createProjection({
      mode,
      width: W,
      height: Hh,
      lat: cam.lat ?? 18,
      lng: cam.lng ?? 15,
      zoom: cam.zoom ?? 1,
      cx: opts.cx,
      cy: opts.cy,
      radius: opts.radius,
      baseWidth: opts.baseWidth,
    })

    if (mode === 'orthographic' && opts.spaceColor !== 'transparent') {
      ctx.save()
      ctx.fillStyle = opts.spaceColor ?? th.space
      ctx.fillRect(0, 0, W, Hh)
      ctx.restore()
    }

    const bdOpts = opts.backdropOpts || {}
    window.MAP.drawWorld(ctx, proj, {
      oceanColor: opts.oceanColor ?? th.ocean,
      oceanEdgeColor: opts.oceanEdgeColor ?? opts.deepColor ?? th.deepOcean,
      landColor: opts.landColor ?? th.land,
      borderColor: opts.borderColor ?? th.border,
      coastColor: opts.coastColor ?? th.coast,
      coastShadow: opts.coastShadow !== false && opts.landShadow !== false,
      coastShadowColor: opts.coastShadowColor ?? opts.landShadow ?? th.landShadow,
      hideAntarctica: opts.includeAntarctica != null ? !opts.includeAntarctica : opts.hideAntarctica !== false,
      backdropImage: opts.backdropImage,
      backdropBounds: opts.backdropBounds ?? bdOpts.bounds,
      backdropAlpha: opts.backdropAlpha ?? bdOpts.alpha ?? 0.55,
      backdropBlendMode: opts.backdropBlendMode ?? bdOpts.blendMode ?? (th.dark ? 'screen' : 'multiply'),
      backdropTint: opts.backdropTint ?? bdOpts.tint,
      relief: opts.backdropImage ? false : opts.relief !== false,
      reliefAlpha: opts.reliefAlpha ?? 0.38,
      reliefOpts: { base: th.ocean, shade: th.deepOcean, seed: opts.reliefSeed ?? 42 },
      graticule:
        opts.graticule === false
          ? false
          : {
              color: th.graticule,
              equatorColor: th.equator,
              labels: opts.graticuleLabels !== false,
              labelColor: th.inkSoft,
              ...(typeof opts.graticule === 'object' ? opts.graticule : {}),
            },
    })

    if (Array.isArray(opts.highlights) && opts.highlights.length > 0) {
      window.MAP.drawCountries(ctx, proj, opts.highlights, {
        fill: th.accent,
        stroke: th.accentDark,
        hatchColor: th.dark ? 'rgba(255,255,255,0.22)' : 'rgba(24,28,36,0.22)',
      })
    }

    if (opts.paperTexture !== false) {
      ctx.drawImage(buildPaperOverlay(W, Hh, th.dark), 0, 0)
    }

    return proj
  }

  function highlightCountry(ctx, proj, query, opts = {}) {
    const th = theme(opts.theme)
    return window.MAP.drawCountry(ctx, proj, query, {
      fill: th.accent,
      stroke: th.accentDark,
      hatch: opts.hatch !== false,
      hatchColor: th.dark ? 'rgba(255,255,255,0.22)' : 'rgba(24,28,36,0.22)',
      ...opts,
    })
  }

  function route(ctx, proj, waypoints, progress = 1, opts = {}) {
    const th = theme(opts.theme)
    return window.MAP.drawRoute(ctx, proj, waypoints, progress, {
      color: th.accent,
      casingColor: th.casing,
      shadow: !th.dark,
      glow: th.dark ? th.accent : false,
      ...opts,
    })
  }

  function pin(ctx, proj, lat, lng, opts = {}) {
    const th = theme(opts.theme)
    return window.MAP.drawPin(ctx, proj, lat, lng, {
      color: th.accent,
      ink: th.ink,
      labelBg: th.cardBg,
      labelBorder: th.ink,
      labelColor: th.ink,
      ...opts,
    })
  }

  function callout(ctx, proj, lat, lng, opts = {}) {
    const th = theme(opts.theme)
    return window.MAP.drawCallout(ctx, proj, lat, lng, {
      accent: th.accent,
      ink: th.ink,
      bg: th.cardBg,
      lineColor: th.ink,
      subtitleColor: th.inkSoft,
      tape: !th.dark,
      ...opts,
    })
  }

  // Animated translucent highlighter sweep behind editorial text
  function highlighter(ctx, x, y, w, h, prog = 1, color = THEMES.editorial.gold) {
    const p = H.ease.out(H.clamp(prog))
    if (p <= 0) return
    ctx.save()
    ctx.globalCompositeOperation = 'multiply'
    ctx.fillStyle = H.rgba(color, 0.72)
    ctx.beginPath()
    ctx.moveTo(x, y + 3)
    ctx.lineTo(x + w * p, y)
    ctx.lineTo(x + w * p - 5, y + h)
    ctx.lineTo(x - 3, y + h - 2)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  // Documentary editorial headline banner with optional kicker, subtitle, and highlighter sweep
  function headline(ctx, x, y, title, opts = {}) {
    const th = theme(opts.theme)
    const prog = H.clamp(opts.progress ?? 1)
    if (prog <= 0) return null
    const e = H.ease.out(prog)
    const align = opts.align || 'left'
    const kicker = opts.kicker || opts.eyebrow
    const titleFont = opts.titleFont || '400 44px "Archivo Black", sans-serif'
    const kickerFont = '600 15px "IBM Plex Mono", monospace'
    const subtitleFont = '600 19px "Inter", sans-serif'

    ctx.save()
    ctx.globalAlpha = e
    ctx.font = titleFont
    const titleW = ctx.measureText(title).width
    let maxW = titleW
    if (kicker) {
      ctx.font = kickerFont
      maxW = Math.max(maxW, ctx.measureText(kicker.toUpperCase()).width)
    }
    if (opts.subtitle) {
      ctx.font = subtitleFont
      maxW = Math.max(maxW, ctx.measureText(opts.subtitle).width)
    }

    const padX = 22
    const padY = 16
    const boxW = Math.max(opts.minWidth || 0, maxW + padX * 2)
    const boxH = padY * 2 + 46 + (kicker ? 22 : 0) + (opts.subtitle ? 28 : 0)
    const bx = align === 'center' ? x - boxW / 2 : align === 'right' ? x - boxW : x
    const by = y + (1 - e) * 14

    // Hard editorial shadow
    ctx.fillStyle = th.dark ? 'rgba(0,0,0,0.45)' : 'rgba(24, 28, 36, 0.20)'
    ctx.fillRect(bx + 8, by + 8, boxW, boxH)

    // Paper card
    ctx.fillStyle = opts.bg || th.cardBg
    ctx.fillRect(bx, by, boxW, boxH)
    ctx.strokeStyle = th.ink
    ctx.lineWidth = 2.6
    ctx.strokeRect(bx, by, boxW, boxH)

    // Top accent bar
    ctx.fillStyle = opts.accent || th.accent
    ctx.fillRect(bx, by, boxW, 6)

    let cy = by + padY + 6
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    if (kicker) {
      ctx.font = kickerFont
      ctx.fillStyle = opts.accent || th.accent
      ctx.fillText(kicker.toUpperCase(), bx + padX, cy)
      cy += 22
    }
    const hlP = opts.highlightProg ?? (opts.highlight ? e : 0)
    if (hlP > 0 && !th.dark) {
      highlighter(ctx, bx + padX - 4, cy + 10, titleW + 8, 30, hlP, opts.highlightColor || th.gold)
    }
    ctx.font = titleFont
    ctx.fillStyle = th.ink
    ctx.fillText(title, bx + padX, cy)
    cy += 46
    if (opts.subtitle) {
      ctx.font = subtitleFont
      ctx.fillStyle = th.inkSoft
      ctx.fillText(opts.subtitle, bx + padX, cy)
    }
    ctx.restore()
    return { x: bx, y: by, w: boxW, h: boxH }
  }

  // Editorial floating stat cutout card (big number + label + optional tape strip & highlighter)
  function statCard(ctx, x, y, w, h, value, label, opts = {}) {
    const th = theme(opts.theme)
    const prog = H.clamp(opts.progress ?? 1)
    if (prog <= 0) return
    const e = H.ease.out(prog)
    const angle = opts.angle ?? 0
    const kicker = opts.kicker || opts.eyebrow

    ctx.save()
    ctx.globalAlpha = e
    ctx.translate(x + w / 2, y + h / 2 + (1 - e) * 16)
    ctx.rotate(angle)

    ctx.fillStyle = th.dark ? 'rgba(0,0,0,0.45)' : 'rgba(24, 28, 36, 0.22)'
    ctx.fillRect(-w / 2 + 8, -h / 2 + 8, w, h)

    ctx.fillStyle = opts.bg || th.cardBg
    ctx.fillRect(-w / 2, -h / 2, w, h)
    ctx.strokeStyle = th.ink
    ctx.lineWidth = 2.5
    ctx.strokeRect(-w / 2, -h / 2, w, h)

    ctx.fillStyle = opts.accent || th.accent
    ctx.fillRect(-w / 2, -h / 2, 8, h)

    if (opts.tape && !th.dark) {
      ctx.save()
      ctx.translate(0, -h / 2)
      ctx.rotate(-0.07)
      ctx.fillStyle = 'rgba(240, 219, 165, 0.82)'
      ctx.fillRect(-48, -11, 96, 22)
      ctx.strokeStyle = 'rgba(170, 145, 90, 0.35)'
      ctx.lineWidth = 1
      ctx.strokeRect(-48, -11, 96, 22)
      ctx.restore()
    }

    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    if (kicker) {
      ctx.font = '600 14px "IBM Plex Mono", monospace'
      ctx.fillStyle = opts.accent || th.accent
      ctx.fillText(kicker.toUpperCase(), -w / 2 + 22, -h / 2 + 18)
    }
    const valY = kicker ? -h / 2 + 42 : -h / 2 + 22
    const valFont = opts.valueFont || '400 44px "Archivo Black", sans-serif'
    ctx.font = valFont
    const valW = Math.min(w - 44, ctx.measureText(value).width)
    const hlP = opts.highlightProg ?? (opts.highlight ? e : 0)
    if (hlP > 0 && !th.dark) {
      highlighter(ctx, -w / 2 + 18, valY + 14, valW + 8, 30, hlP, opts.highlightColor || th.gold)
    }
    ctx.fillStyle = th.ink
    ctx.fillText(value, -w / 2 + 22, valY)

    ctx.font = opts.labelFont || '600 18px "Inter", sans-serif'
    ctx.fillStyle = th.inkSoft
    ctx.fillText(label, -w / 2 + 22, valY + 56)

    ctx.restore()
  }

  // Cartographic HUD: dynamic scale bar + compass rose + optional coordinate readout
  function hud(ctx, proj, opts = {}) {
    const th = theme(opts.theme)
    const pad = opts.margin ?? 70
    if (opts.scaleBar !== false) {
      window.MAP.drawScaleBar(ctx, proj, pad, opts.scaleY ?? proj.height - 114, {
        ink: th.ink,
        bg: th.cardBg,
      })
    }
    if (opts.compass !== false) {
      window.MAP.drawCompass(ctx, opts.compassX ?? proj.width - pad - 18, opts.compassY ?? pad + 24, 24, {
        ink: th.ink,
        accent: th.accent,
        bg: th.cardBg,
      })
    }
  }

  function timeline(ctx, W, Hh, progress, stops, opts = {}) {
    const th = theme(opts.theme)
    window.MAP.drawTimeline(ctx, W, Hh, progress, stops, {
      ink: th.ink,
      accent: th.accent,
      bg: th.cardBg,
      ...opts,
    })
  }

  function finish(ctx, W, Hh, t = 0, opts = {}) {
    const th = theme(opts.theme)
    const grainAmt = opts.grainAmount ?? opts.grain ?? th.grain
    if (grainAmt > 0) H.grain(ctx, W, Hh, grainAmt, 919 + (Math.floor(t * 8) % 4))
    H.vignette(ctx, W, Hh, opts.vignette ?? 0.18, th.vignette)
    if (opts.letterbox) {
      const bh = typeof opts.letterbox === 'number' ? opts.letterbox : Math.round(Hh * 0.055)
      ctx.save()
      ctx.fillStyle = '#0c0e12'
      ctx.fillRect(0, 0, W, bh)
      ctx.fillRect(0, Hh - bh, W, bh)
      ctx.restore()
    }
  }

  window.DOC_MAP = {
    THEMES,
    PALETTE: THEMES.editorial,
    theme,
    renderMap,
    highlightCountry,
    route,
    pin,
    callout,
    highlighter,
    headline,
    headlineBanner: headline,
    statCard,
    hud,
    timeline,
    finish,
  }
})()
