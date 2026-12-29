import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { StyleMeta } from "../../lib/scanner"
import type { ProjectRecord } from "../../lib/types"

const SAFE_STYLE_ID_RE = /^[a-z0-9][a-z0-9-_]{0,63}$/i
const SAFE_PROJECT_ID_RE = /^[a-z0-9][a-z0-9-_]{0,64}$/i

export interface StyleDraftSeed {
  styleId: string
  title?: string
  hook?: string
  notes?: string
}

interface StyleGalleryViewProps {
  styles: StyleMeta[]
  projects: ProjectRecord[]
  onOpenProject: (projectId: string) => void
  onCreateProjectWithStyle: (seed: StyleDraftSeed) => void
}

export function StyleGalleryView({
  styles,
  projects,
  onOpenProject,
  onCreateProjectWithStyle,
}: StyleGalleryViewProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const customMetaRef = useRef<Map<string, { name: string; global: string }>>(new Map())
  const [mixIds, setMixIds] = useState<string[]>([])

  const builtInStyles = useMemo(() => styles.filter((s) => s.id !== "custom"), [styles])
  const styleById = useMemo(
    () => new Map(builtInStyles.map((s) => [s.id, s])),
    [builtInStyles]
  )
  const projectIdSet = useMemo(() => new Set(projects.map((p) => p.id)), [projects])

  const projectsByStyle = useMemo(() => {
    const map: Record<string, Array<{ id: string; title: string; hasMp4: boolean }>> = {}
    const push = (styleId: string, project: ProjectRecord) => {
      const list = map[styleId] ?? []
      if (list.some((item) => item.id === project.id)) return
      list.push({
        id: project.id,
        title: project.title,
        hasMp4: project.media.mp4s.length > 0,
      })
      map[styleId] = list
    }
    for (const p of projects) {
      if (p.style && p.style !== "custom") {
        push(p.style, p)
      }
      if (p.id === "asia-gdp-map") {
        push("satellite-mapcast", p)
      }
    }
    for (const key of Object.keys(map)) {
      map[key]!.sort((a, b) => Number(b.hasMp4) - Number(a.hasMp4) || a.id.localeCompare(b.id))
    }
    return map
  }, [projects])

  const resolveMeta = useCallback(
    (id: string) => {
      const known = styleById.get(id)
      if (known) return { name: known.name, global: known.global }
      return customMetaRef.current.get(id) ?? { name: id, global: id.toUpperCase() }
    },
    [styleById]
  )

  const postToIframe = useCallback((payload: unknown) => {
    const win = iframeRef.current?.contentWindow
    if (!win) return
    try {
      win.postMessage(payload, window.location.origin)
    } catch {
      // Ignore cross-window timing before iframe load
    }
  }, [])

  const syncAllToIframe = useCallback(
    (nextMixIds: string[]) => {
      postToIframe({ type: "code-motion:mix-state", styleIds: nextMixIds })
      postToIframe({ type: "code-motion:projects-by-style", projectsByStyle })
    },
    [postToIframe, projectsByStyle]
  )

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return
      if (!iframeRef.current?.contentWindow || event.source !== iframeRef.current.contentWindow) {
        return
      }
      const data = event.data as
        | {
            type?: string
            styleId?: string
            styleName?: string
            global?: string
            projectId?: string
            title?: string
            hook?: string
            notes?: string
          }
        | null
        | undefined
      if (!data || typeof data !== "object") return

      if (
        data.type === "code-motion:open-project" &&
        typeof data.projectId === "string" &&
        SAFE_PROJECT_ID_RE.test(data.projectId) &&
        projectIdSet.has(data.projectId)
      ) {
        onOpenProject(data.projectId)
        return
      }

      if (typeof data.styleId !== "string" || !SAFE_STYLE_ID_RE.test(data.styleId)) return

      const targetId = data.styleId
      if (!styleById.has(targetId)) {
        const cleanName =
          typeof data.styleName === "string" && data.styleName.trim()
            ? data.styleName.trim().slice(0, 80)
            : targetId
        const cleanGlobal =
          typeof data.global === "string" && /^[a-z0-9_]{1,40}$/i.test(data.global.trim())
            ? data.global.trim()
            : targetId.toUpperCase()
        customMetaRef.current.set(targetId, { name: cleanName, global: cleanGlobal })
      }

      if (data.type === "code-motion:select-style") {
        if (styleById.has(targetId)) {
          onCreateProjectWithStyle({ styleId: targetId })
        } else {
          const meta = resolveMeta(targetId)
          onCreateProjectWithStyle({
            styleId: "custom",
            notes: `Style Engine: ${meta.name} (${targetId} / window.${meta.global})`,
          })
        }
        return
      }

      if (data.type === "code-motion:draft-example") {
        const mappedStyleId =
          targetId === "satellite-mapcast"
            ? "editorial-map"
            : styleById.has(targetId)
              ? targetId
              : "custom"
        onCreateProjectWithStyle({
          styleId: mappedStyleId,
          title: typeof data.title === "string" ? data.title.trim().slice(0, 200) : undefined,
          hook: typeof data.hook === "string" ? data.hook.trim().slice(0, 320) : undefined,
          notes: typeof data.notes === "string" ? data.notes.trim().slice(0, 1200) : undefined,
        })
        return
      }

      if (data.type === "code-motion:toggle-mix") {
        setMixIds((prev) =>
          prev.includes(targetId) ? prev.filter((id) => id !== targetId) : [...prev, targetId]
        )
      }
    }

    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
  }, [onCreateProjectWithStyle, onOpenProject, projectIdSet, resolveMeta, styleById])

  useEffect(() => {
    syncAllToIframe(mixIds)
  }, [mixIds, syncAllToIframe])

  const removeFromMix = (styleId: string) => {
    setMixIds((prev) => prev.filter((id) => id !== styleId))
  }

  const handleCreateMixedDraft = () => {
    if (mixIds.length === 0) return
    const firstId = mixIds[0]!
    const primaryId =
      firstId === "satellite-mapcast"
        ? "editorial-map"
        : styleById.has(firstId)
          ? firstId
          : "custom"
    const ordered = mixIds
      .map((id, idx) => {
        const meta = resolveMeta(id)
        return `Beat ${idx + 1}: ${meta.name} (${id} / window.${meta.global})`
      })
      .join("\n")
    const notes =
      mixIds.length > 1
        ? `Multi-Style Mix (${mixIds.length} engines):\n${ordered}`
        : !styleById.has(firstId)
          ? `Style Engine: ${resolveMeta(firstId).name} (${firstId} / window.${resolveMeta(firstId).global})`
          : undefined
    onCreateProjectWithStyle({ styleId: primaryId, notes })
  }

  const coveredCount = Object.keys(projectsByStyle).length

  return (
    <main className="style-gallery-page">
      <section className="style-gallery-bar">
        <div className="style-gallery-bar-left">
          <span className="section-eyebrow">LIVE CANVAS &amp; PROMPT CATALOG</span>
          <h1 className="style-gallery-heading">STYLE GALLERY</h1>
          <span className="pill cyan">{builtInStyles.length} ENGINES + MAPCAST</span>
          <span className="pill lime">{coveredCount} WITH WORKSPACE EXAMPLES</span>
          <span className="style-gallery-hint">
            Click any card for full prompt template &amp; ready-to-use example · Use <strong>+ Mix</strong> to combine templates
          </span>
        </div>

        <div className="style-gallery-bar-actions">
          <a
            className="btn btn-ghost btn-sm"
            href="/style-gallery/"
            target="_blank"
            rel="noreferrer"
          >
            Open Standalone ↗
          </a>
        </div>
      </section>

      {mixIds.length > 0 && (
        <section className="style-mix-tray" aria-label="Multi-style mix tray">
          <div className="style-mix-label">
            <span className="pill lime">MIX TRAY · {mixIds.length}</span>
            <span className="style-mix-sub">Beat sequence:</span>
          </div>

          <div className="style-mix-chips">
            {mixIds.map((id, index) => {
              const meta = resolveMeta(id)
              return (
                <span key={id} className="style-mix-chip">
                  <span className="style-mix-order">{index + 1}</span>
                  <span>{meta.name}</span>
                  <code>{meta.global}</code>
                  <button
                    type="button"
                    className="style-mix-remove"
                    aria-label={`Remove ${meta.name} from mix`}
                    onClick={() => removeFromMix(id)}
                  >
                    ×
                  </button>
                </span>
              )
            })}
          </div>

          <div className="style-mix-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setMixIds([])}
            >
              Clear
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleCreateMixedDraft}
            >
              {mixIds.length > 1
                ? `Create ${mixIds.length}-Style Draft →`
                : "Create Draft with Style →"}
            </button>
          </div>
        </section>
      )}

      <div className="style-gallery-frame-wrap">
        <iframe
          ref={iframeRef}
          className="style-gallery-iframe"
          src="/style-gallery/?embed=studio"
          title="code-motion Interactive Style Gallery"
          onLoad={() => syncAllToIframe(mixIds)}
        />
      </div>
    </main>
  )
}
