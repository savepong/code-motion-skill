# ตัวอย่างวิดีโอ (Example Video Compositions)

[English](README.md) | [ไทย](README.th.md)

โฟลเดอร์นี้รวบรวมตัวอย่างวิดีโอ Remotion ที่สร้างขึ้นด้วยสกิล `/code-motion`:

| รหัส Composition | ชื่อเรื่อง / สไตล์ | ขนาดภาพ | ความยาว | เสียง / เสียงบรรยาย |
|---|---|---|---|---|
| `tutorial` | **วิดีโอสอนการใช้งานสกิล** (Manga Page) | 1280×720 (16:9) | 34.0 วินาที | เสียงเอฟเฟกต์สังเคราะห์ + เสียงพากย์เสริม |
| `tutorial-vertical` | **วิดีโอสอนการใช้งานสกิล** (แนวตั้ง) | 1080×1920 (9:16) | 34.0 วินาที | เสียงเอฟเฟกต์สังเคราะห์ + เสียงพากย์เสริม |
| `tutorial-square` | **วิดีโอสอนการใช้งานสกิล** (สี่เหลี่ยม 1:1) | 1080×1080 (1:1) | 34.0 วินาที | เสียงเอฟเฟกต์สังเคราะห์ + เสียงพากย์เสริม |
| `launch` | **เทรลเลอร์เปิดตัวผลิตภัณฑ์** (Popular Looks) | 1920×1080 (16:9) | 32.77 วินาที | เสียงเอฟเฟกต์สังเคราะห์ + เสียงบรรยาย |
| `launch-vertical` | **เทรลเลอร์เปิดตัวผลิตภัณฑ์** (แนวตั้ง) | 1080×1920 (9:16) | 32.77 วินาที | เสียงเอฟเฟกต์สังเคราะห์ + เสียงบรรยาย |
| `launch-square` | **เทรลเลอร์เปิดตัวผลิตภัณฑ์** (สี่เหลี่ยม 1:1) | 1080×1080 (1:1) | 32.77 วินาที | เสียงเอฟเฟกต์สังเคราะห์ + เสียงบรรยาย |
| `suez-story` | **The 193 KM Chokepoint** (Editorial Map) | 1280×720 (16:9) | 27.0 วินาที | เสียงเอฟเฟกต์สังเคราะห์ + เสียงบรรยาย |
| `suez-story-vertical` | **The 193 KM Chokepoint** (แนวตั้ง) | 1080×1920 (9:16) | 27.0 วินาที | เสียงเอฟเฟกต์สังเคราะห์ + เสียงบรรยาย |
| `suez-story-square` | **The 193 KM Chokepoint** (สี่เหลี่ยม 1:1) | 1080×1080 (1:1) | 27.0 วินาที | เสียงเอฟเฟกต์สังเคราะห์ + เสียงบรรยาย |
| `asia-gdp-map` | **Asia's $28.8T Engine** (Hybrid `mapcast` + Editorial Map) | 1280×720 (16:9) | 24.0 วินาที | เสียงเอฟเฟกต์สังเคราะห์ + เสียงบรรยาย + คลิป `mapcast` |

---

## ขั้นตอนการเรนเดอร์อย่างรวดเร็ว

### 1. ติดตั้ง Dependencies
```bash
bun install
```

### 2. สร้างเสียงบรรยาย คำบรรยาย เพลงประกอบ และคลิปแผนที่ (ไม่บังคับ)
สำหรับวิดีโอที่มีเสียงพากย์ คำบรรยายตรงจังหวะคำ เพลงประกอบ หรือคลิป `mapcast`:
```bash
# เสียงพากย์ + คำบรรยาย Kinetic Captions JSON + .srt
bun run voiceover-beats launch

# หรือเสียงพากย์หลายตัวละคร / Edge / ElevenLabs / Paxa Labs
bun run voiceover launch
bun run voiceover launch --engine elevenlabs   # ใช้ ELEVENLABS_API_KEY
bun run voiceover launch --engine paxa         # ใช้ PAXALABS_API_KEY

# เพลงประกอบ BGM (auto: local ACE-Step -> HF ZeroGPU -> Lyria -> ElevenLabs -> procedural)
bun run music launch

# เรนเดอร์คลิปแผนที่ดาวเทียม/ลูกโลก 3 มิติสำหรับวิดีโอไฮบริด
bun run mapcast asia-gdp-map
```

### 3. เปิดดูใน Remotion Studio หรือ Code Motion Studio UI
เลื่อนดูทีละเฟรมใน Remotion Studio หรือจัดการบอร์ดโปรเจกต์ รันงาน และดูสถิติผ่าน Code Motion Studio UI:
```bash
# เรนเดอร์เสียงสังเคราะห์สำหรับ Studio ก่อน
bun run render tutorial --audio

# เปิด Remotion Studio ที่ http://localhost:3000
bun run studio

# เปิด Code Motion Studio UI ที่ http://127.0.0.1:4310
bun run ui
```

### 4. เรนเดอร์เป็นไฟล์ MP4 และเวอร์ชันย่อย (Variants)
ทุกการเรนเดอร์จะปรับความดังเสียงอัตโนมัติที่ `-14 LUFS` (`audio-polish.ts`; เพิ่ม `--loop` สำหรับวิดีโอลูปไร้รอยต่อ หรือ `--no-normalize` เพื่อข้าม):
```bash
# เรนเดอร์วิดีโอสอนการใช้งานหลัก
bun run render tutorial                      # ผลลัพธ์: out/tutorial.mp4
bun run render tutorial-vertical             # ผลลัพธ์: out/tutorial-vertical.mp4
bun run render tutorial-square               # ผลลัพธ์: out/tutorial-square.mp4 (1:1)

# เรนเดอร์วิดีโอเปิดตัวผลิตภัณฑ์และแผนที่
bun run render launch                        # ผลลัพธ์: out/launch.mp4
bun run render suez-story --aspect 1:1       # ผลลัพธ์: out/suez-story-square.mp4
bun run render asia-gdp-map                  # ผลลัพธ์: out/asia-gdp-map.mp4

# เรนเดอร์หลาย Hook × หลายภาษา × หลายสัดส่วนพร้อมกัน
bun run variants tutorial --aspects all
```

### 5. ตรวจภาพนิ่ง สร้างภาพปก ตรวจสอบ และเผยแพร่
```bash
# ตรวจข้อความล้นขอบ Safe Area และทับซ้อนกับแคปชันอัตโนมัติ
bun run lint-stills tutorial

# สร้างภาพปก 16:9 YouTube และ 9:16 TikTok/Reels
bun run thumbnail tutorial --variants

# สกัดภาพนิ่งและรันชุดตรวจสอบเต็มรูปแบบ (tsc, tests, ฟอนต์, ภาพนิ่ง, เสียง)
bun run stills tutorial 0 5 12 20 28 34
bun run verify tutorial

# ส่งออกข้อมูลโซเชียล (.social.json + YouTube chapters) และพรีวิวการตั้งเวลาเผยแพร่
bun run social tutorial
bun run schedule tutorial --platform yt,ig,tt,x,li --schedule auto --dry-run

# สร้างโปรเจกต์ใหม่อัตโนมัติ (explainer หรือ --format ad) หรือรัน Pipeline เต็มระบบ
bun run generate --topic "Why GPS Needs Einstein's Relativity" --style flat-science
bun run pipeline --check-env
```


---

## นโยบาย Git: ไฟล์ที่สร้างขึ้น vs โค้ดหลัก

- **ไม่บันทึกลง Git โดยเด็ดขาด (กำหนดไว้ใน `.gitignore`):**
  - `out/` และไฟล์ `*.mp4` ทั้งหมด (วิดีโอ ภาพปก ผล lint และ TikTok kits)
  - `public/maps/` (คลิปและภาพนิ่งจาก `mapcast`)
  - `public/*.wav` และ `*.wav` ทั้งหมด
  - `public/*.mp3`, `*.mp3` และ `public/*-captions.json` ทั้งหมด
  - ไฟล์ `.env`, `.youtube-token.json` และ `client_secrets.json`
  - โฟลเดอร์ `.remotion/`
- **บันทึกลง Git เสมอ (โค้ดหลักของสกิล):**
  - `src/lib/` (`harness.js`, `sound.js`, `sfx.js`, `layout.js`, `adKit.js`, `world-atlas.js`, `map.js`, `clips.ts`, `aiPlatform.ts`, `brandOverlay.ts`, `creatorOverlay.ts`, `thumbnailOverlay.ts`)
  - `src/style/` (เอนจินสไตล์ภาพ 19 สไตล์ + `registry.js`)
  - `src/videos/` (ตัวอย่างมาตรฐานของ repo: `tutorial/`, `launch/`, `suez-story/`, `asia-gdp-map/`)
  - `src/` โครงหลัก Remotion (`Root.tsx`, `VideoCanvas.tsx`, `KineticCaptions.tsx`, `ThumbnailCanvas.tsx`, `config.ts`)
  - `scripts/` (เรนเดอร์, lint, เสียงพากย์, คำบรรยาย, เพลงประกอบ, ภาพปก, variants, generator, pipeline, `mapcast`, อัปโหลด 6 แพลตฟอร์ม และตรวจสอบ)
  - `tests/` (ชุดทดสอบอัตโนมัติ)
  - `public/fonts/` (ฟอนต์สัญญาอนุญาต OFL 13 ตระกูล)

