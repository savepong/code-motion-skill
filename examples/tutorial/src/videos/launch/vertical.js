// 9:16 portrait cut of the Product Launch Reveal video for Reels, Shorts, and TikTok.
;(function () {
  'use strict'
  window.VIDEOS = window.VIDEOS || {}
  window.VIDEOS['launch-vertical'] = {
    ...window.VIDEOS.launch,
    width: 1080,
    height: 1920,
    voice: 'launch-voice.mp3',
    score: window.LAUNCH_SCORE || window.VIDEOS.launch?.score,
  }

  // __SAFE_FRAME_WRAPPED__
  if (typeof window !== 'undefined' && window.VIDEOS) {
    for (const _sid of ["launch-vertical"]) {
      const _ent = window.VIDEOS[_sid]
      if (!_ent || typeof _ent.draw !== 'function') continue
      const _prevDraw = _ent.draw
      window.VIDEOS[_sid] = {
        ..._ent,
        captions: false,
        draw(ctx, W, Hh, t, variant) {
          const vp = window.LAYOUT ? window.LAYOUT.viewport(W, Hh) : null
          if (!vp) return _prevDraw(ctx, W, Hh, t, variant)
          ctx.fillStyle = "#08080c"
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
