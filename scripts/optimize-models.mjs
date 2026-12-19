// Shrinks the GLBs in public/models for the web: meshopt-compressed geometry (positions,
// normals, skins and morph targets quantized) and WebP textures sized to how large they ever
// appear on screen. Node, material and morph-target names are kept: the salon finds its
// anchors, focus points, doors and her visemes by name.
//
//   node scripts/optimize-models.mjs            every model (safe to run again)
//   node scripts/optimize-models.mjs consultant one
//
// Run it after the Blender builds (blender/), which write the uncompressed originals.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, textureCompress } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const DIR = "public/models";
// longest side per texture, by name; anything unlisted is capped at 2048
const SIZES = [
  [/BalletFlats/i, 256], // her shoes are behind the counter
  [/teeth|tongue|brown_eye/i, 512],
  [/ponytail|DB-suit-Fem-norm/i, 1024],
  [/eyebrow|eyelash/i, 512],
];

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

const only = process.argv[2];
let before = 0;
let after = 0;
for (const file of readdirSync(DIR).filter((f) => f.endsWith(".glb") && (!only || f.startsWith(only)))) {
  const path = join(DIR, file);
  const size0 = statSync(path).size;
  const doc = await io.read(path);
  const steps = [dedup(), prune({ keepLeaves: true, keepAttributes: true, keepExtras: true })];
  for (const [re, px] of SIZES) steps.push(textureCompress({ encoder: sharp, targetFormat: "webp", quality: 85, resize: [px, px], pattern: re }));
  steps.push(textureCompress({ encoder: sharp, targetFormat: "webp", quality: 88, resize: [2048, 2048] }));
  steps.push(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  await doc.transform(...steps);
  await io.write(path, doc);
  const size1 = statSync(path).size;
  before += size0;
  after += size1;
  console.log(`${file.padEnd(26)} ${(size0 / 1e6).toFixed(2)} MB -> ${(size1 / 1e6).toFixed(2)} MB`);
}
console.log(`${"total".padEnd(26)} ${(before / 1e6).toFixed(2)} MB -> ${(after / 1e6).toFixed(2)} MB`);
