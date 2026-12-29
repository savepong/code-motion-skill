import React, { useState } from "react"
import { COST_RATE_PRESETS } from "../../lib/types"
import type { CostCurrency, CostMode, CostRates, CostSummary } from "../../lib/types"
import { formatCost } from "../api"

interface Props {
  rates: CostRates
  costSummary: CostSummary
  onClose: () => void
  onSave: (patch: Partial<CostRates> & { reset?: boolean }) => Promise<void>
  onBackfill: () => Promise<void>
}

export function CostRatesModal({ rates, costSummary, onClose, onSave, onBackfill }: Props) {
  const [form, setForm] = useState<CostRates>({ ...rates })
  const [saving, setSaving] = useState(false)
  const [backfilling, setBackfilling] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const setNum = (key: keyof CostRates, value: string) => {
    const n = Number(value)
    setForm((prev) => ({ ...prev, [key]: Number.isFinite(n) && n >= 0 ? n : 0 }))
  }

  const applySubmit = async (patch: Partial<CostRates> & { reset?: boolean }) => {
    setSaving(true)
    setErr(null)
    try {
      await onSave(patch)
      onClose()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    await applySubmit(form)
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ width: "min(720px, 100%)" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div style={{ fontSize: 10, letterSpacing: "0.14em", color: "var(--accent-amber)" }}>
              PRODUCTION ECONOMICS · RATE CARD
            </div>
            <div style={{ fontFamily: "var(--font-display)", fontSize: 20, letterSpacing: "0.04em" }}>
              VIDEO COST CALCULATION RATES
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            CLOSE
          </button>
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          {err && (
            <div className="pill signal" style={{ padding: "6px 10px" }}>
              {err}
            </div>
          )}

          {/* Quick Summary & Mode Switcher */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
              gap: 10,
              padding: 12,
              background: "var(--bg-inset)",
              border: "1px solid var(--border-hairline)",
              borderRadius: 4,
            }}
          >
            <div className="proof-metric-item">
              <span>Full Production Total</span>
              <span style={{ fontSize: 16, color: "var(--accent-amber)" }}>
                {formatCost(costSummary.totalFullCostUsd, form)}
              </span>
            </div>
            <div className="proof-metric-item">
              <span>Direct API Spend Only</span>
              <span style={{ fontSize: 16, color: "var(--accent-lime)" }}>
                {formatCost(costSummary.totalApiOnlyUsd, form)}
              </span>
            </div>
            <div className="proof-metric-item">
              <span>Avg / Video ({form.mode})</span>
              <span style={{ fontSize: 16 }}>
                {formatCost(costSummary.avgCostPerVideoUsd, form)}
              </span>
            </div>
          </div>

          <div className="form-grid">
            <div className="field">
              <label>Calculation Mode</label>
              <select
                className="select"
                value={form.mode}
                onChange={(e) => setForm((p) => ({ ...p, mode: e.target.value as CostMode }))}
              >
                <option value="full">Full Production (TTS + Music + AI Tokens + Render + Custom)</option>
                <option value="api-only">Direct API Spend Only (Exclude Sub AI &amp; Local Render)</option>
              </select>
            </div>
            <div className="field">
              <label>Display Currency &amp; FX</label>
              <div style={{ display: "flex", gap: 8 }}>
                <select
                  className="select"
                  style={{ width: 110 }}
                  value={form.currency}
                  onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value as CostCurrency }))}
                >
                  <option value="USD">USD ($)</option>
                  <option value="THB">THB (฿)</option>
                </select>
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  min="1"
                  value={form.thbPerUsd}
                  onChange={(e) => setNum("thbPerUsd", e.target.value)}
                  title="THB per 1 USD exchange rate"
                  placeholder="34.5"
                />
              </div>
            </div>
          </div>

          {/* One-click Rate Card Presets */}
          <div className="section-card" style={{ padding: 12 }}>
            <div className="section-heading">
              <span>Quick Rate Card Presets</span>
              <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                Apply preset values then click Save Rate Card
              </span>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {COST_RATE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="btn btn-ghost btn-sm"
                  title={preset.description}
                  onClick={() => setForm((prev) => ({ ...prev, ...preset.rates }))}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Voiceover Rates */}
          <div className="section-card" style={{ padding: 12 }}>
            <div className="section-heading">
              <span>Voiceover / TTS Rates (USD per 1,000 chars)</span>
              <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                Flash/Turbo models auto-weighted 0.5×
              </span>
            </div>
            <div className="form-grid">
              <div className="field">
                <label>ElevenLabs ($ / 1K chars)</label>
                <input
                  className="input"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.elevenlabsPer1kChars}
                  onChange={(e) => setNum("elevenlabsPer1kChars", e.target.value)}
                />
              </div>
              <div className="field">
                <label>Paxa Labs ($ / 1K chars)</label>
                <input
                  className="input"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.paxaPer1kChars}
                  onChange={(e) => setNum("paxaPer1kChars", e.target.value)}
                />
              </div>
              <div className="field">
                <label>Gemini TTS ($ / 1K chars)</label>
                <input
                  className="input"
                  type="number"
                  step="0.005"
                  min="0"
                  value={form.geminiPer1kChars}
                  onChange={(e) => setNum("geminiPer1kChars", e.target.value)}
                />
              </div>
              <div className="field">
                <label>Google Cloud Chirp 3 ($ / 1K chars)</label>
                <input
                  className="input"
                  type="number"
                  step="0.005"
                  min="0"
                  value={form.gcpPer1kChars}
                  onChange={(e) => setNum("gcpPer1kChars", e.target.value)}
                />
              </div>
              <div className="field">
                <label>OpenAI TTS ($ / 1K chars)</label>
                <input
                  className="input"
                  type="number"
                  step="0.005"
                  min="0"
                  value={form.openaiTtsPer1kChars}
                  onChange={(e) => setNum("openaiTtsPer1kChars", e.target.value)}
                />
              </div>
              <div className="field">
                <label>Edge TTS ($ / 1K chars)</label>
                <input
                  className="input"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.edgePer1kChars}
                  onChange={(e) => setNum("edgePer1kChars", e.target.value)}
                />
              </div>
              <div className="field">
                <label>macOS Say ($ / 1K chars)</label>
                <input
                  className="input"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.sayPer1kChars}
                  onChange={(e) => setNum("sayPer1kChars", e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Music Rates */}
          <div className="section-card" style={{ padding: 12 }}>
            <div className="section-heading">
              <span>Music Generation Rates (USD)</span>
              <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                Procedural &amp; local ACE-Step default $0
              </span>
            </div>
            <div className="form-grid">
              <div className="field">
                <label>Suno ($ / track)</label>
                <input
                  className="input"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.sunoPerTrack}
                  onChange={(e) => setNum("sunoPerTrack", e.target.value)}
                />
              </div>
              <div className="field">
                <label>Gemini Lyria ($ / min)</label>
                <input
                  className="input"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.lyriaPerMin}
                  onChange={(e) => setNum("lyriaPerMin", e.target.value)}
                />
              </div>
              <div className="field">
                <label>ElevenLabs Music ($ / min)</label>
                <input
                  className="input"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.elevenlabsMusicPerMin}
                  onChange={(e) => setNum("elevenlabsMusicPerMin", e.target.value)}
                />
              </div>
              <div className="field">
                <label>ACE-Step Local ($ / track)</label>
                <input
                  className="input"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.acestepPerTrack}
                  onChange={(e) => setNum("acestepPerTrack", e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* AI & Render Compute Rates */}
          <div className="section-card" style={{ padding: 12 }}>
            <div className="section-heading">
              <span>AI Coding Tokens &amp; Local Render Compute (USD)</span>
              <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                All inputs are stored in USD and converted for display
              </span>
            </div>
            <div className="form-grid">
              <div className="field">
                <label>AI Input ($ / 1M tokens)</label>
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  min="0"
                  value={form.aiInputPer1MTokens}
                  onChange={(e) => setNum("aiInputPer1MTokens", e.target.value)}
                />
              </div>
              <div className="field">
                <label>AI Output ($ / 1M tokens)</label>
                <input
                  className="input"
                  type="number"
                  step="0.5"
                  min="0"
                  value={form.aiOutputPer1MTokens}
                  onChange={(e) => setNum("aiOutputPer1MTokens", e.target.value)}
                />
              </div>
              <div className="field">
                <label>Default AI Passes / Video</label>
                <input
                  className="input"
                  type="number"
                  step="0.5"
                  min="0"
                  value={form.aiIterationsPerVideo}
                  onChange={(e) => setNum("aiIterationsPerVideo", e.target.value)}
                />
              </div>
              <div className="field">
                <label>Render Compute ($ / 1K frames)</label>
                <input
                  className="input"
                  type="number"
                  step="0.001"
                  min="0"
                  value={form.renderPer1kFrames}
                  onChange={(e) => setNum("renderPer1kFrames", e.target.value)}
                />
              </div>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={saving || backfilling}
                onClick={() => void applySubmit({ reset: true })}
              >
                Reset Defaults
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={saving || backfilling}
                onClick={async () => {
                  setBackfilling(true)
                  setErr(null)
                  try {
                    await onBackfill()
                  } catch (e) {
                    setErr(e instanceof Error ? e.message : String(e))
                  } finally {
                    setBackfilling(false)
                  }
                }}
              >
                {backfilling ? "Backfilling..." : "Backfill All cost.json"}
              </button>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn-lime" disabled={saving || backfilling}>
                {saving ? "Saving..." : "Save Rate Card"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
