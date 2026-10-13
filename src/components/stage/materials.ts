import * as THREE from "three";

import type { Metal } from "@/data/catalogue";

/** Linear-light F0 colours, the same values blender/lib/materials.py renders the photographs with. */
export const METAL_F0: Record<Metal, [number, number, number]> = {
  yellow: [0.98, 0.74, 0.4],
  rose: [0.94, 0.62, 0.52],
  white: [0.86, 0.86, 0.85],
  platinum: [0.8, 0.79, 0.77],
};

/** Swatch colours for the UI (sRGB). */
export const METAL_SWATCH: Record<Metal, string> = {
  yellow: "linear-gradient(135deg,#f6dfa6,#c99a45 55%,#f3d896)",
  rose: "linear-gradient(135deg,#f6d2c2,#c98a72 55%,#f1c9b6)",
  white: "linear-gradient(135deg,#f4f4f2,#b9b9b6 55%,#ecebe8)",
  platinum: "linear-gradient(135deg,#ecebe8,#a9a7a2 55%,#e3e1dc)",
};

export function metalColor(metal: Metal, target = new THREE.Color()) {
  const [r, g, b] = METAL_F0[metal];
  return target.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
}

export function makeMetal(metal: Metal, roughness: number) {
  return new THREE.MeshPhysicalMaterial({
    color: metalColor(metal),
    metalness: 1,
    roughness,
    envMapIntensity: 1.15,
  });
}

/** A soft canvas texture for pearl and mother-of-pearl iridescence thickness. */
let nacre: THREE.CanvasTexture | null = null;
function nacreMap() {
  if (nacre || typeof document === "undefined") return nacre;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#808080";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 20 + Math.random() * 70;
    const v = Math.floor(60 + Math.random() * 140);
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(${v},${v},${v},0.55)`);
    grd.addColorStop(1, `rgba(${v},${v},${v},0)`);
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
  }
  nacre = new THREE.CanvasTexture(c);
  nacre.wrapS = nacre.wrapT = THREE.RepeatWrapping;
  return nacre;
}

export function makeMaterial(name: string, metal: Metal): THREE.Material | null {
  switch (name) {
    case "metal":
      return makeMetal(metal, 0.075);
    case "metal_satin":
      return makeMetal(metal, 0.3);
    case "pearl":
      return new THREE.MeshPhysicalMaterial({
        color: new THREE.Color().setRGB(0.9, 0.86, 0.82, THREE.LinearSRGBColorSpace),
        roughness: 0.26,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
        sheen: 0.35,
        sheenColor: new THREE.Color("#ffe9f1"),
        iridescence: 0.75,
        iridescenceIOR: 1.45,
        iridescenceThicknessRange: [260, 620],
        envMapIntensity: 1.1,
      });
    case "mop":
      return new THREE.MeshPhysicalMaterial({
        color: new THREE.Color().setRGB(0.92, 0.9, 0.88, THREE.LinearSRGBColorSpace),
        roughness: 0.2,
        clearcoat: 0.8,
        clearcoatRoughness: 0.04,
        iridescence: 1,
        iridescenceIOR: 1.5,
        iridescenceThicknessRange: [220, 700],
        iridescenceThicknessMap: nacreMap(),
        envMapIntensity: 1,
      });
    case "crystal":
      return new THREE.MeshPhysicalMaterial({
        color: "#ffffff",
        roughness: 0,
        metalness: 0,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
        envMapIntensity: 2.2,
        clearcoat: 1,
      });
    case "leather":
      return new THREE.MeshPhysicalMaterial({
        color: new THREE.Color().setRGB(0.16, 0.035, 0.04, THREE.LinearSRGBColorSpace),
        roughness: 0.42,
        clearcoat: 0.35,
        clearcoatRoughness: 0.25,
        envMapIntensity: 0.9,
      });
    case "stitch":
      return new THREE.MeshStandardMaterial({ color: "#e9dcc6", roughness: 0.8 });
    case "enamel":
      return new THREE.MeshPhysicalMaterial({ color: "#060608", roughness: 0.15, clearcoat: 1 });
    default:
      return null;
  }
}

export const MATERIAL_KIND = (name: string) => name.replace(/\.\d+$/, "");
