# YouTube Old-Video Re-Boost Guide

Revive stalled, evergreen YouTube tutorials and tech talks using **packaging refreshes, cohesive 1280×720 branded thumbnails, playlist hygiene, pinned cross-link comments, and `bun run reboost:yt`** — without losing views, likes, or URLs.

---

## 1. Diagnose Before Touching Anything

Never blindly re-boost every old upload on a channel whose niche has evolved. In **YouTube Studio → Analytics → Content (Advanced Mode)**, inspect videos older than 60 days:

| Signal | Diagnosis | Action |
| :--- | :--- | :--- |
| **Good retention (>35–40%) + low CTR (<4%)** | Content works; packaging failed | Refresh thumbnail + title + tags |
| **Steady YouTube Search impressions** | Evergreen search demand | Optimize title/description/chapters + custom thumbnail |
| **Raw 45–60m Live / Podcast replay** | Buried in live framing | Trim slow intro in Studio Editor, replace live-frame thumbnail, add chapters, clip 2–3 Shorts via **Related Video** |
| **Outdated / version-locked setup or migration** | Topic decayed | **Skip re-boosting** — publish an updated video and pin a redirect comment on the old one |
| **Off-niche legacy topic** | Wrong audience for current channel | **Skip** so you don't dilute Browse/Suggested CTR |

Run the built-in CLI audit to flag packaging issues automatically:

```bash
cd examples/tutorial
bun run reboost:yt --audit --playlist <PLAYLIST_ID> --channel default
bun run reboost:yt --audit --videos VIDEO_ID_01,VIDEO_ID_02,VIDEO_ID_03 --channel default
```

---

## 2. Packaging Rules (Thai + English Dev Channels)

1. **Outcome first, episode label last:**
   - *Avoid:* `Flutter Learning EP3: Flutter Upgrade Flutter Downgrade` (wastes the first 22 characters and signals "must watch EP0–2 first").
   - *Better:* `วิธีอัปเกรดและดาวน์เกรด Flutter (Upgrade / Downgrade SDK) | Flutter EP3`
2. **Bilingual search intent:** Combine Thai intent keywords (`สอน`, `วิธี`, `คืออะไร`, `ต่างกันยังไง`, `เริ่มต้น`) with exact English tool terms (`Flutter`, `FVM`, `CLI`, `Open Source`, `Productivity`).
3. **Clean descriptions & tags:**
   - Delete expired pre-live promo dates/times (`แล้วพบกัน วันเสาร์ที่...`) and dated framing (`ยุค WFH ปี 2022`).
   - Add clickable **YouTube Chapters (`00:00 ...`)** on videos `>= 10 min` so Google Search surfaces Key Moments.
   - Deduplicate tags, fix typos, and stay within YouTube's **500-character** total tag limit (`cleanYouTubeTags` enforces this automatically).

---

## 3. Branded 1280×720 Thumbnail Spec

Never leave auto-captured terminal walls, empty OS desktops, or blinking StreamYard webcam frames as thumbnails.

- **Canvas:** Exact `1280×720` (`16:9`), JPEG or PNG, **`<= 2 MB`** (YouTube Data API v3 hard cap).
- **Safe corners:**
  - **Top-left:** Compact series badge (`EP.3`, `EP.6`) — optional.
  - **Top-right:** Pixel-exact community / series logo badge (e.g., Thailand Flutter Developer logo inside a clean rounded frame).
  - **Bottom-left:** Subtle **`© YourBrand`** branding/copyright pill with circular avatar.
  - **Bottom-right:** **Keep clear** — YouTube places the video duration timestamp here.
- **Typography:** 2–4 huge bold words on the left, clean visual motif on the right; never echo the full video title word-for-word.

---

## 4. Applying Updates with `bun run reboost:yt`

`bun run reboost:yt` reuses your existing OAuth credentials (`examples/tutorial/client_secrets.json` + `.youtube-token.json` / `.youtube-token.<channel>.json` from `bun run upload:yt --auth-only`).

### Safe-by-default Dry-Run & Live Apply

```bash
cd examples/tutorial

# 1. Single-video thumbnail upload (dry-run first, then --apply)
bun run reboost:yt --video VIDEO_ID_01 --thumbnail /path/to/thumb_ep3_upgrade_branded.jpg --channel default
bun run reboost:yt --video VIDEO_ID_01 --thumbnail /path/to/thumb_ep3_upgrade_branded.jpg --channel default --apply

# 2. Batch manifest (metadata + thumbnails + comments + playlists)
bun run reboost:yt --manifest ./reboost.json --channel default
bun run reboost:yt --manifest ./reboost.json --channel default --apply

# 3. Upload custom thumbnails only (when metadata is already updated)
bun run reboost:yt --manifest ./reboost.json --thumbnails-only --channel default --apply
```

### Example `reboost.json` Manifest

```json
{
  "channel": "default",
  "videos": [
    {
      "videoId": "VIDEO_ID_01",
      "label": "Flutter EP3",
      "title": "วิธีอัปเกรดและดาวน์เกรด Flutter (Upgrade / Downgrade SDK) | Flutter EP3",
      "description": "สอนวิธีอัปเกรด (Upgrade) และดาวน์เกรด (Downgrade) Flutter SDK แบบละเอียด...",
      "tags": ["flutter", "สอน flutter", "flutter upgrade", "flutter downgrade"],
      "thumbnail": "./thumbnails/thumb_ep3_upgrade_branded.jpg",
      "comment": "ถ้าต้องทำงานหลายโปรเจกต์ที่ใช้ Flutter คนละเวอร์ชัน แนะนำดู EP6 เรื่อง FVM ต่อเลยครับ 👉 https://youtu.be/VIDEO_ID_02"
    }
  ],
  "playlists": {
    "create": [
      {
        "title": "Flutter Community Meetup",
        "description": "รวมบันทึกการบรรยายจากงาน Flutter Community Meetup",
        "privacyStatus": "public"
      }
    ],
    "update": [
      {
        "playlistId": "PL_EXAMPLE_PLAYLIST_ID",
        "title": "สอน Flutter ภาษาไทย ตั้งแต่พื้นฐาน (Flutter Learning)",
        "description": "รวมคลิปสอน Flutter ภาษาไทย ตั้งแต่พื้นฐานจนใช้งานจริง"
      }
    ],
    "move": [
      {
        "fromPlaylistId": "PL_EXAMPLE_PLAYLIST_ID",
        "toPlaylistTitle": "Flutter Community Meetup",
        "videoIds": ["VIDEO_ID_11", "VIDEO_ID_12", "VIDEO_ID_13", "VIDEO_ID_14"]
      }
    ]
  }
}
```

> **Note on pinning comments:** YouTube Data API v3 can post top-level comments (`commentThreads.insert`), but pinning requires clicking `⋮ → Pin` on the video watch page or in YouTube Studio.

---

## 5. Measurement Cadence

1. Batch changes in waves (4–5 videos per wave) so you can isolate what moved CTR.
2. Wait **7–14 days** after changing titles/thumbnails before editing again.
3. Clip 1–2 Shorts (30–45s) from each refreshed long-form video and link them back via YouTube Shorts' **Related Video** field to feed fresh discovery signals.
