"use client";

import { MeshReflectorMaterial, useGLTF } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo } from "react";
import * as THREE from "three";

import { useSalon } from "@/store/salon";

/**
 * The salon from blender/salon/build_salon.py. Matte surfaces arrive with their light baked
 * in and are drawn unlit; brass, glass and the glowing fittings are live, so they reflect
 * the room as the camera moves. The marble floor adds a real reflection over its bake.
 */

export type RoomInfo = {
  anchors: Record<string, THREE.Vector3>;
  stops: Record<string, { pos: THREE.Vector3; look: THREE.Vector3 }>;
  doors: THREE.Object3D[];
};

const BRASS = new THREE.Color().setRGB(0.86, 0.64, 0.34, THREE.LinearSRGBColorSpace);

export function useRoom() {
  const gltf = useGLTF("/models/salon.glb");
  return useMemo(() => {
    const scene = gltf.scene;
    const anchors: RoomInfo["anchors"] = {};
    const raw: Record<string, THREE.Vector3> = {};
    const doors: THREE.Object3D[] = [];
    let floor: THREE.Mesh | null = null;
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (o.name.startsWith("anchor_")) anchors[o.name.slice(7)] = o.getWorldPosition(new THREE.Vector3());
      if (/^(cam|look)_/.test(o.name)) raw[o.name] = o.getWorldPosition(new THREE.Vector3());
      if (/^door_/.test(o.name)) doors.push(o);
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const src = m.material as THREE.MeshStandardMaterial;
      const name = src.name;
      if (name.startsWith("baked_")) {
        const map = src.emissiveMap ?? src.map;
        if (map) map.colorSpace = THREE.SRGBColorSpace;
        m.material = new THREE.MeshBasicMaterial({ map, toneMapped: false });
        if (name === "baked_floor") floor = m;
      } else if (name.startsWith("brass")) {
        m.material = new THREE.MeshPhysicalMaterial({ color: BRASS, metalness: 1, roughness: 0.24, envMapIntensity: 1.25 });
      } else if (name.startsWith("glass")) {
        m.material = new THREE.MeshPhysicalMaterial({
          color: "#ffffff",
          metalness: 0,
          roughness: 0.02,
          transparent: true,
          opacity: 0.1,
          envMapIntensity: 2.2,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        m.renderOrder = 5;
      } else if (/glow|cove|sconce/.test(name)) {
        const emissive = src.emissive?.clone() ?? new THREE.Color("#ffcf8a");
        m.material = new THREE.MeshBasicMaterial({ color: emissive.multiplyScalar(name.includes("letters") ? 1.1 : 1.6), toneMapped: false });
      }
    });
    const stops: RoomInfo["stops"] = {};
    for (const k of Object.keys(raw)) {
      if (!k.startsWith("cam_")) continue;
      const id = k.slice(4);
      if (raw[`look_${id}`]) stops[id] = { pos: raw[k], look: raw[`look_${id}`] };
    }
    return { scene, info: { anchors, stops, doors } as RoomInfo, floor: floor as THREE.Mesh | null };
  }, [gltf]);
}

/** Captures the room once into a cube map: what the brass, the glass and the jewellery reflect. */
export function RoomEnvironment({ at = new THREE.Vector3(0, 1.6, -0.5) }: { at?: THREE.Vector3 }) {
  const { gl, scene } = useThree();
  const rt = useMemo(() => new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), []);
  useLayoutEffect(() => {
    const cam = new THREE.CubeCamera(0.05, 60, rt);
    cam.position.copy(at);
    // render twice: the second pass sees the brass already reflecting the first
    const id = requestAnimationFrame(() => {
      cam.update(gl, scene);
      scene.environment = rt.texture;
      cam.update(gl, scene);
      useSalon.getState().setEnvMap(rt.texture);
    });
    return () => cancelAnimationFrame(id);
  }, [gl, scene, rt, at]);
  return null;
}

export function Room() {
  const { scene, floor } = useRoom();
  const reflector = useMemo(() => {
    if (!floor) return null;
    const mat = floor.material as THREE.MeshBasicMaterial;
    return { geometry: floor.geometry, map: mat.map, matrix: floor.matrixWorld.clone() };
  }, [floor]);
  useLayoutEffect(() => {
    if (floor) floor.visible = false;
  }, [floor]);
  return (
    <>
      <primitive object={scene} />
      {reflector && (
        <mesh geometry={reflector.geometry} matrixAutoUpdate={false} matrix={reflector.matrix}>
          <MeshReflectorMaterial
            map={reflector.map}
            color="#000000"
            emissive="#ffffff"
            emissiveMap={reflector.map}
            emissiveIntensity={1}
            roughness={1}
            metalness={0}
            mirror={0.35}
            mixStrength={0.9}
            blur={[260, 80]}
            resolution={1024}
            mixBlur={0.6}
            depthScale={0}
            toneMapped={false}
          />
        </mesh>
      )}
    </>
  );
}

useGLTF.preload("/models/salon.glb");
