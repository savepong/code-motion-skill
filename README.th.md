# code-motion

[English](README.md) | [ไทย](README.th.md)

[![MIT](https://img.shields.io/badge/license-MIT-black)](LICENSE)

สกิลสำหรับ AI coding agent เพื่อสร้างวิดีโอแนะนำผลิตภัณฑ์และวิดีโออธิบายแนวคิดด้วยโค้ด (Video as code): วาดภาพด้วย Canvas และสังเคราะห์เสียงด้วย Web Audio เรนเดอร์ออกมาเป็นไฟล์ MP4 ด้วย [Remotion](https://www.remotion.dev) ตามสไตล์ที่เลือกจาก [Futurepedia AI Style Atlas](https://www.futurepedia.io/resources/ai-style-atlas/view)

ไม่ต้องใช้โปรแกรมตัดต่อวิดีโอ: ทุกเฟรมคือ Pure function ของเวลา (Time) เสียงทั้งหมดถูกสังเคราะห์ขึ้นมา และตัววิดีโอถูกเก็บไว้ใน Git ในรูปแบบโค้ด ทำให้คุณสามารถตรวจสอบผ่าน Pull Request (PR) และสั่งเรนเดอร์ใหม่ได้ตลอดเวลา

ใช้งานได้กับ Coding Agent ทุกตัวที่สามารถอ่านไฟล์และรันคำสั่ง Shell ได้ ไม่ว่าจะเป็น Claude Code, Codex, Cursor, OpenCode, Antigravity และอื่นๆ ตัวสกิลเป็นไฟล์ Markdown ธรรมดาพร้อมคำสั่งสำหรับ Bun

---

## โครงสร้างและการจัดระเบียบโฟลเดอร์ (Repository Organization)

```text
code-motion-skill/
├── skills/
│   └── code-motion/
│       ├── SKILL.md                 # คำสั่งหลักของสกิลและเกณฑ์การทำงาน
│       └── REFERENCE.md             # เอกสารอ้างอิงทางเทคนิค (Remotion shell, Web Audio, เสียงบรรยาย, โอเวอร์เลย์)
├── studio/                          # หน้าเว็บ Code Motion Studio UI (bun run ui -> http://127.0.0.1:4310)
│   ├── server.ts                    # Bun HTTP API, ระบบรันงาน (Job runner), สตรีมมีเดีย และซิงก์ช่อง YouTube
│   ├── lib/                         # ตัวสแกนโปรเจกต์, เก็บสถิติ, ซิงก์ YouTube และ AI Growth Advisor
│   └── src/                         # บอร์ด Kanban, หน้าจัดการโปรเจกต์, หน้าวิเคราะห์ผลงาน และ Growth Lab
├── prompts/                         # เทมเพลตพรอมต์สำหรับสไตล์ภาพทั้ง 19 สไตล์, mapcast, เสียงพากย์ และ MV
├── docs/
│   ├── music-video-guide.md         # คู่มือการสร้างมิวสิควิดีโอด้วย code-motion
│   ├── music-video-guide.th.md      # ฉบับภาษาไทย
│   └── social-syndication-guide.md  # คู่มือเผยแพร่ 6 แพลตฟอร์ม, ตั้งเวลา Peak UTC และ Pipeline อัตโนมัติ
├── tech-docs/                       # เอกสารสถาปัตยกรรม (Captions, Variants, Responsive Layout, SFX, i18n, Pipeline)
├── projects/                        # โปรเจกต์วิดีโอส่วนตัว (ไม่ถูกบันทึกลง Git ยกเว้น README)
├── VIDEOS.md                        # ตารางติดตามวิดีโอและวิวัฒนาการของสกิลแต่ละเวอร์ชัน
├── CHANGELOG.md                     # ประวัติการเปลี่ยนแปลงตาม Semantic Versioning
└── examples/tutorial/               # เอนจิน Remotion และตัวอย่างทางการ
    ├── package.json
    ├── pipeline.queue.example.json  # ตัวอย่างไฟล์คิวหัวข้อสำหรับ bun run pipeline
    ├── scripts/                     # render, stills, lint-stills, thumbnail, voiceover/voiceover-beats,
    │                                # captions, music, variants, social, generate, pipeline, mapcast,
    │                                # audio-polish, optimal-schedule, schedule-social, upload-{yt,ig,fb,tt,x,li}, verify
    ├── src/
    │   ├── lib/                     # harness, sound, sfx, layout, adKit, world-atlas, map, clips,
    │   │                            # aiPlatform, brandOverlay, creatorOverlay, thumbnailOverlay
    │   ├── style/                   # เอนจินสไตล์ภาพ 19 สไตล์ + registry.js (STYLE_CATALOG)
    │   ├── videos/                  # ตัวอย่างทางการ (tutorial, launch, suez-story, asia-gdp-map)
    │   ├── Root.tsx / VideoCanvas.tsx / KineticCaptions.tsx / ThumbnailCanvas.tsx / config.ts
    ├── tests/                       # ชุดทดสอบ Bun สำหรับ timing, math, audio, overlays, CLI และ pipeline
    └── public/                      # ฟอนต์ OFL ที่โฮสต์เอง 13 ตระกูล, fonts.css และโลโก้แบรนด์
```


### นโยบาย Git: โค้ดหลัก vs ไฟล์ที่สร้างขึ้น (Generated Assets)

เพื่อให้โค้ดเบสสะอาด น้ำหนักเบา และสามารถนำไปใช้งานต่อได้ง่าย:
- **สิ่งที่ถูกบันทึกลง Git (The Core):**
  - ไฟล์คำสั่งสกิลทั้งหมด (`skills/code-motion/`)
  - พรอมต์ สไตล์ไกด์ และเอกสารประกอบ (`prompts/`, `docs/`, `VIDEOS.md`, `CHANGELOG.md`)
  - หน้าแดชบอร์ด Code Motion Studio UI (`studio/`)
  - โค้ดวาดภาพ เลย์เอาต์ โอเวอร์เลย์ แผนที่ โฆษณา และสังเคราะห์เสียง (`src/lib/`, `src/style/`, `src/videos/`, `src/*.tsx`)
  - สคริปต์อัตโนมัติทั้งหมด (`scripts/`)
  - ฟอนต์ OFL ที่โฮสต์เอง 13 ตระกูล และไฟล์สตอรี่บอร์ด
- **สิ่งที่ไม่ถูกบันทึกลง Git (กำหนดไว้ใน `.gitignore`):**
  - ไฟล์วิดีโอผลลัพธ์และคลิปแผนที่ (`out/*.mp4`, โฟลเดอร์ `out/`, `public/maps/`)
  - ภาพนิ่งทดสอบ ภาพปก และผล lint (`out/*.png`, `out/lint-*`)
  - ไฟล์เสียงสังเคราะห์ เสียงพากย์ เพลง และแคปชัน (`public/*.wav`, `public/*.mp3`, `public/*-captions.json`)
  - ไฟล์ข้อมูลลับและ OAuth Token (`.env`, `*.env`, `.youtube-token.json`, `client_secrets.json`)
  - โปรเจกต์ส่วนตัวใน `projects/*` (ยกเว้น `projects/README.md`) และไฟล์สถานะของ Studio/Pipeline
  - แคชการคอมไพล์ของ Remotion (`.remotion/`)

---

## ความสามารถหลักของแพลตฟอร์ม

- **เอนจินสไตล์ภาพในตัว 19 สไตล์ (`src/style/registry.js`):** ครอบคลุมทั้ง Manga, Blueprint, Voxel, Music Video, Product Launch, Vintage Lithograph, Wireframe, Low-Poly, Flat Science, Tech Glow HUD, Chalkboard Math, Risograph, Retro CRT, Synthwave, Film Noir, Whiteboard, Watercolor, Claymation และ Editorial Map พร้อมแผนที่เวกเตอร์ Natural Earth 110m แบบออฟไลน์ (`window.MAP`) และคลิปแผนที่ดาวเทียม/ลูกโลก 3 มิติผ่าน `bun run mapcast <id>`
- **คำบรรยาย Kinetic Captions ตรงจังหวะคำ และระบบ Multi-Variant:** ดึงเวลาคำจาก TTS (`voiceover-beats`, `captions`) แสดงผลด้วย 6 ธีมใน `KineticCaptions.tsx` และสั่งเรนเดอร์หลาย Hook × หลายภาษา × หลายสัดส่วน (`16:9`, `9:16`, `1:1`) ด้วย `bun run variants <id>`
- **Safe Zones และระบบตรวจภาพนิ่งอัตโนมัติ (`lint-stills`):** `window.LAYOUT` (`ZONES` สำหรับฟีดปกติ และ `AD_ZONES` สำหรับโฆษณา) พร้อม `bun run lint-stills <id>` ตรวจข้อความล้นขอบ ตกนอก Safe Area หรือทับซ้อนกับแคปชันก่อนเรนเดอร์ MP4
- **Procedural Micro-SFX, AI Music และปรับความดังมาตรฐานสากล:** ชุดเสียง `k.sfx` (`pop`, `click`, `whoosh`, `subDrop`, `riser`), ระบบสร้างเพลงประกอบ `bun run music <id>` (สังเคราะห์ออฟไลน์ฟรี 9 สไตล์, ACE-Step 1.5 ฟรีบนเครื่อง/ZeroGPU, Gemini Lyria, ElevenLabs Music) พร้อมลดเสียงอัตโนมัติเวลาพูด (Ducking) และปรับความดัง `-14 LUFS` อัตโนมัติหลังเรนเดอร์ (`audio-polish.ts`)
- **Creator Growth Suite, ชุดโฆษณาเชิงพาณิชย์ และป้าย AI Platform:** รองรับ Avatar/PiP ที่ขยับตามเสียงพูด, ป้ายตอนของซีรีส์และ Cliffhanger ท้ายคลิป, การ์ดโพล/CTA, แถบความคืบหน้า (`creatorOverlay.ts`), ภาพปก YouTube 16:9 & TikTok/Reels 9:16 (`bun run thumbnail <id>`), ชุดคอมโพเนนต์โฆษณา (`window.ADKIT`, `generate --format ad`), ลายน้ำลิขสิทธิ์ + CTA กดติดตามอัตโนมัติ (`brandOverlay.ts`) และป้ายโลโก้/แฮชแท็ก `#buildwith<platform>` อัตโนมัติ (`aiPlatform.ts`)
- **Autonomous Pipeline และอัปโหลด 6 แพลตฟอร์ม:** `bun run generate` และ `bun run pipeline` จัดการครบวงจรตั้งแต่หัวข้อ → โค้ด → เสียงพากย์ → Lint → เรนเดอร์ → ภาพปก → ส่งขึ้น **YouTube**, **Instagram**, **Facebook**, **TikTok** (API หรือ Creator Kit), **X** และ **LinkedIn** ใน Safe Mode พร้อมตั้งเวลา Peak UTC อัตโนมัติ (`--schedule auto --audience auto|global|th|us|eu`)
- **Code Motion Studio UI (`bun run ui`):** แดชบอร์ดบนเบราว์เซอร์ที่ `http://127.0.0.1:4310` รวมบอร์ด Kanban, หน้าสั่งรันงานสดพร้อมเช็กลิสต์ QA, หน้าวิเคราะห์ยอดวิวพร้อมซิงก์ช่อง YouTube และที่ปรึกษา AI Growth Lab

---

## ขั้นตอนการทำงาน (Workflow)

```mermaid
flowchart TD
  brief["บรีฟ (Brief)<br/>หัวข้อ, ความยาว, แบรนด์, เสียงบรรยาย"] --> stylePrompt["สไตล์พรอมต์ (Style prompt)<br/>จาก AI Style Atlas"]
  stylePrompt --> facts["ข้อมูลจริง (Facts)<br/>จากโค้ดเบสหรือผลการค้นคว้า"]
  facts --> board["สตอรี่บอร์ด (Storyboard)<br/>ภาพ Canvas หนึ่งช่องต่อหนึ่งจังหวะ<br/>+ บทบรรยายต่อจังหวะ"]
  board --> ok{"คุณอนุมัติหรือไม่?"}
  ok -- "แก้ไข" --> board
  ok -- "อนุมัติ" --> build["Agent เขียนโค้ด<br/>visuals.js + score.js<br/>(+ narration.json)"]
  build --> studio["Remotion Studio<br/>พรีวิวตรวจดูทีละเฟรม"]
  studio --> check["เช็กลิสต์ภาพนิ่ง (Stills)<br/>ข้อความล้น, ภาพปก, ฟอนต์, เสียงพอดีจังหวะ"]
  check --> render["bun run render &lt;id&gt;"]
  render --> pr["Commit + PR<br/>แนบไฟล์ MP4"]
```

---

## ตัวอย่างมาตรฐานและคำสั่งลัด

โฟลเดอร์ `examples/tutorial/` มีตัวอย่างทางการ 4 เรื่อง ครอบคลุมสไตล์ Manga Page (`tutorial`), Product Launch (`launch`), แผนที่เวกเตอร์ออฟไลน์ (`suez-story`) และสารคดีแผนที่ดาวเทียมไฮบริด (`asia-gdp-map`) ดูตารางเต็มได้ที่ [examples/tutorial/README.th.md](examples/tutorial/README.th.md) และประวัติการพัฒนาทั้งหมดใน [VIDEOS.md](VIDEOS.md)

### คำสั่งสำหรับสั่งงาน:

```bash
cd examples/tutorial

# 1. เปิดพรีวิวใน Remotion Studio หรือเปิดแดชบอร์ด Code Motion Studio UI
bun run studio                       # Remotion Studio ที่ http://localhost:3000
bun run ui                           # Code Motion Studio UI ที่ http://127.0.0.1:4310

# 2. สร้างเสียงบรรยาย คำบรรยาย เพลงประกอบ หรือคลิปแผนที่ (ตามโปรเจกต์)
bun run voiceover-beats tutorial     # เสียงพากย์รายจังหวะ + คำบรรยาย JSON + .srt
bun run music tutorial               # เพลงประกอบ BGM (procedural / ACE-Step / Lyria / ElevenLabs)
bun run mapcast asia-gdp-map         # เรนเดอร์คลิปแผนที่ 3 มิติ / ดาวเทียม

# 3. สั่งเรนเดอร์เสียงสังเคราะห์และไฟล์ MP4 (ปรับความดัง -14 LUFS อัตโนมัติ)
bun run render tutorial --audio      # ผลลัพธ์: public/tutorial.wav
bun run render tutorial              # ผลลัพธ์: out/tutorial.mp4 (16:9)
bun run render tutorial-vertical     # ผลลัพธ์: out/tutorial-vertical.mp4 (9:16)
bun run render tutorial-square       # ผลลัพธ์: out/tutorial-square.mp4 (1:1)

# 4. ตรวจภาพนิ่ง สร้างภาพปก และรัน verify
bun run lint-stills tutorial         # ตรวจข้อความล้นขอบ Safe Area และทับซ้อนกับแคปชัน
bun run thumbnail tutorial --variants # ภาพปก 16:9 YouTube + 9:16 TikTok/Reels
bun run verify tutorial              # ตรวจ TypeScript, unit tests, ฟอนต์, ภาพนิ่ง และเสียง

# 5. สร้างโปรเจกต์อัตโนมัติ รัน Pipeline และตั้งเวลาเผยแพร่หลายแพลตฟอร์ม
bun run generate --topic "Why GPS Needs Einstein's Relativity" --style flat-science
bun run generate --format ad --topic "เซรั่มวิตามินซี GlowLab" --brand "GlowLab" --old-price "฿1,290" --price "฿690" --code "GLOW40"
bun run pipeline --check-env
bun run schedule tutorial --platform yt,ig,tt,x,li --schedule auto --dry-run
```


---

## การติดตั้งสกิล

**ติดตั้งผ่าน [skills CLI](https://github.com/vercel-labs/skills)** (Node.js 22.20+):

```bash
npx skills add savepong/code-motion-skill
```

เพิ่ม `-g` เพื่อติดตั้งให้ใช้งานได้กับทุกโปรเจกต์ในเครื่อง

**Claude Code:**

```bash
git clone --depth 1 https://github.com/savepong/code-motion-skill /tmp/code-motion-skill
mkdir -p .claude/skills
cp -R /tmp/code-motion-skill/skills/code-motion .claude/skills/
```

จากนั้นเรียกใช้ผ่านคำสั่ง `/code-motion`

**Codex, Cursor, OpenCode และอื่นๆ:** คัดลอกโฟลเดอร์สกิลไปไว้ที่ `.agents/skills/code-motion/` แล้วเพิ่มบรรทัดนี้ใน `AGENTS.md`:

```md
To make or re-render a product video or animated explainer, read and follow `.agents/skills/code-motion/SKILL.md`.
```

---

## ความต้องการของระบบ (Requirements)

- **รันไทม์:** [Bun](https://bun.sh/)
- **ตัวเรนเดอร์วิดีโอ:** Remotion 4.0.530 (จะดาวน์โหลด Headless Chrome อัตโนมัติในการรันครั้งแรก)
- **เครื่องมือจัดการมัลติมีเดีย:** มี `ffmpeg` และ `ffprobe` ในตัวแปร PATH ของระบบ
- **การสร้างเสียงบรรยาย:**
  - **Edge TTS (ฟรี):** ใช้งานได้ทันทีโดยไม่ต้องใช้ API Key
  - **ElevenLabs (ทางเลือก):** ต้องระบุ `ELEVENLABS_API_KEY` ใน `.env` (ใช้โมเดล `eleven_v3` สำหรับภาษาไทย)
  - **Paxa Labs (ทางเลือก):** ต้องระบุ `PAXALABS_API_KEY` ใน `.env` (รองรับเสียงไทย/อีสานและหลายภาษา)
- **การสร้างเพลงประกอบ (ทางเลือก):**
  - **Procedural (ฟรี ออฟไลน์):** ใช้งานได้ทันที (`bun run music <id> --provider procedural`)
  - **ACE-Step 1.5 (ฟรีบนเครื่อง / Hugging Face ZeroGPU):** รัน `bash scripts/setup-acestep.sh --start` หรือกำหนด `ACESTEP_HF_SPACE`
  - **Gemini Lyria / ElevenLabs Music (แบบเสียค่าใช้จ่าย):** ใช้ `GEMINI_API_KEY` หรือ `ELEVENLABS_API_KEY`
- **ตัวสร้างโปรเจกต์ด้วย AI และการเผยแพร่โซเชียล (ทางเลือก):** ดูรายละเอียดการตั้งค่า API Key (`GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` และ 6 แพลตฟอร์มโซเชียล) ใน [docs/social-syndication-guide.md](docs/social-syndication-guide.md)

---

## สัญญาอนุญาต (License)

MIT สำหรับโค้ดและเอกสารใน Repository นี้ ดูรายละเอียดได้ที่ [LICENSE](LICENSE)
