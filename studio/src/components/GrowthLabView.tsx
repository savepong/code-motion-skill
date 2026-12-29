import React, { useMemo, useState } from "react"
import type { GrowthReport, IdeaSuggestion, StudioDataFile } from "../../lib/types"
import { PLATFORM_META } from "../../lib/types"

interface Props {
  growth: GrowthReport
  aiAdviceHistory: StudioDataFile["aiAdviceHistory"]
  goals: StudioDataFile["channelGoals"]
  totalAudience?: number
  onSelectProject: (id: string) => void
  onPromoteIdea: (idea: IdeaSuggestion, scaffold: boolean) => Promise<void>
  onRunAiAdvisor: (focus: string) => Promise<void>
  onJumpToPerformance: () => void
}

export function GrowthLabView({
  growth,
  aiAdviceHistory,
  goals,
  totalAudience,
  onSelectProject,
  onPromoteIdea,
  onRunAiAdvisor,
  onJumpToPerformance,
}: Props) {
  const [ideaFilter, setIdeaFilter] = useState<"all" | "heuristic" | "remake" | "ai">("all")
  const [aiFocus, setAiFocus] = useState(
    "Double followers across YouTube Shorts & TikTok using Tech Disasters, Hidden History & เงาอีสาน"
  )
  const [runningAi, setRunningAi] = useState(false)
  const [aiErr, setAiErr] = useState<string | null>(null)
  const [promotingId, setPromotingId] = useState<string | null>(null)
  const [audienceTab, setAudienceTab] = useState<"global" | "th">("global")

  const filteredIdeas = useMemo(() => {
    if (ideaFilter === "all") return growth.ideas
    return growth.ideas.filter((i) => i.source === ideaFilter)
  }, [growth.ideas, ideaFilter])

  const windows = useMemo(
    () => growth.optimalWindows.filter((w) => w.audience === audienceTab),
    [growth.optimalWindows, audienceTab]
  )

  const handleAiRun = async (e: React.FormEvent) => {
    e.preventDefault()
    setRunningAi(true)
    setAiErr(null)
    try {
      await onRunAiAdvisor(aiFocus)
    } catch (err) {
      setAiErr(err instanceof Error ? err.message : String(err))
    } finally {
      setRunningAi(false)
    }
  }

  const handlePromote = async (idea: IdeaSuggestion, scaffold: boolean) => {
    setPromotingId(idea.id)
    try {
      await onPromoteIdea(idea, scaffold)
    } finally {
      setPromotingId(null)
    }
  }

  const latestAi = aiAdviceHistory[0]
  const currentAudience = Math.max(totalAudience ?? 0, growth.summary.totalFollowersGained)
  const goalPct =
    goals.targetFollowers > 0
      ? Math.min(100, Math.round((currentAudience / goals.targetFollowers) * 100))
      : 0

  return (
    <div className="page-container">
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 10, letterSpacing: "0.14em", color: "var(--accent-signal)" }}>
            04 / GROWTH &amp; IDEA INTELLIGENCE
          </div>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: 28, letterSpacing: "0.04em", margin: "2px 0 0" }}>
            FOLLOWER STRATEGY, REMAKE RADAR &amp; NEXT VIDEO IDEAS
          </h1>
        </div>
        <div className="section-card" style={{ padding: "8px 14px", gap: 4, minWidth: 250 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "var(--ink-muted)" }}>
            <span>FOLLOWER GOAL TRACKER</span>
            <span style={{ color: "var(--accent-lime)" }}>
              {currentAudience.toLocaleString()} / {goals.targetFollowers.toLocaleString()} ({goalPct}%)
            </span>
          </div>
          <div className="score-track">
            <div className="score-fill" style={{ width: `${Math.max(2, goalPct)}%` }} />
          </div>
        </div>
      </div>

      {/* Top Row: Diagnostics + AI Advisor */}
      <div className="grid-asymmetric">
        {/* Actionable Growth Diagnostics */}
        <div className="section-card">
          <div className="section-heading">
            <span>Channel Growth Diagnostics ({growth.actions.length})</span>
            <span className="pill amber">Auto-computed from workspace</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {growth.actions.map((act) => (
              <div key={act.id} className={`action-card ${act.severity}`}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span
                    className={`pill ${
                      act.severity === "high"
                        ? "signal"
                        : act.severity === "win"
                          ? "lime"
                          : "amber"
                    }`}
                  >
                    {act.category}
                  </span>
                  {act.metricLabel && (
                    <span style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-secondary)" }}>
                      {act.metricLabel}
                    </span>
                  )}
                </div>
                <div style={{ fontFamily: "var(--font-body)", fontSize: 14, fontWeight: 700 }}>
                  {act.title}
                </div>
                <div style={{ fontSize: 12, color: "var(--ink-secondary)" }}>{act.detail}</div>
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  {act.targetProjectId ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => onSelectProject(act.targetProjectId!)}
                    >
                      {act.actionLabel} →
                    </button>
                  ) : act.id === "log-first-metrics" ? (
                    <button
                      type="button"
                      className="btn btn-lime btn-sm"
                      onClick={onJumpToPerformance}
                    >
                      {act.actionLabel} →
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Stack: AI Growth Advisor + Optimal Posting Windows */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="section-card" style={{ borderColor: growth.aiStatus.available ? "rgba(184,255,59,0.45)" : undefined }}>
            <div className="section-heading">
              <span>AI Growth Coach</span>
              <span className={`pill ${growth.aiStatus.available ? "lime" : ""}`}>
                {growth.aiStatus.available
                  ? `${growth.aiStatus.provider?.toUpperCase()} READY`
                  : "KEY NOT SET"}
              </span>
            </div>
            <div style={{ fontSize: 11, color: "var(--ink-secondary)" }}>
              Sends your real catalog ({growth.summary.totalProjects} videos), style mix, and performance telemetry to generate tailored next-video ideas &amp; follower growth tactics.
            </div>
            <form onSubmit={handleAiRun} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <textarea
                className="textarea"
                rows={2}
                value={aiFocus}
                onChange={(e) => setAiFocus(e.target.value)}
                placeholder="What growth goal should the AI optimize for?"
              />
              {aiErr && (
                <div className="pill signal" style={{ padding: "7px 10px", whiteSpace: "normal" }}>
                  {aiErr}
                </div>
              )}
              <button
                type="submit"
                className="btn btn-primary"
                disabled={runningAi || !growth.aiStatus.available}
              >
                {runningAi
                  ? "Generating Strategy & Ideas..."
                  : growth.aiStatus.available
                    ? `Generate AI Strategy (${growth.aiStatus.provider?.toUpperCase()})`
                    : "Add AIPASS_API_KEY / GEMINI_API_KEY / ANTHROPIC_API_KEY / OPENAI_API_KEY to .env"}
              </button>
              {growth.aiStatus.aipassQuota?.configured && (
                <div style={{ fontSize: 11, color: "var(--ink-muted)", display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span>
                    TH-AI Passport ({growth.aiStatus.aipassQuota.model}):{" "}
                    {growth.aiStatus.aipassQuota.usedTokens.toLocaleString()}
                    {growth.aiStatus.aipassQuota.dailyTokenLimit > 0
                      ? ` / ${growth.aiStatus.aipassQuota.dailyTokenLimit.toLocaleString()} tok`
                      : " tok"}
                  </span>
                  <span>
                    {growth.aiStatus.aipassQuota.exceeded ? "Daily cap reached" : "02:00 ICT reset"}
                  </span>
                </div>
              )}
            </form>

            {latestAi && (
              <div
                style={{
                  marginTop: 6,
                  padding: "10px 12px",
                  background: "var(--bg-inset)",
                  border: "1px solid var(--border-hairline)",
                  borderRadius: 2,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "var(--ink-muted)" }}>
                  <span>LAST AI SESSION ({latestAi.provider.toUpperCase()})</span>
                  <span>{new Date(latestAi.at).toLocaleString()}</span>
                </div>
                <div style={{ fontSize: 12, color: "var(--ink-primary)" }}>{latestAi.summary}</div>
                {latestAi.followerTactics.length > 0 && (
                  <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11, color: "var(--accent-lime)", display: "flex", flexDirection: "column", gap: 4 }}>
                    {latestAi.followerTactics.map((t, i) => (
                      <li key={i} style={{ color: "var(--ink-secondary)" }}>
                        {t}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Optimal Posting Windows */}
          <div className="section-card">
            <div className="section-heading">
              <span>Next Optimal Posting Windows</span>
              <div style={{ display: "flex", gap: 4 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${audienceTab === "global" ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => setAudienceTab("global")}
                >
                  Global
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${audienceTab === "th" ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => setAudienceTab("th")}
                >
                  Thailand (ICT)
                </button>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {windows.map((w) => {
                const meta = PLATFORM_META[w.platform]
                return (
                  <div
                    key={`${w.audience}-${w.platform}`}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 10px",
                      background: "var(--bg-inset)",
                      border: "1px solid var(--border-hairline)",
                      borderRadius: 2,
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                        <span style={{ width: 7, height: 7, borderRadius: 1, background: meta.color, display: "inline-block" }} />
                        <strong style={{ fontSize: 12 }}>{meta.name}</strong>
                      </div>
                      <div style={{ fontSize: 10, color: "var(--ink-muted)" }}>{w.reason}</div>
                    </div>
                    <div style={{ textAlign: "right", fontSize: 11, whiteSpace: "nowrap" }}>
                      <div style={{ color: "var(--accent-lime)", fontWeight: 600 }}>{w.bangkokLabel}</div>
                      <div style={{ fontSize: 10, color: "var(--ink-muted)" }}>{w.utcLabel}</div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Idea Bank */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div>
          <span style={{ fontFamily: "var(--font-display)", fontSize: 20, letterSpacing: "0.06em" }}>
            NEXT VIDEO IDEA BANK ({filteredIdeas.length})
          </span>
          <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>
            Scored for viral reach + follower conversion · promote any card directly to your Draft column or scaffold code
          </div>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {(["all", "heuristic", "remake", "ai"] as const).map((f) => (
            <button
              key={f}
              type="button"
              className={`btn btn-sm ${ideaFilter === f ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setIdeaFilter(f)}
            >
              {f === "all"
                ? "All"
                : f === "heuristic"
                  ? "Channel Pillars"
                  : f === "remake"
                    ? "Wave E Remakes"
                    : "AI Picks"}
            </button>
          ))}
        </div>
      </div>

      <div className="grid-3">
        {filteredIdeas.map((idea) => (
          <article key={idea.id} className="idea-card">
            <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span
                  className={`pill ${
                    idea.source === "ai"
                      ? "lime"
                      : idea.source === "remake"
                        ? "amber"
                        : "wave-d"
                  }`}
                >
                  {idea.source === "ai"
                    ? "AI PICK"
                    : idea.source === "remake"
                      ? "WAVE E REMAKE"
                      : idea.pillar}
                </span>
                <span className="pill">{idea.styleName}</span>
                <span className="pill">{idea.targetDurationSec}s · {idea.lang.toUpperCase()}</span>
              </div>

              <div style={{ fontFamily: "var(--font-body)", fontSize: 15, fontWeight: 800, lineHeight: 1.3 }}>
                {idea.title}
              </div>

              {idea.hook && <div className="idea-hook">“{idea.hook}”</div>}

              <div style={{ fontSize: 11, color: "var(--ink-secondary)" }}>{idea.rationale}</div>

              <div style={{ fontSize: 11, color: "var(--accent-lime)" }}>
                <strong>Follower Hook:</strong> {idea.followerAngle}
              </div>

              {idea.pollPrompt && (
                <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                  <strong>Poll CTA:</strong> {idea.pollPrompt}
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div className="score-bar">
                  <span style={{ width: 64 }}>VIRAL</span>
                  <div className="score-track">
                    <div className="score-fill signal" style={{ width: `${idea.viralScore}%` }} />
                  </div>
                  <strong style={{ color: "var(--ink-primary)" }}>{idea.viralScore}</strong>
                </div>
                <div className="score-bar">
                  <span style={{ width: 64 }}>FOLLOWERS</span>
                  <div className="score-track">
                    <div className="score-fill" style={{ width: `${idea.followerScore}%` }} />
                  </div>
                  <strong style={{ color: "var(--accent-lime)" }}>{idea.followerScore}</strong>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, paddingTop: 10, borderTop: "1px solid var(--border-hairline)" }}>
              {idea.promotedProjectId ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onSelectProject(idea.promotedProjectId!)}
                >
                  Open Draft ({idea.promotedProjectId}) →
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-lime btn-sm"
                    disabled={promotingId === idea.id}
                    onClick={() => void handlePromote(idea, false)}
                  >
                    + Add to Drafts
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={promotingId === idea.id}
                    onClick={() => void handlePromote(idea, true)}
                  >
                    Create &amp; Generate
                  </button>
                </>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}
