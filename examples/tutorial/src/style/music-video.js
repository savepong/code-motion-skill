// Music Video Engine for code-motion: Beat-sync, Ken Burns camera, Atmospheric FX & Kinetic Lyrics
;(function () {
  window.MV = window.MV || {}

  // 1. Beat & Tempo Synchronization
  window.MV.beat = function (t, bpm = 120) {
    const spb = 60 / bpm
    const beatTotal = t / spb
    const beatIndex = Math.floor(beatTotal)
    const progress = beatTotal - beatIndex
    // Snappy kick decay curve (1.0 -> 0.0)
    const pulse = Math.pow(Math.max(0, 1 - progress * 3.2), 3)
    const isDownbeat = beatIndex % 4 === 0
    return { progress, beatIndex, pulse, isDownbeat, spb }
  }

  function smoothstep(u) {
    return u * u * (3 - 2 * u)
  }

  // 2. Ken Burns Camera Engine (Image cover + smooth motion + beat pulse)
  window.MV.drawKenBurns = function (ctx, img, w, h, t, startT, dur, motion = 'zoom-in', pulse = 0, alpha = 1) {
    if (!img) return
    ctx.save()
    if (alpha < 1) ctx.globalAlpha = Math.max(0, Math.min(1, alpha))

    const u = Math.min(1, Math.max(0, (t - startT) / Math.max(1e-6, dur)))
    const s = smoothstep(u)

    const imgAspect = img.width / img.height
    const canvasAspect = w / h
    let baseW, baseH
    if (imgAspect > canvasAspect) {
      baseH = h
      baseW = h * imgAspect
    } else {
      baseW = w
      baseH = w / imgAspect
    }

    let zoom = 1.0
    let panX = 0
    let panY = 0

    if (motion === 'zoom-in') {
      zoom = 1.0 + 0.12 * s
    } else if (motion === 'zoom-out') {
      zoom = 1.14 - 0.12 * s
    } else if (motion === 'pan-left') {
      zoom = 1.1
      panX = (0.5 - s) * (w * 0.06)
    } else if (motion === 'pan-right') {
      zoom = 1.1
      panX = (s - 0.5) * (w * 0.06)
    } else if (motion === 'pan-up') {
      zoom = 1.1
      panY = (0.5 - s) * (h * 0.05)
    } else {
      zoom = 1.05
    }

    const totalZoom = zoom * (1 + pulse * 0.02)
    const drawW = baseW * totalZoom
    const drawH = baseH * totalZoom
    const drawX = (w - drawW) / 2 + panX
    const drawY = (h - drawH) / 2 + panY

    ctx.drawImage(img, drawX, drawY, drawW, drawH)
    ctx.restore()
  }

  // 3. Atmospheric Overlays (Vignette, Scrims, Floating Dust/Ember Particles)
  window.MV.drawAtmosphere = function (ctx, w, h, t, pulse = 0, opts = {}) {
    ctx.save()

    const topGrad = ctx.createLinearGradient(0, 0, 0, h * 0.22)
    topGrad.addColorStop(0, 'rgba(0, 0, 0, 0.7)')
    topGrad.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = topGrad
    ctx.fillRect(0, 0, w, h * 0.22)

    const botGrad = ctx.createLinearGradient(0, h * 0.65, 0, h)
    botGrad.addColorStop(0, 'rgba(0, 0, 0, 0)')
    botGrad.addColorStop(0.7, 'rgba(0, 0, 0, 0.75)')
    botGrad.addColorStop(1, 'rgba(0, 0, 0, 0.92)')
    ctx.fillStyle = botGrad
    ctx.fillRect(0, h * 0.65, w, h * 0.35)

    const rx = w / 2
    const ry = h / 2
    const maxR = Math.hypot(rx, ry)
    const vigGrad = ctx.createRadialGradient(rx, ry, maxR * 0.4, rx, ry, maxR)
    vigGrad.addColorStop(0, 'rgba(0, 0, 0, 0)')
    vigGrad.addColorStop(1, `rgba(0, 0, 0, ${0.45 + pulse * 0.08})`)
    ctx.fillStyle = vigGrad
    ctx.fillRect(0, 0, w, h)

    if (pulse > 0.05) {
      ctx.fillStyle = `rgba(255, 180, 240, ${pulse * 0.06})`
      ctx.fillRect(0, 0, w, h)
    }

    const particleCount = opts.particles ?? 32
    for (let i = 0; i < particleCount; i++) {
      const seed = i * 137.5
      const speed = 0.15 + (i % 5) * 0.08
      const px = (((seed * 73 + Math.sin(t * 0.8 + seed) * 45) % w) + w) % w
      const py = (((h - (t * 80 * speed + seed * 31)) % h) + h) % h
      const pSize = 1.5 + (i % 4) * 1.5 + pulse * 1.2
      const pAlpha = (0.2 + 0.3 * Math.sin(t * 2 + seed)) * (0.8 + pulse * 0.4)

      ctx.beginPath()
      ctx.arc(px, py, pSize, 0, Math.PI * 2)
      ctx.fillStyle = i % 2 === 0 ? `rgba(255, 230, 160, ${pAlpha})` : `rgba(180, 220, 255, ${pAlpha})`
      ctx.fill()
    }

    ctx.restore()
  }

  // 4. Kinetic Typography & Synced Lyrics
  window.MV.drawLyrics = function (ctx, w, h, t, lyrics, bpm = 120, pulse = 0) {
    if (!lyrics || !lyrics.length) return

    const active = lyrics.find((l) => t >= l.start && t < l.end)
    if (!active) return

    const elapsed = t - active.start
    const remaining = active.end - t
    const enterTime = 0.35
    const exitTime = 0.35
    let alpha = 1
    let yOffset = 0
    let scale = 1

    if (elapsed < enterTime) {
      const e = smoothstep(elapsed / enterTime)
      alpha = e
      yOffset = (1 - e) * 35
      scale = 0.94 + 0.06 * e
    } else if (remaining < exitTime) {
      const e = smoothstep(remaining / exitTime)
      alpha = e
      yOffset = (1 - e) * -15
      scale = 0.98 + 0.02 * e
    }

    scale *= 1 + pulse * 0.035

    const vp = window.LAYOUT ? window.LAYOUT.viewport(w, h) : { safe: { left: w * 0.06, top: h * 0.1, right: w * 0.86, bottom: h * 0.8, w: w * 0.8, cx: w / 2 } }
    const anchorX = vp.safe.cx
    const anchorY = Math.min(h * 0.72, vp.safe.bottom - 120)

    ctx.save()
    ctx.translate(anchorX, anchorY + yOffset)
    ctx.scale(scale, scale)
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha))

    if (active.section) {
      ctx.save()
      const badgeText = active.section.toUpperCase()
      ctx.font = '700 22px "Kanit", sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const badgeMetrics = ctx.measureText(badgeText)
      const bw = badgeMetrics.width + 36
      const bh = 34
      const by = -86

      ctx.fillStyle = active.section.includes('CHORUS') ? 'rgba(255, 45, 120, 0.45)' : 'rgba(20, 180, 255, 0.35)'
      ctx.strokeStyle = active.section.includes('CHORUS') ? '#ff4081' : '#00e5ff'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.roundRect(-bw / 2, by - bh / 2, bw, bh, 17)
      ctx.fill()
      ctx.stroke()

      ctx.fillStyle = '#ffffff'
      ctx.shadowColor = active.section.includes('CHORUS') ? 'rgba(255, 64, 129, 0.8)' : 'rgba(0, 229, 255, 0.8)'
      ctx.shadowBlur = 10
      ctx.fillText(badgeText, 0, by + 1)
      ctx.restore()
    }

    function getLines(text, maxW, font) {
      ctx.font = font
      const words = text.split(' ')
      if (words.length <= 1) return [text]
      const lines = []
      let cur = words[0]
      for (let i = 1; i < words.length; i++) {
        const test = cur + ' ' + words[i]
        if (ctx.measureText(test).width <= maxW) {
          cur = test
        } else {
          lines.push(cur)
          cur = words[i]
        }
      }
      lines.push(cur)
      return lines
    }

    const maxTextW = Math.min(w * 0.82, vp.safe.w - 36) / Math.max(1, scale)
    let mainPx = 56
    let mainFont = `800 ${mainPx}px "Kanit", "Archivo Black", sans-serif`
    let mainLines = getLines(active.text, maxTextW, mainFont)
    while (mainPx > 24 && mainLines.some((l) => { ctx.font = mainFont; return ctx.measureText(l).width > maxTextW })) {
      mainPx -= 2
      mainFont = `800 ${mainPx}px "Kanit", "Archivo Black", sans-serif`
      mainLines = getLines(active.text, maxTextW, mainFont)
    }
    const lineHeight = Math.round(mainPx * 1.2)

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    mainLines.forEach((line, idx) => {
      const lineY = (idx - (mainLines.length - 1) / 2) * lineHeight
      ctx.font = mainFont
      ctx.shadowColor = 'rgba(0, 0, 0, 0.95)'
      ctx.shadowBlur = 24
      ctx.lineWidth = 9
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
      ctx.strokeText(line, 0, lineY)

      const textGrad = ctx.createLinearGradient(0, lineY - 30, 0, lineY + 30)
      if (active.section && active.section.includes('CHORUS')) {
        textGrad.addColorStop(0, '#ffffff')
        textGrad.addColorStop(0.5, '#fff0f5')
        textGrad.addColorStop(1, '#ffc2e0')
      } else {
        textGrad.addColorStop(0, '#ffffff')
        textGrad.addColorStop(0.5, '#f4faff')
        textGrad.addColorStop(1, '#bfe8ff')
      }
      ctx.fillStyle = textGrad
      ctx.fillText(line, 0, lineY)
    })

    if (active.subText) {
      let subPx = 30
      let subFont = `600 ${subPx}px "Mali", "Patrick Hand", sans-serif`
      let subLines = getLines(active.subText, maxTextW, subFont)
      while (subPx > 16 && subLines.some((l) => { ctx.font = subFont; return ctx.measureText(l).width > maxTextW })) {
        subPx -= 2
        subFont = `600 ${subPx}px "Mali", "Patrick Hand", sans-serif`
        subLines = getLines(active.subText, maxTextW, subFont)
      }
      const subBaseY = (mainLines.length / 2) * lineHeight + 30

      subLines.forEach((sLine, sIdx) => {
        const sY = subBaseY + sIdx * 42
        ctx.font = subFont
        ctx.shadowColor = 'rgba(0, 0, 0, 0.9)'
        ctx.shadowBlur = 14
        ctx.lineWidth = 5
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)'
        ctx.strokeText(sLine, 0, sY)

        ctx.fillStyle = 'rgba(255, 255, 255, 0.88)'
        ctx.fillText(sLine, 0, sY)
      })
    }

    ctx.restore()

    ctx.save()
    const barW = w * 0.78
    const barH = 5
    const barX = (w - barW) / 2
    const barY = h * 0.915

    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)'
    ctx.beginPath()
    ctx.roundRect(barX, barY, barW, barH, 3)
    ctx.fill()

    const eqBars = 28
    const eqSpacing = barW / eqBars
    for (let b = 0; b < eqBars; b++) {
      const bx = barX + b * eqSpacing + eqSpacing * 0.25
      const wave = Math.sin(t * 10 + b * 0.7) * 0.5 + 0.5
      const bH = 6 + wave * 22 * (0.6 + pulse * 0.8)
      const by = barY - 18 - bH

      const eqGrad = ctx.createLinearGradient(0, by, 0, by + bH)
      eqGrad.addColorStop(0, '#00e5ff')
      eqGrad.addColorStop(1, '#ff4081')
      ctx.fillStyle = eqGrad
      ctx.beginPath()
      ctx.roundRect(bx, by, eqSpacing * 0.5, bH, 2)
      ctx.fill()
    }

    ctx.restore()
  }
})()
