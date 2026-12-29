// "The 193-Kilometer Chokepoint" — Editorial Documentary Map Demo Video.
// Showcases window.MAP + window.DOC_MAP: offline Natural Earth 110m vector cartography,
// log-zoom camera keyframes, multi-leg great-circle routes, hatched country highlights,
// pulsing pins, anchored callout cards, dynamic km scale bar, timeline, and 3D globe outro.
;(function () {
  'use strict'

  const { beats, B, duration } = window.TIMING['suez-story']

  // Verified geographic coordinates [lat, lng]
  const PT = {
    rotterdam: [51.92, 4.48],
    lisbon: [38.72, -9.14],
    dakar: [14.69, -17.44],
    capeTown: [-34.36, 18.47],
    madagascar: [-24.5, 48.0],
    gibraltar: [36.0, -5.6],
    malta: [35.9, 14.5],
    portSaid: [31.26, 32.3],
    suezCenter: [30.58, 32.27],
    suezSouth: [29.96, 32.55],
    babElMandeb: [12.58, 43.33],
    mumbai: [19.08, 72.88],
    colombo: [6.93, 79.85],
    singapore: [1.35, 103.82],
    shanghai: [31.23, 121.47],
  }

  const CAPE_ROUTE = [
    PT.rotterdam,
    PT.lisbon,
    PT.dakar,
    [-5.0, -6.0],
    PT.capeTown,
    PT.madagascar,
    [1.0, 74.0],
    PT.singapore,
  ]

  const SUEZ_ROUTE = [
    PT.rotterdam,
    [43.5, -9.5],
    PT.gibraltar,
    PT.malta,
    PT.portSaid,
    PT.suezSouth,
    PT.babElMandeb,
    PT.colombo,
    PT.singapore,
  ]

  const RIPPLE_ARCS = [
    { name: 'ROTTERDAM', to: PT.rotterdam, pts: [PT.suezCenter, PT.malta, PT.gibraltar, PT.rotterdam], lift: 18 },
    { name: 'MUMBAI', to: PT.mumbai, pts: [PT.suezCenter, PT.babElMandeb, PT.mumbai], lift: 14 },
    { name: 'SINGAPORE', to: PT.singapore, pts: [PT.suezCenter, PT.babElMandeb, PT.colombo, PT.singapore], lift: 16 },
    { name: 'SHANGHAI', to: PT.shanghai, pts: [PT.suezCenter, PT.babElMandeb, PT.colombo, PT.singapore, PT.shanghai], lift: 22 },
  ]

  const CHAPTERS = beats.map((b) => ({ at: b.start / duration, label: b.label }))

  // Smooth log-zoom camera choreography across the 6 beats
  const CAM_KEYS = [
    { t: B.cover.start, lat: 20, lng: 28, zoom: 1.06 },
    { t: B.cover.end - 0.2, lat: 18, lng: 30, zoom: 1.12, ease: 'inOut' },
    { t: B.detour.start + 0.9, lat: 5, lng: 34, zoom: 1.48, ease: 'inOut' },
    { t: B.detour.end - 0.2, lat: 4, lng: 36, zoom: 1.54, ease: 'inOut' },
    { t: B.shortcut.start + 1.0, lat: 25, lng: 42, zoom: 2.35, ease: 'inOut' },
    { t: B.shortcut.end - 0.2, lat: 26, lng: 40, zoom: 2.55, ease: 'inOut' },
    { t: B.chokepoint.start + 1.1, lat: 30.3, lng: 32.8, zoom: 7.4, ease: 'inOut' },
    { t: B.chokepoint.end - 0.2, lat: 30.4, lng: 32.6, zoom: 8.1, ease: 'inOut' },
    { t: B.ripple.start + 1.0, lat: 23, lng: 56, zoom: 1.62, ease: 'inOut' },
    { t: B.ripple.end, lat: 22, lng: 52, zoom: 1.52, ease: 'inOut' },
  ]

  function beatProg(t, beat, lead = 0, span = null) {
    const s = beat.start + lead
    const d = span ?? Math.max(0.2, beat.len - lead)
    return H.clamp((t - s) / d, 0, 1)
  }

  function beatVis(t, beat, fadeIn = 0.35, fadeOut = 0.35) {
    const fi = H.clamp((t - beat.start) / fadeIn, 0, 1)
    const fo = H.clamp((beat.end - t) / fadeOut, 0, 1)
    return Math.min(fi, fo)
  }

  function draw(ctx, W, Hh, t) {
    const isPortrait = Hh > W * 1.1
    const isSquare = !isPortrait && W <= Hh * 1.1
    const th = window.DOC_MAP.theme('editorial')
    const safeX = isPortrait || isSquare ? 64 : 72
    const topY = isPortrait ? 136 : isSquare ? 72 : 52

    // Optional hybrid satellite/terrain backdrop hook:
    // If you add `images: ['maps/world-terrain.png']` to this video, it auto-composites here.
    const optionalBackdrop = window.LOADED_IMAGES && window.LOADED_IMAGES['maps/world-terrain.png']

    // ---- BEAT 6: 3D Orthographic Globe Outro (cross-dissolve from Mercator) ----
    const outroBlend = H.ease.inOut(H.clamp((t - B.outro.start) / 0.75, 0, 1))

    if (outroBlend < 0.999) {
      const cam = window.MAP.cameraAt(CAM_KEYS, Math.min(t, B.ripple.end))
      // Slightly wider baseWidth on portrait/square so continents fill the frame gracefully
      const zoomAdjust = isPortrait ? 1.55 : isSquare ? 1.2 : 1.0

      // Compute active country highlights smoothly per beat
      const highlights = []
      const detourFade = beatVis(t, B.detour, 0.5, 0.5)
      if (detourFade > 0.01) {
        highlights.push({ query: 'Netherlands', fill: th.secondary, stroke: '#193b54', alpha: 0.65 * detourFade, hatch: false })
        highlights.push({ query: 'South Africa', fill: th.secondary, stroke: '#193b54', alpha: 0.72 * detourFade, hatch: true })
      }

      const egyptIn = H.clamp((t - (B.shortcut.start + 0.3)) / 0.6, 0, 1)
      const egyptOut = H.clamp((B.ripple.end - t) / 0.5, 0, 1)
      const egyptAlpha = Math.min(egyptIn, egyptOut)
      if (egyptAlpha > 0.01) {
        highlights.push({
          query: 'Egypt',
          fill: th.accent,
          stroke: th.accentDark,
          alpha: 0.8 * egyptAlpha,
          hatch: true,
        })
      }

      const rippleFade = beatVis(t, B.ripple, 0.45, 0.45)
      if (rippleFade > 0.01) {
        for (const name of ['Netherlands', 'India', 'China']) {
          highlights.push({ query: name, fill: th.gold, stroke: '#9c6b12', alpha: 0.52 * rippleFade, hatch: false })
        }
      }

      const proj = window.DOC_MAP.renderMap(
        ctx,
        W,
        Hh,
        { lat: cam.lat, lng: cam.lng, zoom: cam.zoom * zoomAdjust },
        {
          theme: 'editorial',
          mode: 'mercator',
          highlights,
          graticuleLabels: false,
          backdropImage: optionalBackdrop || null,
          backdropOpts: { alpha: 0.4, blendMode: 'multiply' },
        }
      )

      // ---- BEAT 1: Cover / Clean Frame 0 ----
      const coverVis = t < B.cover.end ? H.clamp((B.cover.end - t) / 0.45, 0, 1) : 0
      if (coverVis > 0.01) {
        ctx.save()
        ctx.globalAlpha = coverVis
        // Subtle preview arc already visible at t=0 so Frame 0 is immediately readable
        window.DOC_MAP.route(ctx, proj, SUEZ_ROUTE, 1, {
          color: H.rgba(th.accent, 0.72),
          width: 3.2,
          dash: [9, 7],
          marker: false,
          shadow: false,
        })
        window.DOC_MAP.pin(ctx, proj, PT.suezCenter[0], PT.suezCenter[1], {
          pulse: true,
          t,
          radius: 7,
          label: 'SUEZ CANAL',
          labelAlign: 'right',
          labelOffsetY: -18,
        })
        window.DOC_MAP.headline(ctx, W * 0.5, isPortrait ? 210 : isSquare ? 120 : 88, 'THE 193 KM CHOKEPOINT', {
          align: 'center',
          kicker: 'EDITORIAL MAP STORY · 1869–TODAY',
          subtitle: 'How one desert canal rewired global trade',
          titleFont: isPortrait
            ? '400 48px "Archivo Black", sans-serif'
            : isSquare
              ? '400 44px "Archivo Black", sans-serif'
              : '400 50px "Archivo Black", sans-serif',
          highlightProg: H.clamp(t / 1.1, 0.35, 1),
          progress: 1,
        })
        ctx.restore()
      }

      // ---- BEAT 2: Long Cape of Good Hope Detour ----
      const capeRouteP = H.ease.inOut(beatProg(t, B.detour, 0.45, 3.3))
      const capeKeep = t >= B.detour.start && t < B.chokepoint.start + 0.3
      if (capeKeep && capeRouteP > 0.01) {
        const dimForShortcut = t >= B.shortcut.start ? H.lerp(1, 0.32, H.clamp((t - B.shortcut.start) / 0.6, 0, 1)) : 1
        const fadeOutChoke = t > B.shortcut.end ? H.clamp((B.chokepoint.start + 0.3 - t) / 0.3, 0, 1) : 1
        ctx.save()
        ctx.globalAlpha = dimForShortcut * fadeOutChoke
        window.DOC_MAP.route(ctx, proj, CAPE_ROUTE, capeRouteP, {
          color: th.secondary,
          width: 4.5,
          dash: [12, 8],
          marker: t < B.shortcut.start ? 'ship' : false,
          markerSize: 16,
        })
        ctx.restore()
      }

      if (detourFade > 0.01) {
        ctx.save()
        ctx.globalAlpha = detourFade
        window.DOC_MAP.pin(ctx, proj, PT.rotterdam[0], PT.rotterdam[1], {
          color: th.secondary,
          variant: 'city',
          label: 'ROTTERDAM',
          labelAlign: 'left',
          progress: beatProg(t, B.detour, 0.25, 0.45),
        })
        window.DOC_MAP.pin(ctx, proj, PT.singapore[0], PT.singapore[1], {
          color: th.secondary,
          variant: 'city',
          label: 'SINGAPORE',
          labelAlign: 'right',
          progress: beatProg(t, B.detour, 2.8, 0.5),
        })
        window.DOC_MAP.callout(ctx, proj, PT.capeTown[0], PT.capeTown[1], {
          kicker: 'BEFORE 1869 · CAPE ROUTE',
          title: '21,700 KM',
          subtitle: 'Full detour around Africa',
          accent: th.secondary,
          width: 318,
          height: 112,
          offsetX: isPortrait ? 0 : isSquare ? 130 : 165,
          offsetY: isPortrait ? 150 : isSquare ? -80 : -92,
          tape: true,
          progress: beatProg(t, B.detour, 1.85, 0.8),
        })
        window.DOC_MAP.headline(ctx, safeX, topY, 'THE LONG DETOUR', {
          kicker: 'CHAPTER 01 · PRE-1869',
          titleFont: '400 38px "Archivo Black", sans-serif',
          progress: beatProg(t, B.detour, 0.1, 0.5),
        })
        ctx.restore()
      }

      // ---- BEAT 3: The Suez Shortcut ----
      const shortcutVis = beatVis(t, B.shortcut, 0.4, 0.4)
      const suezDrawP = H.ease.inOut(beatProg(t, B.shortcut, 0.5, 3.0))
      if (t >= B.shortcut.start && t < B.ripple.start + 0.2 && suezDrawP > 0.01) {
        const keepAlpha = t > B.chokepoint.end ? H.clamp((B.ripple.start + 0.2 - t) / 0.25, 0, 1) : 1
        ctx.save()
        ctx.globalAlpha = keepAlpha
        window.DOC_MAP.route(ctx, proj, SUEZ_ROUTE, t >= B.chokepoint.start ? 1 : suezDrawP, {
          color: th.accent,
          width: t >= B.chokepoint.start ? 5.5 : 4.8,
          marker: t < B.chokepoint.start ? 'ship' : false,
          markerSize: 17,
        })
        ctx.restore()
      }

      if (shortcutVis > 0.01) {
        ctx.save()
        ctx.globalAlpha = shortcutVis
        window.DOC_MAP.pin(ctx, proj, PT.suezCenter[0], PT.suezCenter[1], {
          pulse: true,
          t,
          radius: 7,
          label: 'EGYPT · SUEZ',
          labelAlign: 'left',
          labelOffsetY: -22,
          progress: beatProg(t, B.shortcut, 0.6, 0.5),
        })
        window.DOC_MAP.headline(ctx, safeX, topY, 'THE 1869 SHORTCUT', {
          kicker: 'CHAPTER 02 · SUEZ CANAL',
          titleFont: '400 38px "Archivo Black", sans-serif',
          progress: beatProg(t, B.shortcut, 0.1, 0.5),
        })
        window.DOC_MAP.statCard(
          ctx,
          isPortrait ? safeX : W - (isSquare ? 376 : 384),
          isPortrait ? Hh - 365 : isSquare ? 176 : 158,
          312,
          156,
          '−6,400 KM',
          'Saves 7–10 days per voyage',
          {
            kicker: '15,300 KM VIA SUEZ',
            tape: true,
            angle: -0.02,
            highlightProg: beatProg(t, B.shortcut, 2.3, 0.65),
            progress: beatProg(t, B.shortcut, 1.9, 0.6),
          }
        )
        ctx.restore()
      }

      // ---- BEAT 4: Deep Zoom into the 193 KM Chokepoint ----
      const chokeVis = beatVis(t, B.chokepoint, 0.4, 0.4)
      if (chokeVis > 0.01) {
        ctx.save()
        ctx.globalAlpha = chokeVis
        // Highlighted canal segment Port Said -> Suez
        window.DOC_MAP.route(ctx, proj, [PT.portSaid, PT.suezCenter, PT.suezSouth], beatProg(t, B.chokepoint, 0.5, 1.1), {
          color: th.accent,
          width: 7,
          glow: H.rgba(th.accent, 0.6),
          marker: false,
        })
        window.DOC_MAP.pin(ctx, proj, PT.suezCenter[0], PT.suezCenter[1], {
          variant: 'target',
          pulse: true,
          t,
          radius: 9,
          pulseRadius: 52,
        })
        window.DOC_MAP.pin(ctx, proj, PT.portSaid[0], PT.portSaid[1], {
          variant: 'city',
          label: 'PORT SAID (MEDITERRANEAN)',
          labelAlign: 'left',
          labelOffsetY: -18,
          progress: beatProg(t, B.chokepoint, 0.8, 0.45),
        })
        window.DOC_MAP.pin(ctx, proj, PT.suezSouth[0], PT.suezSouth[1], {
          variant: 'city',
          label: 'SUEZ (RED SEA)',
          labelAlign: 'left',
          labelOffsetY: 22,
          progress: beatProg(t, B.chokepoint, 1.1, 0.45),
        })
        window.DOC_MAP.callout(ctx, proj, PT.suezCenter[0], PT.suezCenter[1], {
          kicker: 'OPENED NOVEMBER 1869',
          title: '193 KM LONG',
          subtitle: 'Sea-level artery across Sinai',
          width: 320,
          height: 118,
          offsetX: isPortrait ? 0 : isSquare ? 190 : 280,
          offsetY: isPortrait ? 230 : isSquare ? 150 : -20,
          tape: true,
          progress: beatProg(t, B.chokepoint, 1.25, 0.7),
        })
        window.DOC_MAP.headline(ctx, safeX, topY, 'THE CHOKEPOINT', {
          kicker: 'CHAPTER 03 · 30.5°N 32.3°E',
          titleFont: '400 38px "Archivo Black", sans-serif',
          progress: beatProg(t, B.chokepoint, 0.1, 0.5),
        })
        ctx.restore()
      }

      // ---- BEAT 5: Global Ripple Effect ----
      if (rippleFade > 0.01) {
        ctx.save()
        ctx.globalAlpha = rippleFade
        for (let i = 0; i < RIPPLE_ARCS.length; i++) {
          const arc = RIPPLE_ARCS[i]
          const p = H.ease.out(beatProg(t, B.ripple, 0.35 + i * 0.25, 1.5))
          window.DOC_MAP.route(ctx, proj, arc.pts, p, {
            color: i % 2 === 0 ? th.accent : th.secondary,
            width: 3.8,
            arcLift: arc.lift,
            marker: 'arrow',
            markerSize: 12,
          })
          if (p > 0.85) {
            window.DOC_MAP.pin(ctx, proj, arc.to[0], arc.to[1], {
              variant: 'city',
              color: i % 2 === 0 ? th.accent : th.secondary,
              label: arc.name,
              labelAlign: arc.name === 'ROTTERDAM' ? 'right' : 'right',
              labelOffsetY: arc.name === 'ROTTERDAM' ? 20 : -12,
              progress: H.clamp((p - 0.85) / 0.15, 0, 1),
            })
          }
        }
        window.DOC_MAP.pin(ctx, proj, PT.suezCenter[0], PT.suezCenter[1], {
          pulse: true,
          t,
          radius: 8,
        })
        window.DOC_MAP.headline(ctx, safeX, topY, 'THE GLOBAL ARTERY', {
          kicker: 'CHAPTER 04 · WORLD TRADE',
          titleFont: '400 38px "Archivo Black", sans-serif',
          progress: beatProg(t, B.ripple, 0.1, 0.45),
        })
        window.DOC_MAP.statCard(
          ctx,
          safeX,
          isPortrait ? Hh - 365 : isSquare ? Hh - 310 : Hh - 270,
          336,
          158,
          '~12%',
          'Of global maritime trade',
          {
            kicker: '~30% OF CONTAINER VOLUME',
            tape: true,
            angle: 0.015,
            highlightProg: beatProg(t, B.ripple, 1.45, 0.65),
            progress: beatProg(t, B.ripple, 1.0, 0.6),
          }
        )
        ctx.restore()
      }

      // Dynamic kilometer scale bar + compass rose (keeps inside safe margins)
      if (t >= B.detour.start && t < B.outro.start) {
        const hudAlpha = Math.min(
          H.clamp((t - B.detour.start) / 0.4, 0, 1),
          H.clamp((B.outro.start - t) / 0.35, 0, 1)
        )
        ctx.save()
        ctx.globalAlpha = hudAlpha
        window.MAP.drawScaleBar(
          ctx,
          proj,
          W - (isPortrait ? 230 : 246),
          isPortrait ? Hh - 196 : isSquare ? Hh - 148 : Hh - 114
        )
        window.MAP.drawCompass(ctx, W - (isPortrait ? 96 : 104), isPortrait ? 180 : isSquare ? 104 : 94, 24)
        ctx.restore()
      }
    }

    // ---- BEAT 6: 3D Orthographic Globe Outro Overlay ----
    if (outroBlend > 0.001) {
      ctx.save()
      ctx.globalAlpha = outroBlend
      const spinLng = 32 + (t - B.outro.start) * 6.5
      const globeProj = window.DOC_MAP.renderMap(
        ctx,
        W,
        Hh,
        { lat: 22, lng: spinLng, zoom: 1.0 },
        {
          theme: 'editorial',
          mode: 'orthographic',
          cx: isPortrait || isSquare ? W * 0.5 : W * 0.72,
          cy: isPortrait ? Hh * 0.46 : isSquare ? Hh * 0.42 : Hh * 0.46,
          radius: isPortrait ? W * 0.36 : isSquare ? W * 0.27 : Hh * 0.35,
          highlights: [{ query: 'Egypt', fill: th.accent, stroke: th.accentDark, alpha: 0.9, hatch: false }],
        }
      )
      window.DOC_MAP.route(ctx, globeProj, SUEZ_ROUTE, 1, {
        color: th.accent,
        width: 4,
        marker: 'dot',
        markerSize: 10,
      })
      window.DOC_MAP.pin(ctx, globeProj, PT.suezCenter[0], PT.suezCenter[1], {
        pulse: true,
        t,
        radius: 7,
      })
      window.DOC_MAP.headline(
        ctx,
        isPortrait || isSquare ? W * 0.5 : safeX,
        isPortrait ? Hh - 420 : isSquare ? Hh - 275 : Hh * 0.33,
        'ONE LINE. ONE WORLD.',
        {
          align: isPortrait || isSquare ? 'center' : 'left',
          kicker: 'CODE-MOTION · EDITORIAL MAP ENGINE',
          subtitle: '193 km linking continents since 1869',
          titleFont: isPortrait
            ? '400 44px "Archivo Black", sans-serif'
            : isSquare
              ? '400 40px "Archivo Black", sans-serif'
              : '400 38px "Archivo Black", sans-serif',
          highlightProg: beatProg(t, B.outro, 0.75, 0.8),
          progress: beatProg(t, B.outro, 0.25, 0.65),
        }
      )
      ctx.restore()
    }

    // Persistent bottom story timeline bar (visible after cover settles)
    if (t > 1.2) {
      const tlAlpha = H.clamp((t - 1.2) / 0.5, 0, 1)
      ctx.save()
      ctx.globalAlpha = tlAlpha
      window.DOC_MAP.timeline(ctx, W, Hh, t / duration, CHAPTERS, {
        padX: safeX,
        y: isPortrait ? Hh - 140 : isSquare ? Hh - 96 : Hh - 74,
      })
      ctx.restore()
    }

    // Archival paper grain + subtle editorial edge vignette
    window.DOC_MAP.finish(ctx, W, Hh, t, { theme: 'editorial', grainAmount: 0.028 })
  }

  window.VIDEOS = window.VIDEOS || {}
  const _origSuezDraw = draw
  function suezDrawSafe(ctx, W, Hh, t, variant) {
    if (window.LAYOUT) window.LAYOUT.viewport(W, Hh)
    return _origSuezDraw(ctx, W, Hh, t, variant)
  }
  window.VIDEOS['suez-story'] = {
    draw: suezDrawSafe,
    duration,
    fps: 60,
    lang: 'en',
    voice: 'suez-story-voice.mp3',
    captionTheme: 'default', // explicit: keeps the look these captions have always rendered with
    series: { name: 'Editorial Map', episode: 1, showBadge: false },
    progressBar: { enabled: true, position: 'top', color: '#c87d2f' },
  }

  // __SAFE_FRAME_WRAPPED__
  if (typeof window !== 'undefined' && window.VIDEOS) {
    for (const _sid of ["suez-story"]) {
      const _ent = window.VIDEOS[_sid]
      if (!_ent || typeof _ent.draw !== 'function') continue
      const _prevDraw = _ent.draw
      window.VIDEOS[_sid] = {
        ..._ent,
        captions: false,
        draw(ctx, W, Hh, t, variant) {
          const vp = window.LAYOUT ? window.LAYOUT.viewport(W, Hh) : null
          if (!vp) return _prevDraw(ctx, W, Hh, t, variant)
          ctx.fillStyle = "#efe7d6"
          ctx.fillRect(0, 0, W, Hh)
          ctx.save()
          const pad = 4
          const s = Math.min((vp.safe.w - pad * 2) / W, (vp.safe.h - pad * 2) / Hh)
          const ox = vp.safe.left + (vp.safe.w - W * s) / 2
          const oy = vp.safe.top + (vp.safe.h - Hh * s) / 2
          ctx.translate(ox, oy)
          ctx.scale(s, s)
          _prevDraw(ctx, W, Hh, t, variant)
          ctx.restore()
        },
      }
    }
  }
})()
