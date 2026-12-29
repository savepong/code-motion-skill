# คู่มือการสร้าง Music Video (MV) ด้วย Code-Motion (Suno & AI Music)

คู่มือนี้สรุปขั้นตอนการสร้าง **Music Video (MV) สไตล์ AI Background Art + Kinetic Lyrics & Beat-Sync** ในสัดส่วน 9:16 (TikTok, Reels, Shorts), 1:1 (Feed) หรือ 16:9 (YouTube) ที่ 60 fps โดยใช้เพลงจาก **Suno AI** หรือสร้างผ่านคำสั่ง `bun run music <id>` (ACE-Step 1.5, Gemini Lyria, ElevenLabs Music หรือ procedural synth)

---

## 🏗️ โครงสร้างของระบบ Music Video

ระบบ MV ใช้เอนจินในตัว `src/style/music-video.js` (`window.MV` ใน `src/style/registry.js`) และแยกไฟล์เพลง ภาพฉาก ตารางเนื้อเพลง และโค้ดวาดไว้ในโฟลเดอร์ส่วนตัว `projects/<video-id>/` (ถูก gitignore อัตโนมัติ):

```text
projects/<video-id>/                   # โปรเจกต์ MV ส่วนตัว (gitignored)
├── <video-id>-music.mp3               # ไฟล์เพลง Master (ซิงก์ไป public/ อัตโนมัติตอนเรนเดอร์)
├── images/<video-id>/                 # ภาพ AI Background (scene1.jpg, scene2.jpg...)
├── lyrics.json                        # ตารางเวลาเนื้อเพลงและฉาก
├── visuals.js                         # ลอจิกการวาดแคนวาสและการลงทะเบียน window.VIDEOS
└── out/                               # ไฟล์ MP4, ภาพนิ่ง และภาพปก (gitignored)

examples/tutorial/src/style/
└── music-video.js                     # เอนจิน window.MV (Beat-sync, Ken Burns, แสง และเนื้อเพลง)
```

> **ข้อกำหนด Git Hygiene**: โฟลเดอร์ `projects/*` ไฟล์เสียง (`*.mp3`, `*.wav`) และไฟล์วิดีโอเรนเดอร์ (`out/*.mp4`) ถูกยกเว้นจาก Git ผ่าน `.gitignore` ลงทะเบียนโปรเจกต์ของคุณใน `projects/index.ts`

---

## 🚀 ขั้นตอนการสร้างทีละขั้นตอน (Step-by-Step)

### ขั้นตอนที่ 1: เตรียมหรือสร้างไฟล์เพลง
- **วิธีที่ 1 — Suno AI:** ดาวน์โหลดไฟล์ `.mp3` หรือ `.wav`, จดค่า **BPM** (เช่น 120, 95, 140) และวางไว้ที่ `projects/<video-id>/<video-id>-music.mp3` (หรือ `examples/tutorial/public/<video-id>-music.mp3`)
- **วิธีที่ 2 — ใช้คำสั่ง `bun run music <video-id>`:** สร้างไฟล์ `music.json` ใน `projects/<video-id>/` เพื่อสร้างเพลงด้วย **ACE-Step 1.5** ฟรีบนเครื่อง (`bash scripts/setup-acestep.sh --start`), Hugging Face ZeroGPU (`acestep-hf`), **Gemini Lyria** (`lyria`), **ElevenLabs Music** (`elevenlabs`) หรือ `procedural` ออฟไลน์

---

### ขั้นตอนที่ 2: เตรียมเนื้อเพลงและช่วงเวลา (Lyrics & Timestamps)
กำหนดช่วงเวลาของแต่ละท่อนในไฟล์ `lyrics.json`:

```json
{
  "title": "ชื่อเพลง",
  "bpm": 120,
  "duration": 60,
  "music": "my-song-music.mp3",
  "scenes": [
    { "start": 0, "end": 12.0, "image": "images/my-song/scene1.jpg", "motion": "zoom-in" },
    { "start": 12.0, "end": 28.0, "image": "images/my-song/scene2.jpg", "motion": "pan-up" },
    { "start": 28.0, "end": 45.0, "image": "images/my-song/scene3.jpg", "motion": "zoom-in" }
  ],
  "lyrics": [
    {
      "start": 1.5,
      "end": 6.0,
      "section": "INTRO",
      "text": "คืนที่เงียบงันใต้แสงจันทร์",
      "subText": "Silent night beneath the moon"
    },
    {
      "start": 12.0,
      "end": 18.5,
      "section": "VERSE 1",
      "text": "มีเพียงเสียงเพลงนำทางเราไป",
      "subText": "Only melody guiding our way"
    },
    {
      "start": 28.0,
      "end": 36.0,
      "section": "CHORUS",
      "text": "ระเบิดความฝันให้ก้องกังวาน!",
      "subText": "Let our dreams echo through the sky!"
    }
  ]
}
```

> **ทิป**: หากต้องการดึง timestamps อัตโนมัติ สามารถใช้ OpenAI Whisper transcribe คำร้องได้:
> ```bash
> whisper public/my-song-music.mp3 --output_format json
> ```

---

### ขั้นตอนที่ 3: สร้างภาพประกอบ AI (AI Background Art)
เจนภาพด้วยสัดส่วน **9:16** (สำหรับแนวตั้ง) หรือ **16:9** (สำหรับแนวนอน) ตามอารมณ์ของแต่ละท่อนเพลง:

- **Scene 1 (Intro / Hook)**: บรรยากาศเปิดเรื่อง แสงนุ่มนวล หรือถนนนีออนฝนพรำ
- **Scene 2 (Verse)**: ตัวละครเหม่อมองท้องฟ้า ระเบียงตึก หรือการเดินทาง
- **Scene 3 (Chorus / Climax)**: อารมณ์พุ่งพล่าน ท้องฟ้าเปิด แสงออโรร่า หรือกลีบดอกไม้ลอยในอวกาศ

นำภาพไปบันทึกที่:
```bash
examples/tutorial/public/images/<video-id>/scene1.jpg
examples/tutorial/public/images/<video-id>/scene2.jpg
examples/tutorial/public/images/<video-id>/scene3.jpg
```

---

### ขั้นตอนที่ 4: การทำงานของ Music Video Engine (`music-video.js`)

ตัวช่วย `window.MV` ให้ความสามารถระดับมืออาชีพโดยไม่ต้องเขียนโค้ดคณิตศาสตร์ซับซ้อน:

1. **`MV.beat(t, bpm)`**:
   - คำนวณจังหวะตกของกลอง/เบสแบบเสี้ยววินาที
   - ให้ค่า `pulse` (1.0 -> 0.0) สำหรับการเด้งของภาพ แสงแฟลช และตัวหนังสือ
2. **`MV.drawKenBurns(ctx, img, w, h, t, startT, dur, motion, pulse, alpha)`**:
   - ปรับการขยับกล้องแบบภาพยนตร์ (`zoom-in`, `zoom-out`, `pan-left`, `pan-right`, `pan-up`)
   - รองรับการทำ Crossfade สลับฉากอย่างนุ่มนวล
3. **`MV.drawAtmosphere(ctx, w, h, t, pulse)`**:
   - ใส่ขอบดำ Vignette อัตโนมัติ
   - มีฝุ่นละอองแสง (Floating Dust / Embers) เคลื่อนไหวสมจริง
   - มีไฟกระพริบตามจังหวะเบส
4. **`MV.drawLyrics(ctx, w, h, t, lyrics, bpm, pulse)`**:
   - ตัวหนังสือเด้ง Slide-up & Fade-in อัตโนมัติ
   - ป้ายบอกท่อนเพลงทรง Pill (`[ INTRO ]`, `[ VERSE 1 ]`, `[ CHORUS ]`) สีนีออน
   - คลื่นเสียง EQ Waveform เต้นอยู่แถบล่าง

---

### ขั้นตอนที่ 5: พรีวิว ตรวจภาพนิ่ง เรนเดอร์ และทำภาพปก

รันจากโฟลเดอร์ `examples/tutorial/`:

1. **พรีวิวแบบเรียลไทม์ในเบราว์เซอร์:**
   ```bash
   bun run studio                  # Remotion Studio ที่ http://localhost:3000
   bun run ui                      # Code Motion Studio UI ที่ http://127.0.0.1:4310
   ```

2. **ตรวจขอบตัวหนังสือและ Safe Zones:**
   ```bash
   bun run lint-stills <video-id>
   ```

3. **เรนเดอร์ไฟล์วิดีโอ MP4** (ปรับความดัง `-14 LUFS` อัตโนมัติ พร้อมลายน้ำลิขสิทธิ์ ป้าย `#buildwith<platform>` และ CTA กดติดตามท้ายคลิป):
   ```bash
   bun run render <video-id>
   bun run thumbnail <video-id> --variants
   ```
   ไฟล์ผลลัพธ์จะถูกบันทึกที่ `projects/<video-id>/out/<video-id>.mp4` (หรือ `examples/tutorial/out/<video-id>.mp4`)
