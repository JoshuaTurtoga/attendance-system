"use client";

import React, { useEffect, useRef, useSyncExternalStore } from "react";
import * as THREE from "three";
import { ArrowDown, Sparkles } from "lucide-react";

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
   PARTICLE SHADERS (From BrewedOps Motion Library sample2.md)
   ========================================================================= */
const VS =
  "attribute vec3 aCol;attribute float aSize;attribute float aAlpha;uniform float uSize;uniform float uScale;uniform float uNear;uniform float uFar;uniform float uFade;varying vec3 vC;varying float vA;" +
  "void main(){vec4 mv=modelViewMatrix*vec4(position,1.0);float f=clamp((-mv.z-uNear)/(uFar-uNear),0.0,1.0);vC=aCol;vA=aAlpha*mix(1.0,1.0-uFade,f);" +
  "gl_PointSize=max(uSize*aSize*uScale/max(-mv.z,0.1),1.0);gl_Position=projectionMatrix*mv;}";

const FS =
  "uniform float uCore;uniform float uGain;varying vec3 vC;varying float vA;" +
  "void main(){float d=length(gl_PointCoord-0.5)*2.0;if(d>1.0)discard;float a=1.0-smoothstep(uCore,1.0,d);gl_FragColor=vec4(vC,a*vA*uGain);}";

export function LandingHeroParticles() {
  const isReducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );

  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isReducedMotion || !mountRef.current) return;

    const host = mountRef.current;
    while (host.firstChild) {
      host.removeChild(host.firstChild);
    }

    let dead = false;
    const rnd = Math.random;
    const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
    const ease = (u: number) => u * u * (3 - 2 * u);
    const rgb = (h: number): [number, number, number] => [
      (h >> 16) / 255,
      ((h >> 8) & 255) / 255,
      (h & 255) / 255,
    ];

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch (e) {
      console.warn("WebGL renderer creation failed for hero particles:", e);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const initialW = host.clientWidth || window.innerWidth || 1;
    const initialH = host.clientHeight || 560;
    renderer.setSize(initialW, initialH, false);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, initialW / initialH, 0.1, 200);
    camera.position.set(0, 0, 8.5);

    const junk: { dispose: () => void }[] = [];
    const keep = <T extends { dispose: () => void }>(o: T): T => {
      junk.push(o);
      return o;
    };

    // Round soft points generator
    const mkPts = (n: number, o: { size?: number; near?: number; far?: number; fade?: number; core?: number; gain?: number }) => {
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
            uSize: { value: o.size || 0.042 },
            uScale: { value: 300 },
            uNear: { value: o.near || 4 },
            uFar: { value: o.far || 14 },
            uFade: { value: o.fade || 0 },
            uCore: { value: o.core === undefined ? 0.4 : o.core },
            uGain: { value: o.gain || 1 },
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

    const W = 840;
    const H = 260;
    const N = 8200;
    const P = mkPts(N, { size: 0.038, near: 4, far: 14, fade: 0.25, core: 0.45 });

    const cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const g = cv.getContext("2d");

    const TX = new Float32Array(N);
    const TY = new Float32Array(N);
    const TZ = new Float32Array(N);
    const SX = new Float32Array(N);
    const SY = new Float32Array(N);
    const SZ = new Float32Array(N);
    const D = new Float32Array(N);
    const D2 = new Float32Array(N);
    const PP = new Float32Array(N);
    const OX = new Float32Array(N);
    const OY = new Float32Array(N);
    const VX = new Float32Array(N);
    const VY = new Float32Array(N);
    const UNIT = 0.0092; // canvas px -> world units

    const buildTextTargets = () => {
      if (!g) return;
      g.clearRect(0, 0, W, H);
      g.fillStyle = "#000000";
      g.textAlign = "center";
      g.textBaseline = "middle";

      // 2 lines in Righteous display font
      const fontName = "Righteous, -apple-system, sans-serif";
      g.font = `bold 64px ${fontName}`;
      g.fillText("DIGITALIZE YOUR", W / 2, 78);
      g.font = `bold 68px ${fontName}`;
      g.fillText("ACADEMIC REALM", W / 2, 168);

      const imgData = g.getImageData(0, 0, W, H).data;
      const c: number[] = [];

      for (let y = 0; y < H; y += 2) {
        for (let x = 0; x < W; x += 2) {
          if (imgData[(y * W + x) * 4 + 3] > 110) {
            c.push(x, y);
          }
        }
      }

      const cnt = c.length / 2 || 1;
      for (let i = 0; i < N; i++) {
        const k = ((i * 7919) % cnt) * 2;
        TX[i] = (c[k] + rnd() * 2 - 1 - W / 2) * UNIT;
        TY[i] = -(c[k + 1] + rnd() * 2 - 1 - H / 2) * UNIT + 0.2;
        TZ[i] = (rnd() - 0.5) * 0.12;
        D[i] = 0.45 * rnd() + (0.3 * (TX[i] + 3.2)) / 6.4;
      }
    };

    buildTextTargets();

    if (typeof document !== "undefined" && document.fonts) {
      document.fonts.ready.then(() => {
        if (!dead) buildTextTargets();
      });
    }

    // Maroon and Garnet color tones of the university system
    const tones = [
      rgb(0x7c1d26), // Academic Garnet
      rgb(0x9e2a2b), // Crimson
      rgb(0x540b0e), // Deep Wine
      rgb(0xb43a45), // Bright Garnet
    ];

    for (let i = 0; i < N; i++) {
      SX[i] = (rnd() * 2 - 1) * 6.5;
      SY[i] = (rnd() * 2 - 1) * 4.0;
      SZ[i] = (rnd() - 0.5) * 6.0;
      D2[i] = rnd() * 0.35;
      PP[i] = rnd() < 0.5 ? -1 : 1;
      const c = tones[(rnd() * 4) | 0];
      P.col.setXYZ(i, c[0], c[1], c[2]);
      P.siz.setX(i, 0.85 + rnd() * 0.55);
      P.alp.setX(i, 0.7 + rnd() * 0.3);
    }

    const A = 2.4;     // gather duration
    const HOLD = 8.5;  // hold duration
    const DS = 1.6;    // disperse duration
    const PER = A + HOLD + DS;

    const size = () => {
      if (!host || !renderer) return;
      const w = host.clientWidth || window.innerWidth || 1;
      const h = host.clientHeight || 560;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const sc = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
      P.mat.uniforms.uScale.value = sc;
    };

    size();
    const ro = new ResizeObserver(size);
    ro.observe(host);

    // Interactive pointer raycast hitting Z = 0 plane
    const rc = new THREE.Raycaster();
    const pl = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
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
    let px = 0;
    let py = 0;
    let userUntil = 0;

    const onPointerMove = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      tx = (e.clientX - r.left) / r.width - 0.5;
      ty = (e.clientY - r.top) / r.height - 0.5;
      userUntil = performance.now() + 2500;
    };

    host.addEventListener("pointermove", onPointerMove);

    let raf = 0;
    const t0 = performance.now();
    let last = t0;
    const pa = P.pos.array as Float32Array;

    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const dt = clamp((t - last) / 1000, 0, 0.05);
      last = t;
      const s = Math.max(0, (t - t0) / 1000);

      const auto = t > userUntil;
      if (auto) {
        tx = Math.sin(s * 0.7) * 0.32;
        ty = Math.cos(s * 0.5) * 0.18;
      }

      px += (tx - px) * 0.06;
      py += (ty - py) * 0.06;

      const ph = (s + A) % PER;
      const hHit = hitPlane(tx, ty);
      const wx = hHit ? hHit.x : 0;
      const wy = hHit ? hHit.y : 0;

      for (let i = 0; i < N; i++) {
        let x = TX[i];
        let y = TY[i];
        let z = TZ[i];

        if (ph < A) {
          const e = ease(clamp((ph / A - D[i] * 0.6) / 0.4, 0, 1));
          const arc = Math.sin(Math.PI * e) * 0.7 * PP[i];
          x = SX[i] + (x - SX[i]) * e - (y - SY[i]) * arc * 0.35;
          y = SY[i] + (y - SY[i]) * e + (TX[i] - SX[i]) * arc * 0.12;
          z = SZ[i] + (z - SZ[i]) * e;
        } else if (ph > A + HOLD) {
          const e = ease(clamp(((ph - A - HOLD) / DS - D2[i]) / (1 - D2[i]), 0, 1));
          const arc = Math.sin(Math.PI * e) * 0.7 * PP[i];
          const nx = x + (SX[i] - x) * e - (SY[i] - y) * arc * 0.35;
          y = y + (SY[i] - y) * e + (SX[i] - x) * arc * 0.12;
          z = z + (SZ[i] - z) * e;
          x = nx;
        }

        // Elastic pointer repel
        const dx = x - wx;
        const dy = y - wy;
        const r2 = dx * dx + dy * dy;
        let ax = -OX[i] * 16 - VX[i] * 4.5;
        let ay = -OY[i] * 16 - VY[i] * 4.5;

        if (r2 < 1.44) {
          const f = 1 - r2 / 1.44;
          const r = Math.sqrt(r2) + 0.001;
          ax += (dx / r) * f * f * 22;
          ay += (dy / r) * f * f * 22;
        }

        VX[i] += ax * dt;
        VY[i] += ay * dt;
        OX[i] += VX[i] * dt;
        OY[i] += VY[i] * dt;

        const i3 = i * 3;
        pa[i3] = x + OX[i];
        pa[i3 + 1] = y + OY[i];
        pa[i3 + 2] = z;
      }

      P.pos.needsUpdate = true;
      P.pts.rotation.y = px * 0.35;
      P.pts.rotation.x = py * 0.25;

      renderer.render(scene, camera);
    };

    renderer.compileAsync(scene, camera).then(() => {
      if (!dead) raf = requestAnimationFrame(loop);
    });

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      host.removeEventListener("pointermove", onPointerMove);
      junk.forEach((o) => o.dispose());
      renderer.dispose();
      if (renderer.domElement && renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
    };
  }, [isReducedMotion]);

  if (isReducedMotion) {
    return (
      <section className="relative w-full max-w-5xl mx-auto px-4 md:px-8 pt-16 pb-12 flex flex-col items-center text-center">
        <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#7C1D26]/10 text-[#7C1D26] text-xs font-bold uppercase tracking-wider mb-5">
          <Sparkles className="w-3.5 h-3.5" />
          University Academic Operating System
        </span>
        <h1 className="text-4xl sm:text-5xl md:text-6xl font-black font-righteous text-zinc-950 tracking-[0.04em] leading-[1.08] max-w-3xl">
          DIGITALIZE YOUR ACADEMIC REALM
        </h1>
        <p className="text-sm sm:text-base text-zinc-600 mt-4 max-w-xl leading-relaxed font-medium">
          Unified class records, rapid roll-call, categorized grading, and automated FDA compliance.
        </p>
      </section>
    );
  }

  return (
    <section className="relative w-full min-h-[580px] md:min-h-[640px] flex flex-col items-center justify-between pt-8 pb-10 px-4 overflow-hidden select-none">
      {/* Top Eyebrow Tag */}
      <div className="z-10 flex flex-col items-center text-center pt-2">
        <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#7C1D26]/10 text-[#7C1D26] text-[11px] font-bold uppercase tracking-wider">
          <Sparkles className="w-3.5 h-3.5" />
          University Academic Platform
        </span>
      </div>

      {/* Interactive 3D Particle Text Canvas Host */}
      <div className="relative w-full max-w-5xl h-[340px] sm:h-[380px] md:h-[420px] flex items-center justify-center my-auto cursor-grab active:cursor-grabbing">
        <div ref={mountRef} className="absolute inset-0 w-full h-full" />
      </div>

      {/* Concise Subtitle & Downward Scroll Indicator */}
      <div className="z-10 flex flex-col items-center text-center space-y-4 max-w-xl px-4">
        <p className="text-xs sm:text-sm md:text-base text-zinc-600 font-medium leading-relaxed">
          Unified class records, rapid roll-call, categorized grading, and automated FDA compliance.
        </p>

        <div className="flex items-center gap-2 text-xs font-bold font-mono tracking-wider uppercase text-[#7C1D26] animate-pulse pt-1">
          <span>Scroll to explore the rail</span>
          <ArrowDown className="w-3.5 h-3.5" />
        </div>
      </div>
    </section>
  );
}

export default LandingHeroParticles;