import sharp from 'sharp'
import { fileURLToPath } from 'node:url'

// Use the actual paired editor output without synthesizing or retouching either side.
const source = fileURLToPath(new URL('../apps/tanstack-app/public/examples/results-2026-10-16/muscle.webp', import.meta.url))
const output = fileURLToPath(new URL('../apps/tanstack-app/public/ai-body-editor-og.jpg', import.meta.url))
const overlay = Buffer.from(`<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#100e18" stop-opacity="0"/>
    <stop offset="1" stop-color="#100e18" stop-opacity="0.94"/>
  </linearGradient></defs>
  <rect x="0" y="400" width="1200" height="230" fill="url(#shade)"/>
  <text x="600" y="581" text-anchor="middle" fill="white" font-family="Arial, sans-serif" font-size="50" font-weight="700">AI Body Editor — See the Difference</text>
</svg>`)

await sharp(source).resize(1200, 630, { fit: 'cover', position: 'top' })
  .composite([{ input: overlay }]).jpeg({ quality: 90, mozjpeg: true }).toFile(output)
const meta = await sharp(output).metadata()
console.log(JSON.stringify({ output, width: meta.width, height: meta.height, format: meta.format }))
