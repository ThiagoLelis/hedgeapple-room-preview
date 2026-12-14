// Import glb models generated elsewhere (Meshy, Tripo, ...) into the app.
// Put them in build3d/<product-id>.glb, then from tools/:
//   npm i && node import3d.mjs <product-id> ...
// Makes each file web-sized: ~50k triangles, 1024px WebP textures, quantized.
// The app itself centres the model, puts it on the floor and scales it to the
// product's listed size when it loads.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, weld, simplify, textureCompress, quantize } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import { statSync } from "node:fs";

const TARGET_TRIS = 50000;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const tris = (doc) => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())
  .reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3, 0);

for (const id of process.argv.slice(2)) {
  const src = new URL(`../build3d/${id}.glb`, import.meta.url).pathname;
  const out = new URL(`../public/models/${id}.glb`, import.meta.url).pathname;
  const doc = await io.read(src);
  const before = tris(doc);
  await doc.transform(dedup(), weld());
  const ratio = Math.min(1, TARGET_TRIS / tris(doc));
  if (ratio < 1) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.01 }));
  await doc.transform(
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: [1024, 1024], quality: 85 }),
    quantize(), prune(), dedup(),
  );
  await io.write(out, doc);
  console.log(`${id}: ${before.toLocaleString()} -> ${Math.round(tris(doc)).toLocaleString()} triangles, ${(statSync(out).size / 1e6).toFixed(2)} MB`);
}
