# code-motion

[English](README.md) | [ไทย](README.th.md)

[![MIT](https://img.shields.io/badge/license-MIT-black)](LICENSE)

**บอก coding agent ว่าอยากได้วิดีโอแบบไหน แล้วรับไฟล์ MP4 ที่สร้างจากโค้ดทั้งหมด** ทำได้ทั้งวิดีโอเปิดตัวสินค้า วิดีโออธิบายแนวคิด และคลิปโซเชียล มีเสียงครบ ไม่ต้องใช้โปรแกรมตัดต่อ

https://github.com/user-attachments/assets/bc4688bd-7462-4f4b-93bf-dfa9f48d5dde

## ลองใช้เลย

รันคำสั่งนี้ในโปรเจกต์ของคุณ คำสั่งนี้ใช้ [skills CLI](https://github.com/vercel-labs/skills) และต้องมี Node.js 22.20+:

```bash
npx skills add savepong/code-motion-skill
```

แล้วสั่ง agent ให้ทำวิดีโอ ถ้าใช้ Claude Code:

```text
/code-motion ทำวิดีโอเปิดตัวโปรเจกต์นี้ 30 วินาที ทั้ง 16:9 และ 9:16
เอาฟีเจอร์และข้อความจาก README ของเรา ขอดูสตอรี่บอร์ดก่อน
```

```text
/code-motion อธิบายว่าระบบล็อกอินของเราทำงานยังไงใน 45 วินาที เหมือนครูวาดบนไวท์บอร์ด
พร้อมเสียงบรรยายภาษาไทยแบบใจเย็น
```

```text
/code-motion ทำคลิปแนวตั้ง 30 วินาที เล่าว่าแอปของเราช่วยอะไรได้บ้าง พร้อมเสียงบรรยายภาษาไทย
```

Agent จะทำสตอรี่บอร์ดมาให้ดูและรอให้คุณอนุมัติก่อนลงมือ จากนั้นจึงเขียนภาพและเสียงเป็นโค้ด แล้วเรนเดอร์เป็น MP4 ถ้าโปรเจกต์ยังไม่มีระบบทำวิดีโอ agent จะถามก่อนติดตั้ง

พรอมต์อื่นๆ ที่คัดลอกไปใช้ได้: [สารคดี, อธิบายสินค้า, ประวัติศาสตร์ไทย, ทีเซอร์โซเชียล](prompts/voiceover-video-prompts.md)

## ทำไมต้องทำวิดีโอด้วยโค้ด

- **ตรวจได้** วิดีโออยู่ใน Git การแก้แต่ละครั้งจึงเห็นเป็น diff ใน pull request
- **แก้ง่าย** เปลี่ยนข้อความบรรทัดเดียวแล้วเรนเดอร์ใหม่ ไม่ต้องตัดต่อซ้ำ
- **ไม่มีวันหาย** โค้ดเดิมได้วิดีโอเดิม อยากได้ MP4 อีกเมื่อไรก็เรนเดอร์ใหม่ได้
- **เริ่มได้ฟรี** เสียงเอฟเฟกต์สังเคราะห์ขึ้นเอง และเสียงบรรยายค่าเริ่มต้น (Edge TTS) ไม่ต้องใช้ API key

ใช้ได้กับ coding agent ทุกตัวที่อ่านไฟล์และรันคำสั่ง shell ได้ เช่น Claude Code, Codex, Cursor, OpenCode และ Antigravity ตัวสกิลเป็นไฟล์ Markdown ธรรมดากับคำสั่ง [Bun](https://bun.sh/) ส่วนการเรนเดอร์ใช้ [Remotion](https://www.remotion.dev)

## 31 สไตล์ในตัว

| แนวภาพ | สไตล์ |
| :--- | :--- |
| **งานทำมือ** | Manga Page, Whiteboard Marker, Chalkboard Math, Watercolor, Claymation, Origami |
| **สิ่งพิมพ์และนิตยสาร** | Risograph, Vintage Lithograph, Ukiyo-e, Art Deco, Swiss Grid, Neo-Brutalist, Financial Data Journal, Editorial Map |
| **ภาพแนว 3 มิติ** | Voxel Diorama, Low-Poly, Wireframe |
| **เทคโนโลยีและวิทยาศาสตร์** | Engineering Blueprint, Tech Glow HUD, Flat-Vector Science, Circuit PCB, X-Ray Scan |
| **ดิจิทัลย้อนยุค** | Retro CRT, Synthwave, Pixel Art RPG |
| **ภาพยนตร์และโซเชียล** | Product Launch Reveal, Kinetic Music Video, Film Noir, Visual Parable |
| **ข้อมูล** | Data Chart, Timeline |

ใช้สไตล์ไหนก็ได้จาก [Futurepedia AI Style Atlas](https://www.futurepedia.io/resources/ai-style-atlas/view) หรือ[เพิ่มสไตล์ของคุณเอง](docs/styles.md#add-more-styles)ก็ได้ ดูไฟล์เอนจินและเทมเพลตพรอมต์ของแต่ละสไตล์ได้ใน[รายการสไตล์ทั้งหมด](docs/styles.md)

### เอาสไตล์และวิดีโอตัวอย่างมาใช้

`npx skills add` ติดตั้งเฉพาะคำสั่งของสกิล ส่วนเอนจินทั้ง 31 สไตล์ วิดีโอตัวอย่าง และแกลเลอรีสไตล์อยู่ใน repo นี้ ถ้าจะใช้ให้ clone มา:

```bash
git clone --depth 1 https://github.com/savepong/code-motion-skill
cd code-motion-skill/examples/tutorial
bun install
bun run render tutorial    # ได้ไฟล์ out/tutorial.mp4
```

เปิด `examples/tutorial/style-gallery.html` ในเบราว์เซอร์เพื่อดูทุกสไตล์แบบเคลื่อนไหว ไม่ต้องติดตั้งอะไร

ถ้าจะทำวิดีโอของตัวเองใน repo ที่ clone มา เปิด agent ที่โฟลเดอร์หลักของ repo แล้วสั่งว่า:

```text
อ่าน skills/code-motion/SKILL.md แล้วทำตาม เพื่อทำวิดีโอ 20 วินาทีเรื่อง [หัวข้อ] ในสไตล์ synthwave
```

## ทำงานอย่างไร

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

วิดีโอแต่ละเรื่องคือสคริปต์สั้นๆ สองไฟล์: `visuals.js` วาดภาพของแต่ละช่วงเวลา และ `score.js` กำหนดจังหวะเสียง ทุกเฟรมขึ้นกับเวลาอย่างเดียว จึงเลื่อนดู ตรวจ และเรนเดอร์ส่วนไหนใหม่ก็ได้

## วิดีโอตัวอย่าง

ทั้ง 6 เรื่องอยู่ใน [`examples/tutorial/`](examples/tutorial/README.th.md):

| วิดีโอ | สไตล์ | เนื้อหา |
| :--- | :--- | :--- |
| `tutorial` | Manga Page | วิธีติดตั้งและใช้สกิลนี้ |
| `launch` | Product Launch Reveal | เปิดตัวสินค้าแบบ keynote |
| `suez-story` | Editorial Map | สารคดีแผนที่ที่วาดแบบออฟไลน์ |
| `asia-gdp-map` | Editorial Map + คลิปดาวเทียม | สารคดีแผนที่แบบผสม |
| `megacity-race` | Data Chart | กราฟแท่งแข่งอันดับ |
| `orbit-firsts` | Timeline | ไทม์ไลน์ประวัติศาสตร์ |

## สิ่งที่ต้องมี

- **รันไทม์:** [Bun](https://bun.sh/)
- **ตัวเรนเดอร์วิดีโอ:** Remotion 4.0.549 (จะดาวน์โหลด Headless Chrome อัตโนมัติในการรันครั้งแรก)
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

## วิธีติดตั้งแบบอื่น

เพิ่ม `-g` ต่อท้ายคำสั่ง `npx` เพื่อติดตั้งให้ใช้ได้กับทุกโปรเจกต์ในเครื่อง

**Claude Code แบบติดตั้งเอง:**

```bash
git clone --depth 1 https://github.com/savepong/code-motion-skill /tmp/code-motion-skill
mkdir -p .claude/skills
cp -R /tmp/code-motion-skill/skills/code-motion .claude/skills/
```

จากนั้นเรียกใช้ด้วยคำสั่ง `/code-motion`

**Codex, Cursor, OpenCode และอื่นๆ:** คัดลอกโฟลเดอร์สกิลไปไว้ที่ `.agents/skills/code-motion/` แล้วเพิ่มบรรทัดนี้ใน `AGENTS.md`:

```md
To make or re-render a product video or animated explainer, read and follow `.agents/skills/code-motion/SKILL.md`.
```

## อ่านต่อ

- [คู่มือ Repository](docs/repository-guide.th.md): โครงสร้างโฟลเดอร์ นโยบาย Git ความสามารถและคำสั่งทั้งหมด
- [คู่มือทำมิวสิควิดีโอ](docs/music-video-guide.th.md)
- [เผยแพร่ขึ้น YouTube, Instagram, Facebook, TikTok, X และ LinkedIn](docs/social-syndication-guide.md) (ภาษาอังกฤษ)
- [ปรับปรุงวิดีโอเก่าบน YouTube](docs/youtube-reboost-guide.md) (ภาษาอังกฤษ)
- [บันทึกวิดีโอ](VIDEOS.md), [แผนงาน](ROADMAP.md) และ [ประวัติการเปลี่ยนแปลง](CHANGELOG.md)

## ร่วมพัฒนา

ยินดีรับทั้ง pull request และ issue: แก้บั๊ก เพิ่มเอนจินสไตล์ใหม่ หรือปรับปรุง `SKILL.md` กรุณาอย่าใส่ไฟล์มีเดียที่สร้างขึ้น (`.mp4`, `.wav`, `.mp3`) และไฟล์ `.env` มาใน PR ดูว่าไฟล์ไหนอยู่ที่ไหนได้ใน[คู่มือ Repository](docs/repository-guide.th.md)

## สัญญาอนุญาต (License)

MIT สำหรับโค้ดและเอกสารใน repo นี้ ดูรายละเอียดที่ [LICENSE](LICENSE)
