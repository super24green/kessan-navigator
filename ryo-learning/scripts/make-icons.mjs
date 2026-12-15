// アイコンPNGを SVG から生成する（Playwright の Chromium で描画）
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const svg = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6d5cf5"/><stop offset="1" stop-color="#3f2bb8"/></linearGradient></defs>
<rect width="512" height="512" rx="${pad ? 0 : 112}" fill="url(#g)"/>
<g transform="translate(256 256) scale(${pad ? 0.72 : 1}) translate(-256 -256)">
<text x="256" y="300" text-anchor="middle" font-family="-apple-system,Helvetica,Arial,sans-serif" font-size="210" font-weight="800" fill="#fff" letter-spacing="-6">RYO</text>
<rect x="150" y="340" width="212" height="18" rx="9" fill="#fff" opacity=".55"/></g></svg>`;
writeFileSync("public/icons/icon.svg", svg(false));
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const page = await browser.newPage();
for (const [name, size, pad] of [["icon-192.png", 192, false], ["icon-512.png", 512, false], ["icon-maskable-512.png", 512, true], ["apple-touch-icon.png", 180, true]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0">${svg(pad).replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: `public/icons/${name}`, omitBackground: true });
}
await browser.close();
console.log("icons generated");
