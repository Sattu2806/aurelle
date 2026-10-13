"use client";

import { Canvas } from "@react-three/fiber";
import { useSearchParams } from "next/navigation";
import * as THREE from "three";

import { SalonScene } from "./SalonScene";

/** Development view of the salon: /lab?shot=greet|wide|outside */
export function Lab() {
  const shot = useSearchParams().get("shot") ?? "greet";
  return (
    <div className="pe-auto fixed inset-0 z-30 bg-black">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ fov: 38, near: 0.05, far: 80 }}
        gl={{ toneMapping: THREE.NeutralToneMapping, toneMappingExposure: 1.0 }}
        onCreated={(st) => {
          const w = window as unknown as { __aurelleStage: boolean; __r3f: unknown };
          w.__aurelleStage = true;
          w.__r3f = st;
        }}
      >
        <SalonScene shot={shot} />
      </Canvas>
    </div>
  );
}
