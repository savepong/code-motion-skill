// Commercial & Performance Ad Canvas Component Library (window.ADKIT).
// Pure, deterministic Canvas 2D helpers (no Math.random / Date.now) for product ads,
// Thai + English promo typography, social proof, before/after wipes, and commercial end-cards.
;(function () {
  "use strict"

  const THAI_RE = /[\u0E00-\u0E7F]/
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
  const easeOutCubic = (x) => {
    const c = clamp(x)
    return 1 - Math.pow(1 - c, 3)
  }
  const easeOutBack = (x) => {
    const c = clamp(x)
    const s = 1.70158
    return 1 + (s + 1) * Math.pow(c - 1, 3) + s * Math.pow(c - 1, 2)
  }

  function fontFor(text, weight, size, role = "body") {
    const isThai = THAI_RE.test(String(text || ""))
    if (role === "display") {
      return isThai
        ? `${weight} ${size}px "Kanit", "IBM Plex Sans Thai", "Inter", sans-serif`
        : `${weight} ${size}px "Inter", "Kanit", sans-serif`
    }
    if (role === "mono") {
      return isThai
        ? `${weight} ${size}px "IBM Plex Sans Thai", "IBM Plex Mono", sans-serif`
        : `${weight} ${size}px "IBM Plex Mono", "Inter", monospace`
    }
    return isThai
      ? `${weight} ${size}px "IBM Plex Sans Thai", "Kanit", "Inter", sans-serif`
      : `${weight} ${size}px "Inter", "IBM Plex Sans Thai", sans-serif`
  }

  function rrect(ctx, x, y, w, h, r) {
    const rad = Math.max(0, Math.min(r, w / 2, h / 2))
    ctx.beginPath()
    ctx.moveTo(x + rad, y)
    ctx.lineTo(x + w - rad, y)
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad)
    ctx.lineTo(x + w, y + h - rad)
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h)
    ctx.lineTo(x + rad, y + h)
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad)
    ctx.lineTo(x, y + rad)
    ctx.quadraticCurveTo(x, y, x + rad, y)
    ctx.closePath()
  }

  function fitFont(ctx, text, maxSize, minSize, maxW, weight = 700, role = "display") {
    let sz = maxSize
    while (sz > minSize) {
      ctx.font = fontFor(text, weight, sz, role)
      if (ctx.measureText(text).width <= maxW) return sz
      sz = Math.max(minSize, Math.floor(sz * 0.92))
    }
    return minSize
  }

  function hashSeed(str) {
    let h = 2166136261 >>> 0
    const s = String(str || "adkit")
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i)
      h = Math.imul(h, 16777619) >>> 0
    }
    return h
  }

  // 1. Product Packshot Showcase: studio rim glow, floor shadow, float motion, optional shine sweep.
  function packshot(ctx, img, cx, cy, w, h, t = 0, o = {}) {
    const enter = easeOutCubic(o.enter ?? 1)
    if (enter <= 0.005) return
    const floatAmp = o.floatAmp ?? 8
    const floatSpeed = o.floatSpeed ?? 2.2
    const floatY = Math.sin(t * floatSpeed) * floatAmp
    const scale = (o.scale ?? 1) * (0.9 + 0.1 * easeOutBack(enter)) * (1 + (o.zoom ?? 0) * clamp(t / 10))
    const radius = o.radius ?? 24
    const rimColor = o.rimColor ?? "rgba(0, 240, 255, 0.35)"
    const tilt = ((o.tiltDeg ?? 0) * Math.PI) / 180

    ctx.save()
    ctx.globalAlpha = enter

    // Studio radial rim glow behind product
    if (o.rimGlow !== false) {
      const grad = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.08, cx, cy, Math.max(w, h) * 0.72)
      grad.addColorStop(0, rimColor)
      grad.addColorStop(1, "rgba(0, 0, 0, 0)")
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(cx, cy, Math.max(w, h) * 0.72, 0, Math.PI * 2)
      ctx.fill()
    }

    // Soft elliptical floor shadow synced to float height
    if (o.floorShadow !== false) {
      const shadowScale = 1 - floatY / Math.max(80, h)
      ctx.save()
      ctx.translate(cx, cy + h * 0.54)
      ctx.scale(shadowScale, 0.22 * shadowScale)
      const sg = ctx.createRadialGradient(0, 0, 4, 0, 0, w * 0.52)
      sg.addColorStop(0, "rgba(0, 0, 0, 0.52)")
      sg.addColorStop(1, "rgba(0, 0, 0, 0)")
      ctx.fillStyle = sg
      ctx.beginPath()
      ctx.arc(0, 0, w * 0.52, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    ctx.translate(cx, cy + floatY)
    if (tilt) ctx.rotate(tilt)
    ctx.scale(scale, scale)

    const rx = -w / 2
    const ry = -h / 2

    if (o.cardBg) {
      ctx.fillStyle = o.cardBg
      rrect(ctx, rx, ry, w, h, radius)
      ctx.fill()
    }

    const hasImg = Boolean(img && img.naturalWidth > 0 && img.naturalHeight > 0)
    if (hasImg) {
      ctx.save()
      if (radius > 0) {
        rrect(ctx, rx, ry, w, h, radius)
        ctx.clip()
      }
      const iw = img.naturalWidth
      const ih = img.naturalHeight
      const fit = o.fit ?? "contain"
      const ratio = fit === "cover" ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih)
      const dw = iw * ratio
      const dh = ih * ratio
      ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh)
      ctx.restore()
    } else {
      // Clean glossy studio placeholder pedestal when no photo asset is attached yet
      const pg = ctx.createLinearGradient(rx, ry, rx + w, ry + h)
      pg.addColorStop(0, "rgba(255, 255, 255, 0.14)")
      pg.addColorStop(1, "rgba(255, 255, 255, 0.04)")
      ctx.fillStyle = pg
      rrect(ctx, rx, ry, w, h, radius)
      ctx.fill()
      ctx.strokeStyle = o.borderColor ?? "rgba(255, 255, 255, 0.28)"
      ctx.lineWidth = 2
      ctx.stroke()

      const label = o.placeholderLabel ?? "PRODUCT"
      const lsz = fitFont(ctx, label, Math.round(h * 0.14), 16, w * 0.8, 700, "display")
      ctx.font = fontFor(label, 700, lsz, "display")
      ctx.fillStyle = "rgba(255, 255, 255, 0.72)"
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      ctx.fillText(label, 0, 0)
    }

    if (o.borderColor && hasImg) {
      ctx.strokeStyle = o.borderColor
      ctx.lineWidth = o.borderWidth ?? 2
      rrect(ctx, rx, ry, w, h, radius)
      ctx.stroke()
    }

    // Specular light sweep
    if (o.shine) {
      ctx.save()
      rrect(ctx, rx, ry, w, h, radius)
      ctx.clip()
      const sweep = ((t * 0.45) % 1.8) - 0.4
      const sx = rx + sweep * w
      const sg = ctx.createLinearGradient(sx - w * 0.18, ry, sx + w * 0.18, ry + h)
      sg.addColorStop(0, "rgba(255,255,255,0)")
      sg.addColorStop(0.5, "rgba(255,255,255,0.22)")
      sg.addColorStop(1, "rgba(255,255,255,0)")
      ctx.fillStyle = sg
      ctx.fillRect(rx, ry, w, h)
      ctx.restore()
    }

    ctx.restore()
  }

  // 2. Price Slash Offer Reveal: old price with animated slash -> bold promo price + savings pill.
  function priceSlash(ctx, cx, cy, t = 0, o = {}) {
    const enter = easeOutCubic(o.enter ?? 1)
    if (enter <= 0.005) return
    const scale = o.scale ?? 1
    const oldText = String(o.oldPrice ?? "")
    const newText = String(o.newPrice ?? "")
    const unit = o.unit ? String(o.unit) : ""
    const accent = o.accent ?? "#FF3B5C"
    const priceColor = o.priceColor ?? "#FFFFFF"
    const mutedColor = o.mutedColor ?? "rgba(226, 232, 240, 0.68)"
    const slashProgress = clamp(o.slashProgress ?? clamp((t - (o.slashDelay ?? 0.25)) / 0.28))
    const pop = easeOutBack(clamp(o.popProgress ?? clamp((t - (o.popDelay ?? 0.35)) / 0.35)))

    ctx.save()
    ctx.globalAlpha = enter
    ctx.translate(cx, cy)
    ctx.scale(scale, scale)

    // Old price + diagonal animated slash
    if (oldText) {
      const oldSz = o.oldSize ?? 34
      ctx.font = fontFor(oldText, 600, oldSz, "body")
      const oldW = ctx.measureText(oldText).width
      const oldY = -oldSz * 1.15
      ctx.fillStyle = mutedColor
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      ctx.fillText(oldText, 0, oldY)

      if (slashProgress > 0.01) {
        const x0 = -oldW * 0.56
        const y0 = oldY + oldSz * 0.28
        const x1 = oldW * 0.56
        const y1 = oldY - oldSz * 0.28
        ctx.strokeStyle = accent
        ctx.lineWidth = Math.max(3, oldSz * 0.11)
        ctx.lineCap = "round"
        ctx.beginPath()
        ctx.moveTo(x0, y0)
        ctx.lineTo(x0 + (x1 - x0) * slashProgress, y0 + (y1 - y0) * slashProgress)
        ctx.stroke()
      }
    }

    // Promo price with elastic pop
    if (newText) {
      ctx.save()
      const s = 0.72 + 0.28 * pop
      ctx.scale(s, s)
      const newSz = o.newSize ?? 78
      ctx.font = fontFor(newText, 800, newSz, "display")
      const newW = ctx.measureText(newText).width
      ctx.fillStyle = priceColor
      ctx.textAlign = unit ? "right" : "center"
      ctx.textBaseline = "middle"
      const unitSz = Math.round(newSz * 0.34)
      ctx.font = fontFor(unit, 600, unitSz, "body")
      const unitW = unit ? ctx.measureText(unit).width + 10 : 0
      const totalW = newW + unitW
      const priceAnchorX = unit ? totalW / 2 - unitW : 0

      ctx.font = fontFor(newText, 800, newSz, "display")
      ctx.shadowColor = "rgba(0, 0, 0, 0.38)"
      ctx.shadowBlur = 18
      ctx.shadowOffsetY = 6
      ctx.fillText(newText, priceAnchorX, 12)
      ctx.shadowColor = "transparent"
      ctx.shadowBlur = 0
      ctx.shadowOffsetY = 0

      if (unit) {
        ctx.font = fontFor(unit, 600, unitSz, "body")
        ctx.fillStyle = mutedColor
        ctx.textAlign = "left"
        ctx.fillText(unit, priceAnchorX + 10, 24)
      }
      ctx.restore()
    }

    // Optional savings badge underneath
    if (o.saveLabel) {
      promoBadge(ctx, 0, (o.newSize ?? 78) * 0.85, o.saveLabel, t, {
        bg: accent,
        fg: "#FFFFFF",
        fontSize: Math.round((o.newSize ?? 78) * 0.28),
        enter: pop,
        pulse: true,
      })
    }

    ctx.restore()
  }

  // 3. Promo / Discount Badge (pill, ribbon, or starburst seal)
  function promoBadge(ctx, cx, cy, label, t = 0, o = {}) {
    const enter = easeOutBack(o.enter ?? 1)
    if (enter <= 0.01) return
    const text = String(label || "")
    const shape = o.shape ?? "pill"
    const bg = o.bg ?? "#FF3B5C"
    const fg = o.fg ?? "#FFFFFF"
    const fontSize = o.fontSize ?? 26
    const pulse = o.pulse ? 1 + 0.035 * Math.sin(t * 5.2) : 1
    const rot = ((o.rotateDeg ?? 0) * Math.PI) / 180

    ctx.save()
    ctx.translate(cx, cy)
    if (rot) ctx.rotate(rot)
    ctx.scale(enter * pulse, enter * pulse)

    ctx.font = fontFor(text, 800, fontSize, "display")
    const tw = ctx.measureText(text).width
    const padX = o.padX ?? Math.round(fontSize * 0.9)
    const padY = o.padY ?? Math.round(fontSize * 0.42)
    const bw = Math.max(o.minW ?? 0, tw + padX * 2)
    const bh = fontSize + padY * 2

    ctx.shadowColor = "rgba(0, 0, 0, 0.35)"
    ctx.shadowBlur = 16
    ctx.shadowOffsetY = 5

    if (shape === "burst") {
      const spikes = o.spikes ?? 14
      const outerR = Math.max(bw, bh) * 0.54
      const innerR = outerR * 0.84
      ctx.beginPath()
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? outerR : innerR
        const a = (i * Math.PI) / spikes - Math.PI / 2
        const px = Math.cos(a) * r
        const py = Math.sin(a) * r
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
      ctx.fillStyle = bg
      ctx.fill()
    } else if (shape === "ribbon") {
      const cut = bh * 0.32
      ctx.beginPath()
      ctx.moveTo(-bw / 2 - cut, -bh / 2)
      ctx.lineTo(bw / 2 + cut, -bh / 2)
      ctx.lineTo(bw / 2, 0)
      ctx.lineTo(bw / 2 + cut, bh / 2)
      ctx.lineTo(-bw / 2 - cut, bh / 2)
      ctx.lineTo(-bw / 2, 0)
      ctx.closePath()
      ctx.fillStyle = bg
      ctx.fill()
    } else {
      ctx.fillStyle = bg
      rrect(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2)
      ctx.fill()
    }

    ctx.shadowColor = "transparent"
    ctx.shadowBlur = 0
    ctx.shadowOffsetY = 0

    if (o.borderColor) {
      ctx.strokeStyle = o.borderColor
      ctx.lineWidth = 2
      ctx.stroke()
    }

    ctx.fillStyle = fg
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(text, 0, 1)
    ctx.restore()
  }

  // 4. Coupon / Promo Code Ticket Pill
  function promoCode(ctx, cx, cy, code, t = 0, o = {}) {
    const enter = easeOutCubic(o.enter ?? 1)
    if (enter <= 0.005) return
    const label = o.label ?? "PROMO CODE"
    const codeStr = String(code || "")
    const accent = o.accent ?? "#FFE600"
    const bg = o.bg ?? "rgba(10, 14, 24, 0.9)"
    const w = o.width ?? 420
    const h = o.height ?? 92
    const x = cx - w / 2
    const y = cy - h / 2

    ctx.save()
    ctx.globalAlpha = enter
    ctx.translate(cx, cy)
    const sc = 0.92 + 0.08 * easeOutBack(enter)
    ctx.scale(sc, sc)
    ctx.translate(-cx, -cy)

    ctx.fillStyle = bg
    rrect(ctx, x, y, w, h, 18)
    ctx.fill()

    // Dashed coupon border
    ctx.save()
    ctx.setLineDash([10, 7])
    ctx.lineDashOffset = -(t * 18)
    ctx.strokeStyle = accent
    ctx.lineWidth = 2.5
    rrect(ctx, x + 2, y + 2, w - 4, h - 4, 16)
    ctx.stroke()
    ctx.restore()

    // Label on top, bold code below
    const labelSz = Math.round(h * 0.21)
    ctx.font = fontFor(label, 600, labelSz, "body")
    ctx.fillStyle = "rgba(226, 232, 240, 0.85)"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(label, cx, y + h * 0.28)

    const codeSz = fitFont(ctx, codeStr, Math.round(h * 0.42), 16, w - 36, 800, "mono")
    ctx.font = fontFor(codeStr, 800, codeSz, "mono")
    ctx.fillStyle = accent
    ctx.fillText(codeStr, cx, y + h * 0.67)

    ctx.restore()
  }

  // 5. Social Proof / Customer Review Card with crisp vector stars & Thai-safe wrapping
  function drawStar(ctx, cx, cy, r, fillFrac, fillColor, emptyColor) {
    const inner = r * 0.44
    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : inner
      const a = (i * Math.PI) / 5 - Math.PI / 2
      const px = cx + Math.cos(a) * rad
      const py = cy + Math.sin(a) * rad
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.fillStyle = emptyColor
    ctx.fill()
    if (fillFrac > 0) {
      ctx.save()
      ctx.clip()
      ctx.fillStyle = fillColor
      ctx.fillRect(cx - r, cy - r, r * 2 * clamp(fillFrac), r * 2)
      ctx.restore()
    }
  }

  function reviewCard(ctx, x, y, w, h, t = 0, o = {}) {
    const enter = easeOutCubic(o.enter ?? 1)
    if (enter <= 0.005) return
    const dark = o.dark !== false
    const accent = o.accent ?? "#FBBF24"
    const rating = clamp(o.rating ?? 5, 0, 5)
    const quote = String(o.quote ?? "")
    const author = String(o.author ?? "")
    const badge = o.badge ? String(o.badge) : ""
    const pad = Math.round(Math.min(w, h) * 0.11)

    ctx.save()
    ctx.globalAlpha = enter
    ctx.translate(0, (1 - enter) * 18)

    ctx.shadowColor = "rgba(0, 0, 0, 0.32)"
    ctx.shadowBlur = 24
    ctx.shadowOffsetY = 8
    ctx.fillStyle = dark ? "rgba(13, 17, 28, 0.9)" : "rgba(255, 255, 255, 0.96)"
    rrect(ctx, x, y, w, h, 22)
    ctx.fill()
    ctx.shadowColor = "transparent"
    ctx.shadowBlur = 0
    ctx.shadowOffsetY = 0

    ctx.strokeStyle = dark ? "rgba(255, 255, 255, 0.16)" : "rgba(15, 23, 42, 0.12)"
    ctx.lineWidth = 1.6
    ctx.stroke()

    // 5 vector stars + numeric score
    const starR = clamp(Math.round(h * 0.065), 9, 16)
    const starGap = starR * 2.45
    const starY = y + pad + starR
    for (let i = 0; i < 5; i++) {
      const frac = clamp(rating - i)
      drawStar(
        ctx,
        x + pad + starR + i * starGap,
        starY,
        starR,
        frac,
        accent,
        dark ? "rgba(255,255,255,0.18)" : "rgba(15,23,42,0.14)"
      )
    }

    const scoreText = o.scoreText ?? `${rating.toFixed(1)} / 5.0`
    ctx.font = fontFor(scoreText, 700, Math.round(starR * 1.35), "mono")
    ctx.fillStyle = accent
    ctx.textAlign = "left"
    ctx.textBaseline = "middle"
    ctx.fillText(scoreText, x + pad + 5 * starGap + 8, starY + 1)

    // Quote text using LAYOUT.wrap for proper Thai word segmentation
    const quoteTop = starY + starR + Math.round(h * 0.1)
    const quoteMaxW = w - pad * 2
    const quoteSz = clamp(Math.round(h * 0.115), 16, 32)
    ctx.fillStyle = dark ? "#F8FAFC" : "#0F172A"
    ctx.textAlign = "left"
    ctx.textBaseline = "top"
    const quoted = quote ? `"${quote}"` : ""
    if (quoted && window.LAYOUT && window.LAYOUT.textBlock) {
      window.LAYOUT.textBlock(ctx, quoted, x + pad, quoteTop, {
        maxW: quoteMaxW,
        size: quoteSz,
        minSize: 14,
        maxLines: 3,
        lineHeight: 1.32,
        font: (px) => fontFor(quoted, 600, px, "body"),
      })
    } else if (quoted) {
      ctx.font = fontFor(quoted, 600, quoteSz, "body")
      ctx.fillText(quoted, x + pad, quoteTop, quoteMaxW)
    }

    // Author + verified badge at bottom
    const footY = y + h - pad
    const authorSz = clamp(Math.round(h * 0.095), 14, 24)
    if (author) {
      ctx.font = fontFor(author, 700, authorSz, "body")
      ctx.fillStyle = dark ? "#CBD5E1" : "#475569"
      ctx.textAlign = "left"
      ctx.textBaseline = "bottom"
      ctx.fillText(`— ${author}`, x + pad, footY, w * 0.56)
    }
    if (badge) {
      const bSz = Math.max(12, Math.round(authorSz * 0.84))
      ctx.font = fontFor(badge, 700, bSz, "body")
      const bw = ctx.measureText(badge).width + 20
      const bh = bSz + 12
      const bx = x + w - pad - bw
      const by = footY - bh
      ctx.fillStyle = "rgba(34, 197, 94, 0.18)"
      rrect(ctx, bx, by, bw, bh, bh / 2)
      ctx.fill()
      ctx.strokeStyle = "rgba(34, 197, 94, 0.65)"
      ctx.lineWidth = 1.2
      ctx.stroke()
      ctx.fillStyle = "#4ADE80"
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      ctx.fillText(badge, bx + bw / 2, by + bh / 2 + 0.5)
    }

    ctx.restore()
  }

  // 6. Before / After Split Wipe Panel
  function drawFittedImage(ctx, img, x, y, w, h) {
    if (!img || !img.naturalWidth) return false
    const ratio = Math.max(w / img.naturalWidth, h / img.naturalHeight)
    const dw = img.naturalWidth * ratio
    const dh = img.naturalHeight * ratio
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
    return true
  }

  function beforeAfter(ctx, x, y, w, h, t = 0, o = {}) {
    const split = clamp(o.split !== undefined ? o.split : 0.5 + 0.34 * Math.sin(t * 1.4), 0.08, 0.92)
    const radius = o.radius ?? 22
    const accent = o.accent ?? "#FFFFFF"
    const splitX = x + w * split

    ctx.save()
    rrect(ctx, x, y, w, h, radius)
    ctx.clip()

    // Left / Before side
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, w * split, h)
    ctx.clip()
    if (typeof o.beforeDraw === "function") {
      o.beforeDraw(ctx, x, y, w, h, t)
    } else if (!drawFittedImage(ctx, o.beforeImg, x, y, w, h)) {
      ctx.fillStyle = o.beforeBg ?? "#1E293B"
      ctx.fillRect(x, y, w, h)
    }
    ctx.restore()

    // Right / After side
    ctx.save()
    ctx.beginPath()
    ctx.rect(splitX, y, w * (1 - split), h)
    ctx.clip()
    if (typeof o.afterDraw === "function") {
      o.afterDraw(ctx, x, y, w, h, t)
    } else if (!drawFittedImage(ctx, o.afterImg, x, y, w, h)) {
      ctx.fillStyle = o.afterBg ?? "#0F766E"
      ctx.fillRect(x, y, w, h)
    }
    ctx.restore()

    // Divider line + drag handle
    ctx.strokeStyle = accent
    ctx.lineWidth = 3.5
    ctx.beginPath()
    ctx.moveTo(splitX, y)
    ctx.lineTo(splitX, y + h)
    ctx.stroke()

    const hr = clamp(Math.round(Math.min(w, h) * 0.055), 16, 26)
    const hy = y + h / 2
    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.arc(splitX, hy, hr, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = "#0F172A"
    ctx.font = `800 ${Math.round(hr * 0.85)}px "Inter", sans-serif`
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText("◀▶", splitX, hy + 1)

    // Corner labels
    const lblSz = clamp(Math.round(h * 0.055), 14, 24)
    const pad = 16
    if (o.beforeLabel) {
      promoBadge(ctx, x + pad + 56, y + pad + 20, o.beforeLabel, t, {
        bg: "rgba(15, 23, 42, 0.8)",
        fg: "#E2E8F0",
        fontSize: lblSz,
        padX: 14,
        padY: 6,
      })
    }
    if (o.afterLabel) {
      promoBadge(ctx, x + w - pad - 56, y + pad + 20, o.afterLabel, t, {
        bg: o.afterBadgeBg ?? "#10B981",
        fg: "#FFFFFF",
        fontSize: lblSz,
        padX: 14,
        padY: 6,
      })
    }

    ctx.restore()

    ctx.save()
    ctx.strokeStyle = o.borderColor ?? "rgba(255, 255, 255, 0.24)"
    ctx.lineWidth = 2
    rrect(ctx, x, y, w, h, radius)
    ctx.stroke()
    ctx.restore()
  }

  // 7. Urgency / Limited-Time Countdown Bar
  function countdownBar(ctx, x, y, w, h, progress, o = {}) {
    const p = clamp(progress)
    const accent = o.accent ?? "#FF3B5C"
    const trackColor = o.trackColor ?? "rgba(255, 255, 255, 0.16)"
    const label = o.label ? String(o.label) : ""
    const rightLabel = o.rightLabel ? String(o.rightLabel) : ""
    const barH = Math.max(8, o.barHeight ?? Math.round(h * 0.34))

    ctx.save()
    const lblSz = clamp(Math.round(h * 0.42), 14, 24)
    if (label) {
      ctx.font = fontFor(label, 700, lblSz, "body")
      ctx.fillStyle = o.textColor ?? "#F8FAFC"
      ctx.textAlign = "left"
      ctx.textBaseline = "top"
      ctx.fillText(label, x, y)
    }
    if (rightLabel) {
      ctx.font = fontFor(rightLabel, 800, lblSz, "mono")
      ctx.fillStyle = accent
      ctx.textAlign = "right"
      ctx.textBaseline = "top"
      ctx.fillText(rightLabel, x + w, y)
    }

    const barY = y + h - barH
    ctx.fillStyle = trackColor
    rrect(ctx, x, barY, w, barH, barH / 2)
    ctx.fill()

    const fillW = Math.max(barH, w * p)
    const fg = ctx.createLinearGradient(x, barY, x + fillW, barY)
    fg.addColorStop(0, accent)
    fg.addColorStop(1, o.accent2 ?? "#F59E0B")
    ctx.fillStyle = fg
    rrect(ctx, x, barY, fillW, barH, barH / 2)
    ctx.fill()
    ctx.restore()
  }

  // Deterministic stylized QR matrix (for mock/placeholder QR when no real QR image is provided)
  function drawQrPlaceholder(ctx, x, y, size, seed) {
    const cells = 15
    const cell = size / cells
    let state = hashSeed(seed || "adkit-qr")
    const nextBit = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return (state >>> 28) & 1
    }
    ctx.save()
    ctx.fillStyle = "#FFFFFF"
    rrect(ctx, x - 8, y - 8, size + 16, size + 16, 12)
    ctx.fill()
    ctx.fillStyle = "#0B0F19"

    const inFinder = (r, c) =>
      (r < 5 && c < 5) || (r < 5 && c >= cells - 5) || (r >= cells - 5 && c < 5)
    const drawFinder = (r0, c0) => {
      ctx.fillRect(x + c0 * cell, y + r0 * cell, 5 * cell, 5 * cell)
      ctx.fillStyle = "#FFFFFF"
      ctx.fillRect(x + (c0 + 1) * cell, y + (r0 + 1) * cell, 3 * cell, 3 * cell)
      ctx.fillStyle = "#0B0F19"
      ctx.fillRect(x + (c0 + 2) * cell, y + (r0 + 2) * cell, cell, cell)
    }
    drawFinder(0, 0)
    drawFinder(0, cells - 5)
    drawFinder(cells - 5, 0)

    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        if (inFinder(r, c)) continue
        if (nextBit()) ctx.fillRect(x + c * cell, y + r * cell, Math.ceil(cell), Math.ceil(cell))
      }
    }
    ctx.restore()
  }

  // 8. Full-Frame Commercial End-Card inside paid-ad safe area
  function endCard(ctx, W, H, t = 0, o = {}) {
    const enter = easeOutCubic(o.enter ?? 1)
    if (enter <= 0.005) return
    const safeMode = o.safeMode ?? "ad"
    const vp = window.LAYOUT ? window.LAYOUT.viewport(W, H, safeMode) : {
      vertical: H > W * 1.1,
      square: W <= H * 1.1 && H <= W * 1.1,
      safe: { left: W * 0.06, top: H * 0.1, right: W * 0.94, bottom: H * 0.72, w: W * 0.88, h: H * 0.62, cx: W / 2, cy: H * 0.41 },
    }
    const { safe } = vp
    const accent = o.accent ?? "#FF3B5C"
    const headline = String(o.headline ?? "")
    const offer = String(o.offer ?? "")
    const ctaLabel = String(o.ctaLabel ?? "สั่งซื้อเลย")
    const contact = String(o.contact ?? "")
    const logo = o.logo !== undefined ? o.logo : window.VIDEO_LOGO || window.LOGO

    ctx.save()
    ctx.globalAlpha = enter

    // Subtle dark scrim behind end-card if requested
    if (o.backdrop !== false) {
      ctx.fillStyle = o.backdropColor ?? "rgba(7, 10, 18, 0.84)"
      ctx.fillRect(0, 0, W, H)
    }

    let cursorY = safe.top + safe.h * 0.08

    // Brand logo
    if (logo && logo.naturalWidth > 0) {
      const logoH = clamp(Math.round(safe.h * 0.14), 56, 110)
      const logoW = Math.min(safe.w * 0.5, (logo.naturalWidth / logo.naturalHeight) * logoH)
      ctx.drawImage(logo, safe.cx - logoW / 2, cursorY, logoW, logoH)
      cursorY += logoH + Math.round(safe.h * 0.05)
    }

    // Headline
    if (headline) {
      const maxSz = vp.vertical ? 64 : vp.square ? 54 : 52
      const sz = fitFont(ctx, headline, maxSz, 24, safe.w * 0.92, 800, "display")
      ctx.font = fontFor(headline, 800, sz, "display")
      ctx.fillStyle = o.textColor ?? "#FFFFFF"
      ctx.textAlign = "center"
      ctx.textBaseline = "top"
      ctx.fillText(headline, safe.cx, cursorY, safe.w * 0.94)
      cursorY += sz * 1.25
    }

    // Offer / subline
    if (offer) {
      const maxSz = vp.vertical ? 34 : 28
      const sz = fitFont(ctx, offer, maxSz, 16, safe.w * 0.9, 600, "body")
      ctx.font = fontFor(offer, 600, sz, "body")
      ctx.fillStyle = o.mutedColor ?? "#CBD5E1"
      ctx.textAlign = "center"
      ctx.textBaseline = "top"
      ctx.fillText(offer, safe.cx, cursorY, safe.w * 0.92)
      cursorY += sz * 1.5
    }

    // Optional promo code box
    if (o.code) {
      const cw = Math.min(safe.w * 0.82, 420)
      const ch = vp.vertical ? 92 : 78
      promoCode(ctx, safe.cx, cursorY + ch / 2, o.code, t, {
        label: o.codeLabel ?? (THAI_RE.test(ctaLabel) ? "ใช้โค้ดส่วนลด" : "PROMO CODE"),
        accent: o.codeAccent ?? "#FFE600",
        width: cw,
        height: ch,
        enter,
      })
      cursorY += ch + 28
    }

    // Optional QR code (real image or deterministic placeholder)
    if (o.qrImg || o.qrSeed) {
      const qSize = clamp(Math.round(safe.h * 0.19), 84, 150)
      const qx = safe.cx - qSize / 2
      const qy = cursorY
      if (o.qrImg && o.qrImg.naturalWidth > 0) {
        ctx.fillStyle = "#FFFFFF"
        rrect(ctx, qx - 8, qy - 8, qSize + 16, qSize + 16, 12)
        ctx.fill()
        ctx.drawImage(o.qrImg, qx, qy, qSize, qSize)
      } else {
        drawQrPlaceholder(ctx, qx, qy, qSize, o.qrSeed)
      }
      cursorY += qSize + 28
    }

    // Pulsing CTA pill button
    const btnText = `${ctaLabel} →`
    const btnSz = vp.vertical ? 32 : 26
    const btnW = Math.min(safe.w * 0.86, Math.max(260, ctx.measureText(btnText).width + 120))
    const btnH = vp.vertical ? 74 : 62
    const btnY = Math.min(cursorY + btnH / 2, safe.bottom - (contact ? 54 : 24) - btnH / 2)
    promoBadge(ctx, safe.cx, btnY, btnText, t, {
      bg: accent,
      fg: "#FFFFFF",
      fontSize: btnSz,
      minW: btnW,
      padY: Math.round((btnH - btnSz) / 2),
      pulse: true,
      enter,
    })

    // Contact / URL footer
    if (contact) {
      const cSz = fitFont(ctx, contact, vp.vertical ? 24 : 20, 13, safe.w * 0.92, 600, "mono")
      ctx.font = fontFor(contact, 600, cSz, "mono")
      ctx.fillStyle = "#94A3B8"
      ctx.textAlign = "center"
      ctx.textBaseline = "top"
      ctx.fillText(contact, safe.cx, btnY + btnH / 2 + 18, safe.w * 0.94)
    }

    ctx.restore()
  }

  window.ADKIT = {
    packshot,
    priceSlash,
    promoBadge,
    promoCode,
    reviewCard,
    beforeAfter,
    countdownBar,
    endCard,
    fontFor,
  }
})()
