// Derives the transparent and avatar versions of Echo from public/echo.png.
// Run again if the artwork changes: node scripts/make-echo-assets.mjs
import sharp from "sharp";

const SIZE = 1024;
const { data } = await sharp("public/echo.png").resize(SIZE, SIZE).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

// The backdrop is near-black and neutral, while even the shadowed fur is blue. So a pixel counts as Echo
// when it is bright or coloured. Flood in from the edges so the dark pupils are kept.
const ramp = (value, low, high) => Math.min(1, Math.max(0, (value - low) / (high - low)));
const opacity = (i) => {
  const rgb = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
  const high = Math.max(...rgb);
  return Math.max(ramp(high, 38, 120), ramp(high - Math.min(...rgb), 14, 44));
};
const outside = new Uint8Array(SIZE * SIZE);
const queue = [];
const visit = (x, y) => {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
  const i = y * SIZE + x;
  if (outside[i] || opacity(i) >= 1) return;
  outside[i] = 1;
  queue.push(i);
};
for (let k = 0; k < SIZE; k++) {
  visit(k, 0);
  visit(k, SIZE - 1);
  visit(0, k);
  visit(SIZE - 1, k);
}
while (queue.length) {
  const i = queue.pop();
  const x = i % SIZE;
  const y = (i - x) / SIZE;
  visit(x + 1, y);
  visit(x - 1, y);
  visit(x, y + 1);
  visit(x, y - 1);
}
for (let i = 0; i < SIZE * SIZE; i++) {
  if (!outside[i]) continue;
  const alpha = opacity(i);
  // Undo the blend with black, so fur edges stay blue on a light page.
  if (alpha > 0) for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.min(255, data[i * 4 + c] / alpha);
  data[i * 4 + 3] = Math.round(alpha * 255);
}

const cutout = sharp(data, { raw: { width: SIZE, height: SIZE, channels: 4 } });
const crop = { left: 124, top: 176, width: 812, height: 703 };
await cutout.clone().extract(crop).png({ palette: true, quality: 90 }).toFile("public/echo-cutout.png");
await cutout.clone().extract({ left: 215, top: 215, width: 520, height: 520 }).resize(256).png({ palette: true }).toFile("public/echo-face.png");
