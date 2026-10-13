"use client";

import { CameraControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

import type { Metal } from "@/data/catalogue";
import { useShowroom, type Stage as StageState } from "@/store/showroom";

import { Piece, preloadPiece, type PieceApi } from "./Piece";
import { useStudioEnv } from "./StudioEnv";

const FOV = 26;
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const ACTION = { NONE: 0, ROTATE: 1, TOUCH_ROTATE: 64, TOUCH_DOLLY: 1024 } as const;

type Actor = { key: string; slug: string; metal: Metal; x: number; leaving: boolean; side: number; turntable: boolean };
type Layout = {
  slot: string;
  actors: Omit<Actor, "leaving" | "side" | "key">[];
  radius: number;
  fill: number;
  /** compare: each piece framed in its own half of the slot, a diptych sharing one camera */
  split?: boolean;
};

/** The part of a slot the concierge's dock does not cover. */
const DOCK = 168;

const VITRINE_MS = 7000;

/** What the current page asks the stage to show, and where. */
function layoutFor(stage: StageState, featured: { slug: string; metal: Metal }[], vitrine: number): Layout | null {
  const metalOf = (slug: string) => useShowroom.getState().catalogue.find((p) => p.slug === slug)?.defaultMetal ?? "yellow";
  switch (stage.mode) {
    case "product":
      if (!stage.slug) return null;
      return { slot: "main", actors: [{ slug: stage.slug, metal: stage.metal ?? metalOf(stage.slug), x: 0, turntable: false }], radius: 1, fill: 0.82 };
    case "compare":
      if (!stage.compare) return null;
      return {
        slot: "compare",
        actors: stage.compare.map((slug) => ({ slug, metal: metalOf(slug), x: 0, turntable: false })),
        radius: 1,
        fill: 0.82,
        split: true,
      };
    case "home": {
      if (!featured.length) return null;
      const f = featured[vitrine % featured.length];
      return { slot: "hero", actors: [{ slug: f.slug, metal: f.metal, x: 0, turntable: true }], radius: 1, fill: 0.78 };
    }
    default:
      return null;
  }
}

/** Camera distance that fits a sphere of `radius` into `fill` of the slot's short side. */
function distanceFor(radius: number, slot: DOMRect, H: number, fill: number) {
  const short = Math.max(1, Math.min(slot.width, slot.height));
  return (radius * H) / (TAN * fill * short);
}

function Scene() {
  const envMap = useStudioEnv();
  const stage = useShowroom((s) => s.stage);
  const catalogue = useShowroom((s) => s.catalogue);
  const featured = useMemo(
    () => catalogue.filter((p) => p.featured).map((p) => ({ slug: p.slug, metal: p.defaultMetal })),
    [catalogue],
  );
  const [vitrine, setVitrine] = useState(0);
  // once the first piece is up, fetch the rest while the visitor looks around
  useEffect(() => {
    if (!catalogue.length) return;
    const id = setTimeout(() => catalogue.forEach((p) => preloadPiece(p.slug)), 2500);
    return () => clearTimeout(id);
  }, [catalogue]);
  useEffect(() => {
    if (stage.mode !== "home") return;
    const id = setInterval(() => setVitrine((v) => v + 1), VITRINE_MS);
    return () => clearInterval(id);
  }, [stage.mode]);

  const layout = layoutFor(stage, featured, vitrine);
  const vitrineSlug = stage.mode === "home" && featured.length ? featured[vitrine % featured.length].slug : null;
  useEffect(() => {
    useShowroom.getState().setVitrine(vitrineSlug);
  }, [vitrineSlug]);
  const layoutKey = layout ? `${layout.slot}:${layout.actors.map((a) => a.slug).join("+")}` : "none";
  const [actors, setActors] = useState<Actor[]>([]);

  // diff the wanted pieces against those on stage: newcomers enter, the rest leave
  useEffect(() => {
    setActors((prev) => {
      const want = layout?.actors ?? [];
      const keep = prev.filter((a) => !a.leaving && want.some((w) => w.slug === a.slug));
      const next: Actor[] = prev
        .filter((a) => a.leaving || !want.some((w) => w.slug === a.slug))
        .map((a) => ({ ...a, leaving: true }));
      for (const w of want) {
        const existing = keep.find((a) => a.slug === w.slug);
        next.push(existing ? { ...existing, ...w } : { ...w, key: `${w.slug}-${Math.random().toString(36).slice(2, 7)}`, leaving: false, side: 1 });
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey]);

  // metal changes reach the actor without a re-entry
  useEffect(() => {
    if (!layout) return;
    setActors((prev) => prev.map((a) => {
      const w = layout.actors.find((x) => x.slug === a.slug);
      return w && !a.leaving && w.metal !== a.metal ? { ...a, metal: w.metal } : a;
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout?.actors.map((a) => a.metal).join()]);

  const apis = useRef(new Map<string, PieceApi>());
  const registerFor = useCallback(
    (key: string) => (api: PieceApi | null) => {
      if (api) apis.current.set(key, api);
      else apis.current.delete(key);
    },
    [],
  );
  const remove = useCallback((key: string) => setActors((prev) => prev.filter((a) => a.key !== key)), []);

  return (
    <>
      <Rig layout={layout} layoutKey={layoutKey} apis={apis} actors={actors} />
      {actors.map((a) => (
        <Suspense key={a.key} fallback={null}>
          <Piece
            slug={a.slug}
            metal={a.metal}
            envMap={envMap}
            x={a.x}
            leaving={a.leaving}
            side={a.side}
            turntable={a.turntable}
            grounded={["rings", "bracelets", "watches"].includes(catalogue.find((p) => p.slug === a.slug)?.category ?? "")}
            onGone={() => remove(a.key)}
            register={registerFor(a.key)}
          />
        </Suspense>
      ))}
    </>
  );
}

/** The camera: frames the layout into its DOM slot, runs the concierge's camera commands, drifts when idle. */
function Rig({ layout, layoutKey, apis, actors }: { layout: Layout | null; layoutKey: string; apis: React.RefObject<Map<string, PieceApi>>; actors: Actor[] }) {
  const controls = useRef<CameraControls>(null);
  const { gl, scene, camera, size } = useThree();
  const homeDistance = useRef(6);
  const idleSince = useRef(0);
  const lastSlot = useRef<{ w: number; h: number } | null>(null);
  const focused = useRef(false);
  const spinning = useShowroom((s) => s.spinning);

  const inset = useRef(0);
  const slotRect = useCallback(() => {
    if (!layout) return null;
    const el = useShowroom.getState().slots[layout.slot];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4 ? r : null;
  }, [layout]);
  /** where the piece is framed: the slot minus the dock's band at the bottom (and half of it in a diptych) */
  const frameRect = useCallback(
    (r: DOMRect, half = 0) => {
      const w = layout?.split ? r.width / 2 : r.width;
      const left = layout?.split ? r.left + half * w : r.left;
      return new DOMRect(left, r.top, w, Math.max(80, r.height - inset.current));
    },
    [layout],
  );

  const frameHome = useCallback(
    (animate: boolean) => {
      const c = controls.current;
      const raw = slotRect();
      if (!c || !raw || !layout) return;
      inset.current = Math.max(0, Math.min(DOCK, raw.bottom - (window.innerHeight - DOCK)));
      const r = frameRect(raw);
      const d = distanceFor(layout.radius, r, size.height, layout.fill);
      homeDistance.current = d;
      c.minDistance = d * 0.12;
      c.maxDistance = d * 2.2;
      focused.current = false;
      useShowroom.getState().setFocus(null);
      void c.setLookAt(0, d * 0.06, d, 0, 0, 0, animate);
    },
    [layout, size.height, slotRect, frameRect],
  );

  // a new layout: re-frame (animated unless it is the first)
  const first = useRef(true);
  useEffect(() => {
    if (!layout) return;
    const id = requestAnimationFrame(() => {
      frameHome(!first.current);
      first.current = false;
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const wake = () => {
      idleSince.current = performance.now();
      useShowroom.getState().setQuiet(true);
    };
    c.addEventListener("controlstart", wake);
    return () => c.removeEventListener("controlstart", wake);
  }, []);

  useFrame((state, dt) => {
    const c = controls.current;
    const raw = slotRect();
    const r = raw ? frameRect(raw) : null;
    // keep the framing when the slot is resized (not when it scrolls: the piece scrolls with the page)
    if (r && layout && c) {
      const last = lastSlot.current;
      if (!last || Math.abs(last.w - r.width) > 2 || Math.abs(last.h - r.height) > 2) {
        if (last) {
          const d = distanceFor(layout.radius, r, size.height, layout.fill);
          const k = d / homeDistance.current;
          homeDistance.current = d;
          c.minDistance = d * 0.12;
          c.maxDistance = d * 2.2;
          void c.dollyTo(c.distance * k, false);
        }
        lastSlot.current = { w: r.width, h: r.height };
      }
    }

    // the concierge's camera commands for the piece on stage
    const st = useShowroom.getState();
    if (layout && st.stage.mode === "product" && st.stage.slug && c) {
      const actor = actors.find((a) => a.slug === st.stage.slug && !a.leaving);
      const api = actor ? apis.current.get(actor.key) : undefined;
      if (api && api.ready() && st.views.some((v) => v.slug === st.stage.slug)) {
        for (const v of st.takeViews(st.stage.slug)) {
          idleSince.current = performance.now();
          if (v.op === "focus") {
            if (v.target === "home") {
              frameHome(true);
              continue;
            }
            const f = api.focus(v.target);
            if (!f || !r) continue;
            const d = distanceFor(f.radius, r, size.height, 0.86);
            const p = f.target.clone().addScaledVector(f.dir, d);
            c.minDistance = Math.min(c.minDistance, d * 0.5);
            void c.setLookAt(p.x, p.y, p.z, f.target.x, f.target.y, f.target.z, true);
            focused.current = true;
            st.setFocus(v.target);
          } else if (v.op === "rotate") {
            const a = THREE.MathUtils.degToRad(v.degrees);
            if (v.direction === "left") void c.rotate(a, 0, true);
            else if (v.direction === "right") void c.rotate(-a, 0, true);
            else if (v.direction === "up") void c.rotate(0, -Math.min(a, 1.2), true);
            else void c.rotate(0, Math.min(a, 1.2), true);
          } else if (v.op === "zoom") {
            void c.dollyTo(Math.max(c.minDistance, c.distance * (v.direction === "in" ? 0.62 : 1.5)), true);
          } else if (v.op === "reset") {
            frameHome(true);
          } else if (v.op === "spin") {
            st.setSpinning(true);
          } else if (v.op === "stop") {
            st.setSpinning(false);
          }
        }
      }
    }

    // motion: a turntable on request, a slow drift when nobody is touching it
    if (c && layout && (st.stage.mode === "product" || st.stage.mode === "compare")) {
      if (spinning) void c.rotate(dt * 0.45, 0, false);
      else if (!focused.current && performance.now() - idleSince.current > 5000) void c.rotate(dt * 0.07, 0, false);
    }

    // render only the slot: the page around it stays clean
    gl.setScissorTest(false);
    gl.setClearColor(0x000000, 0);
    gl.clear();
    const cam = camera as THREE.PerspectiveCamera;
    if (!r) {
      cam.clearViewOffset();
      return;
    }
    const W = size.width;
    const H = size.height;
    const pass = (frame: DOMRect, clip: DOMRect) => {
      cam.setViewOffset(W, H, W / 2 - (frame.left + frame.width / 2), H / 2 - (frame.top + frame.height / 2), W, H);
      gl.setScissor(Math.max(0, clip.left), Math.max(0, H - clip.bottom), clip.width, clip.height);
      gl.setScissorTest(true);
      gl.render(scene, cam);
    };
    if (layout?.split && raw) {
      // the diptych: each piece alone in its half, both turned by the same camera
      const live = actors.filter((a) => !a.leaving);
      const objs = actors.map((a) => ({ a, o: apis.current.get(a.key)?.object })).filter((x) => x.o) as { a: Actor; o: THREE.Object3D }[];
      const was = objs.map(({ o }) => o.visible);
      for (let half = 0; half < 2; half++) {
        objs.forEach(({ a, o }, i) => (o.visible = was[i] && (a.leaving ? half === 0 : a.slug === live[half]?.slug)));
        const clip = new DOMRect(raw.left + (half * raw.width) / 2, raw.top, raw.width / 2, raw.height);
        pass(frameRect(raw, half), clip);
      }
      objs.forEach(({ o }, i) => (o.visible = was[i]));
    } else if (raw) {
      pass(r, raw);
    }
    gl.setScissorTest(false);
    void state;
  }, 1);

  return (
    <CameraControls
      ref={controls}
      makeDefault
      smoothTime={0.55}
      draggingSmoothTime={0.08}
      mouseButtons={{ left: ACTION.ROTATE, middle: ACTION.NONE, right: ACTION.NONE, wheel: ACTION.NONE }}
      touches={{ one: ACTION.TOUCH_ROTATE, two: ACTION.TOUCH_DOLLY, three: ACTION.NONE }}
      minPolarAngle={0.12}
      maxPolarAngle={Math.PI - 0.12}
    />
  );
}

export default function Stage() {
  const mode = useShowroom((s) => s.stage.mode);
  const interactive = mode === "product" || mode === "compare";
  return (
    <Canvas
      style={{ position: "fixed", inset: 0, width: "100%", height: "100dvh", zIndex: 0, pointerEvents: interactive ? "auto" : "none" }}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true, toneMapping: THREE.NeutralToneMapping, toneMappingExposure: 1.0, powerPreference: "high-performance" }}
      camera={{ fov: FOV, near: 0.02, far: 400, position: [0, 0.3, 6] }}
      onCreated={(state) => {
        state.gl.setClearColor(0x000000, 0);
        const w = window as unknown as { __aurelleStage?: boolean; __r3f?: unknown; __showroom?: unknown };
        w.__aurelleStage = true;
        w.__showroom = useShowroom; // for the shoot/probe scripts
        w.__r3f = state;
      }}
    >
      <Suspense fallback={null}>
        <Scene />
      </Suspense>
    </Canvas>
  );
}
