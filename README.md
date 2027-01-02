# code-motion

[English](README.md) | [ไทย](README.th.md)

[![MIT](https://img.shields.io/badge/license-MIT-black)](LICENSE)

**Ask your coding agent for a video, and get an MP4 made entirely from code.** Product launches, animated explainers and social clips, with sound, and no video editor.

https://github.com/user-attachments/assets/bc4688bd-7462-4f4b-93bf-dfa9f48d5dde

## Try it

Run this in your project. It uses the [skills CLI](https://github.com/vercel-labs/skills) and needs Node.js 22.20+:

```bash
npx skills add savepong/code-motion-skill
```

Then ask your agent for a video. In Claude Code:

```text
/code-motion Make a 30-second launch video for this project, in 16:9 and 9:16.
Take the features and wording from our README. Show me the storyboard first.
```

```text
/code-motion Explain how our login flow works in 45 seconds, like a teacher drawing
on a whiteboard. Add a calm English voiceover.
```

```text
/code-motion ทำคลิปแนวตั้ง 30 วินาที เล่าว่าแอปของเราช่วยอะไรได้บ้าง พร้อมเสียงบรรยายภาษาไทย
```

The agent writes a storyboard and waits for your OK before it builds anything. Then it writes the visuals and sound as code and renders the MP4. If your project has no video setup yet, it asks before installing one.

More prompts to copy: [documentary, product explainer, Thai history, social teaser](prompts/voiceover-video-prompts.md).

## Why video as code

- **You can review it.** The video lives in git, so a change is a diff in a pull request.
- **You can change it.** Edit one line of text and render again. Nothing to re-cut.
- **You can't lose it.** Same code in, same video out, whenever you need the MP4 again.
- **Free to start.** Sound effects are synthesized, and the default voiceover (Edge TTS) needs no API key.

It works with any coding agent that can read files and run shell commands: Claude Code, Codex, Cursor, OpenCode, Antigravity and others. The skill is plain Markdown plus [Bun](https://bun.sh/) commands, and [Remotion](https://www.remotion.dev) does the rendering.

## 31 built-in styles

| Look | Styles |
| :--- | :--- |
| **Hand-made** | Manga Page, Whiteboard Marker, Chalkboard Math, Watercolor, Claymation, Origami |
| **Print and editorial** | Risograph, Vintage Lithograph, Ukiyo-e, Art Deco, Swiss Grid, Neo-Brutalist, Financial Data Journal, Editorial Map |
| **3D look** | Voxel Diorama, Low-Poly, Wireframe |
| **Tech and science** | Engineering Blueprint, Tech Glow HUD, Flat-Vector Science, Circuit PCB, X-Ray Scan |
| **Retro digital** | Retro CRT, Synthwave, Pixel Art RPG |
| **Cinema and social** | Product Launch Reveal, Kinetic Music Video, Film Noir, Visual Parable |
| **Data** | Data Chart, Timeline |

You can also use any style from the [Futurepedia AI Style Atlas](https://www.futurepedia.io/resources/ai-style-atlas/view), or [add your own](docs/styles.md#add-more-styles). The [full style list](docs/styles.md) has the engine file and prompt template for each one.

### Get the styles and example videos

`npx skills add` installs the skill's instructions only. The 31 style engines, the example videos and the live style gallery are in this repo, so clone it to use them:

```bash
git clone --depth 1 https://github.com/savepong/code-motion-skill
cd code-motion-skill/examples/tutorial
bun install
bun run render tutorial    # writes out/tutorial.mp4
```

Open `examples/tutorial/style-gallery.html` in a browser to see every style move. It needs no install.

To make your own video inside the clone, start your agent at the repo root and say:

```text
Read skills/code-motion/SKILL.md and follow it to make a 20-second video about [topic] in the synthwave style.
```

## How it works

```mermaid
flowchart TD
  brief["Brief<br/>topic, length, brand, voice"] --> stylePrompt["Style prompt<br/>from AI Style Atlas"]
  stylePrompt --> facts["Facts<br/>from your codebase / research"]
  facts --> board["Storyboard<br/>HTML canvas panels per beat<br/>+ narration per beat"]
  board --> ok{"You approve?"}
  ok -- "changes" --> board
  ok -- "yes" --> build["Agent writes<br/>visuals.js + score.js<br/>(+ narration.json)"]
  build --> studio["Remotion Studio<br/>scrub every frame"]
  studio --> check["Checklist on stills<br/>overflow, cover, fonts, voice fit"]
  check --> render["bun run render &lt;id&gt;"]
  render --> pr["Commit + PR<br/>attach the MP4"]
```

Each video is two small scripts: `visuals.js` draws the frame for any moment in time, and `score.js` schedules the sound. Every frame depends only on the time, so you can scrub, check and re-render any part of it.

## Example videos

These six are in [`examples/tutorial/`](examples/tutorial/README.md):

| Video | Style | What it shows |
| :--- | :--- | :--- |
| `tutorial` | Manga Page | How to install and use this skill |
| `launch` | Product Launch Reveal | A keynote-style product reveal |
| `suez-story` | Editorial Map | A map documentary drawn offline |
| `asia-gdp-map` | Editorial Map + satellite clips | A mixed map documentary |
| `megacity-race` | Data Chart | A bar chart race |
| `orbit-firsts` | Timeline | A history timeline |

## What you need

- **Runtime:** [Bun](https://bun.sh/)
- **Video Renderer:** Remotion 4.0.549 (downloads headless Chrome on first run)
- **Media Tools:** `ffmpeg` and `ffprobe` on your system `PATH`
- **Voiceover:**
  - **Edge TTS (Free):** Works out-of-the-box (no API key required).
  - **ElevenLabs (Optional):** Requires `ELEVENLABS_API_KEY` in `.env` (use `eleven_v3` for Thai).
  - **Paxa Labs (Optional):** Requires `PAXALABS_API_KEY` in `.env` (native Thai/Isan & multilingual voices).
- **Music Generation (Optional):**
  - **Procedural (Free, offline):** Works out-of-the-box (`bun run music <id> --provider procedural`).
  - **ACE-Step 1.5 (Free, local AI / Hugging Face ZeroGPU):** Run `bash scripts/setup-acestep.sh --start` or set `ACESTEP_HF_SPACE`.
  - **Gemini Lyria / ElevenLabs Music (Paid):** Uses `GEMINI_API_KEY` or `ELEVENLABS_API_KEY`.
- **LLM Project Generator & Social Publishing (Optional):** See [docs/social-syndication-guide.md](docs/social-syndication-guide.md) for `GEMINI_API_KEY` / `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` and platform API credentials (`YT`, `IG`, `FB`, `TT`, `X`, `LI`).

## Other ways to install

Add `-g` to the `npx` command to install the skill for all your projects.

**Claude Code, by hand:**

```bash
git clone --depth 1 https://github.com/savepong/code-motion-skill /tmp/code-motion-skill
mkdir -p .claude/skills
cp -R /tmp/code-motion-skill/skills/code-motion .claude/skills/
```

Then invoke it with `/code-motion`.

**Codex, Cursor, OpenCode and others:** copy the skill to `.agents/skills/code-motion/` and add this to your `AGENTS.md`:

```md
To make or re-render a product video or animated explainer, read and follow `.agents/skills/code-motion/SKILL.md`.
```

## Go further

- [Repository guide](docs/repository-guide.md): folder layout, git policy, all capabilities and commands
- [Music videos](docs/music-video-guide.md)
- [Publishing to YouTube, Instagram, Facebook, TikTok, X and LinkedIn](docs/social-syndication-guide.md)
- [Reviving old YouTube videos](docs/youtube-reboost-guide.md)
- [Video log](VIDEOS.md), [roadmap](ROADMAP.md) and [changelog](CHANGELOG.md)

## Contributing

Pull requests and issues are welcome: bug fixes, new style engines, or improvements to `SKILL.md`. Please leave generated media (`.mp4`, `.wav`, `.mp3`) and `.env` files out of PRs. The [repository guide](docs/repository-guide.md) shows what is where.

## License

MIT for the code and docs in this repo. See [LICENSE](LICENSE).
