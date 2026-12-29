import { getRemotionEnvironment, staticFile } from "remotion"

const SKIN_STYLE_ID = "code-motion-remotion-skin"
const SKIN_FAVICON_ID = "code-motion-remotion-favicon"

// Remotion Studio v4 defines its palette under `:where(:root)` (zero specificity)
// specifically so project themes can override `--remotion-studio-*` tokens cleanly,
// including canvas-drawn elements like the timeline ruler via `resolveStudioColor`.
// Values below mirror Code Motion Studio (`studio/src/styles.css`).
export const CODE_MOTION_STUDIO_SKIN_CSS = `
:root {
  /* Core Broadcast Deck Surfaces */
  --remotion-studio-black: #0b0d10;
  --remotion-studio-white: #f2efe9;
  --remotion-studio-red: #ff4d2e;
  --remotion-studio-transparent: transparent;
  --remotion-studio-current-color: currentColor;

  --remotion-studio-background: #11151b;
  --remotion-studio-background-transparent: rgba(17, 21, 27, 0);
  --remotion-studio-input-background: #0d1015;
  --remotion-studio-tab-hover-background: #1c232d;

  /* Warm Broadcast Ink & Rulers */
  --remotion-studio-light-color: #d7dee8;
  --remotion-studio-light-text: #a8b3c2;
  --remotion-studio-light-gray: #a8b3c2;
  --remotion-studio-ruler-color: #6e7b8c;
  --remotion-studio-computed-value-color: rgba(168, 179, 194, 0.55);
  --remotion-studio-keyboard-shortcut-key-color: #f2efe9;
  --remotion-studio-text-selection-background: rgba(255, 77, 46, 0.38);

  /* Crisp Slate Hairlines & Splitters */
  --remotion-studio-line-color: #252d3a;
  --remotion-studio-splitter-color: #252d3a;
  --remotion-studio-timeline-track-separator: #161b23;

  /* Alpha Ramp (Warm Bone & Obsidian) */
  --remotion-studio-white-alpha-05: rgba(242, 239, 233, 0.05);
  --remotion-studio-white-alpha-06: rgba(242, 239, 233, 0.06);
  --remotion-studio-white-alpha-08: rgba(242, 239, 233, 0.08);
  --remotion-studio-white-alpha-10: rgba(242, 239, 233, 0.1);
  --remotion-studio-white-alpha-12: rgba(242, 239, 233, 0.12);
  --remotion-studio-white-alpha-15: rgba(242, 239, 233, 0.15);
  --remotion-studio-white-alpha-20: rgba(242, 239, 233, 0.2);
  --remotion-studio-white-alpha-25: rgba(242, 239, 233, 0.25);
  --remotion-studio-white-alpha-30: rgba(242, 239, 233, 0.3);
  --remotion-studio-white-alpha-35: rgba(242, 239, 233, 0.35);
  --remotion-studio-white-alpha-40: rgba(242, 239, 233, 0.4);
  --remotion-studio-white-alpha-45: rgba(242, 239, 233, 0.45);
  --remotion-studio-white-alpha-50: rgba(242, 239, 233, 0.5);
  --remotion-studio-white-alpha-60: rgba(242, 239, 233, 0.6);
  --remotion-studio-white-alpha-70: rgba(242, 239, 233, 0.7);
  --remotion-studio-white-alpha-72: rgba(242, 239, 233, 0.72);
  --remotion-studio-white-alpha-80: rgba(242, 239, 233, 0.8);
  --remotion-studio-white-alpha-90: rgba(242, 239, 233, 0.9);

  --remotion-studio-black-alpha-22: rgba(7, 9, 12, 0.28);
  --remotion-studio-black-alpha-28: rgba(7, 9, 12, 0.34);
  --remotion-studio-black-alpha-30: rgba(7, 9, 12, 0.38);
  --remotion-studio-black-alpha-40: rgba(7, 9, 12, 0.48);
  --remotion-studio-black-alpha-50: rgba(7, 9, 12, 0.58);
  --remotion-studio-black-alpha-60: rgba(7, 9, 12, 0.68);
  --remotion-studio-black-alpha-80: rgba(7, 9, 12, 0.84);
  --remotion-studio-black-alpha-85: rgba(7, 9, 12, 0.88);
  --remotion-studio-black-alpha-90: rgba(7, 9, 12, 0.94);

  /* Signal Orange-Red Brand & Telemetry Cyan Interactive Accents */
  --remotion-studio-blue: #ff4d2e;
  --remotion-studio-primary-button-background: #ff4d2e;
  --remotion-studio-blue-hovered: #ff694e;
  --remotion-studio-blue-disabled: #5c261e;
  --remotion-studio-interactive-text: #38bdf8;
  --remotion-studio-info-blue: #38bdf8;
  --remotion-studio-info-blue-background: rgba(56, 189, 248, 0.14);
  --remotion-studio-info-blue-border-color: rgba(56, 189, 248, 0.42);
  --remotion-studio-error-link-color: #38bdf8;
  --remotion-studio-focus-color: #ff4d2e;

  /* Status, Alerts & Modals */
  --remotion-studio-fail-color: #ff4d2e;
  --remotion-studio-warning-color: #ffb020;
  --remotion-studio-server-disconnected-background: #ff4d2e;
  --remotion-studio-notification-background: #161b23;
  --remotion-studio-render-status-background: #161b23;
  --remotion-studio-error-code-frame-background: #0b0d10;
  --remotion-studio-error-code-frame-line-background: #161b23;
  --remotion-studio-font-family-error-color: #ff8a75;

  /* Broadcast Timeline & Guides */
  --remotion-studio-timeline-background-color: #0b0d10;
  --remotion-studio-timeline-negative-start-background-color: #161b23;
  --remotion-studio-timeline-negative-start-border-color: #252d3a;
  --remotion-studio-timeline-selected-background-color: #1c232d;
  --remotion-studio-timeline-selected-label-background-color: #a8b3c2;
  --remotion-studio-timeline-blue: #38bdf8;
  --remotion-studio-timeline-playhead-color: #ff4d2e;
  --remotion-studio-timeline-drop-blue-alpha-12: rgba(56, 189, 248, 0.12);
  --remotion-studio-timeline-drop-blue-alpha-16: rgba(56, 189, 248, 0.16);
  --remotion-studio-timeline-drop-blue-alpha-75: rgba(56, 189, 248, 0.75);
  --remotion-studio-timeline-marquee-blue-alpha-16: rgba(255, 77, 46, 0.16);
  --remotion-studio-timeline-marquee-blue-alpha-75: rgba(255, 77, 46, 0.75);
  --remotion-studio-easing-selected-background: rgba(255, 77, 46, 0.18);
  --remotion-studio-unselected-guide: rgba(255, 77, 46, 0.45);
  --remotion-studio-selected-guide: #ff4d2e;
  --remotion-studio-selected-outline-snap-color: #b8ff3b;

  /* Media Track Gradients (Lime Audio / Violet Video / Amber Captions) */
  --remotion-studio-timeline-audio-gradient: linear-gradient(180deg, #3f7d1c 0%, #2a5912 100%);
  --remotion-studio-timeline-video-gradient: linear-gradient(180deg, #6d4ec7 0%, #5238a3 100%);
  --remotion-studio-timeline-captions-gradient: linear-gradient(180deg, #c27812 0%, #965909 100%);

  /* Code / Props Syntax Highlighting */
  --remotion-studio-prism-text-color: #f2efe9;
  --remotion-studio-prism-background: #0d1015;
  --remotion-studio-prism-inline-color: #ff4d2e;
  --remotion-studio-prism-keyword-color: #38bdf8;
  --remotion-studio-prism-variable-color: #f2efe9;
  --remotion-studio-prism-comment-color: #6e7b8c;
  --remotion-studio-prism-number-color: #b8ff3b;
  --remotion-studio-prism-string-color: #ffb020;
  --remotion-studio-prism-control-flow-color: #a78bfa;
  --remotion-studio-prism-function-color: #38bdf8;
  --remotion-studio-prism-regex-color: #ff4d2e;
  --remotion-studio-prism-class-name-color: #b8ff3b;
  --remotion-studio-prism-selector-color: #ffb020;
  --remotion-studio-prism-line-highlight-background: rgba(255, 176, 32, 0.14);
  --remotion-studio-prism-line-highlight-border-color: #ffb020;
}

html[data-remotion-high-contrast] {
  --remotion-studio-background: #0b0d10;
  --remotion-studio-background-transparent: rgba(11, 13, 16, 0);
  --remotion-studio-input-background: #07090c;
  --remotion-studio-light-text: #f2efe9;
  --remotion-studio-computed-value-color: #f2efe9;
  --remotion-studio-interactive-text: #7dd3fc;
  --remotion-studio-primary-button-background: #ff4d2e;
  --remotion-studio-ruler-color: #d7dee8;
  --remotion-studio-line-color: #4b586e;
  --remotion-studio-splitter-color: #4b586e;
  --remotion-studio-timeline-track-separator: #364152;
  --remotion-studio-focus-color: #b8ff3b;
  --remotion-studio-info-blue: #7dd3fc;
}

/* Broadcast Control Room Typography & Subtle Chrome Polish (Studio shell only) */
body,
.css-reset,
.css-reset * {
  font-family: "IBM Plex Mono", "Kanit", -apple-system, BlinkMacSystemFont, sans-serif;
  -webkit-font-smoothing: antialiased;
}

/* Subtle 2px Signal Broadcast Rail at the top of the viewport */
body::after {
  content: "";
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: linear-gradient(90deg, #ff4d2e 0%, #ff4d2e 28%, rgba(56, 189, 248, 0.55) 70%, transparent 100%);
  pointer-events: none;
  z-index: 99999;
}

/* Match Code Motion Studio's monospace technical density in sidebar & inspector */
.__remotion-composition-selector-item,
.__remotion-inspector-section-title,
.__remotion-default-props-editor-label {
  font-family: "IBM Plex Mono", "Kanit", monospace !important;
  letter-spacing: 0.01em;
}

/* Dark obsidian scrollbars */
::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}

::-webkit-scrollbar-track {
  background: #0b0d10;
}

::-webkit-scrollbar-thumb {
  background: #252d3a;
  border-radius: 3px;
}

::-webkit-scrollbar-thumb:hover {
  background: #364152;
}
`.trim()

const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#0b0d10"/><rect x="1" y="1" width="30" height="30" rx="5" fill="none" stroke="#252d3a" stroke-width="1.5"/><circle cx="10" cy="10" r="3.5" fill="#ff4d2e"/><path d="M11 22V14.5L23 18.25L11 22Z" fill="#f2efe9"/></svg>`

export function applyCodeMotionStudioSkin(): void {
  if (typeof document === "undefined" || !document.head) return
  if (!getRemotionEnvironment().isStudio) return

  // Ensure self-hosted IBM Plex Mono / Kanit / Oswald fonts are available in Studio chrome
  const fontHref = staticFile("fonts/fonts.css")
  const hasFontSheet = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).some(
    (el) => el.getAttribute("href") === fontHref
  )
  if (!hasFontSheet) {
    const link = document.createElement("link")
    link.rel = "stylesheet"
    link.href = fontHref
    document.head.appendChild(link)
  }

  let styleEl = document.getElementById(SKIN_STYLE_ID) as HTMLStyleElement | null
  if (!styleEl) {
    styleEl = document.createElement("style")
    styleEl.id = SKIN_STYLE_ID
    document.head.appendChild(styleEl)
  }
  if (styleEl.textContent !== CODE_MOTION_STUDIO_SKIN_CSS) {
    styleEl.textContent = CODE_MOTION_STUDIO_SKIN_CSS
  }

  // Branded broadcast deck favicon
  if (!document.getElementById(SKIN_FAVICON_ID)) {
    const icon = document.createElement("link")
    icon.id = SKIN_FAVICON_ID
    icon.rel = "icon"
    icon.type = "image/svg+xml"
    icon.href = `data:image/svg+xml,${encodeURIComponent(FAVICON_SVG)}`
    document.head.appendChild(icon)
  }
}
