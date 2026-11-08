"use client";

import React, { useEffect, useRef, useSyncExternalStore } from "react";
import * as THREE from "three";
import { SimplexNoise } from "three/examples/jsm/math/SimplexNoise.js";

/* =========================================================================
   REDUCED MOTION HELPER
   ========================================================================= */
function subscribeToReducedMotion(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getReducedMotionSnapshot() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getReducedMotionServerSnapshot() {
  return false;
}

/* =========================================================================
   POINT TERRAIN SHADERS (From BrewedOps Motion Library SAMPLE3.md)
   ========================================================================= */
const VS =
  "attribute vec3 aCol;attribute float aSize;attribute float aAlpha;uniform float uSize;uniform float uScale;uniform float uNear;uniform float uFar;uniform float uFade;varying vec3 vC;varying float vA;" +
  "void main(){vec4 mv=modelViewMatrix*vec4(position,1.0);float f=clamp((-mv.z-uNear)/(uFar-uNear),0.0,1.0);vC=aCol;vA=aAlpha*mix(1.0,1.0-uFade,f);" +
  "gl_PointSize=max(uSize*aSize*uScale/max(-mv.z,0.1),1.0);gl_Position=projectionMatrix*mv;}";

const FS =
  "uniform float uCore;uniform float uGain;varying vec3 vC;varying float vA;" +
  "void main(){float d=length(gl_PointCoord-0.5)*2.0;if(d>1.0)discard;float a=1.0-smoothstep(uCore,1.0,d);gl_FragColor=vec4(vC,a*vA*uGain);}";

export function LandingTerrainBackground() {
  const isReducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );

  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!mountRef.current) return;

    const host = mountRef.current;
    while (host.firstChild) {
      host.removeChild(host.firstChild);
    }

    let dead = false;
    const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
    const rgb = (h: number): [number, number, number] => [
      (h >> 16) / 255,
      ((h >> 8) & 255) / 255,
      (h & 255) / 255,
    ];
    const mix3 = (
      a: [number, number, number],
      b: [number, number, number],
      t: number
    ): [number, number, number] => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ];

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch (e) {
      console.warn("WebGL renderer creation failed for terrain background:", e);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const initialW = host.clientWidth || window.innerWidth || 1;
    const initialH = host.clientHeight || window.innerHeight || 1;
    renderer.setSize(initialW, initialH, false);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, initialW / initialH, 0.1, 200);
    camera.position.set(0, 2.6, 6.4);
    camera.lookAt(0, 0.1, -2.6);

    const junk: { dispose: () => void }[] = [];
    const keep = <T extends { dispose: () => void }>(o: T): T => {
      junk.push(o);
      return o;
    };

    const mkPts = (
      n: number,
      o: {
        size?: number;
        near?: number;
        far?: number;
        fade?: number;
        core?: number;
        gain?: number;
      } = {}
    ) => {
      const geo = keep(new THREE.BufferGeometry());
      const mk = (len: number, k: number, fill: number) => {
        const a = new THREE.BufferAttribute(new Float32Array(len * k).fill(fill), k);
        a.setUsage(THREE.DynamicDrawUsage);
        return a;
      };
      const pos = mk(n, 3, 0);
      const col = mk(n, 3, 1);
      const siz = mk(n, 1, 1);
      const alp = mk(n, 1, 1);
      geo.setAttribute("position", pos);
      geo.setAttribute("aCol", col);
      geo.setAttribute("aSize", siz);
      geo.setAttribute("aAlpha", alp);

      const mat = keep(
        new THREE.ShaderMaterial({
          uniforms: {
            uSize: { value: o.size || 0.056 },
            uScale: { value: 300 },
            uNear: { value: o.near || 4 },
            uFar: { value: o.far || 18 },
            uFade: { value: o.fade || 0.75 },
            uCore: { value: o.core === undefined ? 0.35 : o.core },
            uGain: { value: o.gain || 0.75 }, // Balanced gain for clear, pleasant visibility
          },
          vertexShader: VS,
          fragmentShader: FS,
          transparent: true,
          depthWrite: false,
          depthTest: false,
          blending: THREE.NormalBlending,
        })
      );

      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      scene.add(pts);
      return { pts, geo, pos, col, siz, alp, mat, n };
    };

    const ns = new SimplexNoise();
    const GX = 104;
    const GZ = 70;
    const N = GX * GZ;
    const P = mkPts(N, { size: 0.058, near: 4.5, far: 19, fade: 0.75, core: 0.35, gain: 0.75 });

    const size = () => {
      if (!host || !renderer) return;
      const w = host.clientWidth || window.innerWidth || 1;
      const h = host.clientHeight || window.innerHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const sc = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
      P.mat.uniforms.uScale.value = sc;
    };

    size();
    const ro = new ResizeObserver(size);
    ro.observe(host);

    const GXs = new Float32Array(N);
    const GZs = new Float32Array(N);
    for (let j = 0; j < GZ; j++) {
      for (let i = 0; i < GX; i++) {
        GXs[j * GX + i] = (i / (GX - 1) - 0.5) * 16.5;
        GZs[j * GX + i] = (j / (GZ - 1)) * 12.8 - 9.6;
      }
    }

    // Institutional red palette (Clearly visible, elegant, non-distracting)
    const pale = rgb(0xf0abb4); // Soft rose
    const mid = rgb(0xc13b49);  // Vibrant garnet
    const deep = rgb(0x7c1d26); // Deep academic maroon

    let bx = 0;
    let bz = -1.5;
    const pa = P.pos.array as Float32Array;
    const ca = P.col.array as Float32Array;
    const sa = P.siz.array as Float32Array;
    const aa = P.alp.array as Float32Array;

    const rc = new THREE.Raycaster();
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hit = new THREE.Vector3();
    const ndc = new THREE.Vector2();

    const hitPlane = (nx: number, ny: number) => {
      camera.updateMatrixWorld();
      ndc.set(nx * 2, -ny * 2);
      rc.setFromCamera(ndc, camera);
      return rc.ray.intersectPlane(pl, hit);
    };

    let tx = 0;
    let ty = 0;
    let userUntil = 0;

    const onPointerMove = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      tx = (e.clientX - r.left) / r.width - 0.5;
      ty = (e.clientY - r.top) / r.height - 0.5;
      userUntil = performance.now() + 2500;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });

    let raf = 0;
    const t0 = performance.now();

    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const s = Math.max(0, (t - t0) / 1000);

      const auto = t > userUntil;
      if (auto) {
        tx = Math.sin(s * 0.6) * 0.35;
        ty = Math.cos(s * 0.45) * 0.2;
      }

      let gx = bx;
      let gz = bz;
      const hHit = hitPlane(tx, ty);
      if (hHit) {
        gx = hHit.x;
        gz = hHit.z;
      }

      if (auto) {
        gx = Math.sin(s * 0.6) * 3.4;
        gz = -1.6 + Math.cos(s * 0.45) * 1.7;
      }

      bx += (gx - bx) * 0.12;
      bz += (gz - bz) * 0.12;

      for (let i = 0; i < N; i++) {
        const x = GXs[i];
        const z = GZs[i];
        const h =
          0.3 * Math.sin(x * 0.75 + s) * Math.cos(z * 0.62 - s * 0.7) +
          0.2 * ns.noise3d(x * 0.32, z * 0.32, s * 0.22) +
          0.07 * Math.sin((x + z) * 1.5 - s * 1.4);

        const dx = x - bx;
        const dz = z - bz;
        const d2 = dx * dx + dz * dz;
        const bump =
          Math.exp(-d2 / 0.9) * 0.95 +
          Math.sin(Math.sqrt(d2) * 5 - s * 4.5) * Math.exp(-d2 / 3) * 0.07;
        const y = h + bump;
        const tt = clamp((y + 0.35) / 1.4, 0, 1);
        const c =
          tt < 0.5
            ? mix3(pale, mid, tt * 2)
            : mix3(mid, deep, (tt - 0.5) * 2);

        const i3 = i * 3;
        pa[i3] = x;
        pa[i3 + 1] = y;
        pa[i3 + 2] = z;
        ca[i3] = c[0];
        ca[i3 + 1] = c[1];
        ca[i3 + 2] = c[2];
        sa[i] = 0.8 + tt * 1.0;
        aa[i] = 0.22 + tt * 0.36; // Clearly visible without overpowering foreground elements
      }

      P.pos.needsUpdate = true;
      P.col.needsUpdate = true;
      P.siz.needsUpdate = true;
      P.alp.needsUpdate = true;

      renderer.render(scene, camera);
    };

    if (isReducedMotion) {
      // Draw single calm frame for reduced motion
      renderer.render(scene, camera);
    } else {
      renderer.compileAsync(scene, camera).then(() => {
        if (!dead) raf = requestAnimationFrame(loop);
      });
    }

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      junk.forEach((o) => o.dispose());
      renderer.dispose();
      if (renderer.domElement && renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
    };
  }, [isReducedMotion]);

  return (
    <div
      ref={mountRef}
      className="absolute inset-0 w-full h-full pointer-events-none"
      aria-hidden="true"
    />
  );
}

export default LandingTerrainBackground;
