"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import * as THREE from "three";
import { ArrowUp, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";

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
   COMPACT VIEWPORT HELPER (Mobile Portrait + Short Landscape Phones)
   ========================================================================= */
function subscribeToCompactViewport(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("resize", callback);
  window.addEventListener("orientationchange", callback);
  return () => {
    window.removeEventListener("resize", callback);
    window.removeEventListener("orientationchange", callback);
  };
}

function getCompactViewportSnapshot() {
  if (typeof window === "undefined") return false;
  return window.innerWidth < 900 || window.innerHeight < 520;
}

function getCompactViewportServerSnapshot() {
  return false;
}

/* =========================================================================
   EIGHT SYSTEM FEATURE STEPS (Short & Simple, Zero Em Dashes)
   Side alternates:
     -1 = 3D Card is on Left  -> Explanation text is at Bottom Right
      1 = 3D Card is on Right -> Explanation text is at Bottom Left
   ========================================================================= */
interface RailFeatureStep {
  id: string;
  stepNumber: string; // e.g. "01 / ROLL-CALL"
  title: string;      // Punchy 3-5 words
  subtitle: string;   // Clean 1-line description
  side: -1 | 1;       // 3D card position side
  u: number;          // Parameter along curve
  sideOffset?: number; // Sideways offset distance from rail
}

const STEPS: RailFeatureStep[] = [
  {
    id: "step-0",
    stepNumber: "01 / ROLL-CALL",
    title: "Attendance in a single keystroke.",
    subtitle: "P, L, E, and A shortcuts record presence instantly.",
    side: -1, // Card on Left -> Text on Bottom Right
    u: 0.095,  // Visible completely as a whole card close to the front POV at start
    sideOffset: 0.82,
  },
  {
    id: "step-1",
    stepNumber: "02 / GRADEBOOK",
    title: "Categorized without zero penalties.",
    subtitle: "Weighted percentages preserve unrecorded scores.",
    side: 1, // Card on Right -> Text on Bottom Left
    u: 0.21,
    sideOffset: 1.05,
  },
  {
    id: "step-2",
    stepNumber: "03 / STANDING",
    title: "Live marks at your fingertips.",
    subtitle: "Real-time attendance rates and Dean's honor eligibility.",
    side: -1, // Card on Left -> Text on Bottom Right
    u: 0.32,
    sideOffset: 1.05,
  },
  {
    id: "step-3",
    stepNumber: "04 / CLEARANCE",
    title: "Digital medical excuse filing.",
    subtitle: "Instructor approvals deduct penalized absences.",
    side: 1, // Card on Right -> Text on Bottom Left
    u: 0.44,
    sideOffset: 1.05,
  },
  {
    id: "step-4",
    stepNumber: "05 / TIMETABLE",
    title: "Schedules with zero room conflicts.",
    subtitle: "Coordinated weekly periods across all courses.",
    side: -1, // Card on Left -> Text on Bottom Right
    u: 0.55,
    sideOffset: 1.05,
  },
  {
    id: "step-5",
    stepNumber: "06 / FDA POLICY",
    title: "Automated drop-limit enforcement.",
    subtitle: "Institutional tardy ratios applied across campus.",
    side: 1, // Card on Right -> Text on Bottom Left
    u: 0.67,
    sideOffset: 1.05,
  },
  {
    id: "step-6",
    stepNumber: "07 / PRIVACY LOCK",
    title: "Accounts provisioned. Grades isolated.",
    subtitle: "Database kernel locks admins from editing scores.",
    side: -1, // Card on Left -> Text on Bottom Right
    u: 0.78,
    sideOffset: 1.05,
  },
  {
    id: "step-7",
    stepNumber: "08 / ARCHIVES",
    title: "Official XML spreadsheet exports.",
    subtitle: "Multi-sheet records formatted for university registrar submission.",
    side: 1, // Card on Right -> Text on Bottom Left
    u: 0.89,
    sideOffset: 1.05,
  },
];

/* =========================================================================
   CANVAS DRAWING UTILITIES
   Supersampled 720x504 with 22px rounded radius and antialiasing
   ========================================================================= */
const mkCanvas = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

const rr = (
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
};

const drawCardUI = (
  g: CanvasRenderingContext2D,
  kind: number,
  w: number,
  h: number
) => {
  const GARNET = "#7C1D26";
  const GARNET_DARK = "#5E141B";
  const BG = "#DCE4F0";
  const BG2 = "#F4F5F8";
  const INK = "#1D1D1F";
  const MU = "#71717A";
  const F = "Righteous, -apple-system, sans-serif";
  const F_BODY = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  g.scale(w / 320, h / 224);

  const bar = (
    bx: number,
    by: number,
    bw: number,
    bh: number,
    c: string
  ) => {
    rr(g, bx, by, bw, bh, bh / 2);
    g.fillStyle = c;
    g.fill();
  };

  const txt = (
    s: string,
    tx: number,
    ty: number,
    font: string,
    c: string,
    al: CanvasTextAlign = "left"
  ) => {
    g.font = font;
    g.fillStyle = c;
    g.textAlign = al;
    g.textBaseline = "alphabetic";
    g.fillText(s, tx, ty);
  };

  // Base Rounded Card Background with Crisp Antialiased Stroke
  rr(g, 4, 4, 312, 216, 22);
  g.fillStyle = "#FFFFFF";
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = "#E4E4E7";
  g.stroke();

  g.save();
  rr(g, 4, 4, 312, 216, 22);
  g.clip();

  const k = kind % 8;

  if (k === 0) {
    // 0: Rapid Roll-Call Spotlight (Faculty)
    rr(g, 18, 18, 36, 36, 10);
    g.fillStyle = GARNET;
    g.fill();
    txt("P", 36, 42, "bold 20px " + F, "#FFFFFF", "center");

    txt("Rapid Roll-Call Spotlight", 62, 33, "bold 15px " + F, INK);
    txt("CS-301 : Section 3A : Active Session", 62, 48, "500 10.5px " + F_BODY, MU);

    // Active Student Box
    rr(g, 18, 64, 284, 72, 12);
    g.fillStyle = BG2;
    g.fill();

    // Student Avatar
    g.beginPath();
    g.arc(46, 100, 18, 0, Math.PI * 2);
    g.fillStyle = GARNET_DARK;
    g.fill();
    txt("JC", 46, 106, "bold 12px " + F_BODY, "#FFFFFF", "center");

    txt("DELA CRUZ, Juan Carlos M.", 74, 93, "bold 13px " + F_BODY, INK);
    txt("ID: 2023-01492 : BS Computer Science", 74, 108, "500 10px " + F_BODY, MU);

    // Status Pill
    rr(g, 214, 85, 78, 26, 8);
    g.fillStyle = "#ECFDF5";
    g.fill();
    g.strokeStyle = "#A7F3D0";
    g.lineWidth = 1;
    g.stroke();
    txt("[P] PRESENT", 253, 102, "bold 10px " + F_BODY, "#047857", "center");

    // Hotkey Buttons Row
    const keys = [
      { key: "P", count: "34", bg: "#ECFDF5", text: "#047857" },
      { key: "L", count: "2", bg: "#FFFBEB", text: "#B45309" },
      { key: "E", count: "1", bg: "#EFF6FF", text: "#1D4ED8" },
      { key: "A", count: "1", bg: "#FFF1F2", text: "#BE123C" },
    ];
    const kw = (284 - 18) / 4;
    keys.forEach((item, i) => {
      const kx = 18 + i * (kw + 6);
      rr(g, kx, 146, kw, 32, 8);
      g.fillStyle = item.bg;
      g.fill();
      txt(item.key + ": " + item.count, kx + kw / 2, 167, "bold 11px " + F_BODY, item.text, "center");
    });

    bar(18, 190, 284, 1, BG);
    txt("38 Students Logged : 94.7% Attendance Rate", 18, 206, "bold 10px " + F_BODY, MU);
  } else if (k === 1) {
    // 1: Categorized Master Gradebook (Faculty)
    rr(g, 18, 18, 36, 36, 10);
    g.fillStyle = "#6B21A8";
    g.fill();
    txt("G", 36, 42, "bold 20px " + F, "#FFFFFF", "center");

    txt("Categorized Gradebook", 62, 33, "bold 15px " + F, INK);
    txt("Strict Blank vs 0 Score Logic Active", 62, 48, "500 10.5px " + F_BODY, "#6B21A8");

    const cats = [
      { name: "Quizzes (25%)", raw: "92 / 100", pct: "23.00%" },
      { name: "Performance Tasks (45%)", raw: "96 / 100", pct: "43.20%" },
      { name: "Major Exam (30%)", raw: "90 / 100", pct: "27.00%" },
    ];
    cats.forEach((c, i) => {
      const cy = 64 + i * 36;
      rr(g, 18, cy, 284, 30, 8);
      g.fillStyle = i % 2 === 0 ? "#FAFAFA" : "#FFFFFF";
      g.fill();
      txt(c.name, 28, cy + 19, "600 11px " + F_BODY, INK);
      txt(c.raw, 180, cy + 19, "500 11px " + F_BODY, MU);
      txt(c.pct, 286, cy + 19, "bold 11px " + F_BODY, "#047857", "right");
    });

    rr(g, 18, 178, 284, 32, 8);
    g.fillStyle = "#ECFDF5";
    g.fill();
    g.strokeStyle = "#A7F3D0";
    g.lineWidth = 1;
    g.stroke();
    txt("Computed Mark: 1.25 (93.20%)", 28, 198, "bold 12px " + F_BODY, "#047857");
    txt("Honors Standing", 286, 198, "bold 10px " + F_BODY, "#059669", "right");
  } else if (k === 2) {
    // 2: Real-Time Academic Standing (Student)
    txt("STUDENT PORTAL", 18, 28, "bold 10px " + F_BODY, "#1D4ED8");
    txt("Live Academic Standing", 18, 48, "bold 16px " + F, INK);

    rr(g, 18, 62, 136, 88, 12);
    g.fillStyle = "#EFF6FF";
    g.fill();
    txt("ATTENDANCE RATE", 28, 82, "bold 9px " + F_BODY, "#1E40AF");
    txt("94.8%", 28, 122, "bold 32px " + F, INK);
    txt("Clear of FDA Limit", 28, 140, "600 9.5px " + F_BODY, "#047857");

    rr(g, 166, 62, 136, 88, 12);
    g.fillStyle = "#FDF2F3";
    g.fill();
    txt("TRANSMUTED MARK", 176, 82, "bold 9px " + F_BODY, GARNET);
    txt("1.25", 176, 122, "bold 32px " + F, GARNET);
    txt("Dean's List Eligible", 176, 140, "600 9.5px " + F_BODY, "#1D4ED8");

    rr(g, 18, 162, 284, 44, 10);
    g.fillStyle = "#F0FDF4";
    g.fill();
    g.strokeStyle = "#BBF7D0";
    g.lineWidth = 1;
    g.stroke();
    txt("Good Academic Standing : First Semester AY 2026-2027", 28, 188, "bold 10.5px " + F_BODY, "#166534");
  } else if (k === 3) {
    // 3: Absence Excuse Clearance (Student)
    rr(g, 18, 18, 36, 36, 10);
    g.fillStyle = "#B45309";
    g.fill();
    txt("C", 36, 42, "bold 20px " + F, "#FFFFFF", "center");

    txt("Absence Excuse Clearance", 62, 33, "bold 15px " + F, INK);
    txt("Slip Ref: #EXC-2026-0881", 62, 48, "500 10.5px " + F_BODY, "#B45309");

    rr(g, 18, 64, 284, 90, 12);
    g.fillStyle = BG2;
    g.fill();

    txt("University Clinic Medical Certificate", 30, 86, "bold 12.5px " + F_BODY, INK);
    txt("Filed: Nov 04, 2026 : Session: Oct 30 (CS-301)", 30, 102, "500 10px " + F_BODY, MU);

    rr(g, 30, 114, 130, 26, 6);
    g.fillStyle = "#EFF6FF";
    g.fill();
    g.strokeStyle = "#BFDBFE";
    g.lineWidth = 1;
    g.stroke();
    txt("Verified by Instructor", 95, 131, "bold 10px " + F_BODY, "#1D4ED8", "center");

    txt("1.0 Absence Deducted", 172, 131, "bold 10px " + F_BODY, "#047857");

    rr(g, 18, 166, 284, 42, 8);
    g.fillStyle = "#FEF3C7";
    g.fill();
    txt("FDA Rule: Excused sessions do not count against drop limits.", 28, 191, "bold 9.5px " + F_BODY, "#92400E");
  } else if (k === 4) {
    // 4: Smart Class Timetable (Faculty & Student)
    txt("TIMETABLE ENGINE", 18, 28, "bold 10px " + F_BODY, "#0284C7");
    txt("Smart Class Schedule", 18, 48, "bold 16px " + F, INK);

    const days = ["M", "T", "W", "T", "F"];
    const dw = (284 - 20) / 5;
    days.forEach((d, i) => {
      const dx = 18 + i * (dw + 5);
      rr(g, dx, 62, dw, 96, 8);
      g.fillStyle = BG2;
      g.fill();
      txt(d, dx + dw / 2, 80, "bold 11px " + F_BODY, MU, "center");

      if (i === 0 || i === 2 || i === 4) {
        rr(g, dx + 4, 88, dw - 8, 62, 6);
        g.fillStyle = "#E0F2FE";
        g.fill();
        txt("CS-301", dx + dw / 2, 106, "bold 10px " + F_BODY, "#0369A1", "center");
        txt("Lab 3B", dx + dw / 2, 122, "500 9px " + F_BODY, "#0284C7", "center");
        txt("09:00", dx + dw / 2, 138, "bold 8.5px " + F_BODY, "#059669", "center");
      }
    });

    rr(g, 18, 170, 284, 38, 8);
    g.fillStyle = "#ECFDF5";
    g.fill();
    txt("Room Conflict Shield: 0 Overlaps Detected Across Roster", 28, 193, "bold 10px " + F_BODY, "#047857");
  } else if (k === 5) {
    // 5: FDA Institutional Policy Engine (Admin)
    rr(g, 18, 18, 36, 36, 10);
    g.fillStyle = "#BE123C";
    g.fill();
    txt("!", 36, 42, "bold 20px " + F, "#FFFFFF", "center");

    txt("FDA Rule Configuration", 62, 33, "bold 15px " + F, INK);
    txt("Automated Institutional Policy Automation", 62, 48, "500 10.5px " + F_BODY, "#BE123C");

    rr(g, 18, 62, 136, 92, 12);
    g.fillStyle = BG2;
    g.fill();
    txt("TARDY RATIO", 28, 84, "bold 9px " + F_BODY, MU);
    txt("3 : 1", 28, 120, "bold 28px " + F, INK);
    txt("3 Tardies = 1 Absence", 28, 140, "500 9.5px " + F_BODY, MU);

    rr(g, 166, 62, 136, 92, 12);
    g.fillStyle = "#FFF1F2";
    g.fill();
    txt("DROPOUT LIMIT", 176, 84, "bold 9px " + F_BODY, "#BE123C");
    txt("4 Absences", 176, 120, "bold 20px " + F, "#BE123C");
    txt("Automated Dean Notice", 176, 140, "500 9.5px " + F_BODY, "#9F1239");

    rr(g, 18, 166, 284, 42, 8);
    g.fillStyle = "#FFF1F2";
    g.fill();
    txt("Term-Wide Compliance Active Across All 11 Departments", 28, 191, "bold 9.5px " + F_BODY, "#9F1239");
  } else if (k === 6) {
    // 6: Account Provisioning & Isolation Lock (Admin)
    rr(g, 18, 18, 36, 36, 10);
    g.fillStyle = "#4338CA";
    g.fill();
    txt("S", 36, 42, "bold 20px " + F, "#FFFFFF", "center");

    txt("Provisioning & Isolation Lock", 62, 33, "bold 15px " + F, INK);
    txt("Security Kernel : Academic Data Protected", 62, 48, "500 10.5px " + F_BODY, "#4338CA");

    rr(g, 18, 62, 284, 92, 12);
    g.fillStyle = BG2;
    g.fill();

    txt("Faculty Account Provisioning", 30, 86, "bold 12.5px " + F_BODY, INK);
    txt("18 Faculty Accounts Provisioned Across 11 Departments", 30, 102, "500 10px " + F_BODY, MU);

    rr(g, 30, 114, 160, 26, 6);
    g.fillStyle = "#ECFDF5";
    g.fill();
    txt("Academic Isolation: LOCKED", 110, 131, "bold 9.5px " + F_BODY, "#047857", "center");

    txt("Admin Edit Rights: Disabled", 202, 131, "bold 9.5px " + F_BODY, "#BE123C");

    rr(g, 18, 166, 284, 42, 8);
    g.fillStyle = "#F1F5F9";
    g.fill();
    txt("Security Guarantee: Admins cannot mutate grades or attendance.", 28, 191, "bold 9.5px " + F_BODY, "#334155");
  } else {
    // 7: Multi-Sheet Excel XML Export (Faculty & Admin)
    rr(g, 18, 18, 36, 36, 10);
    g.fillStyle = "#059669";
    g.fill();
    txt("X", 36, 42, "bold 20px " + F, "#FFFFFF", "center");

    txt("Official XML Class Record", 62, 33, "bold 15px " + F, INK);
    txt("Microsoft Excel 2003 XML SpreadsheetML", 62, 48, "500 10.5px " + F_BODY, "#059669");

    const sheets = [
      { name: "Sheet 1: Attendance Log", desc: "Daily P/L/E/A matrix & rates" },
      { name: "Sheet 2: Assessment Scores", desc: "Quizzes, PT, and Exam values" },
      { name: "Sheet 3: Final Transmutation", desc: "Official academic marks" },
    ];
    sheets.forEach((s, i) => {
      const sy = 62 + i * 32;
      rr(g, 18, sy, 284, 26, 6);
      g.fillStyle = BG2;
      g.fill();
      txt(s.name, 28, sy + 17, "bold 10px " + F_BODY, "#047857");
      txt(s.desc, 180, sy + 17, "500 9.5px " + F_BODY, MU);
    });

    rr(g, 18, 168, 284, 40, 8);
    g.fillStyle = "#ECFDF5";
    g.fill();
    txt("Registrar Submission Ready : 100% Offline Compatible", 28, 192, "bold 10px " + F_BODY, "#065F46");
  }

  g.restore();
};

/* =========================================================================
   MAIN COMPONENT: LandingCameraRail
   ========================================================================= */
export function LandingCameraRail() {
  const isReducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );
  const isCompactViewport = useSyncExternalStore(
    subscribeToCompactViewport,
    getCompactViewportSnapshot,
    getCompactViewportServerSnapshot
  );
  const shouldUseCarousel = isReducedMotion || isCompactViewport;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const textRefs = useRef<(HTMLDivElement | null)[]>([]);
  const railFillRef = useRef<HTMLDivElement | null>(null);
  const railDotsRef = useRef<(HTMLElement | null)[]>([]);
  const [scrollProgress, setScrollProgress] = useState<number>(0);
  const [reducedStopIndex, setReducedStopIndex] = useState<number>(0);

  // Render crisp 2D card preview for the mobile / reduced-motion carousel
  useEffect(() => {
    if (!shouldUseCarousel || !previewCanvasRef.current) return;
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawCardUI(ctx, reducedStopIndex, canvas.width, canvas.height);
  }, [shouldUseCarousel, reducedStopIndex]);

  // Sync scroll position from page scroll
  useEffect(() => {
    let ticking = false;

    const handleScroll = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const totalScrollable = rect.height - window.innerHeight;
      if (totalScrollable <= 0) return;

      const progress = Math.max(0, Math.min(1, -rect.top / totalScrollable));
      setScrollProgress(progress);
      ticking = false;
    };

    const onScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(handleScroll);
        ticking = true;
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    handleScroll();

    return () => {
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  // Three.js Camera-on-a-Rail Scene
  useEffect(() => {
    if (shouldUseCarousel || !mountRef.current || !containerRef.current) return;

    const host = mountRef.current;

    // Clear any previous canvas instances in host
    while (host.firstChild) {
      host.removeChild(host.firstChild);
    }

    const scene = new THREE.Scene();

    // Transparent background allowing 3D point terrain to show through
    scene.background = null;
    const fogColor = new THREE.Color(0xfafafa);
    scene.fog = new THREE.Fog(fogColor, 5, 24);

    // Renderer created dynamically
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch (err) {
      console.warn("WebGL context creation failed:", err);
      return;
    }

    const initialW = host.clientWidth || window.innerWidth || 1;
    const initialH = host.clientHeight || window.innerHeight || 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(initialW, initialH, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.borderRadius = "0 0 48px 48px";
    host.appendChild(renderer.domElement);

    // Camera at FOV 38 for optimal framing of UI cards
    const camera = new THREE.PerspectiveCamera(
      38,
      initialW / initialH,
      0.1,
      140
    );

    // CatmullRomCurve3 with 10 points that snakes ~36 units along -z (centripetal)
    const curve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-2.6, 0, 6),
        new THREE.Vector3(-1.2, 0.5, 2),
        new THREE.Vector3(0.8, 0.1, -2),
        new THREE.Vector3(2.2, -0.4, -6),
        new THREE.Vector3(1, -0.1, -10),
        new THREE.Vector3(-1.4, 0.4, -14),
        new THREE.Vector3(-2.2, 0, -18),
        new THREE.Vector3(0, -0.3, -22),
        new THREE.Vector3(2.4, 0.2, -26),
        new THREE.Vector3(2.2, 0, -30),
      ],
      false,
      "centripetal"
    );

    // Route Points in RED/MAROON system color (#7C1D26)
    const route = curve.getSpacedPoints(180);
    const ra = new Float32Array(route.length * 3);
    route.forEach((q, i) => {
      ra[i * 3] = q.x;
      ra[i * 3 + 1] = q.y - 0.25;
      ra[i * 3 + 2] = q.z;
    });

    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.BufferAttribute(ra, 3));

    // Circular dot texture
    const dotC = mkCanvas(64, 64);
    const dotCtx = dotC.getContext("2d");
    if (dotCtx) {
      dotCtx.fillStyle = "#ffffff";
      dotCtx.beginPath();
      dotCtx.arc(32, 32, 28, 0, Math.PI * 2);
      dotCtx.fill();
    }
    const dotTexture = new THREE.CanvasTexture(dotC);

    const routeMaterial = new THREE.PointsMaterial({
      color: 0x7c1d26, // RED/MAROON of the system
      size: 0.075,
      map: dotTexture,
      alphaTest: 0.35,
      transparent: true,
    });
    const routePointsMesh = new THREE.Points(rg, routeMaterial);
    scene.add(routePointsMesh);

    // Radial shadow texture
    const shadowC = mkCanvas(128, 128);
    const sCtx = shadowC.getContext("2d");
    if (sCtx) {
      const gr = sCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, "rgba(124, 29, 38, 0.35)"); // soft maroon shadow
      gr.addColorStop(0.5, "rgba(0, 0, 0, 0.12)");
      gr.addColorStop(1, "rgba(0, 0, 0, 0)");
      sCtx.fillStyle = gr;
      sCtx.fillRect(0, 0, 128, 128);
    }
    const shadowTex = new THREE.CanvasTexture(shadowC);

    // Card and Shadow Geometries
    const cGeo = new THREE.PlaneGeometry(1.5, 1.05);
    const sGeo = new THREE.PlaneGeometry(2.7, 2.1);

    const P = new THREE.Vector3();
    const T = new THREE.Vector3();
    const Nn = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    const texturesToDispose: THREE.Texture[] = [dotTexture, shadowTex];

    // Build the 8 card meshes with anisotropic filtering for crisp curved edges
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy
      ? Math.min(renderer.capabilities.getMaxAnisotropy(), 8)
      : 4;

    const cards = STEPS.map((step, i) => {
      const cardC = mkCanvas(720, 504);
      const ctx = cardC.getContext("2d");
      if (ctx) {
        drawCardUI(ctx, i, 720, 504);
      }
      const cTex = new THREE.CanvasTexture(cardC);
      cTex.colorSpace = THREE.SRGBColorSpace;
      cTex.generateMipmaps = true;
      cTex.minFilter = THREE.LinearMipmapLinearFilter;
      cTex.magFilter = THREE.LinearFilter;
      cTex.anisotropy = maxAnisotropy;
      texturesToDispose.push(cTex);

      curve.getPointAt(step.u, P);
      curve.getTangentAt(step.u, T);
      Nn.crossVectors(T, up).normalize();

      const m = new THREE.Mesh(
        cGeo,
        new THREE.MeshBasicMaterial({
          map: cTex,
          transparent: true,
          toneMapped: false,
        })
      );

      // Offset sideways alternating left and right with customized distance
      const offsetDist = step.sideOffset ?? 1.05;
      m.position.set(
        P.x + Nn.x * step.side * offsetDist,
        P.y + 0.1,
        P.z + Nn.z * step.side * offsetDist
      );

      // Look back toward the oncoming camera
      m.lookAt(P.x - T.x * 2.4, P.y + 0.1, P.z - T.z * 2.4);

      // Add radial shadow as child mesh
      const sh = new THREE.Mesh(
        sGeo,
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.65,
        })
      );
      sh.position.set(0.05, -0.12, -0.04);
      m.add(sh);

      scene.add(m);
      return { m, y: m.position.y, i };
    });

    const L = new THREE.Vector3();

    // Smoothstep utility
    const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
    const sm = (a: number, b: number, x: number) => {
      const t = clamp01((x - a) / (b - a));
      return t * t * (3 - 2 * t);
    };

    // Update camera and cards
    const update = (p: number, s: number, idx: number) => {
      const uc = 0.02 + p * 0.84;
      curve.getPointAt(uc, P);
      curve.getPointAt(Math.min(1, uc + 0.05), L);
      camera.position.set(P.x, P.y + 0.1, P.z);
      camera.lookAt(L.x, L.y + 0.05, L.z);

      cards.forEach((c) => {
        const f = 1 - sm(0.1, 0.7, Math.abs(idx - c.i));
        c.m.scale.setScalar(1 + 0.2 * Math.max(0, f));
        c.m.position.y = c.y + Math.sin(s * 1.2 + c.i) * 0.05;
      });
    };

    // Animation Loop
    let last = performance.now();
    let raf = 0;
    let prog = 0;

    const N = STEPS.length;

    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, Math.max(0, (t - last) / 1000));
      last = t;
      const s = t / 1000;

      // Read target progress from page scroll
      let target = 0;
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const max = rect.height - window.innerHeight;
        if (max > 0) {
          target = Math.max(0, Math.min(1, -rect.top / max));
        }
      }

      // Smooth progress with exponential decay
      prog += (target - prog) * (1 - Math.exp(-dt * 5.5));
      const idx = prog * (N - 1);

      // Animate short explanation texts on OPPOSITE side of card at the bottom
      for (let i = 0; i < N; i++) {
        let o = 0;
        if (i === 0) {
          // Card 0: shows directly after scrolling a bit, stays solid while Card 0 is in view,
          // then smoothly fades out only when transitioning towards Card 1
          const enter = clamp01((prog - 0.005) / 0.015);
          const leave = 1 - sm(0.65, 1.05, idx);
          o = enter * leave;
        } else {
          // Cards 1-7: generous visibility window centered on each card
          o = 1 - sm(0.35, 0.85, Math.abs(idx - i));
        }

        const el = textRefs.current[i];
        if (el) {
          el.style.setProperty("--o", o.toFixed(3));
          el.style.setProperty(
            "--y",
            ((idx < i ? 1 : -1) * 26 * (1 - o)).toFixed(1) + "px"
          );
          el.style.visibility = o < 0.01 ? "hidden" : "visible";
        }
      }

      // Update vertical rail indicator
      if (railFillRef.current) {
        railFillRef.current.style.transform = `scaleY(${prog.toFixed(4)})`;
      }
      for (let i = 0; i < railDotsRef.current.length; i++) {
        const dot = railDotsRef.current[i];
        if (dot) {
          const isActive = Math.round(idx) === i;
          if (isActive) {
            dot.classList.add("bg-[#7C1D26]", "scale-150");
            dot.classList.remove("bg-white");
          } else {
            dot.classList.remove("bg-[#7C1D26]", "scale-150");
            dot.classList.add("bg-white");
          }
        }
      }

      update(prog, s, idx);
      renderer.render(scene, camera);
    };

    raf = requestAnimationFrame(loop);

    // Resize
    const handleResize = () => {
      if (!host || !containerRef.current) return;
      const w = host.clientWidth || window.innerWidth || 1;
      const h = host.clientHeight || window.innerHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };

    window.addEventListener("resize", handleResize);

    // Cleanup and disposal
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", handleResize);

      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
          if (o.geometry) o.geometry.dispose();
          if (o.material) {
            if (Array.isArray(o.material)) {
              o.material.forEach((m) => m.dispose());
            } else {
              o.material.dispose();
            }
          }
        }
      });

      texturesToDispose.forEach((tx) => tx.dispose());
      renderer.dispose();
      if (renderer.domElement && renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
    };
  }, [shouldUseCarousel]);

  // Mobile / Landscape Phone / Reduced-Motion Interactive Card Carousel
  if (shouldUseCarousel) {
    const activeStep = STEPS[reducedStopIndex];
    const goPrev = () =>
      setReducedStopIndex((prev) => (prev > 0 ? prev - 1 : STEPS.length - 1));
    const goNext = () =>
      setReducedStopIndex((prev) => (prev < STEPS.length - 1 ? prev + 1 : 0));

    return (
      <section className="w-full max-w-5xl mx-auto px-4 md:px-8 pt-20 pb-12 md:py-20 rounded-b-[36px] md:rounded-b-[48px]">
        <div className="text-center max-w-2xl mx-auto mb-6">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#7C1D26]/10 text-[#7C1D26] text-xs font-bold uppercase tracking-wider mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            Koalify System Tour
          </span>
          <h2 className="text-2xl sm:text-3xl md:text-5xl font-bold font-righteous text-zinc-950 tracking-[0.04em]">
            Explore System Architecture
          </h2>
          <p className="text-xs sm:text-sm md:text-base text-zinc-600 mt-2">
            Swipe or tap through all eight core capabilities designed for students, faculty, and administrators.
          </p>
        </div>

        {/* Step Selector Pills (horizontally scrollable on narrow screens) */}
        <div className="flex overflow-x-auto sm:flex-wrap sm:justify-center gap-2 pb-2 mb-5 no-scrollbar">
          {STEPS.map((step, idx) => (
            <button
              key={step.id}
              type="button"
              onClick={() => setReducedStopIndex(idx)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                reducedStopIndex === idx
                  ? "bg-[#7C1D26] text-white shadow-sm"
                  : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
              }`}
            >
              {step.stepNumber}
            </button>
          ))}
        </div>

        {/* Selected Step Card with Live Visual Preview (adapts to portrait & landscape) */}
        {activeStep && (
          <div
            className="p-5 sm:p-7 rounded-3xl bg-white/95 border border-zinc-200/80 shadow-lg space-y-5"
            onTouchStart={(e) => {
              touchStartXRef.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              const startX = touchStartXRef.current;
              const endX = e.changedTouches[0]?.clientX ?? null;
              touchStartXRef.current = null;
              if (startX !== null && endX !== null) {
                const delta = endX - startX;
                if (delta < -40) goNext();
                else if (delta > 40) goPrev();
              }
            }}
          >
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
              <div className="sm:col-span-6">
                <canvas
                  ref={previewCanvasRef}
                  width={720}
                  height={504}
                  className="w-full h-auto aspect-[720/504] rounded-2xl border border-zinc-200/80 shadow-xs bg-white block"
                />
              </div>

              <div className="sm:col-span-6 space-y-3">
                <div className="flex items-center justify-between border-b border-zinc-100 pb-2.5">
                  <span className="font-mono text-xs font-bold tracking-[0.14em] uppercase text-[#7C1D26]">
                    {activeStep.stepNumber}
                  </span>
                  <span className="text-xs text-zinc-400 font-mono">
                    {reducedStopIndex + 1} / {STEPS.length}
                  </span>
                </div>

                <h3 className="text-xl sm:text-2xl font-bold font-righteous text-zinc-950 tracking-[0.04em] leading-snug">
                  {activeStep.title}
                </h3>

                <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed">
                  {activeStep.subtitle}
                </p>

                <div className="flex items-center justify-between pt-3 border-t border-zinc-100">
                  <button
                    type="button"
                    onClick={goPrev}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-200 text-xs font-bold text-zinc-700 hover:bg-zinc-50 transition cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Previous
                  </button>

                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    {STEPS.map((s, idx) => (
                      <span
                        key={s.id}
                        className={`h-1.5 rounded-full transition-all ${
                          idx === reducedStopIndex
                            ? "w-4 bg-[#7C1D26]"
                            : "w-1.5 bg-zinc-300"
                        }`}
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={goNext}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#7C1D26] text-white text-xs font-bold hover:bg-[#5E141B] transition cursor-pointer"
                  >
                    Next
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  // Camera-on-a-Rail Continuous 3D Viewport
  return (
    <div
      ref={containerRef}
      className="relative w-full h-[520vh] bg-transparent rounded-b-[36px] md:rounded-b-[48px]"
      aria-label="Interactive 3D Camera on a Rail Feature Showcase"
    >
      {/* Sticky 3D WebGL Canvas Host */}
      <div className="sticky top-0 h-screen w-full overflow-hidden rounded-b-[36px] md:rounded-b-[48px]">
        <div
          ref={mountRef}
          className="absolute inset-0 w-full h-full pointer-events-none rounded-b-[36px] md:rounded-b-[48px] overflow-hidden"
        />

        {/* Short & Simple Explanation Texts at the Bottom on OPPOSITE side of each 3D Card (No Card Wrapper) */}
        <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
          {STEPS.map((step, idx) => (
            <div
              key={step.id}
              ref={(el) => {
                textRefs.current[idx] = el;
              }}
              className={`tx absolute bottom-[8%] sm:bottom-[10%] md:bottom-[12%] w-full max-w-[85vw] sm:max-w-md md:max-w-lg transition-transform duration-75 pointer-events-none ${
                step.side === -1
                  ? "right-[6%] md:right-[10%]" // 3D Card is on Left -> Text is on Bottom Right
                  : "left-[6%] md:left-[10%]"  // 3D Card is on Right -> Text is on Bottom Left
              }`}
              style={{
                opacity: "var(--o, 0)",
                transform: "translate3d(0, var(--y, 0px), 0)",
              }}
            >
              {/* Clean Typography Directly on Canvas (Matching Reference Image Style) */}
              <div className="space-y-2">
                <p
                  className="font-mono text-[11px] sm:text-xs font-bold tracking-[0.14em] uppercase text-[#7C1D26]"
                  style={{
                    textShadow:
                      "0 0 14px rgba(255,255,255,0.95), 0 0 4px rgba(255,255,255,0.9)",
                  }}
                >
                  {step.stepNumber}
                </p>

                <h3
                  className="text-2xl sm:text-3xl md:text-4xl font-bold font-righteous text-zinc-950 tracking-[0.04em] leading-[1.08]"
                  style={{
                    textShadow:
                      "0 0 16px rgba(255,255,255,0.95), 0 0 4px rgba(255,255,255,0.9)",
                  }}
                >
                  {step.title}
                </h3>

                <p
                  className="text-xs sm:text-sm md:text-base text-zinc-600 font-medium leading-relaxed max-w-md"
                  style={{
                    textShadow:
                      "0 0 14px rgba(255,255,255,0.95), 0 0 4px rgba(255,255,255,0.9)",
                  }}
                >
                  {step.subtitle}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Side Rail Progress Track with Maroon Accent Dots */}
        <div className="absolute right-4 md:right-6 top-1/2 -translate-y-1/2 z-20 hidden sm:flex flex-col items-center">
          <div className="relative h-48 w-1 bg-zinc-200/90 rounded-full">
            <div
              ref={railFillRef}
              className="absolute inset-0 bg-[#7C1D26] rounded-full origin-top transition-transform duration-75"
              style={{ transform: "scaleY(0)" }}
            />
            {STEPS.map((_, i) => (
              <span
                key={i}
                ref={(el) => {
                  railDotsRef.current[i] = el;
                }}
                className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white border border-[#7C1D26]/40 transition-all duration-300"
                style={{ top: `${(i / (STEPS.length - 1)) * 100}%` }}
              />
            ))}
          </div>
          <span className="mt-3 text-[10px] font-mono font-bold text-[#7C1D26]">
            {Math.round(scrollProgress * 100)}%
          </span>
        </div>

        {/* Scroll-to-Top Floating Arrow Up Button */}
        <div
          className="absolute bottom-6 right-6 z-30 transition-all duration-300"
          style={{
            opacity: scrollProgress > 0.05 ? 1 : 0,
            pointerEvents: scrollProgress > 0.05 ? "auto" : "none",
            transform: `scale(${scrollProgress > 0.05 ? 1 : 0.8})`,
          }}
        >
          <button
            type="button"
            onClick={() => {
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            aria-label="Scroll page back to the top"
            className="group flex items-center justify-center w-12 h-12 rounded-full bg-[#7C1D26] hover:bg-[#5E141B] text-white shadow-lg shadow-[#7C1D26]/30 transition-all duration-200 hover:scale-110 active:scale-95 cursor-pointer"
          >
            <ArrowUp className="w-5 h-5 stroke-[2.5] transition-transform duration-200 group-hover:-translate-y-0.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default LandingCameraRail;