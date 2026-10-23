"use client";

import { Html, MeshRefractionMaterial, useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import type { Metal } from "@/data/catalogue";
import { formatINR } from "@/lib/format";
import { useSalon } from "@/store/salon";
import { useShowroom } from "@/store/showroom";

import { metalColor } from "../stage/materials";
import { prepare } from "../stage/Piece";

/** Which vitrine holds which piece (anchors from blender/salon/build_salon.py). */
export const VITRINE_OF: Record<string, string> = {
  "aurora-necklace": "vitrine_l0",
  "celestine-necklace": "vitrine_l1",
  "mira-earrings": "vitrine_l2",
  "stella-studs": "vitrine_l3",
  "solene-ring": "vitrine_r0",
  "vela-band": "vitrine_r1",
  "riviere-bracelet": "vitrine_r2",
  "soleil-bangle": "vitrine_r3",
  "heure-watch": "counter_case",
};

const VITRINE_SCALE = 0.085; // a piece's home framing radius in its case, in metres
const LOUPE_RADIUS = 0.125; // ...and floating in front of the customer
const COMPARE_RADIUS = 0.1;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();

/** Rotation taking a model frame (forward f, up u) onto a world frame (forward F, up U). */
function frameRotation(f: THREE.Vector3, u: THREE.Vector3, F: THREE.Vector3, U: THREE.Vector3) {
  const basis = (fwd: THREE.Vector3, up: THREE.Vector3) => {
    const z = fwd.clone().normalize();
    const x = up.clone().cross(z).normalize();
    if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
    const y = z.clone().cross(x);
    return new THREE.Matrix4().makeBasis(x, y, z);
  };
  const a = basis(f, u);
  const b = basis(F, U);
  return new THREE.Quaternion().setFromRotationMatrix(b.multiply(a.transpose()));
}

type Mode = "vitrine" | "loupe" | "compare-0" | "compare-1";

function SalonPiece({ slug, metal, anchor, mode, lit }: { slug: string; metal: Metal; anchor: THREE.Vector3; mode: Mode; lit: boolean }) {
  const gltf = useGLTF(`/models/${slug}.glb`);
  const firstMetal = useRef(metal);
  const prepared = useMemo(() => prepare(gltf.scene, firstMetal.current), [gltf.scene]);
  const envMap = useSalon((s) => s.envMap);
  const group = useRef<THREE.Group>(null);
  const camera = useThree((s) => s.camera);
  const product = useShowroom((s) => s.catalogue.find((p) => p.slug === slug));
  const view = useRef({ focus: "home", yaw: 0, pitch: 0, zoom: 1, spin: false });
  const live = useRef({ k: 0, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: VITRINE_SCALE, init: false });
  const tint = useMemo(() => new THREE.Color(), []);

  useEffect(() => () => prepared.owned.forEach((m) => m.dispose()), [prepared]);
  useEffect(() => {
    if (mode === "vitrine") view.current = { focus: "home", yaw: 0, pitch: 0, zoom: 1, spin: false };
  }, [mode]);

  useFrame(({ clock }, dt) => {
    const g = group.current;
    if (!g) return;
    const d = Math.min(dt, 1 / 20);
    const t = clock.elapsedTime;
    const v = view.current;
    // the concierge's camera requests become moves of the piece itself
    if (mode === "loupe") {
      for (const cmd of useShowroom.getState().takeViews(slug)) {
        if (cmd.op === "focus") Object.assign(v, { focus: prepared.focus[cmd.target] ? cmd.target : "home", yaw: 0, pitch: 0, zoom: 1 });
        else if (cmd.op === "rotate") {
          const a = THREE.MathUtils.degToRad(cmd.degrees);
          if (cmd.direction === "left") v.yaw -= a;
          else if (cmd.direction === "right") v.yaw += a;
          else if (cmd.direction === "up") v.pitch -= Math.min(a, 1.2);
          else v.pitch += Math.min(a, 1.2);
        } else if (cmd.op === "zoom") v.zoom = THREE.MathUtils.clamp(v.zoom * (cmd.direction === "in" ? 1.5 : 0.67), 0.5, 4);
        else if (cmd.op === "reset") Object.assign(v, { focus: "home", yaw: 0, pitch: 0, zoom: 1, spin: false });
        else if (cmd.op === "spin") v.spin = true;
        else if (cmd.op === "stop") v.spin = false;
      }
      const drag = useSalon.getState().drag;
      v.yaw += drag.yaw;
      v.pitch = THREE.MathUtils.clamp(v.pitch + drag.pitch, -1.2, 1.2);
      drag.yaw = 0;
      drag.pitch = 0;
      if (v.spin) v.yaw += d * 0.6;
    }

    // where it should be: on its cushion, or floating before the customer
    const n = prepared.normalize;
    let pos: THREE.Vector3;
    let quat: THREE.Quaternion;
    let scale: number;
    if (mode === "vitrine") {
      scale = VITRINE_SCALE * (lit ? 1.12 : 1);
      quat = _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t * 0.35 + anchor.x).clone();
      pos = anchor.clone().add(new THREE.Vector3(0, 0.16 + Math.sin(t * 1.3 + anchor.z) * 0.006, 0));
    } else {
      const fwd = camera.getWorldDirection(new THREE.Vector3());
      const right = fwd.clone().cross(camera.up).normalize();
      const up = right.clone().cross(fwd).normalize();
      const side = mode === "compare-0" ? -1 : mode === "compare-1" ? 1 : 0;
      const dist = side ? 0.78 : 0.62;
      // how much room there is across the view at that distance: a phone held upright has little
      const cam = camera as THREE.PerspectiveCamera;
      const halfWidth = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * dist * cam.aspect;
      const spread = Math.min(0.2, halfWidth * 0.52);
      const point = camera.position.clone().addScaledVector(fwd, dist).addScaledVector(right, side * spread + (side ? 0 : Math.min(0.05, halfWidth * 0.12))).addScaledVector(up, -0.015);
      // the focus: its look-at point lands on `point`, its camera direction faces the customer
      const f = prepared.focus[side ? "home" : v.focus] ?? prepared.focus.home;
      let target = new THREE.Vector3(0, 0, 0);
      let dirN = new THREE.Vector3(0, 0, 1);
      let radius = 1;
      if (f) {
        target = f.target.clone().applyMatrix4(n);
        const cam = f.cam.clone().applyMatrix4(n);
        dirN = cam.clone().sub(target);
        radius = dirN.length() * 0.15 * (v.focus === "home" || side ? 1 : 1.7);
        dirN.normalize();
      }
      const toViewer = camera.position.clone().sub(point).normalize();
      quat = frameRotation(dirN, new THREE.Vector3(0, 1, 0), toViewer, up);
      const turnQ = new THREE.Quaternion().setFromAxisAngle(up, v.yaw).multiply(new THREE.Quaternion().setFromAxisAngle(right, v.pitch));
      quat.premultiply(turnQ);
      scale = ((side ? Math.min(COMPARE_RADIUS, spread * 0.5) : LOUPE_RADIUS) / radius) * (side ? 1 : v.zoom);
      // place so the focus point (scaled, rotated) sits at `point`
      pos = point.clone().sub(target.clone().multiplyScalar(scale).applyQuaternion(quat));
      if (side) quat.premultiply(new THREE.Quaternion().setFromAxisAngle(up, Math.sin(t * 0.5) * 0.35));
    }
    const L = live.current;
    if (!L.init) {
      L.pos.copy(pos);
      L.quat.copy(quat);
      L.scale = scale;
      L.init = true;
    }
    const k = 1 - Math.exp(-d * (mode === "vitrine" ? 3.2 : 4.2));
    L.pos.lerp(pos, k);
    L.quat.slerp(quat, k);
    L.scale += (scale - L.scale) * k;
    g.position.copy(L.pos);
    g.quaternion.copy(L.quat);
    g.scale.setScalar(L.scale);
    metalColor(metal, tint);
    for (const m of prepared.metals) m.color.lerp(tint, 1 - Math.exp(-d * 5));
  });

  return (
    <>
      <group
        ref={group}
        onClick={(e) => {
          if (mode !== "vitrine" || useSalon.getState().phase !== "open") return;
          e.stopPropagation();
          useSalon.getState().present({ slug, metal });
          useShowroom.getState().setStage({ mode: "product", slug, metal, category: product?.category });
        }}
        onPointerOver={() => mode === "vitrine" && (document.body.style.cursor = "pointer")}
        onPointerOut={() => (document.body.style.cursor = "")}
      >
        <group matrixAutoUpdate={false} matrix={prepared.normalize}>
          <primitive object={prepared.root} />
          {envMap &&
            prepared.gems.map((gm, i) => (
              <mesh key={i} geometry={gm.geometry} matrixAutoUpdate={false} matrix={gm.matrix}>
                <MeshRefractionMaterial envMap={envMap} bounces={3} ior={2.42} fresnel={0.9} aberrationStrength={0.01} fastChroma toneMapped />
              </mesh>
            ))}
        </group>
      </group>
      {mode === "vitrine" && lit && product && (
        <Html position={[anchor.x, anchor.y + 0.62, anchor.z]} center distanceFactor={4.2} zIndexRange={[20, 0]}>
          <div className="pointer-events-none whitespace-nowrap rounded-full border border-[#c6a56b]/60 bg-[#1b1714]/80 px-4 py-1.5 text-center text-[13px] text-[#f6efe4] shadow-lg backdrop-blur">
            <span className="display text-[17px]">{product.name.split(" ")[0]}</span>
            <span className="ml-2 text-[#c6a56b]">{formatINR(product.priceFrom)}</span>
          </div>
        </Html>
      )}
      {mode === "vitrine" && lit && (
        <mesh position={[anchor.x, anchor.y + 0.012, anchor.z]} rotation-x={-Math.PI / 2}>
          <ringGeometry args={[0.14, 0.17, 64]} />
          <meshBasicMaterial color="#ffd38a" transparent opacity={0.85} toneMapped={false} />
        </mesh>
      )}
    </>
  );
}

/** All nine pieces: in their vitrines, or lifted out for the customer. */
export function SalonPieces({ anchors }: { anchors: Record<string, THREE.Vector3> }) {
  const catalogue = useShowroom((s) => s.catalogue);
  const presented = useSalon((s) => s.presented);
  const compare = useSalon((s) => s.compare);
  const highlight = useSalon((s) => s.highlight);
  useEffect(() => {
    const v: Record<string, { x: number; y: number; z: number }> = {};
    for (const [slug, a] of Object.entries(VITRINE_OF)) if (anchors[a]) v[slug] = { x: anchors[a].x, y: anchors[a].y, z: anchors[a].z };
    useSalon.getState().setVitrines(v);
  }, [anchors]);
  return (
    <>
      {catalogue.map((p) => {
        const anchor = anchors[VITRINE_OF[p.slug]];
        if (!anchor) return null;
        let mode: Mode = "vitrine";
        if (presented?.slug === p.slug) mode = "loupe";
        else if (compare?.[0] === p.slug) mode = "compare-0";
        else if (compare?.[1] === p.slug) mode = "compare-1";
        const metal = presented?.slug === p.slug ? presented.metal : p.defaultMetal;
        return <SalonPiece key={p.slug} slug={p.slug} metal={metal} anchor={anchor} mode={mode} lit={highlight.includes(p.slug)} />;
      })}
    </>
  );
}

void _m;
void _v;
