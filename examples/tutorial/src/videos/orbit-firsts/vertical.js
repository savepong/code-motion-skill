// 9:16 portrait cut of orbit-firsts (Reels / Shorts / TikTok).
// The timeline engine lays itself out natively for tall frames (the rule runs top to bottom), so this only changes the size.
;(function () {
  'use strict'
  // Copy property descriptors (not values) so the live duration getter carries over.
  const base = window.VIDEOS['orbit-firsts']
  window.VIDEOS['orbit-firsts-vertical'] = Object.defineProperties(
    { width: 1080, height: 1920 },
    Object.fromEntries(
      Object.entries(Object.getOwnPropertyDescriptors(base)).filter(([k]) => k !== 'width' && k !== 'height'),
    ),
  )
})()
