"use client";

import { MeshRefractionMaterial, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import type { Metal } from "@/data/catalogue";

import { makeMaterial, MATERIAL_KIND, metalColor } from "./materials";

export type FocusPoint = { target: THREE.Vector3; cam: THREE.Vector3 };

/** What the camera rig needs from a piece on stage. */
export type PieceApi = {
  slug: string;
  object: THREE.Object3D;
  /** a named focus in world space (camera position + look-at), with the framing radius */
  focus: (id: string) => { target: THREE.Vector3; dir: THREE.Vector3; radius: number } | null;
  ready: () => boolean;
};

export type Prepared = {
  root: THREE.Object3D;
  gems: { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 }[];
  metals: THREE.MeshPhysicalMaterial[];
  owned: THREE.Material[];
  focus: Record<string, FocusPoint>;
  normalize: THREE.Matrix4;
  bottom: number;
  footprint: number;
};

/**
 * Normalise a piece so its "home" view looks down +Z at the origin with a framing radius
 * of 1: every piece then frames the same way, whatever its real size (a 6 mm stud or a
 * 42 cm necklace), and the camera rig never needs to know which is which.
 */
export function prepare(scene: THREE.Object3D, metal: Metal): Prepared {
  const root = scene.clone(true);
  root.updateMatrixWorld(true);
  const gems: Prepared["gems"] = [];
  const metals: THREE.MeshPhysicalMaterial[] = [];
  const owned: THREE.Material[] = [];
  const byName = new Map<string, THREE.Material>();
  const focus: Record<string, FocusPoint> = {};
  const nodes: Record<string, THREE.Vector3> = {};
  const hide: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (/^(focus|cam)_/.test(o.name)) nodes[o.name] = o.getWorldPosition(new THREE.Vector3());
    if (!(o instanceof THREE.Mesh)) return;
    const kind = MATERIAL_KIND((o.material as THREE.Material).name || "");
    if (kind === "diamond") {
      gems.push({ geometry: o.geometry, matrix: o.matrixWorld.clone() });
      hide.push(o);
      return;
    }
    let mat = byName.get(kind);
    if (!mat) {
      mat = makeMaterial(kind, metal) ?? (o.material as THREE.Material);
      byName.set(kind, mat);
      if (mat !== o.material) owned.push(mat);
      if (kind === "metal" || kind === "metal_satin") metals.push(mat as THREE.MeshPhysicalMaterial);
    }
    o.material = mat;
  });
  hide.forEach((o) => o.removeFromParent());
  for (const name of Object.keys(nodes)) {
    if (!name.startsWith("focus_")) continue;
    const id = name.slice(6);
    const cam = nodes[`cam_${id}`];
    if (cam) focus[id] = { target: nodes[name], cam };
  }

  // the home view: from focus_home/cam_home, or the bounding sphere seen from the front
  const box = new THREE.Box3().setFromObject(root);
  for (const g of gems) {
    if (!g.geometry.boundingBox) g.geometry.computeBoundingBox();
    box.union(g.geometry.boundingBox!.clone().applyMatrix4(g.matrix));
  }
  const home = focus.home ?? {
    target: box.getCenter(new THREE.Vector3()),
    cam: box.getCenter(new THREE.Vector3()).add(new THREE.Vector3(0, 0, box.getSize(new THREE.Vector3()).length() * 3)),
  };
  const dir = home.cam.clone().sub(home.target);
  const radius = dir.length() * 0.15;
  dir.normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const x = new THREE.Vector3().crossVectors(up, dir).normalize();
  const y = new THREE.Vector3().crossVectors(dir, x);
  const basis = new THREE.Matrix4().makeBasis(x, y, dir).transpose(); // maps dir -> +Z
  const s = 1 / radius;
  const normalize = new THREE.Matrix4()
    .makeScale(s, s, s)
    .multiply(basis)
    .multiply(new THREE.Matrix4().makeTranslation(-home.target.x, -home.target.y, -home.target.z));
  const nbox = box.clone().applyMatrix4(normalize);
  const size = nbox.getSize(new THREE.Vector3());
  return { root, gems, metals, owned, focus, normalize, bottom: nbox.min.y, footprint: Math.max(size.x, size.z) };
}

let shadowTex: THREE.CanvasTexture | null = null;
export function shadowTexture() {
  if (shadowTex) return shadowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(60,44,30,0.42)");
  grd.addColorStop(0.45, "rgba(60,44,30,0.16)");
  grd.addColorStop(1, "rgba(60,44,30,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  shadowTex = new THREE.CanvasTexture(c);
  return shadowTex;
}

type Props = {
  slug: string;
  metal: Metal;
  envMap: THREE.Texture;
  /** layout position on the stage (compare puts two pieces apart) */
  x?: number;
  leaving?: boolean;
  /** which side it arrives from and leaves to: the carousel turning */
  side?: number;
  turntable?: boolean;
  /** rings, bracelets and the watch stand on something; necklaces and earrings hang */
  grounded?: boolean;
  onGone?: () => void;
  register?: (api: PieceApi | null) => void;
};

export function Piece({ slug, metal, envMap, x = 0, leaving = false, side = 1, turntable = false, grounded = true, onGone, register }: Props) {
  const gltf = useGLTF(`/models/${slug}.glb`);
  // the first metal is baked into the prepared materials; later changes are animated
  const initialMetal = useRef(metal);
  const prepared = useMemo(() => prepare(gltf.scene, initialMetal.current), [gltf.scene]);
  const motion = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const model = useRef<THREE.Group>(null);
  const presence = useRef(0);
  const target = useMemo(() => new THREE.Color(), []);
  const gone = useRef(false);

  useEffect(() => () => prepared.owned.forEach((m) => m.dispose()), [prepared]);

  useLayoutEffect(() => {
    if (!register) return;
    if (!motion.current) return;
    const api: PieceApi = {
      slug,
      object: motion.current,
      ready: () => presence.current > 0.6,
      focus: (id) => {
        const f = prepared.focus[id];
        if (!f || !model.current) return null;
        model.current.updateWorldMatrix(true, false);
        const m = model.current.matrixWorld;
        const t = f.target.clone().applyMatrix4(m);
        const c = f.cam.clone().applyMatrix4(m);
        const dir = c.clone().sub(t);
        // focus framings were set up for 100 mm product shots: a little looser on screen
        const radius = dir.length() * 0.25;
        return { target: t, dir: dir.normalize(), radius };
      },
    };
    register(api);
    return () => register(null);
  }, [prepared, register, slug]);

  useFrame((state, dt) => {
    const d = Math.min(dt, 1 / 20);
    presence.current = THREE.MathUtils.damp(presence.current, leaving ? 0 : 1, leaving ? 3.4 : 2.6, d);
    const p = presence.current;
    const ease = 1 - p;
    const g = motion.current;
    if (g) {
      // the carousel: in from one side and the back, out to the other
      const s = leaving ? -side : side;
      g.position.set(x + s * ease * 3.6, Math.sin(state.clock.elapsedTime * 0.7 + x) * 0.025, -ease * 3.2);
      g.rotation.y = s * ease * 1.3;
      g.scale.setScalar(0.6 + 0.4 * p);
      g.visible = p > 0.002;
    }
    if (spin.current && turntable) spin.current.rotation.y += d * 0.28;
    metalColor(metal, target);
    for (const m of prepared.metals) m.color.lerp(target, 1 - Math.exp(-d * 5));
    if (leaving && p < 0.01 && !gone.current) {
      gone.current = true;
      onGone?.();
    }
  });

  return (
    <group ref={motion}>
      <group ref={spin}>
        <group ref={model} matrixAutoUpdate={false} matrix={prepared.normalize}>
          <primitive object={prepared.root} />
          {prepared.gems.map((g, i) => (
            <mesh key={i} geometry={g.geometry} matrixAutoUpdate={false} matrix={g.matrix}>
              <MeshRefractionMaterial envMap={envMap} bounces={3} ior={2.42} fresnel={0.9} aberrationStrength={0.012} fastChroma toneMapped />
            </mesh>
          ))}
        </group>
      </group>
      {grounded && (
        <mesh rotation-x={-Math.PI / 2} position-y={prepared.bottom - 0.08} scale={Math.max(prepared.footprint * 1.25, 1.2)} renderOrder={-1}>
          <planeGeometry />
          <meshBasicMaterial map={shadowTexture()} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

export function preloadPiece(slug: string) {
  useGLTF.preload(`/models/${slug}.glb`);
}
