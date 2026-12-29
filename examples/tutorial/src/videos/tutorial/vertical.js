// 9:16 cut of the tutorial for TikTok, Reels and Shorts: same drawing and score, portrait canvas.
// Manga panels already display full dialogue/narration boxes, so disable redundant bottom captions on portrait.
;(function () {
  window.VIDEOS['tutorial-vertical'] = { ...window.VIDEOS.tutorial, width: 1080, height: 1920, captions: false }
})()
