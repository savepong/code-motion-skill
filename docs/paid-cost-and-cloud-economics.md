# Code Motion — Paid Starter Cost & Cloud Unit Economics Model

> **Baseline:** Measured from workspace telemetry (`projects/` — 48 local projects, 37 with `narration.json`), FX rate **34.5 THB/USD** ([`studio/lib/cost.ts`](../studio/lib/cost.ts)), and the commercialization plan in [`ROADMAP.md`](../ROADMAP.md).

---

## 1. ข้อมูลฐานจริงของโปรเจกต์ (Workspace Telemetry)

| ภาษา | จำนวนโปรเจกต์ | สัดส่วนจริง | ตัวอักษรเฉลี่ย / คลิป | ความยาวเฉลี่ย / คลิป | เฟรมเฉลี่ย @ 60 fps |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **ภาษาไทย (TH)** | 25 | **68%** | **1,012 chars** | **104 วิ** (~1.73 นาที) | 6,240 frames |
| **ภาษาอังกฤษ (EN)** | 12 | **32%** | **623 chars** | **49 วิ** (~0.82 นาที) | 2,940 frames |
| **รวมทั้งหมด** | **37** *(48 รวมไม่มีบท)* | **100%** | **878 chars** | **86 วิ** (~1.43 นาที) | 5,160 frames |

> คลิปภาษาไทย (เช่น ซีรีส์เล่าเรื่อง `isan-*`, `saphan-nam-*`) ยาวกว่าคลิปภาษาอังกฤษ ~2.1 เท่า (104 วิ vs 49 วิ) และมีตัวอักษรมากกว่า ~1.6 เท่า การแยกใช้ **Paxa Labs / Gemini TTS** สำหรับไทย และ **ElevenLabs** สำหรับอังกฤษ จึงช่วยคุมต้นทุนได้ดีมาก

---

## 2. ประมาณการต้นทุนรายเดือนตามจำนวนคลิป × สัดส่วน ไทย / อังกฤษ

### สมมติฐาน 2 สูตร Paid Starter (รัน Render Local)
* **เผื่อเจนเสียงซ้ำ (Regen Buffer):** `1.2×` ของจำนวนตัวอักษรจริง
* **สูตร Lean Paid Starter:**
  * **TTS:** ไทย = Paxa Refill (`$0.01/1K chars`, เติม $10 ใช้ได้ ~1M chars) · อังกฤษ = ElevenLabs Flash 0.5× บนแผน Starter (`$6/mo` = 60K Flash chars) / Creator (`$22/mo` = 242K Flash chars)
  * **LLM:** Gemini 2.5 Flash API (`$0.30/1M in`, `$2.50/1M out` ≈ `$0.056/คลิป`)
  * **Music:** Procedural Web Audio / ACE-Step Local (`$0`)
  * **Storage & Social:** Cloudflare R2 (ฟรี 10 GB แรก, เกิน `$0.015/GB-mo`, Zero Egress) + X API PAYG (`$0.015/โพสต์` แบบไม่ใส่ URL)
* **สูตร Pro Commercial Starter:**
  * **TTS:** ไทย = Paxa Starter (`$6/mo`) · อังกฤษ = ElevenLabs v2/v3 1.0× บน Starter (`$6/mo` = 30K chars) / Creator (`$22/mo` = 121K chars)
  * **LLM:** Blended Claude Sonnet / Gemini Pro API (`$3/1M in`, `$15/1M out` ≈ `$0.405/คลิป`)
  * **Music:** Suno Pro (`$10/mo` Commercial rights)
  * **Storage & Social:** Cloudflare R2 + X API PAYG

### ต้นทุนผันแปรต่อ 1 คลิป (รวมเผื่อเจนเสียง 1.2× + เพลง Lyria 25% ใน Lean / 100% ใน Pro)

| ภาษา & สูตร | TTS | LLM | Music | Local Render | X Post | รวม / คลิป (USD) | รวม / คลิป (THB) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **TH — Lean Paid** | $0.012 | $0.056 | $0.052 *(25% Lyria)* | $0.031 | $0.015 | **$0.166** | **~5.7 บ.** |
| **TH — Pro Commercial** | $0.012 | $0.405 | $0.208 *(100% Lyria)* | $0.031 | $0.015 | **$0.671** | **~23.2 บ.** |
| **EN — Lean Paid** | $0.075 *(EL Flash)* | $0.056 | $0.025 *(25% Lyria)* | $0.015 | $0.015 | **$0.184** | **~6.4 บ.** |
| **EN — Pro Commercial** | $0.150 *(EL v2/v3)* | $0.405 | $0.098 *(100% Lyria)* | $0.015 | $0.015 | **$0.682** | **~23.5 บ.** |

### ตารางงบรายเดือนตามปริมาณงาน × สัดส่วนภาษา (Local Render)

| สัดส่วนภาษา | จำนวนคลิป/เดือน | สัดส่วน (TH / EN) | ตัวอักษรรวม (TH / EN) | **Lean Paid / เดือน** | **Pro Commercial / เดือน** |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **100% ไทย** | 15 คลิป | 15 / 0 | 18K / 0 | **$2.06** *(~71 บ.)* | **$22.30** *(~769 บ.)* |
| | 30 คลิป | 30 / 0 | 36K / 0 | **$3.12** *(~107 บ.)* | **$28.60** *(~987 บ.)* |
| | 60 คลิป | 60 / 0 | 73K / 0 | **$5.40** *(~186 บ.)* | **$41.37** *(~1,427 บ.)* |
| | 120 คลิป | 120 / 0 | 146K / 0 | **$10.42** *(~359 บ.)* | **$66.90** *(~2,308 บ.)* |
| **70% TH / 30% EN** *(ตรงกับปัจจุบัน)* | 15 คลิป | 11 / 4 | 13K / 3K | **$8.06** *(~278 บ.)* | **$28.30** *(~976 บ.)* |
| | **30 คลิป** | **21 / 9** | **26K / 7K** | **$9.11** *(~314 บ.)* | **$34.60** *(~1,194 บ.)* |
| | 60 คลิป | 42 / 18 | 51K / 13K | **$11.40** *(~393 บ.)* | **$47.37** *(~1,634 บ.)* |
| | 120 คลิป | 84 / 36 | 102K / 27K | **$15.98** *(~551 บ.)* | **$72.90** *(~2,515 บ.)* |
| **30% TH / 70% EN** *(ขยาย Global)* | 15 คลิป | 5 / 10 | 6K / 7K | **$8.06** *(~278 บ.)* | **$28.30** *(~976 บ.)* |
| | 30 คลิป | 9 / 21 | 11K / 16K | **$9.11** *(~314 บ.)* | **$34.60** *(~1,194 บ.)* |
| | 60 คลิป | 18 / 42 | 22K / 31K | **$11.40** *(~393 บ.)* | **$63.37** *(~2,186 บ.)* |
| | 120 คลิป | 36 / 84 | 44K / 63K | **$31.96** *(~1,103 บ.)* | **$88.90** *(~3,067 บ.)* |
| **100% อังกฤษ** | 15 คลิป | 0 / 15 | 0 / 11K | **$7.06** *(~243 บ.)* | **$22.30** *(~769 บ.)* |
| | 30 คลิป | 0 / 30 | 0 / 22K | **$8.12** *(~280 บ.)* | **$28.60** *(~987 บ.)* |
| | 60 คลิป | 0 / 60 | 0 / 45K | **$10.40** *(~359 บ.)* | **$57.37** *(~1,979 บ.)* |
| | 120 คลิป | 0 / 120 | 0 / 90K | **$30.96** *(~1,068 บ.)* | **$82.90** *(~2,860 บ.)* |

**ข้อสังเกตสำคัญ:**
1. **จุดกระโดดของ ElevenLabs:** ที่สัดส่วน 70% TH / 30% EN แม้ทำถึง **120 คลิป/เดือน** (36 คลิปอังกฤษ = 27K chars) ก็ยังอยู่ในโควตา **ElevenLabs Starter ($6/เดือน)** ได้พอดี แต่หากขยายเป็น 70–100% EN ที่ 60–120 คลิป จะต้องอัปเกรดเป็น **Creator ($22/เดือน)**
2. **ตัวแปรที่กินงบมากที่สุดคือ LLM (ไม่ใช่ TTS):** ในสูตร Pro Commercial ที่ 60–120 คลิป ค่า LLM คิดเป็น **~55%–65%** ของงบทั้งหมด การใช้ Gemini 2.5 Flash สำหรับขั้นตอน Draft / Caption / Social metadata และเก็บ Sonnet/Pro ไว้เฉพาะการเขียน `visuals.js` จะลดต้นทุนรวมได้เกือบครึ่ง

---

## 3. Unit Economics + Pricing & Credit Margin (Code Motion Cloud)

อ้างอิงโครงสร้างราคาจาก [`ROADMAP.md`](../ROADMAP.md) โดยมีเป้าหมาย **Gross Margin 65%–75%** และป้องกันการขาดทุนจาก Power Users ด้วยระบบ **Weighted Credit Meter**

### 3.1 โครงสร้าง Credit & Burn Rate Card
* **มูลค่าอ้างอิง:** `1 Credit = $0.05` (แพ็ก Top-Up ขาย `100 Credits = $5`, `500 Credits = $22`, `2,000 Credits = $80`)
* **หลักการป้องกัน Arbitrage:** ตัดเครดิตตามน้ำหนักต้นทุนจริงของ Provider (อิงจาก `studio/lib/cost.ts`) ทำให้ **ทุก Action มี Gross Margin ขั้นต่ำ ≥ 60%**

| Action / Resource | Raw COGS | เครดิตที่ตัด | มูลค่าขาย (Retail) | Gross Margin |
| :--- | :---: | :---: | :---: | :---: |
| Generate Script + Visuals (**Gemini 2.5 Flash**) | ~$0.056 | **3 credits** | $0.15 | **63%** |
| Generate Script + Visuals (**Claude Sonnet / Pro**) | ~$0.405 | **20 credits** | $1.00 | **60%** |
| Voiceover — **Paxa Labs / Gemini Paid** (ต่อ 1K chars) | $0.010–$0.015 | **1 credit** | $0.05 | **70%–80%** |
| Voiceover — **ElevenLabs Flash/Turbo** (ต่อ 1K chars) | ~$0.100 | **5 credits** | $0.25 | **60%** |
| Voiceover — **ElevenLabs v2/v3** (ต่อ 1K chars) | ~$0.200 | **10 credits** | $0.50 | **60%** |
| Music — **Procedural Web Audio** | $0.000 | **0 credits** | $0.00 | **100%** |
| Music — **Gemini Lyria** (ต่อ 1 นาที) | $0.120 | **6 credits** | $0.30 | **60%** |
| Music — **ElevenLabs Music** (ต่อ 1 นาที) | $0.400 | **20 credits** | $1.00 | **60%** |
| Cloud Render — **1080p 60fps** (ต่อ 1 นาทีวิดีโอ) | ~$0.03–$0.04 | **2 credits** | $0.10 | **60%–70%** |

### 3.2 การทดสอบ Worst-Case Margin Floor ต่อแพ็กเกจ (กรณีลูกค้าใช้เครดิตเต็ม 100%)

| แพ็กเกจ | ราคา/เดือน | Credits ที่แถม | Payment Fee (~4.5%) | Max COGS *(ถ้าใช้ 100% ตัวแพงสุด)* | Worst-Case Gross Profit | Worst-Case Margin | Normal Margin *(ใช้จริง ~65%)* |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Creator Pro** | **$29** | 300 credits *(~20 คลิป)* | $1.31 | $6.00 | **$21.69** | **74.8%** | **~82%** |
| **Agency / Growth** | **$99** | 1,200 credits *(~80 คลิป)* | $4.46 | $24.00 | **$70.54** | **71.3%** | **~79%** |
| **Enterprise / API** | **$499** | 7,500 credits *(~500 คลิป)* | $22.46 | $150.00 | **$326.54** | **65.4%** | **~76%** |

### 3.3 งบกำไร-ขาดทุนจำลอง (P&L) ที่ 10 / 50 / 200 ลูกค้าจ่ายเงิน

**สมมติฐาน:**
* **Blended Cloud COGS / คลิป:** `$0.338` (~11.7 บ./คลิป — ผสม 70% Flash / 30% Pro LLM, 50% Paxa/Gemini / 50% ElevenLabs, 30% Lyria, Render Worker + R2)
* **Top-Up Credits Revenue:** คิดเพิ่ม +15% ของ Subscription MRR
* **Active Utilization เฉลี่ย:** 65% ของโควตา (Creator ~13 คลิป/ด., Agency ~52 คลิป/ด., Enterprise ~300 คลิป/ด.)
* **Payment / MoR Fee:** 4.5% (Polar.sh / Lemon Squeezy รวมจัดการภาษีโลก)

| รายการ | **10 ลูกค้า (Beta)** | **50 ลูกค้า (Early Traction)** | **200 ลูกค้า (Scale)** |
| :--- | :---: | :---: | :---: |
| **สัดส่วนลูกค้า** *(Pro / Agency / Ent)* | 8 / 2 / 0 | 35 / 13 / 2 | 135 / 55 / 10 |
| **Subscription MRR** | $430 | $3,300 | $14,350 |
| **Top-Up Credits (+15%)** | $65 | $495 | $2,153 |
| **รวมรายได้ (Total MRR)** | **$495** *(~17,078 บ.)* | **$3,795** *(~130,928 บ.)* | **$16,503** *(~569,354 บ.)* |
| **Blended ARPU** | $49.5 / ราย | $75.9 / ราย | $82.5 / ราย |
| **ปริมาณ Render รวม/เดือน** | ~295 คลิป | ~2,391 คลิป | ~10,486 คลิป |
| **(-) Payment / MoR Fees (4.5%)** | -$22 | -$171 | -$743 |
| **(-) Variable API COGS (LLM+TTS+Music+R2)** | -$88 | -$712 | -$3,123 |
| **(-) Cloud Infra + Render Workers + DB** | -$15 *(Hetzner VPS + R2)* | -$70 *(VPS Pool + Managed DB)* | -$235 *(Multi-worker + Managed DB)* |
| **Gross Profit** | **$370** | **$2,842** | **$12,402** |
| **Gross Margin (%)** | **74.7%** | **74.9%** | **75.2%** |
| **(-) Ops Tools (Domain, Email, Sentry)** | -$5 | -$25 | -$60 |
| **(-) Remotion Automators License** *(ถ้าทีม ≥ 4 คน)* | $0 *(ฟรีสำหรับ ≤ 3 คน)* | -$100 *(ขั้นต่ำ $100/ด.)* | -$105 *($0.01 × 10,486)* |
| **Net Operating Profit (ไม่รวม Remotion)** | **$365 / ด.** *(~12,593 บ.)* | **$2,817 / ด.** *(~97,187 บ.)* | **$12,342 / ด.** *(~425,799 บ.)* |
| **Net Operating Profit (รวม Remotion License)** | **$365 / ด.** *(73.7%)* | **$2,717 / ด.** *(71.6%)* | **$12,237 / ด.** *(74.2%)* |

### 3.4 จุดคุ้มทุน (Break-Even Point)
* **Cloud Beta Minimum (Fixed ~$20/ด.):** ต้องการแค่ **1 ลูกค้า Creator Pro ($29)** ก็คุ้มค่า Infra แล้ว
* **Production Starter (Fixed ~$95/ด. + API buffer):** ต้องการ **4–5 ลูกค้า Creator Pro** หรือ **1–2 ลูกค้า Agency**
* **เมื่อมี Remotion Company License (+$100/ด.):** ต้องการเพิ่มอีกเพียง **5 ลูกค้า Creator Pro** (รวม ~10 ลูกค้า) และหลังจาก 50 ลูกค้าขึ้นไป ค่า Remotion Automators (`$0.01/render`) คิดเป็นไม่ถึง **1%–3% ของรายได้**

---

## 4. Default Paid Starter Rate Card ใน Studio & CLI

ค่า default ใน [`studio/lib/cost.ts`](../studio/lib/cost.ts) และ 1-click presets (`COST_RATE_PRESETS` ใน [`studio/lib/types.ts`](../studio/lib/types.ts)) ถูกตั้งค่าให้ตรงกับแพ็กเกจ Paid Starter:

| รายการ | Paid Starter (Default) | Preset: Lean | Preset: Free / Local |
| :--- | :---: | :---: | :---: |
| `elevenlabsPer1kChars` | **$0.20** *(Flash/Turbo 0.5× = $0.10)* | $0.20 | $0.20 |
| `paxaPer1kChars` | **$0.01** | $0.01 | $0.00 |
| `geminiPer1kChars` | **$0.015** | $0.015 | $0.00 |
| `sunoPerTrack` / `lyriaPerMin` | **$0.05** / **$0.12** | $0.05 / $0.12 | $0 / $0 |
| `aiInputPer1MTokens` / `aiOutputPer1MTokens` | **$3.00** / **$15.00** | **$0.30** / **$2.50** | $0 / $0 |
| `renderPer1kFrames` | **$0.005** | $0.005 | $0.00 |

### คำสั่ง CLI สำหรับคำนวณและอัปเดต `cost.json`
```bash
cd examples/tutorial

# ดูสรุปต้นทุนทุกวิดีโอในสกุลเงิน USD หรือ THB
bun run cost --currency THB

# ดูเฉพาะค่า API ที่จ่ายจริง (ตัดค่า AI est และ Local Render ออก)
bun run cost --api-only --currency THB

# อัปเดตไฟล์ cost.json ในทุกโปรเจกต์ตาม Rate Card ล่าสุด
bun run cost --backfill
```
