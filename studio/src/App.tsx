import React, { useCallback, useEffect, useMemo, useState } from "react"
import { getProjectCalendarSlot } from "../lib/calendar"
import { buildStudioPath, getStudioViewLabel } from "../lib/router"
import type {
  ChannelSyncResultItem,
  CloudSyncConfig,
  CostRates,
  EngineActionId,
  IdeaSuggestion,
  PlatformCode,
  ProjectCostOverride,
  ProjectRecord,
  ServiceBudgetConfig,
  ServiceBudgetSettings,
  SocialChannelPlatform,
  StudioDataFile,
  StudioSettings,
  TokenUsageEvent,
  WorkflowStatus,
} from "../lib/types"
import { PLATFORM_META, SOCIAL_CHANNEL_PLATFORMS } from "../lib/types"
import { totalFollowersAcrossPlatforms, youTubeAudience } from "../lib/youtube-channel-totals"
import { api, formatNumber, type StudioStateResponse } from "./api"
import { CalendarView } from "./components/CalendarView"
import { CostRatesModal } from "./components/CostRatesModal"
import { GrowthLabView } from "./components/GrowthLabView"
import { MetricModal } from "./components/MetricModal"
import { NewProjectModal } from "./components/NewProjectModal"
import { PerformanceView } from "./components/PerformanceView"
import { PipelineBoard } from "./components/PipelineBoard"
import { ProjectPage } from "./components/ProjectDrawer"
import { ScheduleModal } from "./components/ScheduleModal"
import { ServicesBudgetView } from "./components/ServicesBudgetView"
import { SettingsModal, type SettingsTabId } from "./components/SettingsModal"
import { StyleGalleryView } from "./components/StyleGalleryView"
import { TelemetryRibbon } from "./components/TelemetryRibbon"
import { TopControlRail } from "./components/TopControlRail"
import { useStudioPolling } from "./hooks/useStudioPolling"
import { useStudioRoute } from "./hooks/useStudioRoute"
import { useToast } from "./hooks/useToast"

/** One line of a "sync all channels" toast, e.g. `YT:kmvsd-motion (35 videos)`. */
function describeChannelSyncResult(r: ChannelSyncResultItem): string {
  const channel = r.profileId ? r.platform.toUpperCase() + ":" + r.profileId : r.platform.toUpperCase()
  return `${channel} (${r.detail})`
}

export function App() {
  const [state, setState] = useState<StudioStateResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const { route, returnView, navigateToView, navigateToProject, navigateBack } = useStudioRoute()
  const view = route.kind === "view" ? route.view : null
  const selectedProjectId = route.kind === "project" ? route.projectId : null
  const [showNewModal, setShowNewModal] = useState(false)
  const [newModalInitialDate, setNewModalInitialDate] = useState<string | undefined>(undefined)
  const [newModalInitialStyle, setNewModalInitialStyle] = useState<string | undefined>(undefined)
  const [newModalInitialTitle, setNewModalInitialTitle] = useState<string | undefined>(undefined)
  const [newModalInitialHook, setNewModalInitialHook] = useState<string | undefined>(undefined)
  const [newModalInitialNotes, setNewModalInitialNotes] = useState<string | undefined>(undefined)
  const [scheduleModal, setScheduleModal] = useState<{
    project?: ProjectRecord
    dateKey?: string
    timeHHmm?: string
  } | null>(null)
  const [showCostRatesModal, setShowCostRatesModal] = useState(false)
  const [settingsModal, setSettingsModal] = useState<{
    tab: SettingsTabId
    channelPlatform?: SocialChannelPlatform
  } | null>(null)
  const [syncingChannels, setSyncingChannels] = useState(false)
  const [remotionStudioBusy, setRemotionStudioBusy] = useState(false)
  const [localTtsBusy, setLocalTtsBusy] = useState(false)
  const [metricTarget, setMetricTarget] = useState<{
    project: ProjectRecord
    platform?: PlatformCode
  } | null>(null)

  const { toast, notify } = useToast()

  const refresh = useCallback(async () => {
    try {
      const next = await api.getState()
      setState(next)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const { liveConnected } = useStudioPolling({ state, setState, refresh, notify })

  const handleStartRemotionStudio = useCallback(async () => {
    setRemotionStudioBusy(true)
    try {
      const { remotionStudio } = await api.startRemotionStudio()
      setState((prev) => (prev ? { ...prev, remotionStudio } : prev))
      notify(
        remotionStudio.status === "running"
          ? `Remotion Studio ready at ${remotionStudio.url}`
          : `Starting Remotion Studio on port ${remotionStudio.port}...`
      )
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), true)
    } finally {
      setRemotionStudioBusy(false)
    }
  }, [notify])

  const handleStopRemotionStudio = useCallback(async () => {
    setRemotionStudioBusy(true)
    try {
      const { remotionStudio } = await api.stopRemotionStudio()
      setState((prev) => (prev ? { ...prev, remotionStudio } : prev))
      notify("Stopped Remotion Studio server")
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), true)
    } finally {
      setRemotionStudioBusy(false)
    }
  }, [notify])

  const handleStartLocalTts = useCallback(
    async (port?: number) => {
      setLocalTtsBusy(true)
      try {
        const { localTts } = await api.startLocalTts(port)
        setState((prev) => (prev ? { ...prev, localTts } : prev))
        notify(
          localTts.status === "running"
            ? `Local TTS ready at ${localTts.url}`
            : localTts.status === "error"
              ? localTts.error || "Failed to start Local TTS"
              : `Starting Local TTS on port ${localTts.port}...`,
          localTts.status === "error"
        )
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err), true)
      } finally {
        setLocalTtsBusy(false)
      }
    },
    [notify]
  )

  const handleStopLocalTts = useCallback(async () => {
    setLocalTtsBusy(true)
    try {
      const { localTts } = await api.stopLocalTts()
      setState((prev) => (prev ? { ...prev, localTts } : prev))
      notify("Stopped Local TTS server")
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), true)
    } finally {
      setLocalTtsBusy(false)
    }
  }, [notify])

  const selectedProject = useMemo(
    () => state?.projects.find((p) => p.id === selectedProjectId) ?? null,
    [state?.projects, selectedProjectId]
  )

  useEffect(() => {
    if (route.kind === "project") {
      const label = selectedProject ? `${selectedProject.id} · ${selectedProject.title}` : route.projectId
      document.title = `${label} — CODE-MOTION STUDIO`
    } else {
      document.title = `${getStudioViewLabel(route.view)} — CODE-MOTION STUDIO`
    }
  }, [route, selectedProject])

  const openProject = useCallback(
    (id: string) => {
      navigateToProject(id, "review", { fromView: route.kind === "view" ? route.view : returnView })
    },
    [navigateToProject, route, returnView]
  )

  const handleCopyProjectLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      notify(`Copied link: ${window.location.pathname}`)
    } catch {
      notify(window.location.href)
    }
  }, [notify])

  const runStateAction = async (
    action: () => Promise<{ state: StudioStateResponse }>,
    successMsg: string
  ) => {
    try {
      const { state: next } = await action()
      setState(next)
      notify(successMsg)
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), true)
    }
  }

  const handleMoveStatus = (id: string, nextStatus: WorkflowStatus) =>
    runStateAction(() => api.updateProject(id, { status: nextStatus }), `Moved "${id}" → ${nextStatus}`)

  const handleUpdateProject = (id: string, patch: Record<string, unknown>) =>
    runStateAction(() => api.updateProject(id, patch), `Saved changes to "${id}"`)

  const handleSaveSchedule = async (
    id: string,
    patch: {
      status?: WorkflowStatus
      scheduledAt: string | null
      targetDate: string | null
      scheduledPlatforms?: PlatformCode[] | null
      scheduleNotes?: string | null
    }
  ) => {
    const { state: next } = await api.updateProject(id, patch)
    setState(next)
    notify(
      patch.scheduledAt
        ? patch.status === "scheduled"
          ? `Scheduled "${id}" for ${patch.targetDate ?? patch.scheduledAt.slice(0, 10)}`
          : `Saved target date for "${id}" (${patch.targetDate ?? patch.scheduledAt.slice(0, 10)})`
        : `Cleared schedule for "${id}"`
    )
  }

  const handleDeleteDraft = async (id: string) => {
    try {
      const { state: next } = await api.deleteDraft(id)
      setState(next)
      navigateToView(returnView, { replace: true })
      notify(`Deleted draft "${id}"`)
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), true)
    }
  }

  const handleRunAction = async (
    id: string,
    action: EngineActionId,
    extra?: { topic?: string; style?: string; lang?: string; series?: string; episode?: number }
  ) => {
    try {
      const { jobs } = await api.runAction(id, action, extra)
      setState((prev) => (prev ? { ...prev, jobs } : prev))
      notify(`Started ${action} for "${id}"`)
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), true)
    }
  }

  const handleSaveMetrics = async (
    projectId: string,
    payload: {
      platform: PlatformCode
      url?: string
      publishedAt?: string
      views: number
      likes: number
      comments: number
      shares: number
      saves: number
      followersGained: number
      avgWatchPercent?: string
      ctrPercent?: string
      notes?: string
      markPublished: boolean
    }
  ) => {
    const { state: next } = await api.savePerformance(projectId, payload)
    setState(next)
    notify(`Logged ${payload.platform.toUpperCase()} metrics for "${projectId}"`)
  }

  const handleSyncYouTube = async (projectId: string, urlOrId?: string) => {
    try {
      const { state: next } = await api.syncYouTube(projectId, urlOrId)
      setState(next)
      notify(`Synced live YouTube stats for "${projectId}"`)
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), true)
      throw err
    }
  }

  const handleImportMetrics = async (content: string) => {
    const { imported, state: next } = await api.importMetrics(content)
    setState(next)
    notify(`Imported ${imported} performance row${imported === 1 ? "" : "s"}`)
  }

  const handlePromoteIdea = async (idea: IdeaSuggestion, scaffold: boolean) => {
    try {
      const { id, state: next } = await api.promoteIdea(idea, scaffold)
      setState(next)
      notify(
        scaffold ? `Promoted "${id}" and started bun run generate` : `Added "${id}" to Draft column`
      )
      openProject(id)
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), true)
    }
  }

  const handleRunAiAdvisor = async (focus: string) => {
    const { result, state: next } = await api.runAiAdvisor(focus)
    setState(next)
    notify(`AI Growth Coach (${result.provider.toUpperCase()}) generated ${result.ideas.length} ideas`)
  }

  const handleSyncChannel = async (platform: SocialChannelPlatform, handleOrUrl?: string) => {
    setSyncingChannels(true)
    try {
      const { channel, matchedCount, state: next } = await api.syncChannel(platform, handleOrUrl)
      setState(next)
      notify(
        `${PLATFORM_META[platform].name} (${channel.handle}): ${channel.posts.length} posts detected, ${matchedCount} matched`
      )
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), true)
      throw err
    } finally {
      setSyncingChannels(false)
    }
  }

  const handleSyncYouTubeProfile = async (profileId: string) => {
    setSyncingChannels(true)
    try {
      const { result, state: next } = await api.syncYouTubeProfile(profileId)
      setState(next)
      notify(`YouTube ${profileId}: ${result.detail}`)
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), true)
    } finally {
      setSyncingChannels(false)
    }
  }

  const handleSyncAllChannels = async () => {
    setSyncingChannels(true)
    try {
      const { results, state: next } = await api.syncAllChannels()
      setState(next)
      const ok = results.filter((r) => r.ok)
      notify(
        ok.length > 0
          ? `Synced ${ok.map(describeChannelSyncResult).join(" · ")}`
          : "No channels synced — open a platform tab to configure API tokens or add posts."
      )
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), true)
    } finally {
      setSyncingChannels(false)
    }
  }

  const handleUpdateChannelProfile = async (
    platform: SocialChannelPlatform,
    patch: { handleOrUrl?: string; followerCount?: number }
  ) => {
    const { state: next } = await api.updateChannelProfile(platform, patch)
    setState(next)
    notify(`Updated ${PLATFORM_META[platform].name} profile`)
  }

  const handleAddChannelPost = async (
    platform: SocialChannelPlatform,
    payload: {
      url: string
      title?: string
      views?: number
      likes?: number
      comments?: number
      shares?: number
      saves?: number
      followersGained?: number
      projectId?: string
    }
  ) => {
    const { state: next } = await api.addChannelPost(platform, payload)
    setState(next)
    notify(`Added & matched ${PLATFORM_META[platform].name} post`)
  }

  const handleLinkChannelPost = async (
    platform: SocialChannelPlatform,
    externalId: string,
    projectId: string | null
  ) => {
    const { state: next } = await api.linkChannelPost(platform, externalId, projectId)
    setState(next)
    notify(
      projectId
        ? `Linked ${PLATFORM_META[platform].short} post to "${projectId}"`
        : `Unlinked ${PLATFORM_META[platform].short} post`
    )
  }

  const handleImportChannelPost = async (platform: SocialChannelPlatform, externalId: string) => {
    const { id, state: next } = await api.importChannelPost(platform, externalId)
    setState(next)
    notify(`Imported ${PLATFORM_META[platform].name} post as Published ("${id}")`)
  }

  const handleSaveCostRates = async (patch: Partial<CostRates> & { reset?: boolean }) => {
    const { state: next } = await api.updateCostRates(patch)
    setState(next)
    notify(patch.reset ? "Reset cost rates to defaults" : "Updated video cost rate card")
  }

  const handleUpdateServiceBudget = async (
    patch: Partial<ServiceBudgetSettings> & { reset?: boolean }
  ) => {
    const { state: next } = await api.updateServiceBudget(patch)
    setState(next)
    notify(patch.reset ? "Reset service budgets to defaults" : "Updated master production budget")
  }

  const handleSaveServiceBudgetItem = async (
    payload: Partial<ServiceBudgetConfig> & {
      topUpCredits?: number
      topUpBudgetUsd?: number
      clearLiveSnapshot?: boolean
    }
  ) => {
    const { service, state: next } = await api.upsertServiceBudgetItem(payload)
    setState(next)
    notify(
      payload.topUpCredits || payload.topUpBudgetUsd
        ? `Applied top-up to ${service.name}`
        : `Saved ${service.name} budget & credit limits`
    )
  }

  const handleDeleteCustomService = async (id: string) => {
    const { state: next } = await api.deleteCustomService(id)
    setState(next)
    notify(`Removed custom service "${id}"`)
  }

  const handleSyncLiveServiceCredits = async () => {
    try {
      const { results, state: next } = await api.syncLiveServiceCredits()
      setState(next)
      const ok = results.filter((r) => r.ok)
      notify(
        ok.length > 0
          ? `Synced live credits: ${ok.map((r) => `${r.serviceId.toUpperCase()} (${r.detail})`).join(" · ")}`
          : results.map((r) => `${r.serviceId}: ${r.detail}`).join(" · "),
        ok.length === 0
      )
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), true)
    }
  }

  const handleSaveSettings = async (payload: {
    general?: Partial<StudioSettings["general"]>
    remotion?: Partial<StudioSettings["remotion"]>
    localTts?: Partial<StudioSettings["localTts"]>
    cloudSync?: Partial<CloudSyncConfig>
    goals?: Partial<StudioDataFile["channelGoals"]>
    cloudCredentials?: { accessKeyId?: string; secretAccessKey?: string; clear?: boolean }
    googleDriveCredentials?: { clientId?: string; clientSecret?: string; clear?: boolean }
    reset?: boolean
  }) => {
    const { state: next } = await api.updateSettings(payload)
    setState(next)
    notify(payload.reset ? "Reset Studio settings to defaults" : "Saved Studio settings")
  }

  const handlePushCloudSync = async (opts?: { projectId?: string; dryRun?: boolean }) => {
    const { result, state: next } = await api.pushCloudSync(opts)
    setState(next)
    const label = opts?.projectId ? `"${opts.projectId}"` : "workspace"
    notify(
      result.dryRun
        ? `Cloud dry-run (${label}): ${result.entry.uploaded} to upload, ${result.entry.skipped} unchanged`
        : `Cloud push (${label}): ${result.entry.uploaded} uploaded, ${result.entry.skipped} skipped`,
      !result.entry.ok
    )
    return {
      uploaded: result.entry.uploaded,
      skipped: result.entry.skipped,
      failed: result.entry.failed,
      bytesTransferred: result.entry.bytesTransferred,
      dryRun: result.dryRun,
    }
  }

  const handlePullCloudSync = async (opts?: { projectId?: string; dryRun?: boolean }) => {
    const { result, state: next } = await api.pullCloudSync(opts)
    setState(next)
    const label = opts?.projectId ? `"${opts.projectId}"` : "workspace"
    notify(
      `Cloud pull (${label}): ${result.entry.downloaded} downloaded, ${result.entry.skipped} skipped`,
      !result.entry.ok
    )
    return {
      downloaded: result.entry.downloaded,
      skipped: result.entry.skipped,
      failed: result.entry.failed,
      bytesTransferred: result.entry.bytesTransferred,
      dryRun: result.dryRun,
    }
  }

  const handleBackfillCosts = async () => {
    const { written, state: next } = await api.backfillCosts()
    setState(next)
    notify(`Backfilled cost.json for ${written.length} videos`)
  }

  const handleLogProjectTokens = (id: string, payload: Partial<TokenUsageEvent>) =>
    runStateAction(() => api.logProjectTokens(id, payload), `Logged token usage for "${id}"`)

  const handleDeleteProjectTokenEvent = (id: string, eventId: string) =>
    runStateAction(
      () => api.deleteProjectTokenEvent(id, eventId),
      `Removed token log from "${id}"`
    )

  const handleImportLocalTokens = async () => {
    try {
      const res = await api.importLocalTokenSessions()
      setState(res.state)
      notify(
        res.importedEvents > 0
          ? `Imported ${res.importedEvents} token events across ${res.affectedProjects.length} video(s)`
          : `Scanned ${res.scannedFiles} local session file(s) — no new per-video token events found`
      )
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), true)
    }
  }

  const handleUpdateProjectCost = (
    id: string,
    patch: Partial<ProjectCostOverride> & { reset?: boolean }
  ) =>
    runStateAction(
      () => api.updateProjectCost(id, patch),
      patch.reset ? `Reset cost overrides for "${id}"` : `Updated cost settings for "${id}"`
    )

  if (loading && !state) {
    return (
      <div style={{ padding: 48, textAlign: "center", color: "var(--ink-secondary)" }}>
        Scanning `projects/` and `examples/tutorial/src/videos/`...
      </div>
    )
  }

  if (error && !state) {
    return (
      <div style={{ padding: 48, textAlign: "center", color: "var(--accent-signal)" }}>
        Failed to load Studio state: {error}
      </div>
    )
  }

  if (!state) return null

  const totalCrossPlatformAudience = totalFollowersAcrossPlatforms(
    SOCIAL_CHANNEL_PLATFORMS.map((p) => ({ platform: p, followerCount: state.channels[p]?.followerCount })),
    state.youtubeChannels ?? []
  )
  const audienceBreakdown = SOCIAL_CHANNEL_PLATFORMS.map((p) => {
    const followers = state.channels[p]?.followerCount
    const c = p === "yt" ? youTubeAudience(followers, state.youtubeChannels ?? []) : followers
    return `${p.toUpperCase()} ${c !== undefined ? formatNumber(c) : "—"}`
  }).join(" · ")
  const overdueScheduledCount = state.projects.filter((p) => {
    if (p.status !== "scheduled") return false
    return Boolean(getProjectCalendarSlot(p)?.isOverdue)
  }).length

  return (
    <>
      <TopControlRail
        state={state}
        view={view}
        setView={navigateToView}
        liveConnected={liveConnected}
        overdueScheduledCount={overdueScheduledCount}
        syncingChannels={syncingChannels}
        remotionStudioBusy={remotionStudioBusy}
        localTtsBusy={localTtsBusy}
        onStartRemotionStudio={handleStartRemotionStudio}
        onStopRemotionStudio={handleStopRemotionStudio}
        onStartLocalTts={handleStartLocalTts}
        onSyncAllChannels={handleSyncAllChannels}
        onRefresh={refresh}
        onOpenCostRates={() => setShowCostRatesModal(true)}
        onOpenSettings={(tab) => setSettingsModal({ tab })}
        onOpenNewProject={() => {
          setNewModalInitialDate(undefined)
          setNewModalInitialStyle(undefined)
          setNewModalInitialTitle(undefined)
          setNewModalInitialHook(undefined)
          setNewModalInitialNotes(undefined)
          setShowNewModal(true)
        }}
      />

      {route.kind === "view" && (
        <TelemetryRibbon
          state={state}
          overdueScheduledCount={overdueScheduledCount}
          totalCrossPlatformAudience={totalCrossPlatformAudience}
          audienceBreakdown={audienceBreakdown}
          onSelectView={navigateToView}
          onOpenChannels={() => setSettingsModal({ tab: "channels", channelPlatform: "yt" })}
        />
      )}

      {view === "pipeline" && (
        <PipelineBoard
          projects={state.projects}
          styles={state.styles}
          costRates={state.costRates}
          selectedId={selectedProjectId}
          onSelect={openProject}
          onMoveStatus={handleMoveStatus}
          onOpenScheduleModal={(project) => setScheduleModal({ project })}
          onOpenMetricModal={(project) => setMetricTarget({ project })}
          onOpenNewModal={() => {
            setNewModalInitialDate(undefined)
            setNewModalInitialStyle(undefined)
            setNewModalInitialTitle(undefined)
            setNewModalInitialHook(undefined)
            setNewModalInitialNotes(undefined)
            setShowNewModal(true)
          }}
        />
      )}

      {view === "calendar" && (
        <CalendarView
          projects={state.projects}
          styles={state.styles}
          optimalWindows={state.growth.optimalWindows}
          goals={state.goals}
          costRates={state.costRates}
          selectedId={selectedProjectId}
          onSelectProject={openProject}
          onRescheduleProject={handleUpdateProject}
          onOpenScheduleModal={(opts) => setScheduleModal(opts)}
          onOpenNewModalForDate={(dateKey) => {
            setNewModalInitialDate(dateKey)
            setNewModalInitialStyle(undefined)
            setNewModalInitialTitle(undefined)
            setNewModalInitialHook(undefined)
            setNewModalInitialNotes(undefined)
            setShowNewModal(true)
          }}
          onMoveStatus={handleMoveStatus}
        />
      )}

      {view === "performance" && (
        <PerformanceView
          projects={state.projects}
          growth={state.growth}
          costRates={state.costRates}
          serviceBudget={state.serviceBudget}
          channels={state.channels}
          youtubeChannels={state.youtubeChannels ?? []}
          goals={state.goals}
          onSelectProject={openProject}
          onOpenMetricModal={(project, platform) => setMetricTarget({ project, platform })}
          onOpenCostRates={() => setShowCostRatesModal(true)}
          onJumpToBudget={() => navigateToView("budget")}
          onImportLocalTokens={handleImportLocalTokens}
          onImportMetrics={handleImportMetrics}
        />
      )}

      {view === "growth" && (
        <GrowthLabView
          growth={state.growth}
          aiAdviceHistory={state.aiAdviceHistory}
          goals={state.goals}
          totalAudience={totalCrossPlatformAudience}
          onSelectProject={openProject}
          onPromoteIdea={handlePromoteIdea}
          onRunAiAdvisor={handleRunAiAdvisor}
          onJumpToPerformance={() => navigateToView("performance")}
        />
      )}

      {view === "budget" && (
        <ServicesBudgetView
          serviceBudget={state.serviceBudget}
          costRates={state.costRates}
          costSummary={state.growth.costSummary}
          onUpdateBudget={handleUpdateServiceBudget}
          onSaveService={handleSaveServiceBudgetItem}
          onDeleteService={handleDeleteCustomService}
          onSyncLiveCredits={handleSyncLiveServiceCredits}
          onOpenCostRates={() => setShowCostRatesModal(true)}
          onImportLocalTokens={handleImportLocalTokens}
        />
      )}

      {view === "styles" && (
        <StyleGalleryView
          styles={state.styles}
          projects={state.projects}
          onOpenProject={openProject}
          onCreateProjectWithStyle={(seed) => {
            setNewModalInitialDate(undefined)
            setNewModalInitialStyle(seed.styleId)
            setNewModalInitialTitle(seed.title)
            setNewModalInitialHook(seed.hook)
            setNewModalInitialNotes(seed.notes)
            setShowNewModal(true)
          }}
        />
      )}

      {route.kind === "project" &&
        (selectedProject ? (
          <ProjectPage
            project={selectedProject}
            activeTab={route.tab}
            returnViewLabel={getStudioViewLabel(returnView)}
            returnHref={buildStudioPath({ kind: "view", view: returnView })}
            jobs={state.jobs}
            costRates={state.costRates}
            settings={state.settings}
            cloudSync={state.cloudSync}
            remotionStudio={state.remotionStudio}
            remotionStudioBusy={remotionStudioBusy}
            onStartRemotionStudio={handleStartRemotionStudio}
            onStopRemotionStudio={handleStopRemotionStudio}
            onOpenSettings={(tabId) => setSettingsModal({ tab: tabId ?? "cloud" })}
            onPushCloudSync={(projectId) => handlePushCloudSync({ projectId })}
            onChangeTab={(nextTab) =>
              navigateToProject(selectedProject.id, nextTab, {
                fromView: returnView,
                preserveScroll: true,
              })
            }
            onClose={navigateBack}
            onCopyLink={() => void handleCopyProjectLink()}
            onUpdate={handleUpdateProject}
            onUpdateCost={handleUpdateProjectCost}
            onLogTokens={handleLogProjectTokens}
            onDeleteTokenEvent={handleDeleteProjectTokenEvent}
            onOpenCostRates={() => setShowCostRatesModal(true)}
            onDeleteDraft={handleDeleteDraft}
            onRunAction={handleRunAction}
            onOpenMetricModal={(project, platform) => setMetricTarget({ project, platform })}
            onOpenScheduleModal={(project) => setScheduleModal({ project })}
            onSyncYouTube={handleSyncYouTube}
          />
        ) : (
          <main className="project-page">
            <div className="project-page-shell">
              <div className="project-not-found">
                <span className="pill signal">404 · NOT FOUND</span>
                <h1 className="project-page-title">Project “{route.projectId}” not found</h1>
                <p style={{ color: "var(--ink-secondary)", fontSize: 12, margin: 0 }}>
                  It may have been renamed, deleted, or not yet scanned in <code>projects/</code>.
                </p>
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => navigateToView(returnView)}
                  >
                    ← Back to {getStudioViewLabel(returnView)}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void refresh()}
                  >
                    Rescan Workspace
                  </button>
                </div>
              </div>
            </div>
          </main>
        ))}

      {showNewModal && (
        <NewProjectModal
          styles={state.styles}
          initialDate={newModalInitialDate}
          initialStyle={newModalInitialStyle}
          initialTitle={newModalInitialTitle}
          initialHook={newModalInitialHook}
          initialNotes={newModalInitialNotes}
          onClose={() => {
            setShowNewModal(false)
            setNewModalInitialDate(undefined)
            setNewModalInitialStyle(undefined)
            setNewModalInitialTitle(undefined)
            setNewModalInitialHook(undefined)
            setNewModalInitialNotes(undefined)
          }}
          onSubmit={async (payload) => {
            const { id, state: next } = await api.createProject(payload)
            setState(next)
            openProject(id)
            notify(
              payload.scaffold
                ? `Created "${id}" and started bun run generate`
                : payload.status === "scheduled"
                  ? `Scheduled "${id}" for ${payload.targetDate ?? "calendar"}`
                  : `Created draft "${id}"`
            )
          }}
        />
      )}

      {scheduleModal && (
        <ScheduleModal
          projects={state.projects}
          initialProject={scheduleModal.project}
          initialDate={scheduleModal.dateKey}
          initialTime={scheduleModal.timeHHmm}
          optimalWindows={state.growth.optimalWindows}
          onClose={() => setScheduleModal(null)}
          onSave={handleSaveSchedule}
          onCreateNewForDate={(dateKey) => {
            setNewModalInitialDate(dateKey)
            setNewModalInitialStyle(undefined)
            setNewModalInitialTitle(undefined)
            setNewModalInitialHook(undefined)
            setNewModalInitialNotes(undefined)
            setShowNewModal(true)
          }}
        />
      )}

      {metricTarget && (
        <MetricModal
          project={metricTarget.project}
          initialPlatform={metricTarget.platform}
          onClose={() => setMetricTarget(null)}
          onSave={(payload) => handleSaveMetrics(metricTarget.project.id, payload)}
          onSyncYouTube={(urlOrId) => handleSyncYouTube(metricTarget.project.id, urlOrId)}
        />
      )}

      {showCostRatesModal && (
        <CostRatesModal
          rates={state.costRates}
          costSummary={state.growth.costSummary}
          onClose={() => setShowCostRatesModal(false)}
          onSave={handleSaveCostRates}
          onBackfill={handleBackfillCosts}
        />
      )}

      {settingsModal && (
        <SettingsModal
          initialTab={settingsModal.tab}
          initialChannelPlatform={settingsModal.channelPlatform}
          settings={state.settings}
          goals={state.goals}
          styles={state.styles}
          projects={state.projects}
          channels={state.channels}
          youtubeChannels={state.youtubeChannels ?? []}
          syncingChannels={syncingChannels}
          cloudSync={state.cloudSync}
          integrations={state.integrations}
          remotionStudio={state.remotionStudio}
          remotionStudioBusy={remotionStudioBusy}
          localTts={state.localTts}
          localTtsBusy={localTtsBusy}
          onClose={() => setSettingsModal(null)}
          onSaveSettings={handleSaveSettings}
          onPushCloudSync={handlePushCloudSync}
          onPullCloudSync={handlePullCloudSync}
          onStartRemotionStudio={handleStartRemotionStudio}
          onStopRemotionStudio={handleStopRemotionStudio}
          onStartLocalTts={handleStartLocalTts}
          onStopLocalTts={handleStopLocalTts}
          onOpenCostRates={() => setShowCostRatesModal(true)}
          onSyncChannel={handleSyncChannel}
          onSyncAllChannels={handleSyncAllChannels}
          onSyncYouTubeProfile={handleSyncYouTubeProfile}
          onUpdateChannelProfile={handleUpdateChannelProfile}
          onAddChannelPost={handleAddChannelPost}
          onLinkChannelPost={handleLinkChannelPost}
          onImportChannelPost={handleImportChannelPost}
          onSelectProject={(id) => {
            setSettingsModal(null)
            openProject(id)
          }}
          onRefreshState={refresh}
        />
      )}

      {toast && <div className={`toast-bar ${toast.isError ? "error" : ""}`}>{toast.text}</div>}
    </>
  )
}
