import React from "react"
import type { IntegrationCheckItem } from "../../../lib/types"

interface IntegrationsTabProps {
  integrations: IntegrationCheckItem[]
  onOpenCostRates: () => void
  onOpenChannelsTab: () => void
  onClose: () => void
}

export function IntegrationsTab({
  integrations,
  onOpenCostRates,
  onOpenChannelsTab,
  onClose,
}: IntegrationsTabProps) {
  return (
    <div className="section-card" style={{ padding: 14 }}>
      <div className="section-heading">
        <span>Connected Services &amp; Environment Keys</span>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              onClose()
              onOpenCostRates()
            }}
          >
            Cost Rate Card ↗
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenChannelsTab}>
            Manage YT·TT·IG·FB →
          </button>
        </div>
      </div>

      <div className="integration-grid">
        {integrations.map((item) => (
          <div key={item.id} className="integration-card">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span style={{ fontWeight: 600, fontSize: 12 }}>{item.label}</span>
              <span className={`pill ${item.configured ? "lime" : ""}`}>
                {item.configured ? "READY" : "UNSET"}
              </span>
            </div>
            <div style={{ fontSize: 11, color: "var(--ink-secondary)" }}>{item.detail}</div>
            <div style={{ fontSize: 10, color: "var(--ink-muted)" }}>
              Source: <code>{item.source}</code>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
