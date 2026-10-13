"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";

import { GREETING } from "@/lib/concierge-protocol";
import { useSalon } from "@/store/salon";
import { useShowroom } from "@/store/showroom";

import type { RoomInfo } from "./Room";
import { say } from "./voice";

const ENTER_SECONDS = 6.5;

function spline(points: THREE.Vector3[]) {
  return new THREE.CatmullRomCurve3(points, false, "centripetal");
}

/**
 * The camera, as a person walking the salon: outside the glass doors, the walk in, standing
 * at the counter in conversation, turning towards the vitrines she lights up.
 */
export function Director({ info }: { info: RoomInfo }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const look = useRef(new THREE.Vector3());
  const started = useRef<number | null>(null);
  const arrived = useRef(false);
  const ready = useRef(false);

  const outside = info.stops.outside;
  // the conversation: a little below her eye line, off-centre, so she stands on the left third
  // and the piece she lifts out floats in the open space to the right
  const c = info.anchors.consultant;
  const greet = c
    ? { pos: new THREE.Vector3(c.x + 0.62, 1.5, c.z + 2.85), look: new THREE.Vector3(c.x - 0.2, 1.38, c.z) }
    : info.stops.greet;
  const wide = info.stops.wide;
  const door = info.anchors.door ?? new THREE.Vector3(0, 0, 5);

  useFrame(({ clock }, dt) => {
    if (!outside || !greet) return;
    const s = useSalon.getState();
    const t = clock.elapsedTime;
    const portrait = size.width < size.height;
    const back = portrait ? new THREE.Vector3(0, 0.08, 1.15) : new THREE.Vector3();
    camera.fov = portrait ? 52 : 36;
    camera.updateProjectionMatrix();

    if (!ready.current) {
      camera.position.copy(outside.pos);
      look.current.copy(outside.look);
      ready.current = true;
    }

    // the doors swing open as the walk begins
    const doorOpen = s.phase === "gate" ? 0 : Math.min(1, ((performance.now() - (started.current ?? performance.now())) / 1000) / 1.6);
    for (const d of info.doors) {
      const sign = d.name.includes("_l") ? 1 : -1;
      d.rotation.y = sign * THREE.MathUtils.smoothstep(doorOpen, 0, 1) * 1.45;
    }

    let pos: THREE.Vector3;
    let at: THREE.Vector3;
    let lambda = 1.6;
    if (s.phase === "gate") {
      // breathing just outside the doors
      pos = outside.pos.clone().add(new THREE.Vector3(Math.sin(t * 0.3) * 0.08, Math.sin(t * 0.5) * 0.02, 0));
      at = outside.look.clone();
    } else if (s.phase === "entering") {
      started.current ??= performance.now();
      const k = Math.min(1, (performance.now() - started.current) / 1000 / ENTER_SECONDS);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const path = spline([outside.pos, new THREE.Vector3(door.x, 1.64, door.z + 0.4), new THREE.Vector3(door.x * 0.5, 1.63, door.z - 2.2), greet.pos.clone().add(back)]);
      pos = path.getPoint(e);
      at = outside.look.clone().lerp(greet.look, THREE.MathUtils.smoothstep(e, 0.35, 1));
      camera.position.copy(pos);
      look.current.copy(at);
      camera.lookAt(look.current);
      if (k >= 1 && !arrived.current) {
        arrived.current = true;
        s.setPhase("open");
        s.gestureNow("greet");
        const st = useShowroom.getState();
        if (!st.chat.length) st.setChat(() => [{ id: "greeting", role: "assistant", text: GREETING, actions: [] }]);
        say(GREETING);
      }
      return;
    } else if (s.highlight.length && !s.presented && !s.compare) {
      // turn towards the lit vitrines
      const pts = s.highlight.map((slug) => s.vitrines[slug]).filter(Boolean);
      const c = new THREE.Vector3();
      for (const p of pts) c.add(new THREE.Vector3(p.x, p.y, p.z));
      c.divideScalar(Math.max(1, pts.length));
      const from = (wide ?? greet).pos.clone();
      pos = new THREE.Vector3(c.x * 0.25, 1.68, Math.max(c.z + 3.2, from.z * 0.4)).add(back);
      at = new THREE.Vector3(c.x * 0.9, 1.05, c.z);
      lambda = 1.2;
    } else {
      pos = greet.pos.clone().add(back);
      at = greet.look.clone();
    }
    // a person standing still is never quite still
    pos.add(new THREE.Vector3(Math.sin(t * 0.23) * 0.025, Math.sin(t * 0.37) * 0.012, Math.sin(t * 0.17) * 0.02));
    const k = 1 - Math.exp(-dt * lambda);
    camera.position.lerp(pos, k);
    look.current.lerp(at, k);
    camera.lookAt(look.current);
  });

  return null;
}
