import type { PlatformCode } from "./schedule-social"

export type AudienceRegion = "auto" | "global" | "th" | "us" | "eu"
export type ResolvedAudience = Exclude<AudienceRegion, "auto">

export interface OptimalSlotSpec {
  utcHour: number
  utcMinute: number
  /** Preferred UTC days of week (0 = Sun .. 6 = Sat). */
  preferredDays: number[]
  reason: string
}

export interface ComputedPlatformSlot {
  platform: PlatformCode
  audience: ResolvedAudience
  iso: string
  utcLabel: string
  bangkokLabel: string
  reason: string
}

// 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
export const OPTIMAL_SLOTS: Record<ResolvedAudience, Record<PlatformCode, OptimalSlotSpec>> = {
  global: {
    yt: {
      utcHour: 16,
      utcMinute: 0,
      preferredDays: [2, 3, 4, 5, 6],
      reason: "Global US/EU evening ramp (indexed 1-2h ahead of peak)",
    },
    ig: {
      utcHour: 15,
      utcMinute: 0,
      preferredDays: [1, 2, 3, 4, 5],
      reason: "Global overlap: US morning/lunch + EU afternoon + SEA late evening",
    },
    fb: {
      utcHour: 15,
      utcMinute: 0,
      preferredDays: [2, 3, 4, 5, 6],
      reason: "Global midday/evening Reels peak",
    },
    tt: {
      utcHour: 15,
      utcMinute: 30,
      preferredDays: [1, 2, 3, 4, 5],
      reason: "Global weekday afternoon/evening scroll peak",
    },
    x: {
      utcHour: 14,
      utcMinute: 0,
      preferredDays: [1, 2, 3, 4, 5],
      reason: "US East 9 AM tech rush + EU mid-afternoon peak",
    },
    li: {
      utcHour: 14,
      utcMinute: 0,
      preferredDays: [2, 3, 4, 5],
      reason: "US East morning + EU work hours (skips weekends)",
    },
  },
  th: {
    yt: {
      utcHour: 11,
      utcMinute: 30,
      preferredDays: [0, 2, 3, 4, 5, 6],
      reason: "18:30 ICT — indexed ahead of 19:00-22:00 Thai evening peak",
    },
    ig: {
      utcHour: 12,
      utcMinute: 0,
      preferredDays: [0, 2, 3, 4, 5],
      reason: "19:00 ICT — Thai dinner/evening Reels peak",
    },
    fb: {
      utcHour: 12,
      utcMinute: 0,
      preferredDays: [0, 3, 4, 5, 6],
      reason: "19:00 ICT — peak Thai Facebook mobile scroll",
    },
    tt: {
      utcHour: 12,
      utcMinute: 30,
      preferredDays: [0, 1, 2, 3, 4, 5],
      reason: "19:30 ICT — peak Thai TikTok watch velocity",
    },
    x: {
      utcHour: 12,
      utcMinute: 30,
      preferredDays: [1, 2, 3, 4, 5],
      reason: "19:30 ICT — Thai evening trending window",
    },
    li: {
      utcHour: 2,
      utcMinute: 30,
      preferredDays: [2, 3, 4, 5],
      reason: "09:30 ICT — Thai/APAC morning office hours (skips weekends)",
    },
  },
  us: {
    yt: {
      utcHour: 18,
      utcMinute: 0,
      preferredDays: [2, 3, 4, 5, 6],
      reason: "1:00 PM EST / 10:00 AM PST — indexed before US evening peak",
    },
    ig: {
      utcHour: 17,
      utcMinute: 0,
      preferredDays: [1, 2, 3, 4, 5],
      reason: "12:00 PM EST / 9:00 AM PST — US lunch & morning peak",
    },
    fb: {
      utcHour: 17,
      utcMinute: 0,
      preferredDays: [2, 3, 4, 5, 6],
      reason: "12:00 PM EST — US midday Reels peak",
    },
    tt: {
      utcHour: 19,
      utcMinute: 0,
      preferredDays: [1, 2, 3, 4, 5],
      reason: "2:00 PM EST / 11:00 AM PST — US afternoon TikTok surge",
    },
    x: {
      utcHour: 14,
      utcMinute: 30,
      preferredDays: [1, 2, 3, 4, 5],
      reason: "9:30 AM EST — US morning news & tech feed",
    },
    li: {
      utcHour: 15,
      utcMinute: 0,
      preferredDays: [2, 3, 4, 5],
      reason: "10:00 AM EST — US core office hours (skips weekends)",
    },
  },
  eu: {
    yt: {
      utcHour: 15,
      utcMinute: 0,
      preferredDays: [2, 3, 4, 5, 6],
      reason: "4:00 PM CET / 3:00 PM GMT — ahead of EU evening prime time",
    },
    ig: {
      utcHour: 12,
      utcMinute: 0,
      preferredDays: [1, 2, 3, 4, 5],
      reason: "1:00 PM CET — EU lunch scroll",
    },
    fb: {
      utcHour: 13,
      utcMinute: 0,
      preferredDays: [2, 3, 4, 5, 6],
      reason: "2:00 PM CET — EU early afternoon peak",
    },
    tt: {
      utcHour: 16,
      utcMinute: 0,
      preferredDays: [1, 2, 3, 4, 5],
      reason: "5:00 PM CET — EU post-work TikTok wave",
    },
    x: {
      utcHour: 9,
      utcMinute: 30,
      preferredDays: [1, 2, 3, 4, 5],
      reason: "10:30 AM CET — EU morning feed peak",
    },
    li: {
      utcHour: 9,
      utcMinute: 0,
      preferredDays: [2, 3, 4, 5],
      reason: "10:00 AM CET — EU morning work hours (skips weekends)",
    },
  },
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const

export function parseAudienceRegion(raw?: string): AudienceRegion {
  const norm = raw?.trim().toLowerCase()
  if (!norm || norm === "auto") return "auto"
  if (norm === "global" || norm === "world" || norm === "worldwide" || norm === "en") return "global"
  if (norm === "th" || norm === "thailand" || norm === "sea" || norm === "ict") return "th"
  if (norm === "us" || norm === "usa" || norm === "na") return "us"
  if (norm === "eu" || norm === "europe" || norm === "uk") return "eu"
  throw new Error(`Unknown --audience "${raw}". Supported: auto, global, th, us, eu.`)
}

export function resolveAudience(audience: AudienceRegion, contentLang?: "en" | "th"): ResolvedAudience {
  if (audience !== "auto") return audience
  return contentLang === "th" ? "th" : "global"
}

export function formatUtcAndBangkok(date: Date): { utcLabel: string; bangkokLabel: string } {
  const pad = (n: number) => String(n).padStart(2, "0")
  const utcDay = DAY_NAMES[date.getUTCDay()]
  const utcLabel = `${utcDay} ${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`

  // ICT is fixed UTC+7 (no DST)
  const ict = new Date(date.getTime() + 7 * 3600 * 1000)
  const ictDay = DAY_NAMES[ict.getUTCDay()]
  const bangkokLabel = `${ictDay} ${ict.getUTCFullYear()}-${pad(ict.getUTCMonth() + 1)}-${pad(ict.getUTCDate())} ${pad(ict.getUTCHours())}:${pad(ict.getUTCMinutes())} ICT`

  return { utcLabel, bangkokLabel }
}

export function computeOptimalSlot(
  platform: PlatformCode,
  opts: {
    audience: ResolvedAudience
    now?: Date
    dayOffset?: number
    minLeadMinutes?: number
  }
): ComputedPlatformSlot {
  const spec = OPTIMAL_SLOTS[opts.audience][platform]
  const now = opts.now ?? new Date()
  const minLeadMs = (opts.minLeadMinutes ?? 30) * 60 * 1000
  const earliestMs = now.getTime() + minLeadMs
  const dayOffset = Math.max(0, Math.floor(opts.dayOffset ?? 0))

  // Start from UTC date at (now + dayOffset days) with target UTC hour & minute
  const candidate = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + dayOffset,
      spec.utcHour,
      spec.utcMinute,
      0,
      0
    )
  )

  // If the slot is too close or already passed, push to next day
  if (candidate.getTime() < earliestMs) {
    candidate.setUTCDate(candidate.getUTCDate() + 1)
  }

  // Advance until the UTC weekday matches one of the platform's preferred days (up to 7 days safety bound)
  for (let i = 0; i < 7; i++) {
    if (spec.preferredDays.includes(candidate.getUTCDay())) {
      break
    }
    candidate.setUTCDate(candidate.getUTCDate() + 1)
  }

  const { utcLabel, bangkokLabel } = formatUtcAndBangkok(candidate)
  return {
    platform,
    audience: opts.audience,
    iso: candidate.toISOString(),
    utcLabel,
    bangkokLabel,
    reason: spec.reason,
  }
}

export function computeOptimalSchedulePlan(
  platforms: PlatformCode[],
  opts: {
    audience: AudienceRegion
    contentLang?: "en" | "th"
    now?: Date
    dayOffset?: number
    minLeadMinutes?: number
  }
): Record<PlatformCode, ComputedPlatformSlot> {
  const resolved = resolveAudience(opts.audience, opts.contentLang)
  const plan = {} as Record<PlatformCode, ComputedPlatformSlot>
  for (const platform of platforms) {
    plan[platform] = computeOptimalSlot(platform, {
      audience: resolved,
      now: opts.now,
      dayOffset: opts.dayOffset,
      minLeadMinutes: opts.minLeadMinutes,
    })
  }
  return plan
}

// ---------------------------------------------------------------------------
// Fixed-time daily series slots (`--schedule daily --at 19:30 --tz ICT`)
// ---------------------------------------------------------------------------

export const DEFAULT_DAILY_TIME = "19:30"
export const DEFAULT_DAILY_TZ = "ICT"

export interface DailyTime {
  hour: number
  minute: number
}

export interface FixedTimeZone {
  /** Minutes east of UTC (ICT = +420). */
  offsetMinutes: number
  label: string
}

/** Fixed-offset zones only (no DST), so a daily slot never drifts by an hour. */
const NAMED_FIXED_ZONES: Record<string, number> = {
  UTC: 0,
  GMT: 0,
  Z: 0,
  ICT: 7 * 60,
  BKK: 7 * 60,
  "ASIA/BANGKOK": 7 * 60,
}

export function parseDailyTime(raw: string = DEFAULT_DAILY_TIME): DailyTime {
  const match = /^(\d{1,2}):(\d{2})$/.exec(raw.trim())
  const hour = match ? Number(match[1]) : Number.NaN
  const minute = match ? Number(match[2]) : Number.NaN
  if (!(hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59)) {
    throw new Error(`Invalid --at "${raw}". Expected 24h HH:MM, e.g. 19:30.`)
  }
  return { hour, minute }
}

export function parseFixedTimeZone(raw: string = DEFAULT_DAILY_TZ): FixedTimeZone {
  const norm = raw.trim().toUpperCase()
  const named = NAMED_FIXED_ZONES[norm]
  if (named !== undefined) return { offsetMinutes: named, label: norm === "Z" ? "UTC" : norm }

  const match = /^(?:UTC|GMT)?([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(norm)
  if (match) {
    const sign = match[1] === "-" ? -1 : 1
    const hours = Number(match[2])
    const minutes = Number(match[3] ?? "0")
    if (hours <= 14 && minutes <= 59) {
      const pad = (n: number) => String(n).padStart(2, "0")
      return { offsetMinutes: sign * (hours * 60 + minutes), label: `UTC${match[1]}${pad(hours)}:${pad(minutes)}` }
    }
  }
  throw new Error(`Invalid --tz "${raw}". Use ICT, UTC, or a fixed offset such as +07:00.`)
}

/**
 * Next HH:MM (in `tz`) at least `minLeadMinutes` from `now`, then `dayOffset` days later.
 * Unlike computeOptimalSlot it never skips weekdays, so episode N lands exactly on day N.
 */
export function computeDailySlotIso(opts: {
  at: DailyTime
  tz: FixedTimeZone
  now?: Date
  dayOffset?: number
  minLeadMinutes?: number
}): string {
  const now = opts.now ?? new Date()
  const earliestMs = now.getTime() + (opts.minLeadMinutes ?? 30) * 60 * 1000
  const offsetMs = opts.tz.offsetMinutes * 60 * 1000
  const localNow = new Date(now.getTime() + offsetMs)

  const candidate = new Date(
    Date.UTC(localNow.getUTCFullYear(), localNow.getUTCMonth(), localNow.getUTCDate(), opts.at.hour, opts.at.minute) -
      offsetMs
  )
  if (candidate.getTime() < earliestMs) candidate.setUTCDate(candidate.getUTCDate() + 1)
  candidate.setUTCDate(candidate.getUTCDate() + Math.max(0, Math.floor(opts.dayOffset ?? 0)))
  return candidate.toISOString()
}

export function computeDailySchedulePlan(
  platforms: PlatformCode[],
  opts: {
    audience: AudienceRegion
    contentLang?: "en" | "th"
    at?: string
    tz?: string
    now?: Date
    dayOffset?: number
    minLeadMinutes?: number
  }
): Record<PlatformCode, ComputedPlatformSlot> {
  const at = parseDailyTime(opts.at)
  const tz = parseFixedTimeZone(opts.tz)
  const iso = computeDailySlotIso({ at, tz, now: opts.now, dayOffset: opts.dayOffset, minLeadMinutes: opts.minLeadMinutes })
  const { utcLabel, bangkokLabel } = formatUtcAndBangkok(new Date(iso))
  const pad = (n: number) => String(n).padStart(2, "0")
  const reason = `Fixed daily series slot ${pad(at.hour)}:${pad(at.minute)} ${tz.label}`
  const audience = resolveAudience(opts.audience, opts.contentLang)

  const plan = {} as Record<PlatformCode, ComputedPlatformSlot>
  for (const platform of platforms) {
    plan[platform] = { platform, audience, iso, utcLabel, bangkokLabel, reason }
  }
  return plan
}

export type ScheduleKeyword = "auto" | "daily"

export function parseScheduleKeyword(raw?: string): ScheduleKeyword | undefined {
  const norm = raw?.trim().toLowerCase()
  return norm === "auto" || norm === "daily" ? norm : undefined
}

export interface ResolvedSchedulePlan {
  mode: ScheduleKeyword
  title: string
  plan: Record<PlatformCode, ComputedPlatformSlot>
}

/**
 * Turns a `--schedule auto|daily` keyword into per-platform slots.
 * Returns null for a literal ISO timestamp (or no schedule), which callers pass through as-is.
 */
export function resolveSchedulePlan(
  rawSchedule: string | undefined,
  platforms: PlatformCode[],
  opts: {
    audience: AudienceRegion
    contentLang?: "en" | "th"
    at?: string
    tz?: string
    now?: Date
    dayOffset?: number
  }
): ResolvedSchedulePlan | null {
  const mode = parseScheduleKeyword(rawSchedule)
  if (mode === "daily") {
    const plan = computeDailySchedulePlan(platforms, opts)
    return { mode, title: `DAILY FIXED-TIME SCHEDULE (${Object.values(plan)[0]?.reason ?? ""})`, plan }
  }
  if (mode === "auto") {
    const plan = computeOptimalSchedulePlan(platforms, opts)
    const aud = Object.values(plan)[0]?.audience ?? opts.audience
    return { mode, title: `AUTO-OPTIMAL SCHEDULE (${aud.toUpperCase()})`, plan }
  }
  return null
}

export function formatSchedulePlanTable(
  plan: Partial<Record<PlatformCode, ComputedPlatformSlot>>,
  labels: Record<PlatformCode, { label: string }>,
  title = "AUTO-OPTIMAL GLOBAL SCHEDULE PLAN"
): string {
  const lines: string[] = [
    `📅 ${title}`,
    `--------------------------------------------------------------------`,
  ]
  for (const [key, slot] of Object.entries(plan) as [PlatformCode, ComputedPlatformSlot][]) {
    const name = labels[key]?.label ?? key.toUpperCase()
    lines.push(
      `  ${name.padEnd(11)} ${slot.utcLabel.padEnd(26)} | ${slot.bangkokLabel.padEnd(26)} (${slot.reason})`
    )
  }
  lines.push(`--------------------------------------------------------------------`)
  return lines.join("\n")
}
