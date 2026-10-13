"use client";

import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import { useSalon, type Gesture } from "@/store/salon";

import { VISEMES } from "./visemes";

/**
 * Aurelle's consultant: an MPFB (MakeHuman) character on its 163-bone default rig.
 *
 * Nothing here is canned animation. Every frame starts from the rest pose and layers:
 * a clasped-hands stance (arms aimed in world space out of the A pose), breathing, a slow
 * weight shift, gaze and head turn towards whoever she is talking to, blinks, a hint of a
 * smile, gestures on cue, and the 22 viseme morph targets for speech.
 */

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Directions (in her own space: +Z towards the customer, +X her left) for each arm bone, per pose. */
type ArmPose = { upper: THREE.Vector3; lower: THREE.Vector3; hand?: THREE.Vector3 };
const STANCE: Record<"L" | "R", ArmPose> = {
  L: { upper: V(0.16, -1, 0.2), lower: V(-0.72, -0.42, 0.62), hand: V(-0.85, -0.25, 0.4) },
  R: { upper: V(-0.16, -1, 0.2), lower: V(0.74, -0.4, 0.62), hand: V(0.85, -0.3, 0.4) },
};
const PRESENT: Record<"L" | "R", ArmPose> = {
  // palm-up open hand towards a vitrine at her side
  L: { upper: V(0.55, -0.75, 0.45), lower: V(0.75, -0.05, 0.65), hand: V(0.8, 0.05, 0.6) },
  R: { upper: V(-0.55, -0.75, 0.45), lower: V(-0.75, -0.05, 0.65), hand: V(-0.8, 0.05, 0.6) },
};
const WELCOME_R: ArmPose = { upper: V(-0.32, -0.88, 0.4), lower: V(-0.25, 0.1, 0.96), hand: V(-0.2, 0.25, 0.95) };
const CHEST_R: ArmPose = { upper: V(-0.12, -1, 0.15), lower: V(0.62, 0.55, 0.55), hand: V(0.7, 0.5, 0.35) };

type Bones = Record<string, THREE.Bone>;

function useConsultant(url: string) {
  const gltf = useGLTF(url);
  return useMemo(() => {
    const root = gltf.scene;
    const bones: Bones = {};
    const rest = new Map<THREE.Bone, THREE.Quaternion>();
    const morphs: THREE.Mesh[] = [];
    root.traverse((o) => {
      if ((o as THREE.Bone).isBone) {
        // GLTFLoader drops the dots from node names: "upperarm01.L" arrives as "upperarm01L"
        bones[o.name.replace(/\./g, "")] = o as THREE.Bone;
        rest.set(o as THREE.Bone, o.quaternion.clone());
      }
      const m = o as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      m.frustumCulled = false;
      m.castShadow = true;
      m.receiveShadow = true;
      if (m.morphTargetDictionary && Object.keys(m.morphTargetDictionary).some((k) => k.startsWith("aa_"))) morphs.push(m);
      // the exporter writes every shape key at full weight: start from a closed mouth
      if (m.morphTargetInfluences) m.morphTargetInfluences.fill(0);
      const mat = m.material as THREE.MeshStandardMaterial;
      const name = mat.name.toLowerCase();
      // materials tuned by what they are made of
      if (name.includes("body")) {
        const skin = new THREE.MeshPhysicalMaterial({
          map: mat.map,
          color: new THREE.Color("#fbeee6"), // a breath of warmth over the pale texture
          roughness: 0.5,
          sheen: 0.35,
          sheenRoughness: 0.6,
          sheenColor: new THREE.Color("#ffd9c7"),
          specularIntensity: 0.35,
          envMapIntensity: 0.7,
        });
        skin.name = mat.name;
        m.material = skin;
      } else if (name.includes("suit")) {
        mat.roughness = 0.82;
        mat.metalness = 0;
        mat.envMapIntensity = 0.5;
      } else if (name.includes("hair") || name.includes("bob")) {
        // dithered alpha: soft strand edges with no sorting artefacts
        mat.alphaHash = true;
        mat.alphaTest = 0;
        mat.transparent = false;
        mat.side = THREE.DoubleSide;
        mat.roughness = 0.42;
        mat.depthWrite = true;
      } else if (name.includes("eyebrow") || name.includes("eyelash")) {
        // smooth blending: dithering turns fine hairs into dotted stitching at this scale
        mat.alphaHash = false;
        mat.alphaTest = 0;
        mat.transparent = true;
        mat.depthWrite = false;
        mat.side = THREE.DoubleSide;
        mat.roughness = 0.8;
        mat.color = new THREE.Color(name.includes("eyelash") ? "#2a1d18" : "#2e211c");
        // the stock textures are faint wisps: strengthen their coverage before dithering
        mat.onBeforeCompile = (sh) => {
          sh.fragmentShader = sh.fragmentShader.replace(
            "#include <alphahash_fragment>",
            "diffuseColor.a = clamp(diffuseColor.a * " + (name.includes("eyelash") ? "0.75" : "2.2") + ", 0.0, 1.0);\n#include <alphahash_fragment>",
          );
        };
      } else if (name.includes("low-poly") || name.includes("eye")) {
        mat.roughness = 0.08;
        mat.envMapIntensity = 1.2;
      } else if (name.includes("teeth")) {
        mat.roughness = 0.3;
      }
      mat.needsUpdate = true;
    });
    // Brows and lashes: drawn GPU-skinned they land inside the head (the CPU-skinned
    // positions are right), so they are replaced by plain meshes refreshed from CPU skinning.
    const overlays: { src: THREE.SkinnedMesh; dst: THREE.Mesh }[] = [];
    root.traverse((o) => {
      const sm = o as THREE.SkinnedMesh;
      if (!sm.isSkinnedMesh || !/eyebrow|eyelash/i.test(sm.name)) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", sm.geometry.attributes.position.clone());
      if (sm.geometry.attributes.normal) g.setAttribute("normal", sm.geometry.attributes.normal.clone());
      if (sm.geometry.attributes.uv) g.setAttribute("uv", sm.geometry.attributes.uv);
      if (sm.geometry.index) g.setIndex(sm.geometry.index);
      const dst = new THREE.Mesh(g, sm.material);
      dst.frustumCulled = false;
      dst.renderOrder = 2;
      overlays.push({ src: sm, dst });
    });
    for (const { src, dst } of overlays) {
      src.parent?.add(dst);
      dst.position.copy(src.position);
      dst.quaternion.copy(src.quaternion);
      dst.scale.copy(src.scale);
      src.visible = false;
    }
    return { root, bones, rest, morphs, overlays };
  }, [gltf]);
}

const _sv = new THREE.Vector3();
const _inv = new THREE.Matrix4();

/** Copy CPU-skinned positions into the stand-ins, lifted a millimetre towards the viewer. */
function refreshOverlays(overlays: { src: THREE.SkinnedMesh; dst: THREE.Mesh }[], cam: THREE.Vector3) {
  for (const { src, dst } of overlays) {
    src.skeleton.update();
    dst.updateMatrixWorld();
    const mw = dst.matrixWorld;
    _inv.copy(mw).invert();
    const pos = dst.geometry.attributes.position as THREE.BufferAttribute;
    const brow = !/eyelash/i.test(src.name);
    const lift = brow ? 0.0012 : 0.0006;
    const raise = brow ? 0.004 : 0; // MPFB seats them low on this face: up to the brow ridge
    for (let i = 0; i < pos.count; i++) {
      src.getVertexPosition(i, _sv);
      _sv.applyMatrix4(mw);
      const dx = cam.x - _sv.x;
      const dy = cam.y - _sv.y;
      const dz = cam.z - _sv.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      _sv.set(_sv.x + (dx / len) * lift, _sv.y + (dy / len) * lift + raise, _sv.z + (dz / len) * lift).applyMatrix4(_inv);
      pos.setXYZ(i, _sv.x, _sv.y, _sv.z);
    }
    pos.needsUpdate = true;
  }
}

/** Rotate `bone` (in place, about its head) so its +Y axis points along `dir` in the character's space. */
function aim(bone: THREE.Bone | undefined, dir: THREE.Vector3, charQ: THREE.Quaternion, amount = 1) {
  if (!bone || !bone.parent) return;
  bone.parent.getWorldQuaternion(_q);
  bone.getWorldQuaternion(_q2);
  const current = _v.set(0, 1, 0).applyQuaternion(_q2);
  const want = _v2.copy(dir).applyQuaternion(charQ);
  const delta = new THREE.Quaternion().setFromUnitVectors(current, want);
  if (amount < 1) delta.slerp(new THREE.Quaternion(), 1 - amount);
  // local' = parent⁻¹ · delta · parent · local
  const inv = _q.clone().invert();
  bone.quaternion.premultiply(inv.multiply(delta).multiply(_q));
  bone.updateMatrixWorld(true);
}

const _parent = new THREE.Quaternion();
const _rot = new THREE.Quaternion();

/** Rotate `bone` by a rotation given in world space. */
function turn(bone: THREE.Bone | undefined, worldRot: THREE.Quaternion) {
  if (!bone || !bone.parent) return;
  _rot.copy(worldRot); // callers often pass a shared scratch quaternion
  bone.parent.getWorldQuaternion(_parent);
  const inv = _parent.clone().invert();
  bone.quaternion.premultiply(inv.multiply(_rot).multiply(_parent));
  bone.updateMatrixWorld(true);
}

const mixDir = (a: THREE.Vector3, b: THREE.Vector3, t: number) => a.clone().lerp(b, t).normalize();
const smooth = (t: number) => t * t * (3 - 2 * t);

/** 0 → 1 → 0 over a gesture's life: rise, hold, release. */
function envelope(age: number, rise: number, hold: number, fall: number) {
  if (age < 0) return 0;
  if (age < rise) return smooth(age / rise);
  if (age < rise + hold) return 1;
  if (age < rise + hold + fall) return 1 - smooth((age - rise - hold) / fall);
  return 0;
}

const GESTURE_TIMING: Record<Gesture, [number, number, number]> = {
  greet: [0.7, 1.6, 0.9],
  welcome: [0.8, 1.8, 0.9],
  "present-left": [0.7, 2.4, 0.9],
  "present-right": [0.7, 2.4, 0.9],
  "present-front": [0.7, 2.0, 0.9],
  nod: [0.25, 0.1, 0.35],
};

export function Consultant({
  position = [0, 0, 0],
  rotationY = 0,
  lookAt,
}: {
  position?: [number, number, number];
  rotationY?: number;
  /** where she looks (world space); the camera when omitted */
  lookAt?: THREE.Vector3;
}) {
  const { root, bones, rest, morphs, overlays } = useConsultant("/models/consultant.glb");
  const group = useRef<THREE.Group>(null);
  const state = useRef({ blinkAt: 2, blink: 0, gaze: new THREE.Vector3(), head: new THREE.Quaternion(), mouth: new Map<string, number>(), smile: 0.35, t0: 0 });
  const charQ = useMemo(() => new THREE.Quaternion(), []);

  useEffect(() => {
    (window as unknown as { __consultant?: unknown }).__consultant = { bones, morphs, root };
  }, [bones, morphs, root]);

  useFrame(({ camera, clock }, dt) => {
    const g = group.current;
    if (!g || (window as unknown as { __consultantOff?: boolean }).__consultantOff) return;
    const t = clock.elapsedTime;
    const s = state.current;
    const salon = useSalon.getState();
    g.getWorldQuaternion(charQ);

    // 1. rest pose
    for (const [b, q] of rest) b.quaternion.copy(q);
    root.updateMatrixWorld(true);

    const on = (window as unknown as { __layers?: Record<string, boolean> }).__layers ?? {};
    const L = (k: string) => on[k] !== false;
    // 2. breathing and a slow weight shift
    if (L("breath")) {
    const breath = Math.sin(t * 1.25) * 0.5 + 0.5;
    turn(bones.spine03, _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyQuaternion(charQ), -0.012 * breath));
    turn(bones.spine05, _q.setFromAxisAngle(new THREE.Vector3(0, 0, 1).applyQuaternion(charQ), Math.sin(t * 0.31) * 0.012));
    turn(bones.spine01, _q.setFromAxisAngle(new THREE.Vector3(0, 0, 1).applyQuaternion(charQ), -Math.sin(t * 0.31) * 0.01));
    for (const side of ["L", "R"] as const) turn(bones[`clavicle${side}`], _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyQuaternion(charQ), -0.01 * breath));
    }

    // 3. gestures over the stance
    const gest = salon.gesture;
    const age = gest ? (performance.now() - gest.at) / 1000 : 99;
    const [ri, ho, fa] = gest ? GESTURE_TIMING[gest.kind] : [1, 1, 1];
    const w = gest ? envelope(age, ri, ho, fa) : 0;
    const speaking = !!salon.speech;
    for (const side of L("arms") ? (["L", "R"] as const) : []) {
      let pose: ArmPose = STANCE[side];
      let k = 0;
      if (gest && w > 0) {
        const kind = gest.kind;
        if (kind === "present-left" && side === "L") pose = PRESENT.L;
        else if (kind === "present-right" && side === "R") pose = PRESENT.R;
        else if (kind === "present-front" && side === "R") pose = WELCOME_R;
        else if ((kind === "welcome" || kind === "greet") && side === "R") pose = kind === "greet" ? CHEST_R : WELCOME_R;
        if (pose !== STANCE[side]) k = w;
      }
      // small talking gestures with the right hand while she speaks
      const talk = speaking && side === "R" && k === 0 ? (Math.sin(t * 2.1) * 0.5 + 0.5) * 0.18 : 0;
      const base = STANCE[side];
      const target = k > 0 ? pose : base;
      aim(bones[`upperarm01${side}`], mixDir(base.upper, target.upper, k), charQ);
      const lower = mixDir(base.lower, target.lower, k);
      if (talk) lower.lerp(WELCOME_R.lower, talk).normalize();
      aim(bones[`lowerarm01${side}`], lower, charQ);
      if (base.hand) aim(bones[`wrist${side}`], mixDir(base.hand, target.hand ?? base.hand, k), charQ, 0.8);
    }
    // a greeting bow
    if (gest?.kind === "greet") {
      const bow = envelope(age, 0.6, 0.5, 0.8) * 0.16;
      turn(bones.spine02, _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyQuaternion(charQ), bow));
    }

    // 4. head and eyes towards whoever she is talking to
    const target = lookAt ?? camera.position;
    const head = bones.head;
    if (head && L("head")) {
      const hp = head.getWorldPosition(_v);
      const local = _v2.copy(target).sub(hp).applyQuaternion(charQ.clone().invert());
      let yaw = Math.atan2(local.x, local.z);
      let pitch = Math.atan2(local.y, Math.hypot(local.x, local.z));
      yaw = THREE.MathUtils.clamp(yaw, -0.9, 0.9);
      pitch = THREE.MathUtils.clamp(pitch, -0.35, 0.3);
      if (gest?.kind === "present-left") yaw = THREE.MathUtils.lerp(yaw, 0.7, w * 0.6);
      if (gest?.kind === "present-right") yaw = THREE.MathUtils.lerp(yaw, -0.7, w * 0.6);
      if (salon.thinking) {
        // a glance down and aside while she considers
        yaw += Math.sin(t * 0.6) * 0.08 - 0.12;
        pitch -= 0.08;
      }
      if (salon.listening) pitch += 0.02;
      // an attentive tilt and the small nods of speech
      const nod = speaking ? Math.sin(t * 5.3) * 0.02 + Math.sin(t * 2.2) * 0.015 : 0;
      const tilt = (salon.listening ? 0.11 : 0.05) + Math.sin(t * 0.4) * 0.02;
      const want = new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch - nod, yaw, tilt, "YXZ"));
      s.head.slerp(want, 1 - Math.exp(-dt * 4));
      const worldRot = charQ.clone().multiply(s.head).multiply(charQ.clone().invert());
      const neckShare = new THREE.Quaternion().slerp(worldRot, 0.45);
      turn(bones.neck02, neckShare);
      turn(head, new THREE.Quaternion().slerp(worldRot, 0.55));
      // eyes lead the head
      for (const side of ["L", "R"] as const) {
        const eye = bones[`eye${side}`];
        if (!eye) continue;
        const ep = eye.getWorldPosition(_v);
        const look = _v2.copy(target).sub(ep).normalize();
        s.gaze.lerp(look, 1 - Math.exp(-dt * 12));
        const fwd = new THREE.Vector3(0, 1, 0).applyQuaternion(eye.getWorldQuaternion(_q));
        const delta = new THREE.Quaternion().setFromUnitVectors(fwd, s.gaze.clone().normalize());
        const lim = new THREE.Quaternion().slerp(delta, 0.6);
        turn(eye, lim);
      }
    }

    // 5. blinks
    if (t > s.blinkAt) {
      s.blink = 1;
      s.blinkAt = t + 2.2 + Math.random() * 3.5;
    }
    s.blink = Math.max(0, s.blink - dt * 7);
    const lid = Math.sin(Math.min(1, s.blink) * Math.PI) * 0.42;
    for (const side of ["L", "R"] as const) {
      turn(bones[`orbicularis03${side}`], _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyQuaternion(charQ), lid));
    }

    // 6. a smile that warms when she greets, and speech
    const smileTarget = speaking ? 0.25 : gest && (gest.kind === "greet" || gest.kind === "welcome") ? 0.7 : 0.4;
    s.smile += (smileTarget - s.smile) * (1 - Math.exp(-dt * 3));
    for (const side of ["L", "R"] as const) {
      const sign = side === "L" ? 1 : -1;
      turn(bones[`risorius03${side}`], _q.setFromAxisAngle(new THREE.Vector3(0, 0, 1).applyQuaternion(charQ), sign * 0.25 * s.smile));
    }
    const mouth = s.mouth;
    for (const v of VISEMES) mouth.set(v, (mouth.get(v) ?? 0) * Math.exp(-dt * 16));
    const sp = salon.speech;
    if (sp) {
      const at = (performance.now() - sp.startedAt) / 1000 - sp.shift;
      const cues = sp.timeline.cues;
      let i = cues.findIndex((c) => c.at > at) - 1;
      if (i < 0) i = at < 0 ? -1 : cues.length - 1;
      if (i >= 0) {
        const c = cues[i];
        const next = cues[i + 1];
        const span = next ? next.at - c.at : 0.1;
        const local = THREE.MathUtils.clamp((at - c.at) / Math.max(span, 0.02), 0, 1);
        const amp = c.viseme === "sil_00" ? 0 : c.weight * (0.55 + 0.45 * Math.sin(local * Math.PI));
        mouth.set(c.viseme, Math.max(mouth.get(c.viseme) ?? 0, amp * 0.85));
      }
      turn(bones.jaw, _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyQuaternion(charQ), -0.05 * ((mouth.get("aa_ah_ax_01") ?? 0) + (mouth.get("aa_02") ?? 0) + (mouth.get("ao_03") ?? 0))));
    }
    for (const m of morphs) {
      const dict = m.morphTargetDictionary!;
      const inf = m.morphTargetInfluences!;
      for (const [k, val] of mouth) {
        const idx = dict[k];
        if (idx !== undefined) inf[idx] = val;
      }
    }
    root.updateMatrixWorld(true);
    refreshOverlays(overlays, camera.position);
    void UP;
  });

  return (
    <group ref={group} position={position} rotation-y={rotationY}>
      <primitive object={root} />
    </group>
  );
}

useGLTF.preload("/models/consultant.glb");
