import { Composition } from "remotion"
import { BRAND, FPS, HEIGHT, LOGO, SAMPLE_RATE, WIDTH } from "./config"
import { ThumbnailCanvas, type ThumbnailCanvasProps } from "./ThumbnailCanvas"
import { VideoCanvas } from "./VideoCanvas"
import { VIDEOS, type Variant } from "./videos"

const renderScore = async (id: string, variant: Variant) => {
  const video = VIDEOS[id]!
  if (!video.score) return { pcm: "", sampleRate: SAMPLE_RATE, variant }
  // Attach micro-SFX helpers and forward variant without coupling sound.js to sfx.js.
  const scoreFn = video.score
  const wrappedScore = (k: object) =>
    scoreFn(window.SFX ? { ...k, sfx: window.SFX(k) } : k, variant)
  // With narration, voiceover mode drops ambient beds/music and ducks minor SFX.
  const r = await window.SOUND.renderOffline(wrappedScore, video.duration, SAMPLE_RATE, { voiceover: !!video.voice })
  const norm = r.peak > 0.98 ? 0.98 / r.peak : 1
  const pcm = new Int16Array(r.inter.length)
  for (let i = 0; i < pcm.length; i++) pcm[i] = Math.max(-1, Math.min(1, r.inter[i]! * norm)) * 32767
  const bytes = new Uint8Array(pcm.buffer)
  let bin = ""
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { pcm: btoa(bin), sampleRate: r.sr, variant }
}

const DEFAULT_THUMB_PROPS: ThumbnailCanvasProps = {
  videoId: "tutorial",
  atSec: 4,
  title: "CODE YOUR VIDEOS",
  subtitle: "60 FPS Canvas + Web Audio",
  badge: "EP. 01",
  handle: BRAND.socialHandle,
  theme: "neon-cyan",
  logoPath: LOGO,
  showSafeGrid: false,
  variant: {},
  width: WIDTH,
  height: HEIGHT,
}

export const Root = () => (
  <>
    <Composition
      id="thumbnail"
      component={ThumbnailCanvas}
      durationInFrames={1}
      fps={FPS}
      width={WIDTH}
      height={HEIGHT}
      defaultProps={DEFAULT_THUMB_PROPS}
      calculateMetadata={({ props }) => ({
        width: typeof props.width === "number" && props.width > 0 ? props.width : WIDTH,
        height: typeof props.height === "number" && props.height > 0 ? props.height : HEIGHT,
      })}
    />
    {Object.entries(VIDEOS).map(([id, video]) => (
      <div key={id}>
        <Composition
          id={id}
          component={VideoCanvas}
          durationInFrames={Math.round(video.duration * (video.fps ?? FPS))}
          fps={video.fps ?? FPS}
          width={video.width ?? WIDTH}
          height={video.height ?? HEIGHT}
          defaultProps={{
            id,
            withAudio: Boolean(video.score),
            voiceAudio: video.voice,
            musicAudio: video.music,
            variant: {} as Variant,
            disableCaptions: false,
            width: undefined as number | undefined,
            height: undefined as number | undefined,
            aiPlatform: undefined as string | undefined,
          }}
          calculateMetadata={({ props }) => ({
            width: typeof props.width === "number" && props.width > 0 ? props.width : video.width ?? WIDTH,
            height: typeof props.height === "number" && props.height > 0 ? props.height : video.height ?? HEIGHT,
          })}
        />
        {video.score ? (
          <Composition
            id={`${id}-audio`}
            component={() => null}
            durationInFrames={1}
            fps={FPS}
            width={WIDTH}
            height={HEIGHT}
            defaultProps={{ pcm: "", sampleRate: SAMPLE_RATE, variant: {} as Variant }}
            calculateMetadata={async ({ props }) => ({ props: await renderScore(id, props.variant ?? {}) })}
          />
        ) : null}
      </div>
    ))}
  </>
)
