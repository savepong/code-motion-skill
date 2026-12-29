// 9:16 portrait cut of megacity-race (Reels / Shorts / TikTok).
// The data-chart engine lays itself out natively for tall frames, so this only changes the size.
;(function () {
  'use strict'
  window.VIDEOS = window.VIDEOS || {}
  // Copy property descriptors (not values) so the live duration getter carries over.
  const base = window.VIDEOS['megacity-race']
  window.VIDEOS['megacity-race-vertical'] = Object.defineProperties(
    { width: 1080, height: 1920 },
    Object.fromEntries(
      Object.entries(Object.getOwnPropertyDescriptors(base)).filter(([k]) => k !== 'width' && k !== 'height'),
    ),
  )
})()
