export type StudioListView =
  | "pipeline"
  | "calendar"
  | "performance"
  | "growth"
  | "budget"
  | "styles"
export type ProjectDetailTab = "review" | "workflow" | "performance" | "cost"

export type StudioRoute =
  | { kind: "view"; view: StudioListView }
  | { kind: "project"; projectId: string; tab: ProjectDetailTab }

export const STUDIO_LIST_VIEWS: readonly StudioListView[] = [
  "pipeline",
  "calendar",
  "performance",
  "growth",
  "budget",
  "styles",
]

export const PROJECT_DETAIL_TABS: readonly ProjectDetailTab[] = [
  "review",
  "workflow",
  "performance",
  "cost",
]

const VIEW_LABELS: Record<StudioListView, string> = {
  pipeline: "Pipeline",
  calendar: "Calendar",
  performance: "Performance",
  growth: "Growth & Ideas",
  budget: "Budget & Credits",
  styles: "Style Gallery",
}

const TAB_ALIASES: Record<string, ProjectDetailTab> = {
  review: "review",
  media: "review",
  workflow: "workflow",
  engine: "workflow",
  qa: "workflow",
  performance: "performance",
  cost: "cost",
  tokens: "cost",
}

const SAFE_ROUTE_PROJECT_ID_RE = /^[a-z0-9][a-z0-9-_]{0,64}$/i

export function getStudioViewLabel(view: StudioListView): string {
  return VIEW_LABELS[view]
}

export function normalizeStudioPathname(pathname: string): string {
  const clean = (pathname || "/").split(/[?#]/)[0] || "/"
  if (clean === "/" || clean === "/index.html") return "/"
  return clean.replace(/\/+$/, "") || "/"
}

export function matchStudioRoute(pathname: string): StudioRoute | null {
  const normalized = normalizeStudioPathname(pathname)
  if (normalized === "/") {
    return { kind: "view", view: "pipeline" }
  }

  const segments = normalized.slice(1).split("/")
  if (segments.length === 1) {
    const seg = segments[0]!.toLowerCase()
    if ((STUDIO_LIST_VIEWS as readonly string[]).includes(seg)) {
      return { kind: "view", view: seg as StudioListView }
    }
    return null
  }

  if (segments[0] === "projects" && (segments.length === 2 || segments.length === 3)) {
    let projectId: string
    try {
      projectId = decodeURIComponent(segments[1]!)
    } catch {
      return null
    }
    if (!SAFE_ROUTE_PROJECT_ID_RE.test(projectId)) return null

    if (segments.length === 2) {
      return { kind: "project", projectId, tab: "review" }
    }
    const tab = TAB_ALIASES[segments[2]!.toLowerCase()]
    if (!tab) return null
    return { kind: "project", projectId, tab }
  }

  return null
}

export function parseStudioRoute(pathname: string): StudioRoute {
  return matchStudioRoute(pathname) ?? { kind: "view", view: "pipeline" }
}

export function isSpaRoutePath(pathname: string): boolean {
  return matchStudioRoute(pathname) !== null
}

export function buildStudioPath(route: StudioRoute): string {
  if (route.kind === "view") {
    return route.view === "pipeline" ? "/pipeline" : `/${route.view}`
  }
  const encodedId = encodeURIComponent(route.projectId)
  if (route.tab === "review") {
    return `/projects/${encodedId}`
  }
  return `/projects/${encodedId}/${route.tab}`
}
