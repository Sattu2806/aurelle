"use client";

import { useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo } from "react";
import * as THREE from "three";

import { Consultant } from "./Consultant";
import { Director } from "./Director";
import { Room, RoomEnvironment, useRoom } from "./Room";
import { SalonPieces } from "./SalonPieces";

/** Lights for what is live in the room: the consultant, the jewellery. The architecture is baked. */
function LiveLights({ consultant }: { consultant: THREE.Vector3 }) {
  const key = useMemo(() => {
    const l = new THREE.SpotLight("#fff0e2", 34, 9, 0.5, 0.85, 1.6);
    l.position.set(consultant.x - 1.1, 3.0, consultant.z + 2.6);
    l.target.position.set(consultant.x, 1.45, consultant.z);
    l.castShadow = true;
    l.shadow.mapSize.set(1024, 1024);
    l.shadow.bias = -0.0004;
    return l;
  }, [consultant]);
  const rim = useMemo(() => {
    const l = new THREE.SpotLight("#ffd29a", 26, 6, 0.6, 0.8, 1.5);
    l.position.set(consultant.x + 0.9, 3.1, consultant.z - 1.1);
    l.target.position.set(consultant.x, 1.5, consultant.z);
    return l;
  }, [consultant]);
  return (
    <>
      <primitive object={key} />
      <primitive object={key.target} />
      <primitive object={rim} />
      <primitive object={rim.target} />
      <hemisphereLight args={["#fff4ea", "#5b4638", 0.32]} />
      <pointLight position={[consultant.x + 0.7, 1.3, consultant.z + 1.3]} intensity={0.7} distance={3} color="#ffe2cc" />
    </>
  );
}

function FixedShot({ shot }: { shot: string }) {
  const { info } = useRoom();
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    const c = info.anchors.consultant;
    if (shot === "face" && c) {
      // a portrait: for judging her face, hair and lighting
      camera.position.set(c.x + 0.12, 1.6, c.z + 1.05);
      camera.lookAt(c.x, 1.56, c.z);
      return;
    }
    const st = info.stops[shot] ?? info.stops.greet;
    if (!st) return;
    camera.position.copy(st.pos);
    camera.lookAt(st.look);
  }, [camera, info, shot]);
  return null;
}

function Inner({ shot }: { shot?: string }) {
  const { info } = useRoom();
  const consultant = info.anchors.consultant ?? new THREE.Vector3(0, 0, -4);
  return (
    <>
      <Room />
      <RoomEnvironment />
      <LiveLights consultant={consultant} />
      <Consultant position={[consultant.x, consultant.y, consultant.z]} />
      <SalonPieces anchors={info.anchors} />
      {shot ? <FixedShot shot={shot} /> : <Director info={info} />}
    </>
  );
}

/** The salon world. With `shot`, a still camera (the lab); without, the directed visit. */
export function SalonScene({ shot }: { shot?: string }) {
  return (
    <Suspense fallback={null}>
      <Inner shot={shot} />
    </Suspense>
  );
}
