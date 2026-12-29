import React, { useEffect, useState } from "react"
import type {
  AiCostProvider,
  CostRates,
  CustomCostCategory,
  CustomCostItem,
  MusicCostProvider,
  ProjectCostOverride,
  ProjectRecord,
  TokenUsageEvent,
  TokenUsageProvider,
  TokenUsageStage,
  VoiceCostEngine,
} from "../../../lib/types"
import { formatCost, formatNumber, formatTokens } from "../../api"

interface CostTabProps {
  project: ProjectRecord
  costRates: CostRates
  onUpdateCost: (
    id: string,
    patch: Partial<ProjectCostOverride> & { reset?: boolean }
  ) => Promise<void>
  onLogTokens: (id: string, payload: Partial<TokenUsageEvent>) => Promise<void>
  onDeleteTokenEvent: (id: string, eventId: string) => Promise<void>
  onOpenCostRates: () => void
}

export function CostTab({
  project,
  costRates,
  onUpdateCost,
  onLogTokens,
  onDeleteTokenEvent,
  onOpenCostRates,
}: CostTabProps) {
  const [voiceEngineOv, setVoiceEngineOv] = useState<VoiceCostEngine>(
    project.cost.override?.voiceEngine ?? "auto"
  )
  const [voiceRunsOv, setVoiceRunsOv] = useState(String(project.cost.override?.voiceRuns ?? 1))
  const [musicProviderOv, setMusicProviderOv] = useState<MusicCostProvider>(
    project.cost.override?.musicProvider ?? "auto"
  )
  const [musicRunsOv, setMusicRunsOv] = useState(String(project.cost.override?.musicRuns ?? 1))
  const [aiProviderOv, setAiProviderOv] = useState<AiCostProvider>(
    project.cost.override?.aiProvider ?? "auto"
  )
  const [aiIterationsOv, setAiIterationsOv] = useState(
    project.cost.override?.aiIterations != null ? String(project.cost.override.aiIterations) : ""
  )
  const [aiCostOv, setAiCostOv] = useState(
    project.cost.override?.aiCostOverrideUsd !== undefined &&
      project.cost.override?.aiCostOverrideUsd !== null
      ? String(project.cost.override.aiCostOverrideUsd)
      : ""
  )
  const [renderCostOv, setRenderCostOv] = useState(
    project.cost.override?.renderCostOverrideUsd !== undefined &&
      project.cost.override?.renderCostOverrideUsd !== null
      ? String(project.cost.override.renderCostOverrideUsd)
      : ""
  )
  const [savingCost, setSavingCost] = useState(false)
  const [customLabel, setCustomLabel] = useState("")
  const [customCategory, setCustomCategory] = useState<CustomCostCategory>("ads")
  const [customAmount, setCustomAmount] = useState("")
  const [customNotes, setCustomNotes] = useState("")

  const [tokStage, setTokStage] = useState<TokenUsageStage>("visuals")
  const [tokProvider, setTokProvider] = useState<TokenUsageProvider>("anthropic")
  const [tokModel, setTokModel] = useState("claude-sonnet-4-20250514")
  const [tokIn, setTokIn] = useState("")
  const [tokOut, setTokOut] = useState("")
  const [tokCached, setTokCached] = useState("")
  const [tokNotes, setTokNotes] = useState("")
  const [savingTokens, setSavingTokens] = useState(false)

  useEffect(() => {
    setVoiceEngineOv(project.cost.override?.voiceEngine ?? "auto")
    setVoiceRunsOv(String(project.cost.override?.voiceRuns ?? 1))
    setMusicProviderOv(project.cost.override?.musicProvider ?? "auto")
    setMusicRunsOv(String(project.cost.override?.musicRuns ?? 1))
    setAiProviderOv(project.cost.override?.aiProvider ?? "auto")
    setAiIterationsOv(
      project.cost.override?.aiIterations != null ? String(project.cost.override.aiIterations) : ""
    )
    setAiCostOv(
      project.cost.override?.aiCostOverrideUsd !== undefined &&
        project.cost.override?.aiCostOverrideUsd !== null
        ? String(project.cost.override.aiCostOverrideUsd)
        : ""
    )
    setRenderCostOv(
      project.cost.override?.renderCostOverrideUsd !== undefined &&
        project.cost.override?.renderCostOverrideUsd !== null
        ? String(project.cost.override.renderCostOverrideUsd)
        : ""
    )
  }, [project.id, project.cost.override])

  const handleSaveCostOverrides = async () => {
    setSavingCost(true)
    try {
      await onUpdateCost(project.id, {
        voiceEngine: voiceEngineOv,
        voiceRuns: Math.max(0, Number(voiceRunsOv) || 0),
        musicProvider: musicProviderOv,
        musicRuns: Math.max(0, Number(musicRunsOv) || 0),
        aiProvider: aiProviderOv,
        aiIterations: aiIterationsOv.trim() !== "" ? Number(aiIterationsOv) : null,
        aiCostOverrideUsd: aiCostOv.trim() !== "" ? Number(aiCostOv) : null,
        renderCostOverrideUsd: renderCostOv.trim() !== "" ? Number(renderCostOv) : null,
      })
    } finally {
      setSavingCost(false)
    }
  }

  const handleAddCustomExpense = async (e: React.FormEvent) => {
    e.preventDefault()
    const label = customLabel.trim()
    const amountUsd = Number(customAmount)
    if (!label || !Number.isFinite(amountUsd) || amountUsd < 0) return
    setSavingCost(true)
    try {
      const nextItems: CustomCostItem[] = [
        ...project.cost.customItems,
        {
          id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          label,
          category: customCategory,
          amountUsd,
          notes: customNotes.trim() || undefined,
        },
      ]
      await onUpdateCost(project.id, { customItems: nextItems })
      setCustomLabel("")
      setCustomAmount("")
      setCustomNotes("")
    } finally {
      setSavingCost(false)
    }
  }

  const handleRemoveCustomExpense = async (itemId: string) => {
    setSavingCost(true)
    try {
      const nextItems = project.cost.customItems.filter((item) => item.id !== itemId)
      await onUpdateCost(project.id, { customItems: nextItems })
    } finally {
      setSavingCost(false)
    }
  }

  const handleLogTokenSession = async (e: React.FormEvent) => {
    e.preventDefault()
    const inputTokens = Math.max(0, Math.round(Number(tokIn) || 0))
    const outputTokens = Math.max(0, Math.round(Number(tokOut) || 0))
    const cachedInputTokens = Math.max(0, Math.round(Number(tokCached) || 0))
    if (inputTokens === 0 && outputTokens === 0 && cachedInputTokens === 0) return
    setSavingTokens(true)
    try {
      await onLogTokens(project.id, {
        source: "manual",
        stage: tokStage,
        provider: tokProvider,
        model: tokModel.trim() || "unknown",
        inputTokens,
        outputTokens,
        cachedInputTokens,
        notes: tokNotes.trim() || undefined,
      })
      setTokIn("")
      setTokOut("")
      setTokCached("")
      setTokNotes("")
    } finally {
      setSavingTokens(false)
    }
  }

  return (
    <>
      {/* Cost KPI Summary */}
      <div className="section-card">
        <div className="section-heading">
          <span>
            Video Production Cost ({costRates.mode === "api-only" ? "Direct API Only" : "Full Production"})
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenCostRates}>
            Global Rate Card ({costRates.currency})
          </button>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
            gap: 10,
          }}
        >
          <div className="proof-metric-item">
            <span>Total Cost</span>
            <span style={{ fontSize: 18, color: "var(--accent-amber)" }}>
              {formatCost(project.cost.totalUsd, costRates)}
            </span>
          </div>
          <div className="proof-metric-item lime">
            <span>Direct API Spend</span>
            <span style={{ fontSize: 18 }}>{formatCost(project.cost.apiOnlyUsd, costRates)}</span>
          </div>
          <div className="proof-metric-item">
            <span>Cost / Min</span>
            <span style={{ fontSize: 18 }}>
              {formatCost(project.cost.costPerMinuteUsd, costRates)}
            </span>
          </div>
          <div className="proof-metric-item">
            <span>Cost / 1K Views</span>
            <span style={{ fontSize: 18 }}>
              {formatCost(project.cost.costPer1kViewsUsd, costRates)}
            </span>
          </div>
        </div>

        {project.cost.costPerFollowerUsd !== null && (
          <div style={{ fontSize: 11, color: "var(--ink-secondary)" }}>
            Follower acquisition cost:{" "}
            <strong style={{ color: "var(--accent-lime)" }}>
              {formatCost(project.cost.costPerFollowerUsd, costRates)} / follower
            </strong>{" "}
            across {formatNumber(project.totals.followersGained)} followers gained.
          </div>
        )}
      </div>

      {/* Itemized Cost Breakdown */}
      <div className="section-card">
        <div className="section-heading">
          <span>Itemized Breakdown</span>
          <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
            Full est: {formatCost(project.cost.fullTotalUsd, costRates)} · API-only:{" "}
            {formatCost(project.cost.apiOnlyUsd, costRates)}
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {project.cost.items.map((item) => {
            const share =
              project.cost.totalUsd > 0
                ? Math.round((item.amountUsd / project.cost.totalUsd) * 100)
                : 0
            return (
              <div
                key={item.key}
                style={{
                  padding: "10px 12px",
                  background: "var(--bg-inset)",
                  border: "1px solid var(--border-hairline)",
                  borderRadius: 2,
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                    <strong style={{ fontSize: 12 }}>{item.label}</strong>
                    <span className="pill">{item.provider}</span>
                    {item.isApiSpend && <span className="pill amber">API</span>}
                    {!item.isEstimated && <span className="pill lime">EXACT</span>}
                  </div>
                  <div style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                    <strong
                      style={{
                        fontSize: 13,
                        color: item.amountUsd > 0 ? "var(--ink-primary)" : "var(--ink-muted)",
                      }}
                    >
                      {formatCost(item.amountUsd, costRates)}
                    </strong>
                    {share > 0 && (
                      <span style={{ fontSize: 10, color: "var(--ink-muted)", marginLeft: 6 }}>
                        {share}%
                      </span>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 11, color: "var(--ink-secondary)" }}>{item.detail}</div>
                {share > 0 && (
                  <div className="score-track">
                    <div
                      className="score-fill"
                      style={{
                        width: `${Math.max(2, share)}%`,
                        background: item.isApiSpend ? "var(--accent-amber)" : "var(--accent-cyan)",
                      }}
                    />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Token Usage Tracker (Exact usage.json + Estimated fallback) */}
      <div className="section-card">
        <div className="section-heading">
          <span>AI Token Usage Tracker</span>
          <span
            className={`pill ${
              project.cost.tokenSource === "tracked"
                ? "lime"
                : project.cost.tokenSource === "estimated"
                  ? "amber"
                  : ""
            }`}
          >
            {project.cost.tokenSource === "tracked"
              ? `EXACT (${project.cost.tokenEvents.length} log${project.cost.tokenEvents.length === 1 ? "" : "s"})`
              : project.cost.tokenSource === "estimated"
                ? "ESTIMATED FROM FILES"
                : "NO TOKENS"}
          </span>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
            gap: 10,
          }}
        >
          <div className="proof-metric-item">
            <span>Total Tokens</span>
            <span style={{ fontSize: 16, color: "var(--accent-cyan)" }}>
              {formatTokens(project.cost.totalTokens)}
            </span>
          </div>
          <div className="proof-metric-item">
            <span>Input</span>
            <span style={{ fontSize: 16 }}>{formatTokens(project.cost.inputTokens)}</span>
          </div>
          <div className="proof-metric-item">
            <span>Output</span>
            <span style={{ fontSize: 16 }}>{formatTokens(project.cost.outputTokens)}</span>
          </div>
          <div className="proof-metric-item">
            <span>Cached In</span>
            <span style={{ fontSize: 16, color: "var(--accent-lime)" }}>
              {formatTokens(project.cost.cachedInputTokens)}
            </span>
          </div>
        </div>

        {project.cost.tokenEvents.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {project.cost.tokenEvents.map((ev) => (
              <div
                key={ev.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  padding: "8px 10px",
                  background: "var(--bg-inset)",
                  border: "1px solid var(--border-hairline)",
                  borderRadius: 2,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span className="pill wave-d">{ev.stage}</span>
                    <span className="pill">{ev.source}</span>
                    <strong style={{ fontSize: 11 }}>{ev.model}</strong>
                  </div>
                  <div style={{ fontSize: 11, color: "var(--ink-secondary)", marginTop: 2 }}>
                    {formatTokens(ev.inputTokens)} in · {formatTokens(ev.outputTokens)} out
                    {ev.cachedInputTokens > 0
                      ? ` · ${formatTokens(ev.cachedInputTokens)} cached`
                      : ""}
                    {ev.notes ? ` — ${ev.notes}` : ""}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                  <strong style={{ fontSize: 12, color: "var(--accent-amber)" }}>
                    {formatCost(ev.costUsd ?? 0, costRates)}
                  </strong>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={savingTokens}
                    onClick={() => void onDeleteTokenEvent(project.id, ev.id)}
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>
            No exact session logs in <code>usage.json</code> yet — using artifact-size estimate (
            {formatTokens(project.cost.estimatedInputTokens)} in /{" "}
            {formatTokens(project.cost.estimatedOutputTokens)} out). Log a session below or run{" "}
            <code>bun run tokens log {project.id} --in ... --out ...</code> to switch to exact
            tracking.
          </div>
        )}

        <form onSubmit={handleLogTokenSession} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "grid", gridTemplateColumns: "110px 110px 1fr", gap: 8 }}>
            <select
              className="select"
              value={tokStage}
              onChange={(e) => setTokStage(e.target.value as TokenUsageStage)}
            >
              <option value="visuals">visuals</option>
              <option value="generate">generate</option>
              <option value="script">script</option>
              <option value="audio">audio</option>
              <option value="fix">fix</option>
              <option value="review">review</option>
              <option value="other">other</option>
            </select>
            <select
              className="select"
              value={tokProvider}
              onChange={(e) => {
                const next = e.target.value as TokenUsageProvider
                setTokProvider(next)
                if (next === "aipass") setTokModel("deepseek-flash")
                else if (next === "gemini") setTokModel("gemini-2.5-pro")
                else if (next === "anthropic") setTokModel("claude-sonnet-4-20250514")
                else if (next === "openai") setTokModel("gpt-5")
              }}
            >
              <option value="aipass">TH-AI Passport (AiPASS)</option>
              <option value="anthropic">Anthropic</option>
              <option value="gemini">Gemini</option>
              <option value="openai">OpenAI</option>
              <option value="other">Other</option>
            </select>
            <input
              className="input"
              placeholder="Model (e.g. claude-sonnet-4-20250514)"
              value={tokModel}
              onChange={(e) => setTokModel(e.target.value)}
            />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: 8 }}>
            <input
              className="input"
              type="number"
              min="0"
              placeholder="Input tokens"
              value={tokIn}
              onChange={(e) => setTokIn(e.target.value)}
            />
            <input
              className="input"
              type="number"
              min="0"
              placeholder="Output tokens"
              value={tokOut}
              onChange={(e) => setTokOut(e.target.value)}
            />
            <input
              className="input"
              type="number"
              min="0"
              placeholder="Cached in (opt)"
              value={tokCached}
              onChange={(e) => setTokCached(e.target.value)}
            />
            <button
              type="submit"
              className="btn btn-lime btn-sm"
              disabled={savingTokens || (!tokIn && !tokOut && !tokCached)}
            >
              + Log Tokens
            </button>
          </div>
          <input
            className="input"
            placeholder="Optional note (e.g. Initial visuals.js + lint fix pass)"
            value={tokNotes}
            onChange={(e) => setTokNotes(e.target.value)}
          />
        </form>
      </div>

      {/* Per-Video Overrides */}
      <div className="section-card">
        <div className="section-heading">
          <span>Per-Video Cost Assumptions &amp; Overrides</span>
          <div style={{ display: "flex", gap: 6 }}>
            {project.cost.hasOverrides && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={savingCost}
                onClick={() => void onUpdateCost(project.id, { reset: true })}
              >
                Reset
              </button>
            )}
            <button
              type="button"
              className="btn btn-lime btn-sm"
              disabled={savingCost}
              onClick={() => void handleSaveCostOverrides()}
            >
              {savingCost ? "Saving..." : "Save Cost Settings"}
            </button>
          </div>
        </div>

        <div className="form-grid">
          <div className="field">
            <label>Voiceover Engine</label>
            <select
              className="select"
              value={voiceEngineOv}
              onChange={(e) => setVoiceEngineOv(e.target.value as VoiceCostEngine)}
            >
              <option value="auto">Auto-detect ({project.cost.voiceEngine})</option>
              <option value="edge">Edge TTS (Free)</option>
              <option value="elevenlabs">ElevenLabs</option>
              <option value="paxa">Paxa Labs</option>
              <option value="gemini">Gemini TTS</option>
              <option value="gcp">Google Cloud Chirp 3 HD</option>
              <option value="openai">OpenAI TTS (gpt-4o-mini-tts)</option>
              <option value="local">Local Self-Hosted TTS (Free · $0)</option>
              <option value="say">macOS Say (Free)</option>
            </select>
          </div>
          <div className="field">
            <label>Voiceover Runs / Retries</label>
            <input
              className="input"
              type="number"
              step="0.5"
              min="0"
              value={voiceRunsOv}
              onChange={(e) => setVoiceRunsOv(e.target.value)}
            />
          </div>
          <div className="field">
            <label>Music Provider</label>
            <select
              className="select"
              value={musicProviderOv}
              onChange={(e) => setMusicProviderOv(e.target.value as MusicCostProvider)}
            >
              <option value="auto">Auto-detect ({project.cost.musicProvider})</option>
              <option value="procedural">Procedural Web Audio (Free)</option>
              <option value="acestep">ACE-Step 1.5 Local (Free)</option>
              <option value="acestep-hf">ACE-Step HF ZeroGPU (Free)</option>
              <option value="suno">Suno AI</option>
              <option value="lyria">Gemini Lyria</option>
              <option value="elevenlabs">ElevenLabs Music</option>
            </select>
          </div>
          <div className="field">
            <label>Music Generations</label>
            <input
              className="input"
              type="number"
              step="1"
              min="0"
              value={musicRunsOv}
              onChange={(e) => setMusicRunsOv(e.target.value)}
            />
          </div>
          <div className="field">
            <label>AI Coding Provider</label>
            <select
              className="select"
              value={aiProviderOv}
              onChange={(e) => setAiProviderOv(e.target.value as AiCostProvider)}
            >
              <option value="auto">Auto-detect ({project.cost.aiProvider})</option>
              <option value="aipass">TH-AI Passport (AiPASS · $0)</option>
              <option value="gemini">Google Gemini</option>
              <option value="anthropic">Anthropic Claude</option>
              <option value="openai">OpenAI</option>
              <option value="local-free">Subscription / Local Free ($0)</option>
            </select>
          </div>
          <div className="field">
            <label>AI Iterations (blank = default {costRates.aiIterationsPerVideo}×)</label>
            <input
              className="input"
              type="number"
              step="0.5"
              min="0"
              placeholder={String(costRates.aiIterationsPerVideo)}
              value={aiIterationsOv}
              onChange={(e) => setAiIterationsOv(e.target.value)}
            />
          </div>
          <div className="field">
            <label>Exact AI Cost Override (USD)</label>
            <input
              className="input"
              type="number"
              step="0.01"
              min="0"
              placeholder="Auto from token estimate"
              value={aiCostOv}
              onChange={(e) => setAiCostOv(e.target.value)}
            />
          </div>
          <div className="field">
            <label>Exact Render Cost Override (USD)</label>
            <input
              className="input"
              type="number"
              step="0.01"
              min="0"
              placeholder="Auto from rendered frames"
              value={renderCostOv}
              onChange={(e) => setRenderCostOv(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Custom Expenses (Ads, Stock Media, Freelance, Tools) */}
      <div className="section-card">
        <div className="section-heading">
          <span>Custom Expenses &amp; Ad Boosts ({project.cost.customItems.length})</span>
          <span style={{ fontSize: 11, color: "var(--accent-lime)" }}>
            {formatCost(project.cost.customUsd, costRates)}
          </span>
        </div>

        {project.cost.customItems.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {project.cost.customItems.map((item) => (
              <div
                key={item.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  padding: "8px 10px",
                  background: "var(--bg-inset)",
                  border: "1px solid var(--border-hairline)",
                  borderRadius: 2,
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span className="pill">{item.category}</span>
                    <strong style={{ fontSize: 12 }}>{item.label}</strong>
                  </div>
                  {item.notes && (
                    <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 2 }}>
                      {item.notes}
                    </div>
                  )}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <strong style={{ fontSize: 12, color: "var(--accent-amber)" }}>
                    {formatCost(item.amountUsd, costRates)}
                  </strong>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={savingCost}
                    onClick={() => void handleRemoveCustomExpense(item.id)}
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={handleAddCustomExpense}
          style={{ display: "grid", gridTemplateColumns: "110px 1fr 100px auto", gap: 8 }}
        >
          <select
            className="select"
            value={customCategory}
            onChange={(e) => setCustomCategory(e.target.value as CustomCostCategory)}
          >
            <option value="ads">Ad Boost</option>
            <option value="assets">Assets</option>
            <option value="labor">Labor</option>
            <option value="tools">Tools</option>
            <option value="other">Other</option>
          </select>
          <input
            className="input"
            placeholder="e.g. TikTok Promote / Stock SFX"
            value={customLabel}
            onChange={(e) => setCustomLabel(e.target.value)}
          />
          <input
            className="input"
            type="number"
            step="0.01"
            min="0"
            placeholder="USD $"
            value={customAmount}
            onChange={(e) => setCustomAmount(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={savingCost || !customLabel.trim() || customAmount === ""}
          >
            + Add
          </button>
        </form>
      </div>
    </>
  )
}
