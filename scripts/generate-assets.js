import sharp from 'sharp'
import toIco from 'to-ico'
import { writeFileSync } from 'fs'

const PINK = '#E48DAB' // samme som --accent-pink i style.css
const BLACK = '#111111'
const FONT = "Georgia, 'Times New Roman', serif"

// Kvadratisk ikon med rosa "A" på svart, brukt til alle PNG/ICO-størrelser
const squareIconSvg = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
  <rect width="${size}" height="${size}" fill="${BLACK}"/>
  <text
    x="${size / 2}"
    y="${Math.round(size * 0.75)}"
    font-family="${FONT}"
    font-size="${Math.round(size * 0.68)}"
    font-weight="normal"
    fill="${PINK}"
    text-anchor="middle"
  >A</text>
</svg>`

// ── Favicon SVG (rund) ──
const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <circle cx="16" cy="16" r="16" fill="${BLACK}"/>
  <text
    x="16"
    y="23.5"
    font-family="${FONT}"
    font-size="21"
    font-weight="normal"
    fill="${PINK}"
    text-anchor="middle"
    letter-spacing="0"
  >A</text>
</svg>
`
writeFileSync('public/favicon.svg', faviconSvg)
console.log('✓ public/favicon.svg')

// ── PNG-ikoner ──
const pngIcons = [
  ['public/profile.png', 512],
  ['public/favicon.png', 192],
  ['public/apple-touch-icon.png', 180],
]
for (const [file, size] of pngIcons) {
  writeFileSync(file, await sharp(Buffer.from(squareIconSvg(size))).png().toBuffer())
  console.log(`✓ ${file} (${size}×${size})`)
}

// ── Favicon ICO (16, 32, 48 px) ──
const icoSizes = [16, 32, 48]
const icoBuffers = await Promise.all(
  icoSizes.map(size => sharp(Buffer.from(squareIconSvg(size))).resize(size, size).png().toBuffer())
)

const icoBuffer = await toIco(icoBuffers)
writeFileSync('public/favicon.ico', icoBuffer)
console.log('✓ public/favicon.ico (16/32/48px)')

// ── Delingsbilde 1200×630 (og:image / twitter:image) ──
const W = 1200
const H = 630
const shareOverlay = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0.35" stop-color="${BLACK}" stop-opacity="0.15"/>
      <stop offset="1" stop-color="${BLACK}" stop-opacity="0.85"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#fade)"/>
  <text x="70" y="510" font-family="${FONT}" font-size="104" letter-spacing="14" fill="${PINK}">STUDIO A</text>
  <text x="74" y="566" font-family="${FONT}" font-size="30" letter-spacing="4" fill="#fdf8f5">studio-artesana.no</text>
</svg>`

await sharp('public/studioT.png')
  .resize(W, H, { fit: 'cover' })
  .composite([{ input: Buffer.from(shareOverlay) }])
  .png()
  .toFile('public/studio-a-share.png')
console.log(`✓ public/studio-a-share.png (${W}×${H})`)
