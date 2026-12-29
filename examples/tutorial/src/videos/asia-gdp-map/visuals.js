// "Asia's $28.8T Engine" — mapcast + code-motion Hybrid Documentary Explainer.
// Combines 4 pre-rendered mapcast MP4 clips (3D satellite globe dive, flag flight tour,
// archival paper map with city marker, and choropleth GDP data map) layered beneath a
// transparent Canvas 2D documentary HUD (window.DOC_MAP) + voiceover + Web Audio SFX.
//
// Facts (IMF World Economic Outlook, 2024 nominal GDP):
//   China $18.93T · Japan $4.21T · India $3.76T · South Korea $1.88T => $28.78T (~$28.8T)
;(function () {
  'use strict'

  const { beats, B, duration } = window.TIMING['asia-gdp-map']
  const CHAPTERS = beats.map((b) => ({ at: b.start / duration, label: b.label }))

  function beatVis(t, beat, fadeIn = 0.35, fadeOut = 0.3) {
    const fi = beat.start === 0 && t < 0.05 ? 1 : H.clamp((t - beat.start) / fadeIn, 0, 1)
    const fo = H.clamp((beat.end - t) / fadeOut, 0, 1)
    return Math.min(fi, fo)
  }

  function drawBeatBadge(ctx, x, y, kicker, title, subtitle, progress, dark = true) {
    window.DOC_MAP.headline(ctx, x, y, title, {
      kicker,
      subtitle,
      theme: dark ? 'tactical' : 'editorial',
      progress,
      titleFont: '400 32px "Archivo Black", sans-serif',
      accent: dark ? '#f59e0b' : '#c85a17',
      highlight: !dark,
      highlightProg: !dark ? progress : 0,
    })
  }

  function draw(ctx, W, Hh, t) {
    // Transparent canvas: VideoCanvas renders the active mapcast OffthreadVideo clip behind us.
    // All HUD elements stay >= 64px inside frame edges and clear of top-right CTA / bottom pills.
    const safeX = 72
    const topY = 64

    // Beat 1 (0–7s): 3D Satellite Globe Dive into China ($18.9T)
    if (t >= B.globe.start && t < B.globe.end) {
      const vis = beatVis(t, B.globe, 0.35, 0.35)
      drawBeatBadge(
        ctx,
        safeX,
        topY,
        'IMF WEO · 2024 NOMINAL GDP',
        "ASIA'S $28.8T ENGINE",
        'China $18.9T · Japan $4.2T · India $3.8T · South Korea $1.9T',
        vis,
        true
      )
    }

    // Beat 2 (7–14s): Satellite Flag Flight — Japan -> South Korea -> India
    if (t >= B.tour.start && t < B.tour.end) {
      const vis = beatVis(t, B.tour, 0.35, 0.35)
      drawBeatBadge(
        ctx,
        safeX,
        topY,
        'FLAG FLIGHT · CAPITALS MARKED',
        'THREE MORE GIANTS',
        'Tokyo · Seoul · New Delhi',
        vis,
        true
      )

      const stripP = H.ease.out(H.clamp((t - (B.tour.start + 0.5)) / 0.45, 0, 1)) * vis
      if (stripP > 0.01) {
        const items = [
          { code: 'JP', val: '$4.2T', active: t < B.tour.start + 2.5 },
          { code: 'KR', val: '$1.9T', active: t >= B.tour.start + 2.5 && t < B.tour.start + 4.7 },
          { code: 'IN', val: '$3.8T', active: t >= B.tour.start + 4.7 },
        ]
        const cardW = 114
        const cardH = 62
        const gap = 12
        const totalW = items.length * cardW + (items.length - 1) * gap
        const startX = W - safeX - totalW
        const y = topY

        ctx.save()
        ctx.globalAlpha = stripP
        items.forEach((item, idx) => {
          const cx = startX + idx * (cardW + gap)
          ctx.fillStyle = item.active ? 'rgba(217, 56, 41, 0.92)' : 'rgba(13, 18, 28, 0.84)'
          ctx.fillRect(cx, y, cardW, cardH)
          ctx.strokeStyle = item.active ? '#fde68a' : 'rgba(255, 255, 255, 0.25)'
          ctx.lineWidth = item.active ? 2.4 : 1.5
          ctx.strokeRect(cx, y, cardW, cardH)

          ctx.fillStyle = item.active ? '#fef3c7' : '#94a3b8'
          ctx.font = '600 13px "IBM Plex Mono", monospace'
          ctx.textAlign = 'left'
          ctx.textBaseline = 'top'
          ctx.fillText(item.code, cx + 12, y + 10)

          ctx.fillStyle = '#ffffff'
          ctx.font = '400 22px "Archivo Black", sans-serif'
          ctx.fillText(item.val, cx + 12, y + 29)
        })
        ctx.restore()
      }
    }

    // Beat 3 (14–19s): Archival Paper Map Zoom-In on India & Mumbai
    if (t >= B.paper.start && t < B.paper.end) {
      const vis = beatVis(t, B.paper, 0.35, 0.3)
      window.DOC_MAP.statCard(
        ctx,
        safeX,
        topY,
        380,
        142,
        '$3.8 TRILLION',
        'India 2024 nominal GDP · Mumbai hub',
        {
          kicker: 'PARCHMENT ZOOM · SOUTH ASIA',
          theme: 'editorial',
          accent: '#c85a17',
          tape: true,
          highlight: true,
          highlightProg: H.clamp((t - (B.paper.start + 0.35)) / 0.5, 0, 1),
          progress: vis,
          valueFont: '400 38px "Archivo Black", sans-serif',
          labelFont: '600 16px "Inter", sans-serif',
        }
      )
    }

    // Beat 4 (19–24s): Satellite Choropleth Data Map ($28.8T Combined)
    if (t >= B.data.start && t <= B.data.end) {
      const vis = beatVis(t, B.data, 0.35, 0.01)
      window.DOC_MAP.statCard(
        ctx,
        safeX,
        topY,
        366,
        140,
        '$28.8T',
        'Combined 2024 GDP · rivals US ($29.4T)',
        {
          kicker: 'CHOROPLETH DATA · IMF 2024',
          theme: 'tactical',
          accent: '#f59e0b',
          progress: vis,
          valueFont: '400 42px "Archivo Black", sans-serif',
          labelFont: '600 15px "Inter", sans-serif',
        }
      )
    }

    // Documentary chapter timeline (high-contrast on both dark satellite and light paper beats;
    // fades out cleanly for Beat 4 so mapcast's bottom-left choropleth legend stays unobstructed).
    const tlVis = H.clamp((B.data.start - t) / 0.35, 0, 1)
    if (tlVis > 0.01) {
      const vp = window.LAYOUT ? window.LAYOUT.viewport(W, Hh) : { safe: { left: W * 0.06, right: W * 0.94, bottom: Hh * 0.9, w: W * 0.88 } }
      const isPaper = t >= B.paper.start && t < B.paper.end
      const padX = Math.max(Math.ceil(vp.safe.left) + 20, 90)
      const y = Math.min(Hh - 86, Math.floor(vp.safe.bottom - 30))
      const barW = Math.max(200, Math.floor(vp.safe.right - padX - 20))
      const prog = H.clamp(t / duration, 0, 1)
      const accent = isPaper ? '#c85a17' : '#f59e0b'

      ctx.save()
      ctx.globalAlpha = tlVis
      ctx.fillStyle = isPaper ? 'rgba(248, 244, 234, 0.92)' : 'rgba(11, 16, 26, 0.84)'
      ctx.fillRect(padX - 18, y - 22, barW + 36, 44)
      ctx.strokeStyle = isPaper ? 'rgba(26, 32, 44, 0.28)' : 'rgba(255, 255, 255, 0.18)'
      ctx.lineWidth = 1.5
      ctx.strokeRect(padX - 18, y - 22, barW + 36, 44)

      // Track
      ctx.strokeStyle = isPaper ? 'rgba(26, 32, 44, 0.24)' : 'rgba(255, 255, 255, 0.22)'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(padX, y + 6)
      ctx.lineTo(padX + barW, y + 6)
      ctx.stroke()

      // Active progress fill
      ctx.strokeStyle = accent
      ctx.lineWidth = 3.5
      ctx.beginPath()
      ctx.moveTo(padX, y + 6)
      ctx.lineTo(padX + barW * prog, y + 6)
      ctx.stroke()

      ctx.font = '600 13px "IBM Plex Mono", monospace'
      ctx.textBaseline = 'bottom'
      for (let i = 0; i < CHAPTERS.length; i++) {
        const s = CHAPTERS[i]
        const sx = padX + barW * s.at
        const active = prog >= s.at - 0.001
        ctx.fillStyle = active ? accent : isPaper ? '#f8f4ea' : '#1e293b'
        ctx.beginPath()
        ctx.arc(sx, y + 6, 5.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = isPaper ? '#1a202c' : '#e2e8f0'
        ctx.lineWidth = 1.8
        ctx.stroke()

        ctx.fillStyle = active
          ? isPaper
            ? '#1a202c'
            : '#ffffff'
          : isPaper
            ? 'rgba(26, 32, 44, 0.58)'
            : 'rgba(203, 213, 225, 0.72)'
        ctx.textAlign = i === 0 ? 'left' : i === CHAPTERS.length - 1 ? 'right' : 'center'
        ctx.fillText(s.label, sx, y - 4)
      }
      ctx.restore()
    }
  }

  window.VIDEOS = window.VIDEOS || {}
  window.VIDEOS['asia-gdp-map'] = {
    draw,
    duration,
    width: 1280,
    height: 720,
    fps: 60,
    lang: 'en',
    fps: 60,
    voice: 'asia-gdp-map-voice.mp3',
    captionTheme: 'default', // explicit: keeps the look these captions have always rendered with
    series: { name: 'Satellite Mapcast', episode: 1, showBadge: false },
    progressBar: { enabled: true, position: 'top', color: '#f59e0b' },
    clips: [
      { src: 'maps/asia-gdp-map/globe-asia.mp4', from: B.globe.start, duration: B.globe.len, fadeOut: 0.25 },
      { src: 'maps/asia-gdp-map/fly-trio.mp4', from: B.tour.start, duration: B.tour.len, fadeIn: 0.25, fadeOut: 0.25 },
      { src: 'maps/asia-gdp-map/paper-india.mp4', from: B.paper.start, duration: B.paper.len, fadeIn: 0.25, fadeOut: 0.25 },
      { src: 'maps/asia-gdp-map/gdp-choropleth.mp4', from: B.data.start, duration: B.data.len, fadeIn: 0.25 },
    ],
    brand: {
      attribution: 'NASA Blue Marble (NASA GIBS) · Natural Earth',
    },
  }
  window.VIDEOS['asia-gdp-map-vertical'] = {
    ...window.VIDEOS['asia-gdp-map'],
    width: 1080,
    height: 1920,
  }
  window.VIDEOS['asia-gdp-map-square'] = {
    ...window.VIDEOS['asia-gdp-map'],
    width: 1080,
    height: 1080,
  }

  // __SAFE_FRAME_WRAPPED__
  if (typeof window !== 'undefined' && window.VIDEOS) {
    for (const _sid of ["asia-gdp-map","asia-gdp-map-vertical"]) {
      const _ent = window.VIDEOS[_sid]
      if (!_ent || typeof _ent.draw !== 'function') continue
      const _prevDraw = _ent.draw
      window.VIDEOS[_sid] = {
        ..._ent,
        captions: false,
        draw(ctx, W, Hh, t, variant) {
          const vp = window.LAYOUT ? window.LAYOUT.viewport(W, Hh) : null
          if (!vp) return _prevDraw(ctx, W, Hh, t, variant)
          ctx.fillStyle = "#080d18"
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
