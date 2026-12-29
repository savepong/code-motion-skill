import React from "react"
import type { StyleMeta } from "../../../lib/scanner"
import type { StudioDataFile, StudioSettings } from "../../../lib/types"

interface GeneralSettingsTabProps {
  general: StudioSettings["general"]
  setGeneral: React.Dispatch<React.SetStateAction<StudioSettings["general"]>>
  goalForm: StudioDataFile["channelGoals"]
  setGoalForm: React.Dispatch<React.SetStateAction<StudioDataFile["channelGoals"]>>
  styles: StyleMeta[]
}

export function GeneralSettingsTab({
  general,
  setGeneral,
  goalForm,
  setGoalForm,
  styles,
}: GeneralSettingsTabProps) {
  return (
    <>
      <div className="section-card" style={{ padding: 14 }}>
        <div className="section-heading">
          <span>Channel Growth Goals</span>
          <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
            Used by Growth Lab &amp; AI Coach
          </span>
        </div>
        <div className="form-grid">
          <div className="field">
            <label>Target Followers</label>
            <input
              className="input"
              type="number"
              min="0"
              step="500"
              value={goalForm.targetFollowers}
              onChange={(e) =>
                setGoalForm((p) => ({
                  ...p,
                  targetFollowers: Math.max(0, Math.round(Number(e.target.value) || 0)),
                }))
              }
            />
          </div>
          <div className="field">
            <label>Weekly Uploads Target</label>
            <input
              className="input"
              type="number"
              min="1"
              max="100"
              value={goalForm.weeklyUploadsTarget}
              onChange={(e) =>
                setGoalForm((p) => ({
                  ...p,
                  weeklyUploadsTarget: Math.max(1, Math.round(Number(e.target.value) || 1)),
                }))
              }
            />
          </div>
          <div className="field">
            <label>Primary Audience</label>
            <select
              className="select"
              value={goalForm.targetAudience}
              onChange={(e) =>
                setGoalForm((p) => ({
                  ...p,
                  targetAudience: e.target.value as "global" | "th" | "both",
                }))
              }
            >
              <option value="both">Global + Thailand (Bilingual)</option>
              <option value="global">Global (English)</option>
              <option value="th">Thailand (Thai / Isan)</option>
            </select>
          </div>
          <div className="field">
            <label>Primary Niche / Positioning</label>
            <input
              className="input"
              value={goalForm.primaryNiche}
              onChange={(e) => setGoalForm((p) => ({ ...p, primaryNiche: e.target.value }))}
              placeholder="Code-Motion Explainers, Tech Disasters..."
            />
          </div>
        </div>
      </div>

      <div className="section-card" style={{ padding: 14 }}>
        <div className="section-heading">
          <span>Workspace Defaults</span>
          <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
            Defaults for new ideas &amp; startup sync
          </span>
        </div>
        <div className="form-grid">
          <div className="field">
            <label>Default Visual Style</label>
            <select
              className="select"
              value={general.defaultStyle}
              onChange={(e) => setGeneral((p) => ({ ...p, defaultStyle: e.target.value }))}
            >
              {styles.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name} ({st.id})
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Default Language</label>
            <select
              className="select"
              value={general.defaultLang}
              onChange={(e) =>
                setGeneral((p) => ({
                  ...p,
                  defaultLang: e.target.value as "en" | "th" | "bilingual",
                }))
              }
            >
              <option value="en">English (EN)</option>
              <option value="th">Thai (TH)</option>
              <option value="bilingual">Bilingual (EN + TH)</option>
            </select>
          </div>
          <div className="field">
            <label>Default Aspect Ratio</label>
            <select
              className="select"
              value={general.defaultAspect}
              onChange={(e) =>
                setGeneral((p) => ({
                  ...p,
                  defaultAspect: e.target.value as "9:16" | "16:9" | "1:1",
                }))
              }
            >
              <option value="9:16">9:16 Vertical (Shorts / Reels / TikTok)</option>
              <option value="16:9">16:9 Landscape (YouTube)</option>
              <option value="1:1">1:1 Square (Feed)</option>
            </select>
          </div>
          <div className="field" style={{ justifyContent: "flex-end" }}>
            <label className="settings-checkbox-row">
              <input
                type="checkbox"
                checked={general.autoSyncSocialOnStartup}
                onChange={(e) =>
                  setGeneral((p) => ({ ...p, autoSyncSocialOnStartup: e.target.checked }))
                }
              />
              <span>Auto-sync social channels on Studio startup</span>
            </label>
          </div>
        </div>
      </div>

      <div className="section-card" style={{ padding: 14 }}>
        <div className="section-heading">
          <span>Automatic Data Pull &amp; Live Watch</span>
          <span style={{ fontSize: 10, color: "var(--accent-lime)" }}>
            LIVE SSE PUSH + BACKGROUND SCHEDULER
          </span>
        </div>
        <div className="form-grid">
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            <label className="settings-checkbox-row" htmlFor="settings-auto-watch-workspace">
              <input
                id="settings-auto-watch-workspace"
                name="autoWatchWorkspace"
                type="checkbox"
                checked={general.autoWatchWorkspace}
                onChange={(e) =>
                  setGeneral((p) => ({ ...p, autoWatchWorkspace: e.target.checked }))
                }
              />
              <span>
                Watch local workspace files (<code>projects/</code>, <code>out/</code>,{" "}
                <code>studio-data.json</code>) and push live updates automatically
              </span>
            </label>
          </div>
          <div className="field">
            <label htmlFor="settings-social-sync-interval">Social Channels Auto-Sync Interval</label>
            <select
              id="settings-social-sync-interval"
              name="socialSyncIntervalMin"
              className="select"
              value={String(general.socialSyncIntervalMin)}
              onChange={(e) =>
                setGeneral((p) => ({ ...p, socialSyncIntervalMin: Number(e.target.value) || 0 }))
              }
            >
              <option value="0">Manual only (Off)</option>
              <option value="5">Every 5 minutes</option>
              <option value="15">Every 15 minutes (Recommended)</option>
              <option value="30">Every 30 minutes</option>
              <option value="60">Every 60 minutes</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="settings-credits-sync-interval">
              Live Credits &amp; Local AI Tokens Interval
            </label>
            <select
              id="settings-credits-sync-interval"
              name="creditsSyncIntervalMin"
              className="select"
              value={String(general.creditsSyncIntervalMin)}
              onChange={(e) =>
                setGeneral((p) => ({ ...p, creditsSyncIntervalMin: Number(e.target.value) || 0 }))
              }
            >
              <option value="0">Manual only (Off)</option>
              <option value="15">Every 15 minutes</option>
              <option value="30">Every 30 minutes (Recommended)</option>
              <option value="60">Every 60 minutes</option>
              <option value="120">Every 2 hours</option>
            </select>
          </div>
        </div>
      </div>
    </>
  )
}
