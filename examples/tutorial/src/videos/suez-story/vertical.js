// 9:16 portrait cut of the Suez Canal Editorial Documentary Map demo (Reels / Shorts / TikTok).
;(function () {
  'use strict'
  window.VIDEOS = window.VIDEOS || {}
  window.VIDEOS['suez-story-vertical'] = {
    ...window.VIDEOS['suez-story'],
    width: 1080,
    height: 1920,
  }

  // __SAFE_FRAME_WRAPPED__
  if (typeof window !== 'undefined' && window.VIDEOS) {
    for (const _sid of ["suez-story-vertical"]) {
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
