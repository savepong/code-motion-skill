# คู่มือ Repository

[English](repository-guide.md) | [ไทย](repository-guide.th.md)

สำหรับคนที่จะพัฒนา repo นี้หรือรันเอนจินวิดีโอเต็มรูปแบบ: ไฟล์ไหนอยู่ที่ไหน อะไรเก็บใน Git ความสามารถทั้งหมด และรายการคำสั่ง ถ้าแค่อยากลองใช้สกิล เริ่มที่ [README](../README.th.md)

## โครงสร้างโฟลเดอร์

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
├── prompts/                         # เทมเพลตพรอมต์สำหรับสไตล์ภาพในตัว, mapcast, เสียงพากย์ และ MV
├── docs/
│   ├── music-video-guide.md         # คู่มือการสร้างมิวสิควิดีโอด้วย code-motion
│   ├── music-video-guide.th.md      # ฉบับภาษาไทย
│   ├── paid-cost-and-cloud-economics.md # ค่าใช้จ่ายของ API แบบเสียเงินและการเรนเดอร์บนคลาวด์
│   ├── repository-guide.md          # หน้านี้ฉบับภาษาอังกฤษ
│   ├── repository-guide.th.md       # หน้านี้
│   ├── social-syndication-guide.md  # คู่มือเผยแพร่ 6 แพลตฟอร์ม, ตั้งเวลา Peak UTC และ Pipeline อัตโนมัติ
│   ├── style-inspiration-shaan-johari.md # บันทึกการศึกษาสไตล์ภาพ
│   ├── styles.md                    # ทั้ง 31 สไตล์: ไฟล์เอนจิน ตัวแปร global และเทมเพลตพรอมต์
│   └── youtube-reboost-guide.md     # คู่มือปรับปรุงวิดีโอเก่าบน YouTube ให้กลับมามียอดดู
├── tech-docs/                       # เก็บไว้ในเครื่องเท่านั้น ไม่อยู่ใน Git: เอกสารสถาปัตยกรรม (Captions, Variants, Responsive Layout, SFX, i18n, Pipeline)
├── projects/                        # โปรเจกต์วิดีโอส่วนตัว (ไม่ถูกบันทึกลง Git ยกเว้น README)
├── ROADMAP.md                       # แผนงานที่จะทำต่อ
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
    │   ├── style/                   # เอนจินสไตล์ภาพ 31 สไตล์ + registry.js (STYLE_CATALOG)
    │   ├── videos/                  # ตัวอย่างทางการ (tutorial, launch, suez-story, asia-gdp-map,
    │   │                            # megacity-race, orbit-firsts)
    │   ├── Root.tsx / VideoCanvas.tsx / KineticCaptions.tsx / ThumbnailCanvas.tsx / config.ts
    ├── tests/                       # ชุดทดสอบ Bun สำหรับ timing, math, audio, overlays, CLI และ pipeline
    └── public/                      # ฟอนต์ที่โฮสต์เอง 14 ตระกูล, fonts.css และโลโก้แบรนด์
```

ผังนี้แสดงเฉพาะสคริปต์หลัก ใน `examples/tutorial/scripts/` ยังมีอีกเล็กน้อย และดูคำสั่ง `bun run` ทั้งหมดได้ใน `examples/tutorial/package.json`

## นโยบาย Git: โค้ดหลัก vs ไฟล์ที่สร้างขึ้น

เพื่อให้โค้ดเบสสะอาด น้ำหนักเบา และสามารถนำไปใช้งานต่อได้ง่าย:
- **สิ่งที่ถูกบันทึกลง Git (The Core):**
  - ไฟล์คำสั่งสกิลทั้งหมด (`skills/code-motion/`)
  - พรอมต์ สไตล์ไกด์ และเอกสารประกอบ (`prompts/`, `docs/`, `VIDEOS.md`, `CHANGELOG.md`)
  - หน้าแดชบอร์ด Code Motion Studio UI (`studio/`)
  - โค้ดวาดภาพ เลย์เอาต์ โอเวอร์เลย์ แผนที่ โฆษณา และสังเคราะห์เสียง (`src/lib/`, `src/style/`, `src/videos/`, `src/*.tsx`)
  - สคริปต์อัตโนมัติทั้งหมด (`scripts/`)
  - ฟอนต์ที่โฮสต์เอง 14 ตระกูล และไฟล์สตอรี่บอร์ด
- **สิ่งที่ไม่ถูกบันทึกลง Git (กำหนดไว้ใน `.gitignore`):**
  - ไฟล์วิดีโอผลลัพธ์และคลิปแผนที่ (`out/*.mp4`, โฟลเดอร์ `out/`, `public/maps/`)
  - ภาพนิ่งทดสอบ ภาพปก และผล lint (`out/*.png`, `out/lint-*`)
  - ไฟล์เสียงสังเคราะห์ เสียงพากย์ เพลง และแคปชัน (`public/*.wav`, `public/*.mp3`, `public/*-captions.json`)
  - ไฟล์ข้อมูลลับและ OAuth Token (`.env`, `*.env`, `.youtube-token.json`, `client_secrets.json`)
  - โปรเจกต์ส่วนตัวใน `projects/*` (ยกเว้น `projects/README.md`) และไฟล์สถานะของ Studio/Pipeline
  - พรอมต์ Style Atlas ของบุคคลที่สาม (`prompts/blueprint.md`, `prompts/product-launch.md`) และเอกสารเทคนิคในเครื่อง (`tech-docs/`)
  - แคชการคอมไพล์ของ Remotion (`.remotion/`)

## ความสามารถของแพลตฟอร์ม

- **เอนจินสไตล์ภาพในตัว 31 สไตล์ (`src/style/registry.js`):** ครอบคลุมทั้ง Manga, Blueprint, Voxel, Music Video, Product Launch, Vintage Lithograph, Wireframe, Low-Poly, Flat Science, Tech Glow HUD, Chalkboard Math, Risograph, Retro CRT, Synthwave, Film Noir, Whiteboard, Watercolor, Claymation, Editorial Map, Swiss Grid, Financial Data Journal, Neo-Brutalist, Circuit PCB, X-Ray, Pixel Art, Ukiyo-e, Art Deco, Origami, Visual Parable, Data Chart และ Timeline ดูตัวอย่างสดได้ใน `style-gallery.html` พร้อมแผนที่เวกเตอร์ Natural Earth 110m แบบออฟไลน์ (`window.MAP`) และคลิปแผนที่ดาวเทียม/ลูกโลก 3 มิติผ่าน `bun run mapcast <id>`
- **คำบรรยาย Kinetic Captions ตรงจังหวะคำ และระบบ Multi-Variant:** ดึงเวลาคำจาก TTS (`voiceover-beats`, `captions`) แสดงผลด้วย 6 ธีมใน `KineticCaptions.tsx` และสั่งเรนเดอร์หลาย Hook × หลายภาษา × หลายสัดส่วน (`16:9`, `9:16`, `1:1`) ด้วย `bun run variants <id>`
- **Safe Zones และระบบตรวจภาพนิ่งอัตโนมัติ (`lint-stills`):** `window.LAYOUT` (`ZONES` สำหรับฟีดปกติ และ `AD_ZONES` สำหรับโฆษณา) พร้อม `bun run lint-stills <id>` ตรวจข้อความล้นขอบ ตกนอก Safe Area หรือทับซ้อนกับแคปชันก่อนเรนเดอร์ MP4
- **Procedural Micro-SFX, AI Music และปรับความดังมาตรฐานสากล:** ชุดเสียง `k.sfx` (`pop`, `click`, `whoosh`, `subDrop`, `riser`), ระบบสร้างเพลงประกอบ `bun run music <id>` (สังเคราะห์ออฟไลน์ฟรี 9 สไตล์, ACE-Step 1.5 ฟรีบนเครื่อง/ZeroGPU, Gemini Lyria, ElevenLabs Music) พร้อมลดเสียงอัตโนมัติเวลาพูด (Ducking) และปรับความดัง `-14 LUFS` อัตโนมัติหลังเรนเดอร์ (`audio-polish.ts`)
- **Creator Growth Suite, ชุดโฆษณาเชิงพาณิชย์ และป้าย AI Platform:** รองรับ Avatar/PiP ที่ขยับตามเสียงพูด, ป้ายตอนของซีรีส์และ Cliffhanger ท้ายคลิป, การ์ดโพล/CTA, แถบความคืบหน้า (`creatorOverlay.ts`), ภาพปก YouTube 16:9 & TikTok/Reels 9:16 (`bun run thumbnail <id>`), ชุดคอมโพเนนต์โฆษณา (`window.ADKIT`, `generate --format ad`), ลายน้ำลิขสิทธิ์ + CTA กดติดตามอัตโนมัติ (`brandOverlay.ts`) และป้ายโลโก้/แฮชแท็ก `#buildwith<platform>` อัตโนมัติ (`aiPlatform.ts`)
- **Autonomous Pipeline และอัปโหลด 6 แพลตฟอร์ม:** `bun run generate` และ `bun run pipeline` จัดการครบวงจรตั้งแต่หัวข้อ → โค้ด → เสียงพากย์ → Lint → เรนเดอร์ → ภาพปก → ส่งขึ้น **YouTube**, **Instagram**, **Facebook**, **TikTok** (API หรือ Creator Kit), **X** และ **LinkedIn** ใน Safe Mode พร้อมตั้งเวลา Peak UTC อัตโนมัติ (`--schedule auto --audience auto|global|th|us|eu`)
- **Code Motion Studio UI (`bun run ui`):** แดชบอร์ดบนเบราว์เซอร์ที่ `http://127.0.0.1:4310` รวมบอร์ด Kanban, หน้าสั่งรันงานสดพร้อมเช็กลิสต์ QA, หน้าวิเคราะห์ยอดวิวพร้อมซิงก์ช่อง YouTube และที่ปรึกษา AI Growth Lab

## ขั้นตอนการเรนเดอร์ (Render Pipeline)

```mermaid
flowchart LR
  subgraph code["In git (Core)"]
    visuals["visuals.js + timing.js<br/>draw(ctx, W, H, t)"]
    score["score.js<br/>k.sfx + SOUND.kit"]
    style["31 Style Engines + ADKIT<br/>LAYOUT + MAP"]
    narration["narration.json + music.json<br/>+ maps.json"]
  end
  subgraph browser["Headless Chrome / Audio / Media"]
    canvas["Canvas + KineticCaptions<br/>+ Brand & Creator Overlays"]
    webaudio["Web Audio<br/>offline render"]
  end
  visuals --> canvas
  style --> canvas
  score --> webaudio
  webaudio --> wav[("public/&lt;id&gt;.wav")]
  narration --> tts["Edge / ElevenLabs / Paxa<br/>+ word timings & .srt"]
  narration --> bgm["music.ts (Procedural /<br/>ACE-Step / Lyria / 11Labs)"]
  tts --> voice[("public/&lt;id&gt;-voice.mp3<br/>+ captions.json")]
  bgm --> music[("public/&lt;id&gt;-music.mp3")]
  canvas --> remotion["Remotion Bundler"]
  wav --> remotion
  voice --> remotion
  music --> remotion
  remotion --> polish["audio-polish (-14 LUFS)"]
  polish --> mp4[("out/&lt;id&gt;.mp4")]
```

โค้ดเดิมได้วิดีโอเดิม: สั่งเรนเดอร์ใหม่เมื่อไรก็ได้ด้วย `bun run render <id>`

## คำสั่ง

รัน `bun install` ใน `examples/tutorial/` ก่อน ส่วนแดชบอร์ด Studio (`bun run ui`) มี dependencies ของตัวเอง ให้รัน `bun install` ใน `studio/` ด้วยก่อนเปิดใช้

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
