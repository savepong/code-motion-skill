import type { PlatformCode, ProjectRecord } from "./types"
import { ALL_PLATFORMS } from "./types"

export interface CalendarSlotInfo {
  dateKey: string // YYYY-MM-DD in local time
  iso: string
  timeLabel?: string // HH:mm in local time
  kind: "scheduled" | "published" | "target"
  isOverdue: boolean
  platforms: PlatformCode[]
}

export interface CalendarDayCell {
  dateKey: string // YYYY-MM-DD
  date: Date
  dayOfMonth: number
  dayOfWeek: number // 0 = Sun .. 6 = Sat
  inCurrentMonth: boolean
  isToday: boolean
  isPast: boolean
}

export interface WeeklyCadenceStats {
  weekStartKey: string
  weekEndKey: string
  scheduledCount: number
  publishedCount: number
  totalPlannedOrLive: number
  target: number
  pct: number
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0")
}

/**
 * Formats a Date into `YYYY-MM-DD` using local calendar year/month/day
 * so calendar cells never drift across day boundaries due to UTC conversion.
 */
export function formatLocalDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

export function formatLocalTimeHHmm(d: Date): string {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

export function parseDateKeyToLocalNoon(dateKey: string): Date {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return new Date()
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0)
}

/**
 * Combines a local `YYYY-MM-DD` date and `HH:mm` time into an ISO-8601 string
 * with explicit local timezone offset (e.g. `2026-12-10T19:00:00+07:00`).
 */
export function combineLocalDateAndTime(dateKey: string, timeHHmm = "19:00"): string {
  const dm = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!dm) return new Date().toISOString()
  const tm = timeHHmm.match(/^(\d{1,2}):(\d{2})/)
  const hh = tm ? Math.min(23, Math.max(0, Number(tm[1]))) : 19
  const mm = tm ? Math.min(59, Math.max(0, Number(tm[2]))) : 0
  const local = new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), hh, mm, 0, 0)
  const offsetMin = -local.getTimezoneOffset()
  const sign = offsetMin >= 0 ? "+" : "-"
  const absOffset = Math.abs(offsetMin)
  const offH = pad2(Math.floor(absOffset / 60))
  const offM = pad2(absOffset % 60)
  return `${dm[1]}-${dm[2]}-${dm[3]}T${pad2(hh)}:${pad2(mm)}:00${sign}${offH}:${offM}`
}

/**
 * Extracts `YYYY-MM-DD` and optional `HH:mm` in local time from an ISO string or date-only string.
 */
export function splitIsoToLocalDateTime(raw?: string | null): {
  dateKey: string
  timeHHmm?: string
} | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return { dateKey: trimmed }
  }
  const ts = Date.parse(trimmed)
  if (Number.isNaN(ts)) return null
  const d = new Date(ts)
  return {
    dateKey: formatLocalDateKey(d),
    timeHHmm: formatLocalTimeHHmm(d),
  }
}

/**
 * Formats a compact schedule label for badges on cards and chips (e.g. `DEC 08 · 19:00`).
 */
export function formatShortSlotLabel(raw?: string | null): string {
  const parsed = splitIsoToLocalDateTime(raw)
  if (!parsed) return ""
  const d = parseDateKeyToLocalNoon(parsed.dateKey)
  const month = d.toLocaleString("en-US", { month: "short" }).toUpperCase()
  const day = pad2(d.getDate())
  return parsed.timeHHmm ? `${month} ${day} · ${parsed.timeHHmm}` : `${month} ${day}`
}

/**
 * Resolves the primary calendar slot for a project (scheduled, published, or targetDate).
 */
export function getProjectCalendarSlot(
  project: ProjectRecord,
  now = new Date()
): CalendarSlotInfo | null {
  const todayKey = formatLocalDateKey(now)
  const nowMs = now.getTime()

  // 1. Published projects: use earliest/most recent publishedAt from performance or pipeline uploads
  if (project.status === "published") {
    const pubDates: string[] = []
    for (const p of ALL_PLATFORMS) {
      const pubAt = project.performance[p]?.publishedAt
      if (pubAt && !Number.isNaN(Date.parse(pubAt))) pubDates.push(pubAt)
    }
    for (const u of Object.values(project.pipelineUploads)) {
      if (u.status === "published" && u.at && !Number.isNaN(Date.parse(u.at))) {
        pubDates.push(u.at)
      }
    }
    pubDates.sort((a, b) => Date.parse(a) - Date.parse(b))
    const chosen = pubDates[0] ?? project.scheduledAt ?? project.targetDate
    if (!chosen) return null
    const split = splitIsoToLocalDateTime(chosen)
    if (!split) return null
    return {
      dateKey: split.dateKey,
      iso: chosen,
      timeLabel: split.timeHHmm,
      kind: "published",
      isOverdue: false,
      platforms:
        project.totals.platformsPublished.length > 0
          ? project.totals.platformsPublished
          : project.scheduledPlatforms?.length
            ? project.scheduledPlatforms
            : project.targetPlatforms,
    }
  }

  // 2. Scheduled timestamp (manual scheduledAt or pipeline upload scheduleAt)
  const pipelineSched = Object.values(project.pipelineUploads)
    .map((u) => u.scheduleAt)
    .filter((v): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v)))
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0]

  const schedIso = project.scheduledAt ?? pipelineSched
  if (schedIso) {
    const split = splitIsoToLocalDateTime(schedIso)
    if (split) {
      const ts = /^\d{4}-\d{2}-\d{2}$/.test(schedIso.trim())
        ? parseDateKeyToLocalNoon(split.dateKey).getTime()
        : Date.parse(schedIso)
      const isOverdue =
        project.status === "scheduled" &&
        (split.dateKey < todayKey || (!Number.isNaN(ts) && ts < nowMs))
      return {
        dateKey: split.dateKey,
        iso: schedIso,
        timeLabel: split.timeHHmm,
        kind: project.status === "scheduled" ? "scheduled" : "target",
        isOverdue,
        platforms: project.scheduledPlatforms?.length
          ? project.scheduledPlatforms
          : project.targetPlatforms,
      }
    }
  }

  // 3. Target date fallback
  if (project.targetDate) {
    const split = splitIsoToLocalDateTime(project.targetDate)
    if (split) {
      return {
        dateKey: split.dateKey,
        iso: project.targetDate,
        timeLabel: split.timeHHmm,
        kind: project.status === "scheduled" ? "scheduled" : "target",
        isOverdue: split.dateKey < todayKey,
        platforms: project.scheduledPlatforms?.length
          ? project.scheduledPlatforms
          : project.targetPlatforms,
      }
    }
  }

  return null
}

/**
 * Builds a 35- or 42-day month calendar grid (Monday-first by default for creator schedules).
 */
export function buildMonthGrid(
  year: number,
  monthIndex: number,
  now = new Date(),
  weekStartsOn: 0 | 1 = 1
): CalendarDayCell[] {
  const todayKey = formatLocalDateKey(now)
  const firstOfMonth = new Date(year, monthIndex, 1, 12, 0, 0, 0)
  const firstDow = firstOfMonth.getDay()
  const leadDays = (firstDow - weekStartsOn + 7) % 7
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()
  const totalCells = leadDays + daysInMonth > 35 ? 42 : 35

  const startDate = new Date(year, monthIndex, 1 - leadDays, 12, 0, 0, 0)
  const cells: CalendarDayCell[] = []
  for (let i = 0; i < totalCells; i++) {
    const d = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate() + i,
      12,
      0,
      0,
      0
    )
    const dateKey = formatLocalDateKey(d)
    cells.push({
      dateKey,
      date: d,
      dayOfMonth: d.getDate(),
      dayOfWeek: d.getDay(),
      inCurrentMonth: d.getMonth() === monthIndex && d.getFullYear() === year,
      isToday: dateKey === todayKey,
      isPast: dateKey < todayKey,
    })
  }
  return cells
}

/**
 * Builds a 7-day week grid containing `anchorDate` (Monday-first by default).
 */
export function buildWeekGrid(
  anchorDate: Date,
  now = new Date(),
  weekStartsOn: 0 | 1 = 1
): CalendarDayCell[] {
  const todayKey = formatLocalDateKey(now)
  const anchor = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate(), 12, 0, 0, 0)
  const offset = (anchor.getDay() - weekStartsOn + 7) % 7
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - offset, 12, 0, 0, 0)

  const cells: CalendarDayCell[] = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, 12, 0, 0, 0)
    const dateKey = formatLocalDateKey(d)
    cells.push({
      dateKey,
      date: d,
      dayOfMonth: d.getDate(),
      dayOfWeek: d.getDay(),
      inCurrentMonth: d.getMonth() === anchor.getMonth(),
      isToday: dateKey === todayKey,
      isPast: dateKey < todayKey,
    })
  }
  return cells
}

/**
 * Computes how many videos are scheduled or published within the week containing `anchorDate`.
 */
export function computeWeeklyCadence(
  projects: ProjectRecord[],
  weeklyTarget: number,
  anchorDate = new Date()
): WeeklyCadenceStats {
  const weekCells = buildWeekGrid(anchorDate, anchorDate, 1)
  const weekStartKey = weekCells[0].dateKey
  const weekEndKey = weekCells[6].dateKey

  let scheduledCount = 0
  let publishedCount = 0

  for (const p of projects) {
    const slot = getProjectCalendarSlot(p, anchorDate)
    if (!slot) continue
    if (slot.dateKey < weekStartKey || slot.dateKey > weekEndKey) continue
    if (p.status === "published") {
      publishedCount += 1
    } else if (p.status === "scheduled") {
      scheduledCount += 1
    }
  }

  const totalPlannedOrLive = scheduledCount + publishedCount
  const safeTarget = Math.max(1, weeklyTarget || 4)
  const pct = Math.min(100, Math.round((totalPlannedOrLive / safeTarget) * 100))

  return {
    weekStartKey,
    weekEndKey,
    scheduledCount,
    publishedCount,
    totalPlannedOrLive,
    target: safeTarget,
    pct,
  }
}
