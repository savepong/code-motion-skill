// The render page runs in a browser and cannot see .env, so branding has to be handed to Remotion as
// `envVariables`. Everything listed here is readable by the page: never add a key that holds a secret.
export const BRAND_ENV_KEYS = [
  "REMOTION_BRAND_ENABLED",
  "REMOTION_BRAND_LANG",
  "REMOTION_COPYRIGHT_OWNER",
  "REMOTION_COPYRIGHT_YEAR",
  "REMOTION_CTA_DURATION",
  "REMOTION_CTA_MODE",
  "REMOTION_CTA_POSITION",
  "REMOTION_FACEBOOK_HANDLE",
  "REMOTION_FACEBOOK_URL",
  "REMOTION_INSTAGRAM_HANDLE",
  "REMOTION_INSTAGRAM_URL",
  "REMOTION_LOGO_PATH",
  "REMOTION_SHOW_AI_PLATFORM",
  "REMOTION_SOCIAL_HANDLE",
  "REMOTION_SOCIAL_PLATFORMS",
  "REMOTION_TIKTOK_HANDLE",
  "REMOTION_TIKTOK_URL",
  "REMOTION_YOUTUBE_HANDLE",
  "REMOTION_YOUTUBE_URL",
] as const

/** Branding settings that are set, for the `envVariables` option of Remotion's select and render calls. */
export function brandEnvVariables(env: Record<string, string | undefined> = process.env): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const key of BRAND_ENV_KEYS) {
    const value = env[key]?.trim()
    if (value) vars[key] = value
  }
  return vars
}
