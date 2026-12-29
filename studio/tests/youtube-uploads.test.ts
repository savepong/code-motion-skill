import { describe, expect, test } from "bun:test"
import { isPublicVideoItem, listPlaylistVideoIds } from "../lib/youtube"

const page = (ids: string[], nextPageToken?: string) => ({
  items: ids.map((videoId) => ({ contentDetails: { videoId } })),
  nextPageToken,
})

describe("listPlaylistVideoIds", () => {
  test("follows nextPageToken past the first 50 uploads", async () => {
    const first = Array.from({ length: 50 }, (_, i) => `a${i}`)
    const pages: Record<string, ReturnType<typeof page>> = {
      start: page(first, "p2"),
      p2: page(["b0", "b1"], "p3"),
      p3: page(["c0"]),
    }
    const tokens: Array<string | undefined> = []
    const ids = await listPlaylistVideoIds("UU123", async (token) => {
      tokens.push(token)
      return pages[token ?? "start"]
    })
    expect(tokens).toEqual([undefined, "p2", "p3"])
    expect(ids).toHaveLength(53)
    expect(ids?.slice(-3)).toEqual(["b0", "b1", "c0"])
  })

  test("returns null when any page fails, so a partial list is never saved", async () => {
    const ids = await listPlaylistVideoIds("UU123", async (token) => (token ? null : page(["a"], "p2")))
    expect(ids).toBeNull()
  })

  test("drops duplicate ids across pages", async () => {
    const ids = await listPlaylistVideoIds("UU123", async (token) =>
      token ? page(["b", "a"]) : page(["a"], "p2")
    )
    expect(ids).toEqual(["a", "b"])
  })
})

describe("isPublicVideoItem", () => {
  test("keeps public videos and items without a status", () => {
    expect(isPublicVideoItem({ status: { privacyStatus: "public" } })).toBe(true)
    expect(isPublicVideoItem({})).toBe(true)
  })

  test("drops private and unlisted uploads the owner can see", () => {
    expect(isPublicVideoItem({ status: { privacyStatus: "private" } })).toBe(false)
    expect(isPublicVideoItem({ status: { privacyStatus: "unlisted" } })).toBe(false)
  })
})
