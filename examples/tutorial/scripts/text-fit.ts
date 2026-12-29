/**
 * Word-boundary text fitting for on-screen copy (headlines, bullets, titles).
 *
 * `String.slice(0, n)` cuts words in half ("Rewrite Any App in Ru"). These helpers
 * only ever cut between words, using `Intl.Segmenter` so scripts without spaces
 * (Thai) also break at real word boundaries.
 */

const WORD_SEGMENTER = new Intl.Segmenter(undefined, { granularity: "word" })

// Characters that read as broken when left dangling at the end of a cut line.
const TRAILING_JUNK_RE = /[\s\-–—:;,|/&·(\[{]+$/u

/**
 * Truncate `text` to at most `maxLen` characters without splitting a word.
 *
 * - Text that already fits is returned trimmed and otherwise unchanged.
 * - Never returns a partial word, trailing whitespace, or a dangling separator.
 * - If even the first word is longer than `maxLen`, that single word is hard-cut
 *   (the only way to honour the limit).
 */
export function truncateWords(text: string, maxLen: number): string {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim()
  if (maxLen <= 0) return ""
  if (clean.length <= maxLen) return clean

  // Prefer a space boundary: keeps hyphenated compounds ("pre-position") whole.
  const head = clean.slice(0, maxLen + 1)
  const lastSpace = head.lastIndexOf(" ")
  let out = ""
  if (lastSpace >= Math.ceil(maxLen / 2)) {
    out = clean.slice(0, lastSpace)
  } else {
    // Long unspaced runs (Thai, CJK): fall back to dictionary word boundaries.
    for (const { segment } of WORD_SEGMENTER.segment(clean)) {
      if (out.length + segment.length > maxLen) break
      out += segment
    }
  }
  out = out.replace(TRAILING_JUNK_RE, "")
  for (let trimmed = out; ; ) {
    trimmed = trimmed.replace(DANGLING_WORD_RE, "").replace(TRAILING_JUNK_RE, "")
    if (trimmed === out || !trimmed) break
    out = trimmed
  }
  if (!out) return clean.slice(0, maxLen).trim()
  return out
}

// Function words that leave a cut line hanging ("…scales or", "…App in").
const DANGLING_WORD_RE =
  /\s+(?:a|an|and|as|at|by|for|from|in|into|is|of|on|or|the|this|that|to|using|via|vs|with|without|its|their|your|our)$/i

const QUESTION_LEAD_RE = /^(how|why|what|when|where|who|which)\b/i

/**
 * Opening narration for the template explainer. Avoids "Here is how How Netflix…"
 * when the topic is already phrased as a how/why question.
 */
export function templateHookNarration(topic: string): string {
  const t = String(topic ?? "").trim().replace(/[.?!]+$/, "")
  if (QUESTION_LEAD_RE.test(t)) {
    return `${t}? Here is what actually happens under the hood, in thirty seconds.`
  }
  return `Here is how ${t} actually works under the hood in thirty seconds.`
}
