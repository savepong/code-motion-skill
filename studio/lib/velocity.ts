import type { MetricSnapshot, PlatformCode } from "./types"

/**
 * Estimated views a video had `hours` after publishing, read from saved metric snapshots.
 * Uses (publishedAt, 0 views) as the first point and interpolates linearly between the
 * snapshots on either side of the target time. Returns null when no snapshot was taken
 * at or after that age yet, so a guess is never extrapolated.
 */
export function viewsAtAge(
  snapshots: MetricSnapshot[],
  platform: PlatformCode,
  publishedAt: string | undefined,
  hours: number
): number | null {
  const published = publishedAt ? Date.parse(publishedAt) : Number.NaN
  if (!Number.isFinite(published)) return null
  const target = published + hours * 3_600_000

  const points = snapshots
    .filter((s) => s.platform === platform)
    .map((s) => ({ t: Date.parse(s.at), v: s.views }))
    .filter((p) => Number.isFinite(p.t) && p.t >= published)
    .sort((a, b) => a.t - b.t)

  const nextIdx = points.findIndex((p) => p.t >= target)
  if (nextIdx === -1) return null
  const next = points[nextIdx]
  const prev = nextIdx > 0 ? points[nextIdx - 1] : { t: published, v: 0 }
  if (next.t === prev.t) return next.v
  const ratio = (target - prev.t) / (next.t - prev.t)
  return Math.round(prev.v + (next.v - prev.v) * ratio)
}
