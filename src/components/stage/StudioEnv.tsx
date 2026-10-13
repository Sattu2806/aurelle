"use client";

import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo } from "react";
import * as THREE from "three";

/**
 * The reflection world, built like the Blender studio the photographs were taken in:
 * a warm porcelain floor, a dim ceiling, overhead strips with dark gaps, tall side strips
 * and a rim box. Rendered once into a cube map; the metals and the diamonds both see it.
 */
export function useStudioEnv() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const target = useMemo(
    () => new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }),
    [],
  );

  useLayoutEffect(() => {
    const env = new THREE.Scene();
    // gradient dome: porcelain below, a darker warm grey above
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(50, 48, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {},
        vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
        fragmentShader: `varying vec3 vP;
          void main(){
            float y = vP.y;
            vec3 floorC = vec3(0.72, 0.66, 0.60);
            vec3 horizon = vec3(0.48, 0.45, 0.42);
            vec3 ceil = vec3(0.16, 0.15, 0.14);
            vec3 c = y < 0.0 ? mix(horizon, floorC, smoothstep(0.0, 0.6, -y)) : mix(horizon, ceil, smoothstep(0.0, 0.35, y));
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    env.add(dome);
    const strip = (w: number, h: number, pos: [number, number, number], intensity: number) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(intensity, intensity * 0.985, intensity * 0.955), side: THREE.DoubleSide, toneMapped: false }),
      );
      m.position.set(...pos);
      m.lookAt(0, 0, 0);
      env.add(m);
    };
    // overhead strips with dark gaps: the facets light up in a mosaic
    for (let i = 0; i < 4; i++) strip(1.6, 9, [-4.5 + i * 3, 14, 2], 5.5);
    // tall side strips
    strip(2.2, 12, [-14, 3, 6], 4.2);
    strip(2.2, 12, [-14, 3, -2], 3.2);
    strip(2.2, 12, [14, 4, 4], 3.8);
    strip(2.2, 12, [14, 4, -4], 2.8);
    // rim from behind, and a soft key in front-above
    strip(9, 2, [2, 9, -14], 3.0);
    strip(10, 5, [0, 6, 14], 1.4);
    // black flags low left and right of the camera (contrast in the stones)
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(8, 10), new THREE.MeshBasicMaterial({ color: 0x020202, side: THREE.DoubleSide }));
    flag.position.set(-9, -1, 11);
    flag.lookAt(0, 0, 0);
    env.add(flag);
    const flag2 = flag.clone();
    flag2.position.set(9, -1, 11);
    flag2.lookAt(0, 0, 0);
    env.add(flag2);

    const cam = new THREE.CubeCamera(0.1, 100, target);
    cam.update(gl, env);
    scene.environment = target.texture;
    scene.environmentIntensity = 1;
    return () => {
      scene.environment = null;
      env.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
    };
  }, [gl, scene, target]);

  return target.texture;
}
