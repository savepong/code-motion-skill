// 1:1 square cut of the Product Launch Reveal video for Instagram Feed, LinkedIn, and X.
;(function () {
  'use strict'
  window.VIDEOS = window.VIDEOS || {}
  window.VIDEOS['launch-square'] = {
    ...window.VIDEOS.launch,
    width: 1080,
    height: 1080,
    voice: 'launch-voice.mp3',
    score: window.LAUNCH_SCORE || window.VIDEOS.launch?.score,
  }
})()
