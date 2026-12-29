import React, { useMemo, useState } from "react"
import type {
  CostRates,
  CostSummary,
  ServiceBudgetConfig,
  ServiceBudgetSettings,
  ServiceBudgetSummary,
  ServiceCategory,
  ServiceUsageRow,
} from "../../lib/types"
import { formatCost, formatTokens } from "../api"
import { ServiceBudgetModal } from "./ServiceBudgetModal"

interface Props {
  serviceBudget: ServiceBudgetSummary
  costRates: CostRates
  costSummary: CostSummary
  onUpdateBudget: (patch: Partial<ServiceBudgetSettings> & { reset?: boolean }) => Promise<void>
  onSaveService: (
    payload: Partial<ServiceBudgetConfig> & {
      topUpCredits?: number
      topUpBudgetUsd?: number
      clearLiveSnapshot?: boolean
    }
  ) => Promise<void>
  onDeleteService: (id: string) => Promise<void>
  onSyncLiveCredits: () => Promise<void>
  onOpenCostRates: () => void
  onImportLocalTokens: () => Promise<void>
}

const CATEGORY_META: Record<ServiceCategory, { label: string; short: string; color: string }> = {
  tts: { label: "Voiceover / TTS", short: "TTS", color: "var(--accent-signal)" },
  ai: { label: "AI / LLM", short: "AI", color: "var(--accent-amber)" },
  music: { label: "Music Gen", short: "MUSIC", color: "var(--accent-cyan)" },
  cloud: { label: "Cloud & Infra", short: "CLOUD", color: "var(--accent-violet)" },
  other: { label: "Other Tools", short: "OTHER", color: "var(--accent-lime)" },
}

function formatCreditsValue(
  amount: number | null,
  unit: ServiceUsageRow["creditUnit"],
  costRates: CostRates
): string {
  if (amount === null) return "Unlimited"
  if (unit === "usd") return formatCost(amount, costRates)
  if (unit === "tokens") return `${formatTokens(amount)} tok`
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(2)}M ${unit}`
  if (amount >= 10_000) return `${(amount / 1_000).toFixed(1)}K ${unit}`
  return `${Math.round(amount).toLocaleString()} ${unit}`
}

function getExpiryBadge(expiresAt?: string): { label: string; tone: "signal" | "amber" | "wave-d" } | null {
  if (!expiresAt) return null
  const ms = Date.parse(`${expiresAt}T23:59:59Z`)
  if (!Number.isFinite(ms)) return null
  const daysLeft = Math.ceil((ms - Date.now()) / 86_400_000)
  if (daysLeft < 0) return { label: `EXPIRED ${expiresAt}`, tone: "signal" }
  if (daysLeft <= 14) return { label: `EXP ${expiresAt} · ${daysLeft}d`, tone: "signal" }
  if (daysLeft <= 60) return { label: `EXP ${expiresAt} · ${daysLeft}d`, tone: "amber" }
  return { label: `EXP ${expiresAt} · ${daysLeft}d`, tone: "wave-d" }
}

export function ServicesBudgetView({
  serviceBudget,
  costRates,
  costSummary,
  onUpdateBudget,
  onSaveService,
  onDeleteService,
  onSyncLiveCredits,
  onOpenCostRates,
  onImportLocalTokens,
}: Props) {
  const [catFilter, setCatFilter] = useState<"all" | ServiceCategory>("all")
  const [showDisabled, setShowDisabled] = useState(false)
  const [editingMaster, setEditingMaster] = useState(false)
  const [masterBudget, setMasterBudget] = useState(String(serviceBudget.config.totalBudgetUsd))
  const [masterPeriod, setMasterPeriod] = useState<"monthly" | "total">(
    serviceBudget.config.budgetPeriod
  )
  const [alertPct, setAlertPct] = useState(String(serviceBudget.config.alertThresholdPct))
  const [cycleStart, setCycleStart] = useState(serviceBudget.config.cycleStartDate ?? "")
  const [savingMaster, setSavingMaster] = useState(false)
  const [syncingLive, setSyncingLive] = useState(false)
  const [importingTokens, setImportingTokens] = useState(false)
  const [modalState, setModalState] = useState<{
    mode: "create" | "edit" | "topup"
    service?: ServiceUsageRow
  } | null>(null)

  const openMasterEditor = () => {
    setMasterBudget(String(serviceBudget.config.totalBudgetUsd))
    setMasterPeriod(serviceBudget.config.budgetPeriod)
    setAlertPct(String(serviceBudget.config.alertThresholdPct))
    setCycleStart(serviceBudget.config.cycleStartDate ?? "")
    setEditingMaster((v) => !v)
  }

  const handleSaveMaster = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingMaster(true)
    try {
      await onUpdateBudget({
        totalBudgetUsd: Math.max(0, Number(masterBudget) || 0),
        budgetPeriod: masterPeriod,
        alertThresholdPct: Math.min(100, Math.max(10, Number(alertPct) || 80)),
        cycleStartDate: cycleStart.trim() || undefined,
      })
      setEditingMaster(false)
    } finally {
      setSavingMaster(false)
    }
  }

  const handleSyncLive = async () => {
    setSyncingLive(true)
    try {
      await onSyncLiveCredits()
    } finally {
      setSyncingLive(false)
    }
  }

  const visibleServices = useMemo(() => {
    return serviceBudget.services.filter((s) => {
      if (!showDisabled && !s.enabled) return false
      if (catFilter !== "all" && s.category !== catFilter) return false
      return true
    })
  }, [serviceBudget.services, catFilter, showDisabled])

  const categoryTotals = useMemo(() => {
    const map: Record<ServiceCategory, { spend: number; budget: number; count: number }> = {
      tts: { spend: 0, budget: 0, count: 0 },
      ai: { spend: 0, budget: 0, count: 0 },
      music: { spend: 0, budget: 0, count: 0 },
      cloud: { spend: 0, budget: 0, count: 0 },
      other: { spend: 0, budget: 0, count: 0 },
    }
    for (const s of serviceBudget.services) {
      if (!s.enabled) continue
      map[s.category].spend += s.totalSpendUsd
      map[s.category].budget += s.monthlyBudgetUsd
      map[s.category].count += 1
    }
    return map
  }, [serviceBudget.services])

  const burnBarPct = Math.min(100, Math.max(0, serviceBudget.budgetUsedPct))
  const burnColor = serviceBudget.overBudget
    ? "var(--accent-signal)"
    : serviceBudget.budgetUsedPct >= serviceBudget.config.alertThresholdPct
      ? "var(--accent-amber)"
      : "var(--accent-lime)"
  const cm = serviceBudget.creditsSummary
  const creditBarPct = Math.min(100, Math.max(0, cm.creditPoolUsedPct))
  const creditBarColor =
    cm.creditPoolUsedPct >= 95
      ? "var(--accent-signal)"
      : cm.creditPoolUsedPct >= serviceBudget.config.alertThresholdPct
        ? "var(--accent-amber)"
        : "var(--accent-cyan)"
  const geminiSvc = serviceBudget.services.find((s) => s.id === "gemini")
  const geminiExpiry = getExpiryBadge(geminiSvc?.expiresAt)

  return (
    <div className="page-container">
      {/* Header Row */}
      <div className="calendar-header-row">
        <div>
          <div style={{ fontSize: 10, letterSpacing: "0.14em", color: "var(--accent-lime)" }}>
            05 / SERVICES USAGE, TOTAL BUDGET &amp; REMAINING CREDITS
          </div>
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 28,
              letterSpacing: "0.04em",
              margin: "2px 0 0",
            }}
          >
            PROVIDER CREDITS &amp; PRODUCTION BUDGET DECK
          </h1>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-lime btn-sm"
            disabled={syncingLive}
            onClick={() => void handleSyncLive()}
            title="Fetch live remaining credits from ElevenLabs API & TH-AI Passport daily quota ledger"
          >
            {syncingLive ? "Syncing Credits..." : "Sync Live Credits"}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={importingTokens}
            onClick={async () => {
              setImportingTokens(true)
              try {
                await onImportLocalTokens()
              } finally {
                setImportingTokens(false)
              }
            }}
          >
            {importingTokens ? "Importing..." : "Import Agent Tokens"}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={openMasterEditor}>
            {editingMaster ? "Hide Budget Form" : "Edit Total Budget"}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenCostRates}>
            Rate Card ({costRates.currency})
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setModalState({ mode: "create" })}
          >
            + Add Service
          </button>
        </div>
      </div>

      {/* Master Total Budget Overview */}
      <div
        className="section-card"
        style={{
          borderColor: serviceBudget.overBudget
            ? "rgba(255,77,46,0.55)"
            : serviceBudget.budgetUsedPct >= serviceBudget.config.alertThresholdPct
              ? "rgba(255,176,32,0.5)"
              : "rgba(184,255,59,0.35)",
        }}
      >
        <div className="section-heading">
          <span>
            Master Production Budget (
            {serviceBudget.config.budgetPeriod === "monthly" ? "Monthly Cap" : "Total Pool"})
          </span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {serviceBudget.config.cycleStartDate && (
              <span className="pill wave-d">
                Cycle since {serviceBudget.config.cycleStartDate}
              </span>
            )}
            {serviceBudget.criticalServicesCount > 0 && (
              <span className="pill signal">
                {serviceBudget.criticalServicesCount} Critical
              </span>
            )}
            {serviceBudget.warningServicesCount > 0 && (
              <span className="pill amber">
                {serviceBudget.warningServicesCount} Low Credits
              </span>
            )}
            <span
              className={`pill ${
                serviceBudget.overBudget
                  ? "signal"
                  : serviceBudget.budgetUsedPct >= serviceBudget.config.alertThresholdPct
                    ? "amber"
                    : "lime"
              }`}
            >
              {serviceBudget.budgetUsedPct}% BURNED
            </span>
          </div>
        </div>

        <div className="budget-kpi-grid">
          <div className="budget-kpi-box" style={{ cursor: "pointer" }} onClick={openMasterEditor}>
            <span className="budget-kpi-label">Total Budget</span>
            <span className="budget-kpi-val">
              {formatCost(serviceBudget.totalBudgetUsd, costRates)}
            </span>
            <span className="budget-kpi-sub">
              Allocated across services:{" "}
              {formatCost(serviceBudget.allocatedServicesBudgetUsd, costRates)}
            </span>
          </div>

          <div className="budget-kpi-box">
            <span className="budget-kpi-label">Total Spent</span>
            <span className="budget-kpi-val amber">
              {formatCost(serviceBudget.totalSpentUsd, costRates)}
            </span>
            <span className="budget-kpi-sub">
              API spend {formatCost(serviceBudget.totalTrackedApiUsd, costRates)} · Full{" "}
              {formatCost(serviceBudget.totalTrackedFullUsd, costRates)}
            </span>
          </div>

          <div className="budget-kpi-box">
            <span className="budget-kpi-label">Remaining Budget</span>
            <span
              className={`budget-kpi-val ${
                serviceBudget.overBudget
                  ? "signal"
                  : serviceBudget.budgetUsedPct >= serviceBudget.config.alertThresholdPct
                    ? "amber"
                    : "lime"
              }`}
            >
              {serviceBudget.remainingBudgetUsd < 0
                ? `-${formatCost(Math.abs(serviceBudget.remainingBudgetUsd), costRates)}`
                : formatCost(serviceBudget.remainingBudgetUsd, costRates)}
            </span>
            <span className="budget-kpi-sub">
              {serviceBudget.overBudget
                ? "Over budget cap — adjust limit or switch to free/AiPASS engines"
                : `${Math.max(0, Math.round((100 - serviceBudget.budgetUsedPct) * 10) / 10)}% remaining before cap`}
            </span>
          </div>

          <div className="budget-kpi-box">
            <span className="budget-kpi-label">Runway (Est. Videos)</span>
            <span className="budget-kpi-val cyan">
              {serviceBudget.estRemainingVideos !== null
                ? `~${serviceBudget.estRemainingVideos.toLocaleString()}`
                : serviceBudget.overBudget
                  ? "0"
                  : "∞"}
            </span>
            <span className="budget-kpi-sub">
              At avg {formatCost(costSummary.avgCostPerVideoUsd, costRates)} / video
            </span>
          </div>
        </div>

        {/* Master Burn Progress Bar with Alert Threshold Marker */}
        <div className="budget-burn-wrap">
          <div className="budget-burn-track">
            <div
              className="budget-burn-fill"
              style={{
                width: `${burnBarPct}%`,
                background: burnColor,
              }}
            />
            <div
              className="budget-threshold-mark"
              style={{ left: `${serviceBudget.config.alertThresholdPct}%` }}
              title={`Alert threshold: ${serviceBudget.config.alertThresholdPct}%`}
            />
          </div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 10,
              fontSize: 11,
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
              {(Object.keys(CATEGORY_META) as ServiceCategory[]).map((cat) => {
                const info = CATEGORY_META[cat]
                const tot = categoryTotals[cat]
                if (tot.count === 0) return null
                return (
                  <span
                    key={cat}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      color: tot.spend > 0 ? "var(--ink-secondary)" : "var(--ink-muted)",
                    }}
                  >
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 1,
                        background: info.color,
                        display: "inline-block",
                      }}
                    />
                    <span>{info.short}:</span>
                    <strong style={{ color: "var(--ink-primary)" }}>
                      {formatCost(tot.spend, costRates)}
                    </strong>
                    {tot.budget > 0 && (
                      <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                        / {formatCost(tot.budget, costRates)}
                      </span>
                    )}
                  </span>
                )
              })}
            </div>
            <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
              Alert marker at {serviceBudget.config.alertThresholdPct}%
            </span>
          </div>
        </div>

        {/* Inline Master Budget Editor */}
        {editingMaster && (
          <form className="master-budget-form" onSubmit={handleSaveMaster}>
            <div className="form-grid" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
              <div className="field">
                <label>Total Budget Cap (USD)</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="1"
                  value={masterBudget}
                  onChange={(e) => setMasterBudget(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Budget Period</label>
                <select
                  className="select"
                  value={masterPeriod}
                  onChange={(e) => setMasterPeriod(e.target.value as "monthly" | "total")}
                >
                  <option value="monthly">Monthly Budget</option>
                  <option value="total">Total / Campaign Budget</option>
                </select>
              </div>
              <div className="field">
                <label>Warning Alert Threshold (%)</label>
                <input
                  className="input"
                  type="number"
                  min="10"
                  max="100"
                  value={alertPct}
                  onChange={(e) => setAlertPct(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Cycle Start Date (optional)</label>
                <input
                  className="input"
                  type="date"
                  value={cycleStart}
                  onChange={(e) => setCycleStart(e.target.value)}
                  title="Leave empty to track all workspace projects, or set a date to filter spend since billing reset"
                />
              </div>
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={savingMaster}
                onClick={() => {
                  void onUpdateBudget({ reset: true }).then(() => setEditingMaster(false))
                }}
              >
                Reset All Budgets to Defaults
              </button>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setEditingMaster(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-lime btn-sm" disabled={savingMaster}>
                  {savingMaster ? "Saving..." : "Save Master Budget"}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Credit Pool & Usage Metrics Deck */}
      <div
        className="section-card"
        style={{
          borderColor:
            cm.creditPoolUsedPct >= 95
              ? "rgba(255,77,46,0.5)"
              : cm.creditPoolUsedPct >= serviceBudget.config.alertThresholdPct
                ? "rgba(255,176,32,0.45)"
                : "rgba(38,214,255,0.35)",
        }}
      >
        <div className="section-heading">
          <span>Credit Usage &amp; Runway Metrics</span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {geminiExpiry && <span className={`pill ${geminiExpiry.tone}`}>{geminiExpiry.label}</span>}
            <span className="pill wave-d">
              {cm.meteredServicesCount} metered unit pool{cm.meteredServicesCount === 1 ? "" : "s"}
            </span>
            <span
              className={`pill ${
                cm.creditPoolUsedPct >= 95
                  ? "signal"
                  : cm.creditPoolUsedPct >= serviceBudget.config.alertThresholdPct
                    ? "amber"
                    : "lime"
              }`}
            >
              {cm.creditPoolUsedPct}% CREDITS USED
            </span>
          </div>
        </div>

        <div className="budget-kpi-grid">
          <div className="budget-kpi-box">
            <span className="budget-kpi-label">USD Credit Pools Left</span>
            <span className="budget-kpi-val cyan">
              {formatCost(cm.remainingCreditPoolUsd, costRates)}
            </span>
            <span className="budget-kpi-sub">
              {formatCost(cm.usedCreditPoolUsd, costRates)} used of{" "}
              {formatCost(cm.totalCreditPoolUsd, costRates)}
            </span>
          </div>

          <div
            className="budget-kpi-box"
            style={{ cursor: geminiSvc ? "pointer" : undefined }}
            onClick={() => geminiSvc && setModalState({ mode: "edit", service: geminiSvc })}
            title="Click to configure Google Gemini / GCP credit balance"
          >
            <span className="budget-kpi-label">Google Gemini / GCP Credits</span>
            <span className="budget-kpi-val lime">
              {formatCost(cm.geminiRemainingUsd, costRates)}
            </span>
            <span className="budget-kpi-sub">
              {formatCost(cm.geminiUsedUsd, costRates)} / {formatCost(cm.geminiPoolUsd, costRates)} (
              {cm.geminiUsedPct}% used)
            </span>
          </div>

          <div className="budget-kpi-box">
            <span className="budget-kpi-label">Gemini Burn Breakdown</span>
            <span className="budget-kpi-val amber" style={{ fontSize: 19, paddingTop: 4 }}>
              {formatCost(
                cm.geminiLlmSpendUsd + cm.geminiTtsSpendUsd + cm.geminiLyriaSpendUsd,
                costRates
              )}
            </span>
            <span className="budget-kpi-sub">
              LLM {formatTokens(cm.geminiLlmTokens)} · TTS{" "}
              {formatCreditsValue(cm.geminiTtsChars, "chars", costRates)} · Lyria{" "}
              {cm.geminiLyriaMinutes}m
            </span>
          </div>

          <div className="budget-kpi-box">
            <span className="budget-kpi-label">Credit Runway (Est. Videos)</span>
            <span className="budget-kpi-val">
              {cm.estCreditRunwayVideos !== null
                ? `~${cm.estCreditRunwayVideos.toLocaleString()}`
                : cm.remainingCreditPoolUsd > 0
                  ? "∞"
                  : "0"}
            </span>
            <span className="budget-kpi-sub">
              Funded by active USD credit pools before cash billing
            </span>
          </div>
        </div>

        <div className="budget-burn-wrap">
          <div className="budget-burn-track">
            <div
              className="budget-burn-fill"
              style={{
                width: `${cm.totalCreditPoolUsd > 0 ? Math.max(1, creditBarPct) : 0}%`,
                background: creditBarColor,
              }}
            />
            <div
              className="budget-threshold-mark"
              style={{ left: `${serviceBudget.config.alertThresholdPct}%` }}
              title={`Alert threshold: ${serviceBudget.config.alertThresholdPct}%`}
            />
          </div>
          <div className="credit-breakdown-row">
            <span className="credit-chip">
              <span>Gemini LLM:</span>
              <strong>{formatTokens(cm.geminiLlmTokens)} tok</strong>
              <span className="muted">({formatCost(cm.geminiLlmSpendUsd, costRates)})</span>
            </span>
            <span className="credit-chip">
              <span>Gemini TTS:</span>
              <strong>{formatCreditsValue(cm.geminiTtsChars, "chars", costRates)}</strong>
              <span className="muted">({formatCost(cm.geminiTtsSpendUsd, costRates)})</span>
            </span>
            <span className="credit-chip">
              <span>Gemini Lyria:</span>
              <strong>{cm.geminiLyriaMinutes} min</strong>
              <span className="muted">({formatCost(cm.geminiLyriaSpendUsd, costRates)})</span>
            </span>
          </div>
        </div>
      </div>

      {/* Category Filter Toolbar */}
      <div className="toolbar calendar-toolbar">
        <div className="toolbar-group">
          {(["all", "tts", "ai", "music", "cloud", "other"] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              className={`btn btn-sm ${catFilter === cat ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setCatFilter(cat)}
            >
              {cat === "all" ? `All (${serviceBudget.services.length})` : CATEGORY_META[cat].label}
            </button>
          ))}
        </div>
        <div className="toolbar-group">
          <label className="settings-checkbox-row" style={{ fontSize: 11 }}>
            <input
              type="checkbox"
              checked={showDisabled}
              onChange={(e) => setShowDisabled(e.target.checked)}
            />
            <span>Show disabled services</span>
          </label>
        </div>
      </div>

      {/* Service Usage & Remaining Credits Cards */}
      <div className="service-cards-grid">
        {visibleServices.map((svc) => {
          const catMeta = CATEGORY_META[svc.category]
          const pct = Math.min(100, Math.max(0, svc.creditUsedPct ?? svc.budgetUsedPct ?? 0))
          const barColor =
            svc.status === "critical"
              ? "var(--accent-signal)"
              : svc.status === "warning"
                ? "var(--accent-amber)"
                : svc.status === "free"
                  ? "var(--accent-cyan)"
                  : "var(--accent-lime)"

          return (
            <article
              key={svc.id}
              className={`service-credit-card ${svc.status} ${!svc.enabled ? "disabled" : ""}`}
            >
              <div className="service-card-top">
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span className="pill" style={{ color: catMeta.color, borderColor: catMeta.color }}>
                      {catMeta.short}
                    </span>
                    <span
                      className={`pill ${
                        svc.source === "live-api" || svc.source === "quota-ledger"
                          ? "lime"
                          : svc.source === "workspace-tracked"
                            ? "wave-d"
                            : ""
                      }`}
                    >
                      {svc.source === "live-api"
                        ? "LIVE API"
                        : svc.source === "quota-ledger"
                          ? "QUOTA LEDGER"
                          : svc.source === "workspace-tracked"
                            ? "AUTO TRACKED"
                            : "MANUAL"}
                    </span>
                    {svc.status === "critical" && <span className="pill signal">CRITICAL</span>}
                    {svc.status === "warning" && <span className="pill amber">LOW CREDITS</span>}
                    {(() => {
                      const exp = getExpiryBadge(svc.expiresAt)
                      return exp ? <span className={`pill ${exp.tone}`}>{exp.label}</span> : null
                    })()}
                  </div>
                  <div className="service-card-name">{svc.name}</div>
                  <div className="service-card-plan">
                    {svc.planName}
                    {svc.liveTier ? ` · ${svc.liveTier}` : ""}
                  </div>
                </div>
                <span
                  className={`pill ${svc.configured ? "lime" : ""}`}
                  title={
                    svc.configured
                      ? "API credentials or local engine detected"
                      : "API key not set in .env (manual & project tracking still active)"
                  }
                >
                  {svc.configured ? "READY" : "NO KEY"}
                </span>
              </div>

              {/* Remaining Credits Readout */}
              <div className="service-credits-hero">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "baseline",
                    gap: 8,
                  }}
                >
                  <span style={{ fontSize: 10, color: "var(--ink-muted)", letterSpacing: "0.08em" }}>
                    REMAINING CREDITS ({svc.billingCycle.toUpperCase()})
                  </span>
                  {svc.creditUsedPct !== null && (
                    <span style={{ fontSize: 10, color: barColor, fontWeight: 600 }}>
                      {svc.creditUsedPct}% used
                    </span>
                  )}
                </div>
                <div
                  className="service-credits-remaining"
                  style={{
                    color:
                      svc.status === "critical"
                        ? "var(--accent-signal)"
                        : svc.status === "warning"
                          ? "var(--accent-amber)"
                          : svc.remainingCredits === null
                            ? "var(--accent-cyan)"
                            : "var(--accent-lime)",
                  }}
                >
                  {formatCreditsValue(svc.remainingCredits, svc.creditUnit, costRates)}
                </div>
                <div className="score-track" style={{ height: 6 }}>
                  <div
                    className="score-fill"
                    style={{
                      width: `${svc.totalCredits > 0 ? Math.max(2, pct) : 0}%`,
                      background: barColor,
                    }}
                  />
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 10,
                    color: "var(--ink-muted)",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  <span>
                    Used: {formatCreditsValue(svc.usedCredits, svc.creditUnit, costRates)}
                  </span>
                  <span>
                    Total:{" "}
                    {svc.totalCredits > 0
                      ? formatCreditsValue(svc.totalCredits, svc.creditUnit, costRates)
                      : "∞"}
                  </span>
                </div>
              </div>

              {/* Budget & Workspace Stats */}
              <div className="service-stats-row">
                <div className="proof-metric-item">
                  <span>Spend / Budget</span>
                  <span style={{ fontSize: 12 }}>
                    {formatCost(svc.totalSpendUsd, costRates)}
                    {svc.monthlyBudgetUsd > 0
                      ? ` / ${formatCost(svc.monthlyBudgetUsd, costRates)}`
                      : " (Free)"}
                  </span>
                </div>
                <div className="proof-metric-item">
                  <span>Workspace Usage</span>
                  <span style={{ fontSize: 12 }}>
                    {svc.trackedVideosCount} vid · {svc.trackedUnitsLabel}
                  </span>
                </div>
              </div>

              {svc.usageBreakdown && svc.usageBreakdown.length > 1 && (
                <div className="credit-breakdown-row" style={{ gap: 6 }}>
                  {svc.usageBreakdown.map((item) => (
                    <span key={item.kind} className="credit-chip">
                      <span>{item.label}:</span>
                      <strong>{item.units}</strong>
                      <span className="muted">({formatCost(item.spendUsd, costRates)})</span>
                    </span>
                  ))}
                </div>
              )}

              {(svc.notes || svc.liveNextResetAt) && (
                <div style={{ fontSize: 10, color: "var(--ink-muted)", lineHeight: 1.4 }}>
                  {svc.liveNextResetAt && (
                    <div style={{ color: "var(--ink-secondary)" }}>
                      Resets: {new Date(svc.liveNextResetAt).toLocaleString()}
                    </div>
                  )}
                  {svc.notes && <div>{svc.notes}</div>}
                </div>
              )}

              <div className="service-card-footer">
                <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                  {svc.liveSyncedAt
                    ? `Synced ${new Date(svc.liveSyncedAt).toLocaleTimeString()}`
                    : svc.remainingBudgetUsd !== null
                      ? `${
                          svc.remainingBudgetUsd < 0 ? "-" : ""
                        }${formatCost(Math.abs(svc.remainingBudgetUsd), costRates)} budget left`
                      : "No USD cap"}
                </span>
                <div style={{ display: "flex", gap: 5 }}>
                  {svc.supportsLiveSync && (
                    <button
                      type="button"
                      className="stage-move-btn"
                      disabled={syncingLive}
                      onClick={() => void handleSyncLive()}
                      title="Refresh live credit balance"
                    >
                      Sync
                    </button>
                  )}
                  <button
                    type="button"
                    className="stage-move-btn"
                    onClick={() => setModalState({ mode: "topup", service: svc })}
                  >
                    + Top Up
                  </button>
                  <button
                    type="button"
                    className="stage-move-btn"
                    onClick={() => setModalState({ mode: "edit", service: svc })}
                  >
                    Edit
                  </button>
                </div>
              </div>
            </article>
          )
        })}
      </div>

      {/* Detailed Services Usage Ledger Table */}
      <div className="section-card">
        <div className="section-heading">
          <span>Services Usage &amp; Credit Ledger ({visibleServices.length})</span>
          <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
            Auto-aggregated from workspace projects, token logs &amp; live provider sync
          </span>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Service</th>
                <th>Category</th>
                <th>Tracking Source</th>
                <th className="num">Videos</th>
                <th className="num">Workspace Units</th>
                <th className="num">Used / Total Credits</th>
                <th className="num">Remaining Credits</th>
                <th className="num">Spend</th>
                <th className="num">Budget Left</th>
                <th className="num">Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleServices.map((svc) => (
                <tr key={svc.id}>
                  <td>
                    <div style={{ fontFamily: "var(--font-body)", fontWeight: 700 }}>{svc.name}</div>
                    <div style={{ fontSize: 10, color: "var(--ink-muted)" }}>{svc.planName}</div>
                  </td>
                  <td>
                    <span
                      className="pill"
                      style={{
                        color: CATEGORY_META[svc.category].color,
                        borderColor: CATEGORY_META[svc.category].color,
                      }}
                    >
                      {CATEGORY_META[svc.category].short}
                    </span>
                  </td>
                  <td>
                    <span className="pill">{svc.source}</span>
                  </td>
                  <td className="num">{svc.trackedVideosCount}</td>
                  <td className="num">{svc.trackedUnitsLabel}</td>
                  <td className="num">
                    {formatCreditsValue(svc.usedCredits, svc.creditUnit, costRates)} /{" "}
                    {svc.totalCredits > 0
                      ? formatCreditsValue(svc.totalCredits, svc.creditUnit, costRates)
                      : "∞"}
                  </td>
                  <td
                    className="num"
                    style={{
                      fontWeight: 600,
                      color:
                        svc.status === "critical"
                          ? "var(--accent-signal)"
                          : svc.status === "warning"
                            ? "var(--accent-amber)"
                            : "var(--accent-lime)",
                    }}
                  >
                    {formatCreditsValue(svc.remainingCredits, svc.creditUnit, costRates)}
                  </td>
                  <td className="num">{formatCost(svc.totalSpendUsd, costRates)}</td>
                  <td
                    className="num"
                    style={{
                      color:
                        svc.remainingBudgetUsd !== null && svc.remainingBudgetUsd < 0
                          ? "var(--accent-signal)"
                          : "var(--ink-primary)",
                    }}
                  >
                    {svc.remainingBudgetUsd !== null
                      ? svc.remainingBudgetUsd < 0
                        ? `-${formatCost(Math.abs(svc.remainingBudgetUsd), costRates)}`
                        : formatCost(svc.remainingBudgetUsd, costRates)
                      : "—"}
                  </td>
                  <td className="num">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setModalState({ mode: "edit", service: svc })}
                    >
                      Configure
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalState && (
        <ServiceBudgetModal
          mode={modalState.mode}
          service={modalState.service}
          costRates={costRates}
          onClose={() => setModalState(null)}
          onSave={onSaveService}
          onDelete={onDeleteService}
        />
      )}
    </div>
  )
}
