import { ensureBrowser, openBrowser } from "@remotion/renderer"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const dir = join(import.meta.dir, "../public/images/logos")
const svgs = [
  { name: "claude", fill: "#D97706" },
  { name: "codex", src: "openai.svg", fill: "#000000" },
  { name: "cursor", fill: "#000000" },
  { name: "git", fill: "#F05032" },
]

await ensureBrowser()
const browser = await openBrowser("chrome")
try {
  const page = await browser.newPage({
    context: () => null,
    logLevel: "warn",
    indent: false,
    pageIndex: 0,
    onBrowserLog: null,
    onLog: () => {},
  })
  await page.setViewport({ width: 512, height: 512, deviceScaleFactor: 1 })

  for (const item of svgs) {
    const srcFile = item.src || `${item.name}.svg`
    let svg = readFileSync(join(dir, srcFile), "utf8")
    if (!svg.includes("fill=") || svg.includes('fill="#000000"')) {
      svg = svg.replace(/fill="[^"]*"/, "").replace("<svg ", `<svg fill="${item.fill}" `)
    }
    const dataUri = await page.evaluate(async (svgMarkup: string) => {
      const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" })
      const url = URL.createObjectURL(blob)
      try {
        const img = new Image()
        img.src = url
        await img.decode()
        const canvas = document.createElement("canvas")
        canvas.width = 512
        canvas.height = 512
        const ctx = canvas.getContext("2d")!
        ctx.drawImage(img, 56, 56, 400, 400)
        return canvas.toDataURL("image/png")
      } finally {
        URL.revokeObjectURL(url)
      }
    }, svg)
    const base64 = dataUri.replace(/^data:image\/png;base64,/, "")
    writeFileSync(join(dir, `${item.name}.png`), Buffer.from(base64, "base64"))
    console.log("Rendered", item.name + ".png")
  }
} finally {
  await browser.close({ silent: false })
}
