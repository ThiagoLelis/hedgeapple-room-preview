// On-device room reading: palette, light, warmth, and which catalog pieces suit it.
// Nothing here leaves the browser.

const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const rgbToHex = ([r, g, b]) =>
  "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

// Relative luminance, 0..1
const lum = ([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
// Warm (+) vs cool (-), roughly -1..1
const warmth = ([r, , b]) => (r - b) / 255;
const dist = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * 1.2, a[2] - b[2]) / 441;

function kmeans(pixels, k = 5, iterations = 10) {
  let centers = Array.from({ length: k }, (_, i) => pixels[Math.floor(((i + 0.5) * pixels.length) / k)]);
  let assign = new Array(pixels.length).fill(0);
  for (let it = 0; it < iterations; it++) {
    assign = pixels.map((p) => {
      let best = 0, bestD = Infinity;
      centers.forEach((c, i) => {
        const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
        if (d < bestD) { bestD = d; best = i; }
      });
      return best;
    });
    centers = centers.map((c, i) => {
      const members = pixels.filter((_, j) => assign[j] === i);
      if (!members.length) return c;
      return [0, 1, 2].map((ch) => members.reduce((s, m) => s + m[ch], 0) / members.length);
    });
  }
  const counts = centers.map((_, i) => assign.filter((a) => a === i).length);
  return centers
    .map((c, i) => ({ rgb: c, share: counts[i] / pixels.length }))
    .filter((c) => c.share > 0.02)
    .sort((a, b) => b.share - a.share);
}

function sample(img, x0, y0, x1, y1, cols = 48, rows = 24) {
  const canvas = document.createElement("canvas");
  canvas.width = cols; canvas.height = rows;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const w = img.naturalWidth, h = img.naturalHeight;
  ctx.drawImage(img, x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h, 0, 0, cols, rows);
  const data = ctx.getImageData(0, 0, cols, rows).data;
  const px = [];
  for (let i = 0; i < data.length; i += 4) px.push([data[i], data[i + 1], data[i + 2]]);
  return px;
}

const average = (px) => [0, 1, 2].map((ch) => px.reduce((s, p) => s + p[ch], 0) / px.length);

export function readRoom(img, horizon) {
  const all = sample(img, 0, 0, 1, 1, 64, 48);
  const palette = kmeans(all, 5);
  const floorPx = sample(img, 0.1, Math.min(0.92, horizon + 0.3), 0.9, 1, 32, 12);
  const wallPx = sample(img, 0.15, 0.12, 0.85, Math.max(0.2, horizon), 32, 16);
  const floor = average(floorPx), wall = average(wallPx);
  const light = lum(average(all));
  const warm = warmth(average(all));

  // Walls say more about how lit a room feels than a dark floor does
  const wallLight = lum(wall);
  const lightWord = wallLight > 0.6 ? "Bright" : wallLight > 0.36 ? "Soft-lit" : "Moody";
  const toneWord = warm > 0.1 ? "warm" : warm < -0.02 ? "cool" : "neutral";
  const floorWord = lum(floor) < 0.35 ? "dark floors" : lum(floor) < 0.6 ? "mid-tone floors" : "light floors";
  const wallWord = lum(wall) > 0.7 ? "pale walls" : warmth(wall) > 0.08 ? "warm walls" : "muted walls";

  return {
    palette,
    floor, wall, light, warm,
    mood: `${lightWord}, ${toneWord}`,
    summary: `${lightWord} space with ${toneWord} undertones, ${floorWord} and ${wallWord}.`,
    // How the placed photos are colour-matched to the room
    filter: {
      brightness: Math.min(1.05, Math.max(0.72, 0.62 + light * 0.6)),
      sepia: Math.max(0, Math.min(0.22, warm * 0.9)),
      saturate: 0.95,
    },
  };
}

// Scores every product against the room and explains the top reason.
export function recommend(room, catalog) {
  const floorL = lum(room.floor), wallL = lum(room.wall);
  const ranked = catalog
    .map((p) => {
      const t = hexToRgb(p.tone);
      const contrast = Math.abs(lum(t) - floorL); // stands out from the floor
      const harmony = 1 - Math.min(1, Math.abs(warmth(t) - room.warm) * 2.2); // same temperature
      const echo = 1 - Math.min(1, Math.min(...room.palette.map((c) => dist(t, c.rgb))) * 3); // repeats a room colour
      const score = 0.4 * contrast + 0.35 * harmony + 0.25 * echo;
      const reasons = [
        [contrast * 1.3, lum(t) > floorL ? (floorL < 0.35 ? "Lifts the dark floor" : "Stands out from the floor") : "Grounds the light floor"],
        [harmony * 0.8, room.warm > 0.08 ? "Matches the room's warm light" : room.warm < -0.02 ? "Suits the cool daylight" : "Neutral tone, easy to layer"],
        [echo, Math.abs(lum(t) - wallL) < 0.1 ? "Echoes your wall colour" : "Picks up a colour already in the room"],
      ].sort((a, b) => b[0] - a[0]);
      return { ...p, score, reasons };
    })
    .sort((a, b) => b.score - a.score);
  // Explain each pick by its strongest reason, without saying the same thing
  // more than a few times in a row.
  const used = {};
  return ranked.map(({ reasons, ...p }) => {
    const pick = reasons.find(([, r]) => (used[r] || 0) < 3) || reasons[0];
    used[pick[1]] = (used[pick[1]] || 0) + 1;
    return { ...p, reason: pick[1] };
  });
}

// Best-scoring piece per category, for the one-click "Style this room".
export function curateLook(ranked, categories) {
  return categories.map((c) => ranked.find((p) => p.category === c)).filter(Boolean);
}
