# Code Motion — 2027 Product, Architecture & Monetization Roadmap

> **Baseline:** `v0.7.10+` (December 2026) — Full-featured, MIT-licensed AI video-as-code engine and broadcast Studio (`studio/`) with:
> - **19 deterministic Canvas 2D style engines** + offline/satellite cartography (`mapcast`), kinetic captions, multi-variant batching, commercial ad kit (`adKit.js`), Connected TV (`--tv`) 4K preset, and AI/procedural music.
> - **8 TTS engines & Voice Clone Studio**: Edge TTS, ElevenLabs, Paxa Labs, Google Gemini TTS, GCP Chirp 3 HD, OpenAI `gpt-4o-mini-tts`, macOS Say, and **Self-Hosted Local TTS** (`F5-TTS-TH` + Apple Silicon `mlx-audio` Kokoro-82M / **Qwen3-TTS zero-shot English voice cloning**) with `TTS_FALLBACK_CHAIN` and Studio mic recorder/library.
> - **End-to-End Broadcast Studio (`studio/`)**: Live `@remotion/player` preview, managed Remotion Studio with broadcast skin, Content Calendar & scheduling, Services & Credits Budget Hub (multi-modality Gemini burn + credit expiry tracking), Growth Lab + AiPASS LLM advisor, 4-platform Channel Hub (YT/TT/IG/FB), and incremental Cloud Storage Sync (R2/S3/GCS/Google Drive OAuth/Local Mirror).
> - **Publishing, Compliance & Catalog Growth**: 6-platform syndication, **4-platform Policy Guardrails** (`lint:policy`, synthetic media disclosures, cross-channel upload ledger, 9-point QA checklist), multi-language YouTube Localizations (`localize:yt`), YPP Monetization Tracker (`track:yt`), YouTube Old-Video Re-Boost (`reboost:yt`), and per-user branding/privacy isolation.
> - **Hardened Modular Foundation**: Route-modularized `studio/server.ts` (`studio/routes/*`), decomposed Studio UI tabs/hooks, global Host-header & SSRF/credential-exfil guards, and sandboxed Local TTS / asset-sync boundaries.
>
> **2027 North Star:** Transform `code-motion-skill` from a developer's local power platform into a **cleanly packaged Open-Core & Cloud SaaS business** (`v0.8` → `v1.0` → `v2.0`) serving AI-native creators, SaaS founders, and performance-marketing agencies globally and in SEA/Thailand.

---

## Strategic Thesis: Open-Core + Cloud Flywheel

```mermaid
flowchart LR
  oss["MIT Community Core<br/>(CLI, Skill, Local Studio & 19 Base Engines)"] --> pro["Code Motion Pro<br/>(Visual Beat Editor, Brand Kits & Commercial Packs)"]
  oss --> cloud["Code Motion Cloud<br/>(Zero-Setup Render Farm + Unified Credits)"]
  media["Owned Media Channels<br/>& Case Studies"] --> oss
  pro --> cloud
  cloud --> api["Agency Workspaces &<br/>Programmatic Video API / MCP"]
```

### Free (MIT) vs. Commercial Boundary (Post-`v0.7.10`)

Because commits through `v0.7.10` are released under [LICENSE](LICENSE) (MIT), **all existing capabilities through `v0.7.10` remain permanently MIT**. Starting in Q1 2027 (`v0.8.0+`), net-new commercial value is cleanly separated into private packages and hosted infrastructure:

| Layer | License / Distribution | Included Capabilities |
| :--- | :--- | :--- |
| **Community Core** (`code-motion-skill`) | **MIT (Free Forever)** | Everything shipped through `v0.7.10`: Agent skill (`SKILL.md`), local CLI (`render`, `stills`, `voiceover`, `lint:policy`, `reboost:yt`, `localize:yt`), `VIDEO.md` open-format interop (`videomd`), 19 base style engines, Local TTS / Voice Clone Lab, local Broadcast Studio (`studio/`), local Cloud/Drive sync, BYO-key publishing, validated capability/pricing catalog, motion-aware post-render QA (`verify:video`), and `verify` suite. |
| **Code Motion Pro** (`@code-motion/pro`, private repo) | **Commercial License** (Monthly or Annual) | **Visual Beat & Timeline Editor** (no-code beat/hook/offer/caption editing in Studio), **Reference-to-Brand Remake Studio** (clone pacing/layout from a reference video or `VIDEO.md` breakdown into a client Brand Kit with frame-level diff scoring), **Multi-Brand Kits** (saved client logos, custom fonts, palettes, intro/outro/legal presets), **Commercial Blueprint Packs** (SaaS launch, e-commerce ad matrices, finance/geopolitics doc packs), **White-Label Client Exports**, **Automated Multi-Channel A/B Variant Studio**, and priority commercial style updates. |
| **Code Motion Cloud** (`app.codemotion.*`, private repo) | **Hosted SaaS + Usage Credits** | Zero-setup cloud rendering (no Bun/Chrome/`ffmpeg`/Python GPU setup), **Unified Credit Wallet** (Compute + LLM + ElevenLabs/Paxa/Gemini/OpenAI TTS + Lyria/ACE-Step music), **1-Click Managed OAuth** publishing across 6 platforms, hosted `storyboard.html` client review portals, closed-loop Growth Lab + Re-Boost automation, and **Programmatic Video REST/MCP API**. |

---

## Quarterly Roadmap (Q1 – Q4 2027)

### Q1 2027 (`v0.8.0`) — Monorepo Extraction, Tech-Debt Paydown & Revenue Pilot
**Theme:** *Eliminate cross-package coupling and remaining audit debt while closing the first paying pilot customers.*

#### Engineering & Architecture
- [x] **TH-AI Passport (AiPASS 3.0) OpenAI-Compatible Wrapper:** Native `aipass` LLM provider (`studio/lib/llm.ts`), `OPENAI_BASE_URL` support, JSON-mode retry, `$0` token accounting, and Asia/Bangkok 02:00 ICT daily quota guard.
- [x] **Multi-Engine & Self-Hosted Local TTS Foundation:** Shipped Gemini TTS, GCP Chirp 3 HD, OpenAI TTS, Local TTS (`F5-TTS-TH` + MLX Kokoro/Qwen3-TTS voice cloning), `TTS_FALLBACK_CHAIN`, and Voice Clone Studio.
- [x] **Multi-User Privacy Isolation & Security Hardening (v0.7.10+):** Removed hardcoded personal handles/logos, split `studio/server.ts` into `studio/routes/*`, decomposed `ProjectDrawer`/`SettingsModal`/`App`, enforced global Host-header validation, S3 SSRF/credential-exfil guards, `local-tts-server.py` `VOICES_DIR` containment, and symlink-safe asset sync.
- [ ] **Shared Package & Monorepo Extraction (`packages/`):** Break the bidirectional import cycle between `studio/` and `examples/tutorial/` by migrating to a root Bun workspace:
  - `packages/shared` — unified LLM router (consolidate duplicated Gemini/Anthropic/OpenAI/AiPASS callers & model defaults), unified Google/YouTube OAuth token refresh (supporting multi-channel profiles everywhere), single `.env` loader, **schema-validated Capability & Pricing Catalog** (covering TTS engines, LLM providers including AiPASS, music backends, and renderers with limits, commercial license flags, `verified.date`, and a 90-day CI staleness check, inspired by `rea-video`'s `capabilities/`), style registry, and `project-paths`.
  - `packages/core` & `packages/cli` — extract core video engines, style modules, and CLI scripts out of `examples/tutorial/` (keeping `examples/tutorial` as a thin runnable starter template).
  - `packages/studio` — clean unidirectional dependency on `packages/shared` and `packages/core`.
- [ ] **Toolchain & Runtime Consolidation:** Align `typescript`, `react`, `react-dom`, `@types/react`, and `@types/bun` across all workspace packages under a single root `bun.lock` (eliminating the current TS `5.9` vs `7.0.2` split and brittle `studio/tsconfig.json` path shims).
- [ ] **Studio Performance & Remaining Component Modularization:**
  - Split remaining large Studio views (`CalendarView.tsx`, `VoiceCloneLab.tsx`, `ServicesBudgetView.tsx`, `ChannelHubModal.tsx`) into sub-components/hooks.
  - Replace synchronous large-file reads (`sha256File` / `pushCloudSync` in `cloud-sync.ts`) with streaming hashing/uploads, replace sync `execFileSync("ffprobe")` in `local-tts.ts` with async probes, and add cross-process lockfile coordination between CLI (`cost.ts`, `discover-topics.ts`) and Studio writes.
  - Add cached/incremental `buildStatePayload()` invalidation so mutating routes don't rescan all 60+ projects synchronously on every edit.
- [ ] **Release Hygiene & Git Tag Alignment:** Cut clean version tags (`v0.7.10` baseline → `v0.8.0` after monorepo extraction) and automate changelog/tag checks in CI.
- [ ] **Renderer License & Cloud Architecture Decision:** Benchmark & choose the hosted SaaS rendering engine before building Cloud workers:
  - *Option A:* **Remotion Company / SaaS License** (fastest time-to-cloud, native compatibility with `@remotion/player`).
  - *Option B:* **Owned Headless Playwright + `ffmpeg` Canvas Frame Renderer** (open-weights HTML/Canvas rendering that leverages deterministic `draw(ctx, W, H, t)` + offline Web Audio to eliminate Remotion's commercial SaaS licensing fee).
- [ ] **Motion-Aware Post-Render Visual QA (`verify:video`):** Extend beyond static `lint-stills` with deterministic frame-delta checks (frozen frames, blank/black frames, sudden brightness spikes, and audio-visual timing lag) plus optional cached video-watching QA (`agy` / Gemini sequential frame inspection).
- [ ] **Platform OAuth App Reviews (Start Early):** Submit developer app verification for **YouTube Data API**, **Meta Graph API (IG/FB)**, **TikTok Content Posting API v2**, **X**, and **LinkedIn** so 1-click managed publishing is approved ahead of Q3 Cloud Beta.
- [ ] **TH-AI Passport Developer Route Activation (Jan 4 – Apr 30, 2027):** Complete `aipass.go.th` Developer Route course and claim free API key (**Jan 4–31, 2027**, 50,000-key cap); activate live **10M tokens/day** Thailand GPU inference on **Feb 1 – Apr 30, 2027** for ฿0 Thai/EN generation & Growth Lab coaching (respecting the 14-day inactivity window).

#### Go-To-Market & Monetization
- [ ] **Productized Service Pilot (Immediate Cash Flow):** Onboard 3–5 paid pilot clients (SaaS launch videos via `product-launch-keynote` at \$500–\$1,500/video; e-commerce/performance ad variant packs via `adKit.js` + `variants.ts` at \$1,500–\$3,000/mo).
- [ ] **Owned Media Proof Engine:** Publish consistent weekly series (Thai + English) using the full pipeline + `reboost:yt` catalog optimization with *"Made with Code Motion"* attribution.
- [ ] **Commercial Pro Repo & Pre-Orders:** Set up private `@code-motion/pro` repo + license validation (Polar / Stripe / Lemon Squeezy) and open Founding Member Pro licenses (\$99–\$149/yr) to the first 50 creators/developers.

**Q1 Exit Gate:** Monorepo (`packages/shared`, `packages/core`, `packages/cli`, `packages/studio`) live with unified TS/React versions, renderer licensing decided, OAuth apps submitted, and 3+ paid pilot clients.

---

### Q2 2027 (`v1.0.0`) — Public Open-Core Launch & Studio Pro
**Theme:** *Ship a rock-solid `v1.0.0` CLI + Skill for developers and turn Studio Pro into an indispensable daily workstation for creators.*

#### Engineering & Product
- [ ] **`code-motion` v1.0.0 CLI & Agent Skill Release:** One-command project bootstrap (`bunx code-motion init`), strict JSON Schema validation for `narration.json` / `timing.js` / `social.json`, multi-harness plugin manifests (`.claude-plugin/`, `.codex-plugin/`, `.agents/plugins/`, `install_skill.sh`), and official integration guides for Claude Code, Cursor, Codex, and Antigravity.
- [ ] **`VIDEO.md` Open-Format Interop (MIT Core) & Reference-to-Brand Remake Studio (Pro):** MIT Core ships `bun run videomd export|import|check` (L0–L3 layered spec export + `rea-video` / `VIDEO.md` → `code-motion` project scaffolding); Pro adds visual Reference-to-Brand remakes (remap extracted pacing/hooks into client Brand Kits + `ADKIT` offers with spatial, color, and timing-lag alignment scoring).
- [ ] **Structured Creator & Agent Memory (`prefs.json` + `corrections.jsonl`):** Persist recurring creator preferences and visual/copy corrections locally, surfacing them as `SKILL.md` pre-flight hints after appearing in 2+ projects without silently mutating classifier/template defaults.
- [ ] **Studio Pro Visual Beat Editor (`@code-motion/pro`):**
  - Edit narration copy, voice assignments, styles, `ADKIT` offers/prices/promo codes, and caption themes live in the browser without hand-editing JS.
  - **Multi-Brand Kits:** Reusable per-channel / per-client brand profiles (logos, custom fonts, palettes, intro/outro CTAs, copyright footers, and policy disclosure defaults).
- [ ] **Turnkey Commercial Blueprint Packs (Pro):** Ship 10+ production-ready templates:
  - SaaS Feature Launch & GitHub Changelog Recap
  - E-commerce Product Ad Matrix (Hook → Problem → Demo → Offer → Countdown)
  - Geopolitics / Finance Documentary Map (`editorial-map` + `mapcast` + `--tv` 4K)
  - Episodic Storytelling & Faceless Channel Pack (series continuity + cliffhanger + multilingual localizations)
- [ ] **Unified 4-Platform Policy Gate in Studio UI:** Surface full `lint:policy` diagnostics (YouTube, TikTok, Instagram, Facebook) directly inside the Studio drawer alongside the 9-point QA checklist.

#### Go-To-Market & Monetization
- [ ] **Public `v1.0` Launch Campaign:** Coordinated launch on GitHub, Product Hunt, Hacker News, X, YouTube (launch film rendered with Code Motion itself), and Thai AI/dev communities.
- [ ] **TH-AI Passport Hackathon & Max Key Upgrade (May 2027):** Submit a `code-motion` Thai video/ad automation showcase on AiPASS Developer Route API to compete for **Max Key (30M tokens/day)** and accelerate Thai creator adoption.
- [ ] **Self-Serve Pro & Agency Checkout Live:** Automated billing, license provisioning, and EN + TH onboarding documentation.

**Q2 Exit Gate:** `v1.0.0` launched publicly, Studio Pro usable without touching JS, and repeatable self-serve Pro subscription revenue.

---

### Q3 2027 (`v1.5.0`) — Code Motion Cloud Beta (Hosted SaaS & Unified Credits)
**Theme:** *Eliminate local setup friction (Bun, Chrome, `ffmpeg`, Python TTS, 6+ API keys) to unlock non-coder creators and recurring credit margins.*

#### Engineering & Infrastructure
- [ ] **Multi-Tenant Cloud Web App & Auth:** Hosted `studio/` with user accounts, tenant-isolated R2/S3 storage, and instant browser preview.
- [ ] **Distributed Cloud Render & Audio Workers:** Stateless worker pool executing `lint-stills` → `lint:policy` → multi-engine TTS / hosted voice cloning → headless video render → `-14 LUFS` mastering → thumbnail generation with real-time SSE/WebSocket progress streaming.
- [ ] **Unified Credit Ledger & Metered Billing:** Productionize `studio/lib/services-budget.ts`, `cost.ts`, and `tokens.ts` into a real-time metered credit wallet:
  - Single subscription + top-up credit packs covering **Render Compute + LLM + TTS + AI Music** with expiry & multi-modality tracking.
  - Target **60%–70% gross margin** (2.5×–3× markup over raw API/compute costs).
  - Support encrypted **BYOK (Bring Your Own Key)** on developer tiers (including official AiPASS / OpenAI-compatible endpoints) without relying on unofficial session scraping.
- [ ] **Managed 1-Click Social Syndication:** Hosted OAuth token vault & scheduled publishing queue for YouTube, Instagram, Facebook, TikTok, X, and LinkedIn backed by `optimal-schedule.ts` (`global` / `th` / `us` / `eu` peaks) and 4-platform policy guardrails.
- [ ] **Closed-Loop Growth Lab & Auto Re-Boost:** Auto-sync views, retention, CTR, and YPP watch hours (`track:yt`) into `advisor.ts` to rank styles/hooks and propose one-click `reboost:yt` metadata/thumbnail refreshes on underperforming evergreen videos.

#### Go-To-Market & Monetization
- [ ] **Cloud Private Beta → Open Beta:** Migrate waitlist and local Pro subscribers onto Cloud plans.
- [ ] **Creator Affiliate Program:** 20–30% recurring commission for YouTube/TikTok AI educators reviewing Code Motion Cloud.

**Q3 Exit Gate:** Non-coders can go from Topic / Product URL → Policy-Checked, Published 6-Platform Campaign entirely in the browser with unified credit billing.

---

### Q4 2027 (`v2.0.0`) — Agency Scale, Programmatic Video API & Ecosystem
**Theme:** *Expand upmarket into B2B agencies, e-commerce automation, and a third-party style ecosystem.*

#### Engineering & Product
- [ ] **Programmatic Video REST API & Hosted MCP Server (`v1`):**
  - Headless endpoints (`POST /v1/generate`, `POST /v1/remake`, `POST /v1/variants`, `POST /v1/render`, `POST /v1/reboost`) with webhook callbacks for SaaS changelogs (GitHub PR → Release Video), Reference URL/MP4/`VIDEO.md` → Branded Ad Matrix (`POST /v1/remake`), Shopify/e-commerce catalogs (Product URL → 9:16 Ad Pack), and automated data briefings.
  - Official hosted **Code Motion MCP Server** returning token-efficient `VIDEO.md` L0/L1 summaries and token-annotated maps so any AI agent can inspect large catalogs, generate, lint, render, and schedule videos via API credits without blowing context windows or requiring local compute.
- [ ] **Agency Workspaces & Client Review Portals:**
  - Multi-seat RBAC (`Admin`, `Producer`, `Client Reviewer`).
  - Shareable hosted `storyboard.html` approval links with beat-level client comments and sign-off before spending render credits.
  - Automated client ROI & production cost reports exported in USD/THB (`cost.ts`).
- [ ] **Autonomous A/B Creative Optimizer:** Generate 3–5 hook & thumbnail variants (`variants.ts`), measure real post-publish CTR/retention across channels, and auto-propose next-round winners.
- [ ] **Style Engine SDK & Creator Marketplace:** Public SDK + sandbox verifier for third-party Canvas 2D / WebGL style packs with an **80/20 revenue split** for style authors.

#### Go-To-Market & Monetization
- [ ] **Agency Partner Program:** Annual Agency seats + bulk credit tiers + dedicated onboarding for SEA & global creative agencies.
- [ ] **Enterprise / API Custom Contracts:** Dedicated render pools, custom brand-locked style engines, and SLA guarantees.

**Q4 Exit Gate:** Diversified revenue across Creator Cloud subscriptions, Agency seats, metered API/MCP credits, and Marketplace take-rate.

---

## 2027 Pricing & Packaging Blueprint

| Tier | Target User | Pricing | Core Value |
| :--- | :--- | :--- | :--- |
| **Community (MIT)** | Developers & Local Power Users | **\$0 / mo** | MIT CLI + Agent Skill, 19 base style engines, local Broadcast Studio, Local TTS / Voice Clone Lab, local render & BYO-key publishing. |
| **Creator Pro** | Solo Creators & Indie Founders | **\$29 – \$49 / mo** *(or \$199/yr local license)* | Visual Beat Editor, Multi-Brand Kits, Commercial Blueprint Packs, White-Label exports, starter monthly Cloud credits. |
| **Agency / Growth** | Agencies & Performance Marketers | **\$99 – \$199 / mo** | Multi-Hook × Multi-Lang A/B Variant Studio, 6-Platform Managed OAuth Scheduling, Client Storyboard Approvals, 3–5 seats, Closed-Loop Growth Lab + Auto Re-Boost. |
| **Cloud Credits** | All Cloud & API Users | **Pay-as-you-go packs** | Unified compute + LLM + ElevenLabs/Paxa/Gemini/OpenAI TTS + Lyria/ACE-Step music credits (metered via `services-budget.ts` & `cost.ts`). |
| **Enterprise / API** | SaaS & E-commerce Platforms | **\$499+ / mo** | Programmatic Video REST API & hosted MCP server, custom brand-locked style engines, dedicated render pools, SLA. |

---

## 2027 Target Milestones (Solo / Lean-Team Benchmarks)

| Quarter | Version | Community (GitHub / Weekly CLI) | Paying Customers | Target MRR | Primary Focus |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Q1 2027** | `v0.8.0` | 500+ stars · 100+ weekly installs | 3–5 agency pilots + 30–50 founding Pro | \$2k – \$5k *(incl. services)* | Monorepo extraction, TS/React alignment, renderer decision, pilot revenue. |
| **Q2 2027** | `v1.0.0` | 2,000+ stars · 500+ weekly installs | 150–250 Pro / Agency | \$5k – \$10k MRR | Public `v1.0` launch + Studio Pro Visual Beat Editor & Brand Kits. |
| **Q3 2027** | `v1.5.0` | 4,000+ stars · 1,000+ weekly installs | 350–500 Cloud + Pro | \$15k – \$25k MRR | Hosted Cloud Beta, unified credit ledger, 1-click managed social sync. |
| **Q4 2027** | `v2.0.0` | 7,500+ stars · 2,000+ weekly installs | 600–1,000+ (incl. 20+ agencies / API) | \$35k – \$50k+ MRR | Agency scale, Render REST/MCP API, Style Marketplace. |

---

## Key Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **Remotion SaaS / Company Licensing** | Hosting Remotion in a paid SaaS without a commercial license violates Remotion's license terms. | Decide in Q1: budget for Remotion SaaS licensing once MRR > \$5k, or ship a lightweight Playwright + `ffmpeg` deterministic Canvas renderer (feasible because visuals are pure Canvas 2D + Web Audio). |
| **MIT License Scope Creep** | Committing net-new commercial Pro/Cloud modules into the MIT repo makes them permanently open-source. | Freeze the MIT Community baseline at `v0.7.10` / `v0.8.0` monorepo core; place all net-new Pro & Cloud packages in private commercial repos (`code-motion-pro`, `code-motion-cloud`). |
| **Cross-Package Drift & Tech Debt** | Divergent TS/React versions and duplicated OAuth/LLM callers slow down releases and introduce security regressions. | Complete `packages/shared` extraction and root Bun workspace consolidation in Q1 `v0.8.0`, gated by unified CI typecheck + security regression tests. |
| **Social Platform OAuth Review Delays** | TikTok and Meta Graph API reviews can take 4–12 weeks and reject apps without live demo videos. | Submit app verifications in Q1 using live `studio/` demos; keep local BYO-key + TikTok Creator Kit export as a zero-friction fallback. |
| **Cloud Render Cost Spikes** | Long 60 fps / 4K (`--tv`) multi-variant renders can erode SaaS margins if billed flat-rate. | Meter all cloud renders by rendered frames + TTS/LLM/music usage via `cost.ts` & `services-budget.ts`; enforce `lint-stills` + `lint:policy` + storyboard approval gates before full MP4 renders. |
| **Unofficial Edge TTS Breakage** | `msedge-tts` can throttle or break without notice on commercial workloads. | Keep Edge TTS & self-hosted Local TTS for Free/local tiers; route paid Cloud plans through SLA-backed ElevenLabs, Paxa Labs, Gemini, GCP Chirp 3, and OpenAI TTS with `TTS_FALLBACK_CHAIN`. |
| **TH-AI Passport Key Expiry / Program Window** | AiPASS 3.0 Developer Route keys revoke after **14 days of inactivity**, and the free 10M tokens/day window runs Feb 1 – Apr 30, 2027. | Track `daysSinceLastUse` and daily ICT quota in `studio/lib/llm.ts`, auto-fall back to Gemini/Anthropic/OpenAI when capped or post-window, and never rely on unofficial cookie-scraping proxies in Cloud. |

---

## Immediate Next 30 Days (Dec 2026 → Jan 2027)

1. **Tag `v0.7.10` (and cut `v0.7.11` for the modular Studio + security hardening pass)** as the clean MIT Community baseline, and create the private `@code-motion/pro` repo for net-new commercial features.
2. **Execute Q1 Monorepo Extraction (`v0.8.0`):** Create `packages/shared` (consolidating Gemini/Anthropic/OpenAI/AiPASS LLM calls, Google/YouTube OAuth refresh, `.env` parsing, and pricing tables) and unify root `bun.lock` + TypeScript/React versions.
3. **Package 2 flagship paid pilot offers** using existing capabilities (`product-launch-keynote` SaaS Launch Video + `adKit.js` / `variants.ts` Performance Ad Pack) and close 3 pilot clients.
4. **Audit & decide Cloud renderer path** (benchmark Playwright + `ffmpeg` vs. Remotion Cloud licensing cost per 60-second 60 fps video).
5. **Submit Meta, TikTok, and YouTube OAuth app verifications** so 1-click publishing is unblocked ahead of Q3 Cloud Beta.
6. **Enroll in TH-AI Passport (`aipass.go.th`) Developer Route on Jan 4, 2027** (finish ThaID / ทางรัฐ e-KYC now; claim key before Jan 31 / 50,000-key cap so the 10M tokens/day quota activates Feb 1, 2027).
