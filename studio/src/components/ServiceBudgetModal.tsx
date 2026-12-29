import React, { useState } from "react"
import type {
  CostRates,
  ServiceBillingCycle,
  ServiceBudgetConfig,
  ServiceCategory,
  ServiceCreditUnit,
  ServiceUsageRow,
} from "../../lib/types"
import { formatCost } from "../api"

interface Props {
  mode: "create" | "edit" | "topup"
  service?: ServiceUsageRow
  costRates: CostRates
  onClose: () => void
  onSave: (
    payload: Partial<ServiceBudgetConfig> & {
      topUpCredits?: number
      topUpBudgetUsd?: number
      clearLiveSnapshot?: boolean
    }
  ) => Promise<void>
  onDelete?: (id: string) => Promise<void>
}

const UNIT_OPTIONS: Array<{ value: ServiceCreditUnit; label: string }> = [
  { value: "credits", label: "Credits (e.g. ElevenLabs / Paxa / Suno)" },
  { value: "usd", label: "USD Pool ($ credit balance)" },
  { value: "tokens", label: "Tokens (e.g. AiPASS / LLM quota)" },
  { value: "chars", label: "Characters (TTS chars)" },
  { value: "tracks", label: "Tracks (Music generations)" },
  { value: "minutes", label: "Minutes (Audio / Video mins)" },
]

export function ServiceBudgetModal({
  mode,
  service,
  costRates,
  onClose,
  onSave,
  onDelete,
}: Props) {
  const isNew = mode === "create"
  const isTopUp = mode === "topup" && Boolean(service)

  const [name, setName] = useState(service?.name ?? "")
  const [category, setCategory] = useState<ServiceCategory>(service?.category ?? "ai")
  const [planName, setPlanName] = useState(service?.planName ?? "")
  const [billingCycle, setBillingCycle] = useState<ServiceBillingCycle>(
    service?.billingCycle ?? "monthly"
  )
  const [monthlyBudgetUsd, setMonthlyBudgetUsd] = useState(
    String(service?.monthlyBudgetUsd ?? 10)
  )
  const [creditUnit, setCreditUnit] = useState<ServiceCreditUnit>(
    service?.creditUnit ?? "credits"
  )
  const [totalCredits, setTotalCredits] = useState(String(service?.totalCredits ?? 10000))
  const [usedCreditsOffset, setUsedCreditsOffset] = useState(
    String(service?.usedCreditsManualOffset ?? 0)
  )
  const [usedUsdOffset, setUsedUsdOffset] = useState(
    String(service?.usedUsdManualOffset ?? 0)
  )
  const [enabled, setEnabled] = useState(service?.enabled ?? true)
  const [expiresAt, setExpiresAt] = useState(service?.expiresAt ?? "")
  const [notes, setNotes] = useState(service?.notes ?? "")

  // Top-up fields
  const [topUpCredits, setTopUpCredits] = useState(
    service?.creditUnit === "usd" ? "10" : service?.creditUnit === "tokens" ? "1000000" : "10000"
  )
  const [topUpBudgetUsd, setTopUpBudgetUsd] = useState("10")
  const [clearLiveSnapshot, setClearLiveSnapshot] = useState(false)

  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null)

    if (isTopUp && service) {
      const addCredits = Number(topUpCredits) || 0
      const addBudget = Number(topUpBudgetUsd) || 0
      if (addCredits <= 0 && addBudget <= 0) {
        setErr("Enter a positive credit top-up or budget increase.")
        return
      }
      setBusy(true)
      try {
        await onSave({
          id: service.id,
          topUpCredits: addCredits > 0 ? addCredits : undefined,
          topUpBudgetUsd: addBudget > 0 ? addBudget : undefined,
        })
        onClose()
      } catch (error) {
        setErr(error instanceof Error ? error.message : String(error))
      } finally {
        setBusy(false)
      }
      return
    }

    if (!name.trim()) {
      setErr("Enter a service name (e.g. Kling AI, Cloudflare R2, Epidemic Sound).")
      return
    }

    setBusy(true)
    try {
      const parsedBudget = Math.max(0, Number(monthlyBudgetUsd) || 0)
      const parsedTotalCredits = Math.max(0, Number(totalCredits) || 0)
      const parsedCredOffset = Math.max(0, Number(usedCreditsOffset) || 0)
      const parsedUsdOffset = Math.max(0, Number(usedUsdOffset) || 0)
      await onSave({
        id: service?.id,
        name: name.trim(),
        category,
        enabled,
        planName: planName.trim() || "Custom Plan",
        billingCycle,
        monthlyBudgetUsd: parsedBudget,
        creditUnit,
        totalCredits:
          creditUnit === "usd" && totalCredits.trim() === "" ? parsedBudget : parsedTotalCredits,
        usedCreditsManualOffset: parsedCredOffset,
        usedUsdManualOffset: parsedUsdOffset,
        expiresAt: expiresAt.trim(),
        notes: notes.trim(),
        clearLiveSnapshot: clearLiveSnapshot || undefined,
      })
      onClose()
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async () => {
    if (!service || !onDelete) return
    setBusy(true)
    setErr(null)
    try {
      await onDelete(service.id)
      onClose()
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div style={{ fontSize: 10, color: "var(--accent-lime)", letterSpacing: "0.12em" }}>
              {isTopUp
                ? "CREDIT & BUDGET TOP-UP"
                : isNew
                  ? "ADD EXTERNAL SERVICE"
                  : "CONFIGURE SERVICE BUDGET & CREDITS"}
            </div>
            <div
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 19,
                letterSpacing: "0.05em",
              }}
            >
              {isTopUp
                ? `TOP UP · ${service?.name.toUpperCase()}`
                : isNew
                  ? "TRACK NEW SERVICE"
                  : service?.name.toUpperCase()}
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            ESC
          </button>
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          {err && (
            <div className="pill signal" style={{ padding: "8px 10px", fontSize: 11 }}>
              {err}
            </div>
          )}

          {isTopUp && service ? (
            <>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: 10,
                  padding: 12,
                  background: "var(--bg-inset)",
                  border: "1px solid var(--border-hairline)",
                  borderRadius: 4,
                }}
              >
                <div className="proof-metric-item">
                  <span>Current Remaining Credits</span>
                  <span style={{ fontSize: 16, color: "var(--accent-lime)" }}>
                    {service.remainingCredits !== null
                      ? service.creditUnit === "usd"
                        ? formatCost(service.remainingCredits, costRates)
                        : `${Math.round(service.remainingCredits).toLocaleString()} ${service.creditUnit}`
                      : "Unlimited"}
                  </span>
                </div>
                <div className="proof-metric-item">
                  <span>Current Budget</span>
                  <span style={{ fontSize: 16, color: "var(--accent-amber)" }}>
                    {formatCost(service.monthlyBudgetUsd, costRates)}
                  </span>
                </div>
              </div>

              <div className="form-grid">
                <div className="field">
                  <label>Add Credits ({service.creditUnit})</label>
                  <input
                    className="input"
                    type="number"
                    min="0"
                    step="any"
                    value={topUpCredits}
                    onChange={(e) => setTopUpCredits(e.target.value)}
                    autoFocus
                  />
                </div>
                <div className="field">
                  <label>Add Budget Allocation (USD)</label>
                  <input
                    className="input"
                    type="number"
                    min="0"
                    step="0.5"
                    value={topUpBudgetUsd}
                    onChange={(e) => setTopUpBudgetUsd(e.target.value)}
                  />
                </div>
              </div>
            </>
          ) : (
            <div className="form-grid">
              <div className="field">
                <label>Service Name *</label>
                <input
                  className="input"
                  placeholder="e.g. Kling AI, Cloudflare R2, Runway"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={Boolean(service?.isBuiltIn)}
                  autoFocus={isNew}
                />
              </div>

              <div className="field">
                <label>Category</label>
                <select
                  className="select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ServiceCategory)}
                >
                  <option value="tts">Voiceover / TTS</option>
                  <option value="ai">AI / LLM</option>
                  <option value="music">Music Generation</option>
                  <option value="cloud">Cloud / Storage / CDN</option>
                  <option value="other">Other Tool / Subscription</option>
                </select>
              </div>

              <div className="field">
                <label>Plan / Tier Label</label>
                <input
                  className="input"
                  placeholder="e.g. Starter ($6/mo · 30K credits)"
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                />
              </div>

              <div className="field">
                <label>Billing Cycle</label>
                <select
                  className="select"
                  value={billingCycle}
                  onChange={(e) => setBillingCycle(e.target.value as ServiceBillingCycle)}
                >
                  <option value="monthly">Monthly</option>
                  <option value="daily">Daily Reset</option>
                  <option value="total">Prepaid / Total Pool</option>
                </select>
              </div>

              <div className="field">
                <label>Allocated Budget (USD)</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.5"
                  value={monthlyBudgetUsd}
                  onChange={(e) => setMonthlyBudgetUsd(e.target.value)}
                />
              </div>

              <div className="field">
                <label>Credit / Quota Unit</label>
                <select
                  className="select"
                  value={creditUnit}
                  onChange={(e) => setCreditUnit(e.target.value as ServiceCreditUnit)}
                >
                  {UNIT_OPTIONS.map((u) => (
                    <option key={u.value} value={u.value}>
                      {u.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Total Credits / Quota Allowance ({creditUnit})</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="any"
                  value={totalCredits}
                  onChange={(e) => setTotalCredits(e.target.value)}
                />
              </div>

              <div className="field">
                <label>External / Manual Used Credits Offset</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="any"
                  value={usedCreditsOffset}
                  onChange={(e) => setUsedCreditsOffset(e.target.value)}
                  title="Add usage incurred outside this workspace so Remaining Credits matches your dashboard"
                />
              </div>

              <div className="field">
                <label>External / Manual Spend Offset (USD)</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  value={usedUsdOffset}
                  onChange={(e) => setUsedUsdOffset(e.target.value)}
                  title="Add subscription fee or external USD spend outside workspace tracking"
                />
              </div>

              <div className="field">
                <label>Credit Expiry Date (optional)</label>
                <input
                  className="input"
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  title="Optional credit grant expiration date for countdown alerts"
                />
              </div>

              <div className="field" style={{ justifyContent: "flex-end" }}>
                <label className="settings-checkbox-row" style={{ marginTop: 18 }}>
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                  />
                  <span>Include in Total Budget &amp; Alerts</span>
                </label>
              </div>

              {service?.source === "live-api" && (
                <div className="field full">
                  <label className="settings-checkbox-row">
                    <input
                      type="checkbox"
                      checked={clearLiveSnapshot}
                      onChange={(e) => setClearLiveSnapshot(e.target.checked)}
                    />
                    <span>
                      Clear cached Live API credit snapshot (revert to workspace tracking + manual
                      offset)
                    </span>
                  </label>
                </div>
              )}

              <div className="field full">
                <label>Notes</label>
                <input
                  className="input"
                  placeholder="Billing date, rate notes, or refill instructions..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>
          )}

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              marginTop: 4,
            }}
          >
            <div>
              {!isNew && !isTopUp && service && !service.isBuiltIn && onDelete && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ color: "var(--accent-signal)", borderColor: "rgba(255,77,46,0.45)" }}
                  disabled={busy}
                  onClick={() => void handleDelete()}
                >
                  Delete Service
                </button>
              )}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn-lime" disabled={busy}>
                {busy
                  ? "Saving..."
                  : isTopUp
                    ? "Apply Top-Up"
                    : isNew
                      ? "Add Service"
                      : "Save Service"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
