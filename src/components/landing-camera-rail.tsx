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
   EIGHT SYSTEM FEATURE STEPS (Accurate System Features, Zero Em Dashes)
   Side alternates:
     -1 = Card is on Left in 3D -> Explanation text on Right
      1 = Card is on Right in 3D -> Explanation text on Left
   ========================================================================= */
interface RailFeatureStep {
  id: string;
  stepNumber: string;
  role: string;
  title: string;
  summary: string;
  highlights: string[];
  side: -1 | 1; // 3D card position side
  u: number;
}

const STEPS: RailFeatureStep[] = [
  {
    id: "step-0",
    stepNumber: "01 / 08",
    role: "FACULTY ENGINE",
    title: "RAPID ATTENDANCE",
    summary:
      "Single-key roll-call capture with P, L, E, and A shortcuts, live session metrics, and zero-latency audit logs.",
    highlights: [
      "P, L, E, A instant hotkey navigation",
      "Live status: 34 Present, 2 Late, 1 Excused, 1 Absent",
      "Active Student Spotlight with photo and ID",
    ],
    side: -1, // Card on Left -> Text on Right
    u: 0.08,
  },
  {
    id: "step-1",
    stepNumber: "02 / 08",
    role: "ACADEMIC GRADES",
    title: "CATEGORIZED GRADEBOOK",
    summary:
      "Weighted category distribution with strict blank-cell preservation, preventing unrecorded items from penalizing student averages.",
    highlights: [
      "Quizzes 25%, PT 45%, Exams 30%",
      "Blank cells strictly preserved without zero penalties",
      "Automatic transmutation to 1.25 final mark",
    ],
    side: 1, // Card on Right -> Text on Left
    u: 0.19,
  },
  {
    id: "step-2",
    stepNumber: "03 / 08",
    role: "STUDENT PORTAL",
    title: "REAL-TIME STANDING",
    summary:
      "Instant visibility into attendance rates, transmuted numerical marks, and institutional honor eligibility without waiting for grade releases.",
    highlights: [
      "94.8% Live Attendance Rate",
      "1.25 Current Transmuted Mark",
      "Dean's Honor List qualification badge",
    ],
    side: -1, // Card on Left -> Text on Right
    u: 0.31,
  },
  {
    id: "step-3",
    stepNumber: "04 / 08",
    role: "STUDENT CLEARANCE",
    title: "EXCUSE CLEARANCE",
    summary:
      "Submit medical documents and institutional excuse requests directly, automatically updating attendance records upon instructor approval.",
    highlights: [
      "Clinic medical certificate verification",
      "1.0 Absence deducted from FDA record",
      "Full digital audit trail protecting student rights",
    ],
    side: 1, // Card on Right -> Text on Left
    u: 0.43,
  },
  {
    id: "step-4",
    stepNumber: "05 / 08",
    role: "TIMETABLE ENGINE",
    title: "SMART CLASS SCHEDULE",
    summary:
      "Coordinated weekly schedule grid with automatic detection of room and instructor timetable collisions across all enrolled classes.",
    highlights: [
      "MWF 09:00 - 10:30 Lab 3B session",
      "0 Room collisions detected",
      "Real-time calendar synchronization",
    ],
    side: -1, // Card on Left -> Text on Right
    u: 0.55,
  },
  {
    id: "step-5",
    stepNumber: "06 / 08",
    role: "ADMIN CONTROL",
    title: "INSTITUTIONAL FDA RULES",
    summary:
      "Automated failure-due-to-absence threshold alerts and tardy-to-absence ratio enforcement applied uniformly across all departments.",
    highlights: [
      "3 Tardies equal 1 Absence conversion",
      "4 Absences institutional dropout limit",
      "Automated alert to Department Chair",
    ],
    side: 1, // Card on Right -> Text on Left
    u: 0.67,
  },
  {
    id: "step-6",
    stepNumber: "07 / 08",
    role: "SECURITY KERNEL",
    title: "ISOLATION LOCK",
    summary:
      "Enforces strict database separation: administrators provision accounts and manage departments, but can never alter student grades.",
    highlights: [
      "18 Faculty across 11 departments",
      "Academic Isolation Lock: ACTIVE",
      "Admin grade editing permanently forbidden by kernel",
    ],
    side: -1, // Card on Left -> Text on Right
    u: 0.79,
  },
  {
    id: "step-7",
    stepNumber: "08 / 08",
    role: "REGISTRAR STANDARD",
    title: "XML CLASS RECORD EXPORT",
    summary:
      "One-click export of structured academic records into multi-sheet spreadsheet files formatted for official university registrar submission.",
    highlights: [
      "Microsoft Excel 2003 XML format",
      "3 Sheets: Attendance, Grades, Transmutation",
      "100% Offline archival ready",
    ],
    side: 1, // Card on Right -> Text on Left
    u: 0.91,
  },
];

/* =========================================================================
   CANVAS DRAWING UTILITIES (High DPI 640x448, scaled from 320x224)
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
  const GARNET_HOVER = "#5E141B";
  const BG = "#DCE4F0";
  const BG2 = "#F4F5F8";
  const INK = "#1D1D1F";
  const MU = "#71717A";
  const F = "Righteous, -apple-system, sans-serif";
  const F_BODY = "-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif";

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

  // Base Rounded Card Background
  rr(g, 4, 4, 312, 216, 20);
  g.fillStyle = "#FFFFFF";
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = "#E4E4E7";
  g.stroke();

  g.save();
  rr(g, 4, 4, 312, 216, 20);
  g.clip();

  const k = kind % 8;

  if (k === 0) {
    // 0: Rapid Roll-Call Terminal (Faculty)
    rr(g, 16, 16, 36, 36, 10);
    g.fillStyle = GARNET;
    g.fill();
    txt("P", 34, 40, "bold 20px " + F, "#FFFFFF", "center");

    txt("Rapid Roll-Call Spotlight", 60, 31, "bold 15px " + F, INK);
    txt("CS-301 : Section 3A : Active Roll-Call", 60, 46, "500 10.5px " + F_BODY, MU);

    // Active Student Box
    rr(g, 16, 62, 288, 74, 12);
    g.fillStyle = BG2;
    g.fill();

    // Student Avatar
    g.beginPath();
    g.arc(44, 99, 18, 0, Math.PI * 2);
    g.fillStyle = GARNET_HOVER;
    g.fill();
    txt("JC", 44, 105, "bold 12px " + F_BODY, "#FFFFFF", "center");

    txt("DELA CRUZ, Juan Carlos M.", 72, 92, "bold 13px " + F_BODY, INK);
    txt("ID: 2023-01492 : BS Computer Science", 72, 107, "500 10px " + F_BODY, MU);

    // Status Pill
    rr(g, 216, 83, 76, 26, 8);
    g.fillStyle = "#ECFDF5";
    g.fill();
    g.strokeStyle = "#A7F3D0";
    g.lineWidth = 1;
    g.stroke();
    txt("[P] PRESENT", 254, 100, "bold 10px " + F_BODY, "#047857", "center");

    // Hotkey Buttons Row
    const keys = [
      { key: "P", count: "34", bg: "#ECFDF5", text: "#047857" },
      { key: "L", count: "2", bg: "#FFFBEB", text: "#B45309" },
      { key: "E", count: "1", bg: "#EFF6FF", text: "#1D4ED8" },
      { key: "A", count: "1", bg: "#FFF1F2", text: "#BE123C" },
    ];
    const kw = (288 - 18) / 4;
    keys.forEach((item, i) => {
      const kx = 16 + i * (kw + 6);
      rr(g, kx, 146, kw, 34, 8);
      g.fillStyle = item.bg;
      g.fill();
      txt(item.key + ": " + item.count, kx + kw / 2, 168, "bold 11px " + F_BODY, item.text, "center");
    });

    // Summary footer
    bar(16, 192, 288, 1, BG);
    txt("38 of 38 Recorded : 94.7% Attendance Rate", 16, 207, "bold 10px " + F_BODY, MU);
  } else if (k === 1) {
    // 1: Categorized Master Gradebook (Faculty)
    rr(g, 16, 16, 36, 36, 10);
    g.fillStyle = "#6B21A8";
    g.fill();
    txt("G", 34, 40, "bold 20px " + F, "#FFFFFF", "center");

    txt("Categorized Gradebook", 60, 31, "bold 15px " + F, INK);
    txt("Strict Blank vs 0 Score Logic Active", 60, 46, "500 10.5px " + F_BODY, "#6B21A8");

    // Category Table
    const cats = [
      { name: "Quizzes (25%)", raw: "92 / 100", pct: "23.00%" },
      { name: "Performance Tasks (45%)", raw: "96 / 100", pct: "43.20%" },
      { name: "Major Exam (30%)", raw: "90 / 100", pct: "27.00%" },
    ];
    cats.forEach((c, i) => {
      const cy = 64 + i * 36;
      rr(g, 16, cy, 288, 30, 8);
      g.fillStyle = i % 2 === 0 ? "#FAFAFA" : "#FFFFFF";
      g.fill();
      txt(c.name, 26, cy + 19, "600 11px " + F_BODY, INK);
      txt(c.raw, 180, cy + 19, "500 11px " + F_BODY, MU);
      txt(c.pct, 290, cy + 19, "bold 11px " + F_BODY, "#047857", "right");
    });

    // Final mark banner
    rr(g, 16, 178, 288, 32, 8);
    g.fillStyle = "#ECFDF5";
    g.fill();
    g.strokeStyle = "#A7F3D0";
    g.lineWidth = 1;
    g.stroke();
    txt("Computed Mark: 1.25 (93.20%)", 26, 198, "bold 12px " + F_BODY, "#047857");
    txt("Honors Standing", 290, 198, "bold 10px " + F_BODY, "#059669", "right");
  } else if (k === 2) {
    // 2: Real-Time Academic Standing (Student)
    txt("STUDENT PORTAL", 16, 28, "bold 10px " + F_BODY, "#1D4ED8");
    txt("Live Academic Standing", 16, 48, "bold 16px " + F, INK);

    // Two big metric cards
    rr(g, 16, 62, 138, 88, 12);
    g.fillStyle = "#EFF6FF";
    g.fill();
    txt("ATTENDANCE RATE", 26, 82, "bold 9px " + F_BODY, "#1E40AF");
    txt("94.8%", 26, 122, "bold 32px " + F, INK);
    txt("Clear of FDA Limit", 26, 140, "600 9.5px " + F_BODY, "#047857");

    rr(g, 166, 62, 138, 88, 12);
    g.fillStyle = "#FDF2F3";
    g.fill();
    txt("TRANSMUTED MARK", 176, 82, "bold 9px " + F_BODY, GARNET);
    txt("1.25", 176, 122, "bold 32px " + F, GARNET);
    txt("Dean's List Eligible", 176, 140, "600 9.5px " + F_BODY, "#1D4ED8");

    // Status pill
    rr(g, 16, 162, 288, 44, 10);
    g.fillStyle = "#F0FDF4";
    g.fill();
    g.strokeStyle = "#BBF7D0";
    g.lineWidth = 1;
    g.stroke();
    txt("Good Academic Standing : First Semester AY 2026-2027", 26, 188, "bold 10.5px " + F_BODY, "#166534");
  } else if (k === 3) {
    // 3: Absence Excuse Clearance (Student)
    rr(g, 16, 16, 36, 36, 10);
    g.fillStyle = "#B45309";
    g.fill();
    txt("C", 34, 40, "bold 20px " + F, "#FFFFFF", "center");

    txt("Absence Excuse Clearance", 60, 31, "bold 15px " + F, INK);
    txt("Slip Ref: #EXC-2026-0881", 60, 46, "500 10.5px " + F_BODY, "#B45309");

    // Medical slip card
    rr(g, 16, 64, 288, 90, 12);
    g.fillStyle = BG2;
    g.fill();

    txt("University Clinic Medical Certificate", 28, 86, "bold 12.5px " + F_BODY, INK);
    txt("Filed: Nov 04, 2026 : Session: Oct 30 (CS-301)", 28, 102, "500 10px " + F_BODY, MU);

    rr(g, 28, 114, 130, 26, 6);
    g.fillStyle = "#EFF6FF";
    g.fill();
    g.strokeStyle = "#BFDBFE";
    g.lineWidth = 1;
    g.stroke();
    txt("Verified by Instructor", 93, 131, "bold 10px " + F_BODY, "#1D4ED8", "center");

    txt("1.0 Absence Deducted", 170, 131, "bold 10px " + F_BODY, "#047857");

    // Policy notice
    rr(g, 16, 166, 288, 42, 8);
    g.fillStyle = "#FEF3C7";
    g.fill();
    txt("FDA Rule: Excused sessions do not count against drop limits.", 26, 191, "bold 9.5px " + F_BODY, "#92400E");
  } else if (k === 4) {
    // 4: Smart Class Timetable (Faculty & Student)
    txt("TIMETABLE ENGINE", 16, 28, "bold 10px " + F_BODY, "#0284C7");
    txt("Smart Class Schedule", 16, 48, "bold 16px " + F, INK);

    // 5-day grid
    const days = ["M", "T", "W", "T", "F"];
    const dw = (288 - 20) / 5;
    days.forEach((d, i) => {
      const dx = 16 + i * (dw + 5);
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

    rr(g, 16, 170, 288, 38, 8);
    g.fillStyle = "#ECFDF5";
    g.fill();
    txt("Room Conflict Shield: 0 Overlaps Detected Across Roster", 26, 193, "bold 10px " + F_BODY, "#047857");
  } else if (k === 5) {
    // 5: FDA Institutional Policy Engine (Admin)
    rr(g, 16, 16, 36, 36, 10);
    g.fillStyle = "#BE123C";
    g.fill();
    txt("!", 34, 40, "bold 20px " + F, "#FFFFFF", "center");

    txt("FDA Rule Configuration", 60, 31, "bold 15px " + F, INK);
    txt("Automated Institutional Policy Automation", 60, 46, "500 10.5px " + F_BODY, "#BE123C");

    // Policy Parameters
    rr(g, 16, 62, 138, 92, 12);
    g.fillStyle = BG2;
    g.fill();
    txt("TARDY RATIO", 26, 84, "bold 9px " + F_BODY, MU);
    txt("3 : 1", 26, 120, "bold 28px " + F, INK);
    txt("3 Tardies = 1 Absence", 26, 140, "500 9.5px " + F_BODY, MU);

    rr(g, 166, 62, 138, 92, 12);
    g.fillStyle = "#FFF1F2";
    g.fill();
    txt("DROPOUT LIMIT", 176, 84, "bold 9px " + F_BODY, "#BE123C");
    txt("4 Absences", 176, 120, "bold 20px " + F, "#BE123C");
    txt("Automated Dean Notice", 176, 140, "500 9.5px " + F_BODY, "#9F1239");

    rr(g, 16, 166, 288, 42, 8);
    g.fillStyle = "#FFF1F2";
    g.fill();
    txt("Term-Wide Compliance Active Across All 11 Departments", 26, 191, "bold 9.5px " + F_BODY, "#9F1239");
  } else if (k === 6) {
    // 6: Account Provisioning & Isolation Lock (Admin)
    rr(g, 16, 16, 36, 36, 10);
    g.fillStyle = "#4338CA";
    g.fill();
    txt("S", 34, 40, "bold 20px " + F, "#FFFFFF", "center");

    txt("Provisioning & Isolation Lock", 60, 31, "bold 15px " + F, INK);
    txt("Security Kernel : Academic Data Protected", 60, 46, "500 10.5px " + F_BODY, "#4338CA");

    rr(g, 16, 62, 288, 92, 12);
    g.fillStyle = BG2;
    g.fill();

    txt("Faculty Account Provisioning", 28, 86, "bold 12.5px " + F_BODY, INK);
    txt("18 Faculty Accounts Provisioned Across 11 Departments", 28, 102, "500 10px " + F_BODY, MU);

    rr(g, 28, 114, 160, 26, 6);
    g.fillStyle = "#ECFDF5";
    g.fill();
    txt("Academic Isolation: LOCKED", 108, 131, "bold 9.5px " + F_BODY, "#047857", "center");

    txt("Admin Edit Rights: Disabled", 200, 131, "bold 9.5px " + F_BODY, "#BE123C");

    rr(g, 16, 166, 288, 42, 8);
    g.fillStyle = "#F1F5F9";
    g.fill();
    txt("Security Guarantee: Admins cannot mutate grades or attendance.", 26, 191, "bold 9.5px " + F_BODY, "#334155");
  } else {
    // 7: Multi-Sheet Excel XML Export (Faculty & Admin)
    rr(g, 16, 16, 36, 36, 10);
    g.fillStyle = "#059669";
    g.fill();
    txt("X", 34, 40, "bold 20px " + F, "#FFFFFF", "center");

    txt("Official XML Class Record", 60, 31, "bold 15px " + F, INK);
    txt("Microsoft Excel 2003 XML SpreadsheetML", 60, 46, "500 10.5px " + F_BODY, "#059669");

    const sheets = [
      { name: "Sheet 1: Attendance Log", desc: "Daily P/L/E/A matrix & rates" },
      { name: "Sheet 2: Assessment Scores", desc: "Quizzes, PT, and Exam values" },
      { name: "Sheet 3: Final Transmutation", desc: "Official academic marks" },
    ];
    sheets.forEach((s, i) => {
      const sy = 62 + i * 32;
      rr(g, 16, sy, 288, 26, 6);
      g.fillStyle = BG2;
      g.fill();
      txt(s.name, 26, sy + 17, "bold 10px " + F_BODY, "#047857");
      txt(s.desc, 180, sy + 17, "500 9.5px " + F_BODY, MU);
    });

    rr(g, 16, 168, 288, 40, 8);
    g.fillStyle = "#ECFDF5";
    g.fill();
    txt("Registrar Submission Ready : 100% Offline Compatible", 26, 192, "bold 10px " + F_BODY, "#065F46");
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

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const textRefs = useRef<(HTMLDivElement | null)[]>([]);
  const railFillRef = useRef<HTMLDivElement | null>(null);
  const railDotsRef = useRef<(HTMLElement | null)[]>([]);
  const [scrollProgress, setScrollProgress] = useState<number>(0);
  const [reducedStopIndex, setReducedStopIndex] = useState<number>(0);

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

  // Three.js Camera-on-a-Rail Scene (Following sample.md architecture)
  useEffect(() => {
    if (isReducedMotion || !mountRef.current || !containerRef.current) return;

    const host = mountRef.current;

    // Remove any previous canvas instances in host
    while (host.firstChild) {
      host.removeChild(host.firstChild);
    }

    const scene = new THREE.Scene();

    // Background color and Fog in page color (#FAFAFA)
    const fogColor = new THREE.Color(0xfafafa);
    scene.background = fogColor;
    scene.fog = new THREE.Fog(fogColor, 5, 22);

    // Renderer created without static canvas; appends its own fresh canvas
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
    host.appendChild(renderer.domElement);

    // Camera
    const camera = new THREE.PerspectiveCamera(
      36,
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
      gr.addColorStop(0, "rgba(124, 29, 38, 0.38)"); // system red/maroon shadow
      gr.addColorStop(0.5, "rgba(0, 0, 0, 0.14)");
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

    // Build the 8 card meshes
    const cards = STEPS.map((step, i) => {
      const cardC = mkCanvas(640, 448);
      const ctx = cardC.getContext("2d");
      if (ctx) {
        drawCardUI(ctx, i, 640, 448);
      }
      const cTex = new THREE.CanvasTexture(cardC);
      cTex.colorSpace = THREE.SRGBColorSpace;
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

      // Offset 1.15 units sideways along cross(tangent, up) alternating left and right
      m.position.set(
        P.x + Nn.x * step.side * 1.15,
        P.y + 0.1,
        P.z + Nn.z * step.side * 1.15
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

      // Animate text explanation steps on OPPOSITE side of card
      for (let i = 0; i < N; i++) {
        const o = 1 - sm(0.1, 0.5, Math.abs(idx - i));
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
  }, [isReducedMotion]);

  // Reduced motion accessible fallback view
  if (isReducedMotion) {
    const activeStep = STEPS[reducedStopIndex];
    return (
      <section className="w-full max-w-5xl mx-auto px-4 md:px-8 py-12 md:py-20">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#7C1D26]/10 text-[#7C1D26] text-xs font-bold uppercase tracking-wider mb-4">
            <Sparkles className="w-3.5 h-3.5" />
            AcademiaTrack System Tour
          </span>
          <h2 className="text-3xl md:text-5xl font-bold font-righteous text-zinc-950 tracking-tight">
            Explore System Architecture
          </h2>
          <p className="text-sm md:text-base text-zinc-600 mt-3">
            Navigate through all eight core capabilities designed for students, faculty, and administrators.
          </p>
        </div>

        {/* Step Selector Pills */}
        <div className="flex flex-wrap justify-center gap-2 mb-8">
          {STEPS.map((step, idx) => (
            <button
              key={step.id}
              onClick={() => setReducedStopIndex(idx)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                reducedStopIndex === idx
                  ? "bg-[#7C1D26] text-white shadow-sm"
                  : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
              }`}
            >
              {step.stepNumber}: {step.title}
            </button>
          ))}
        </div>

        {/* Selected Step Card */}
        {activeStep && (
          <div className="p-8 md:p-12 rounded-3xl bg-white border border-zinc-200/80 shadow-lg space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-100 pb-5">
              <span className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#7C1D26] text-white shadow-xs">
                {activeStep.role}
              </span>
              <span className="text-xs font-mono font-bold text-zinc-500">
                {activeStep.stepNumber}
              </span>
            </div>

            <div>
              <h3 className="text-2xl md:text-3xl font-bold font-righteous text-zinc-950">
                {activeStep.title}
              </h3>
              <p className="text-sm md:text-base text-zinc-600 mt-2 leading-relaxed">
                {activeStep.summary}
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-zinc-50 border border-zinc-100 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                Core System Deliverables
              </h4>
              <ul className="space-y-2">
                {activeStep.highlights.map((h, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-xs md:text-sm text-zinc-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#7C1D26] shrink-0 mt-2" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex items-center justify-between pt-4">
              <button
                onClick={() =>
                  setReducedStopIndex((prev) =>
                    prev > 0 ? prev - 1 : STEPS.length - 1
                  )
                }
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-zinc-200 text-xs font-bold text-zinc-700 hover:bg-zinc-50 transition cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                Previous Stop
              </button>

              <span className="text-xs text-zinc-400 font-mono">
                Stop {reducedStopIndex + 1} of {STEPS.length}
              </span>

              <button
                onClick={() =>
                  setReducedStopIndex((prev) =>
                    prev < STEPS.length - 1 ? prev + 1 : 0
                  )
                }
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#7C1D26] text-white text-xs font-bold hover:bg-[#5E141B] transition cursor-pointer"
              >
                Next Stop
                <ChevronRight className="w-4 h-4" />
              </button>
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
      className="relative w-full h-[520vh] bg-[#FAFAFA]"
      aria-label="Interactive 3D Camera on a Rail Feature Showcase"
    >
      {/* Sticky 3D WebGL Canvas Host */}
      <div className="sticky top-0 h-screen w-full overflow-hidden">
        <div
          ref={mountRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        {/* Hero Overlay at Start of Rail */}
        <div
          className="pointer-events-none absolute top-20 left-0 right-0 z-20 flex flex-col items-center text-center px-4 transition-opacity duration-300"
          style={{
            opacity: Math.max(0, 1 - scrollProgress * 7.5),
            transform: `translateY(-${scrollProgress * 40}px)`,
          }}
        >
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#7C1D26]/10 text-[#7C1D26] text-[11px] font-bold uppercase tracking-wider mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            Camera-on-a-Rail Architecture Tour
          </span>
          <h1 className="text-3xl sm:text-5xl md:text-6xl font-black font-righteous text-zinc-950 tracking-tight leading-[1.08]">
            Digitize Your Academic Realm
          </h1>
          <p className="text-xs sm:text-sm md:text-base text-zinc-600 mt-3 max-w-xl leading-relaxed">
            Scroll down to follow the rail past real-time roll-call, categorized grading, student clearance, and institutional policy enforcement.
          </p>
        </div>

        {/* Animated Feature Explanations on OPPOSITE side of each 3D Card */}
        <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
          {STEPS.map((step, idx) => (
            <div
              key={step.id}
              ref={(el) => {
                textRefs.current[idx] = el;
              }}
              className={`tx absolute top-1/2 -translate-y-1/2 w-full max-w-[88vw] sm:max-w-md md:max-w-lg transition-transform duration-75 pointer-events-auto ${
                step.side === -1
                  ? "right-[5%] md:right-[9%]" // 3D Card is on Left -> Text is on Right
                  : "left-[5%] md:left-[9%]"  // 3D Card is on Right -> Text is on Left
              }`}
              style={{
                opacity: "var(--o, 0)",
                transform: "translate3d(0, calc(-50% + var(--y, 0px)), 0)",
              }}
            >
              <div className="panel p-6 sm:p-7 rounded-3xl bg-white/94 backdrop-blur-md border border-zinc-200/90 shadow-xl space-y-3">
                <div className="flex items-center justify-between border-b border-zinc-100 pb-2.5">
                  <span className="px-2.5 py-1 rounded-md bg-[#7C1D26] text-white text-[10px] font-bold tracking-wider uppercase font-mono">
                    {step.role}
                  </span>
                  <span className="text-[11px] font-mono text-[#7C1D26] font-bold">
                    {step.stepNumber}
                  </span>
                </div>

                <h3 className="text-xl sm:text-2xl md:text-3xl font-bold font-righteous text-zinc-950 tracking-tight leading-tight">
                  {step.title}
                </h3>

                <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed">
                  {step.summary}
                </p>

                <div className="pt-2 border-t border-zinc-100/80 space-y-1.5">
                  {step.highlights.map((h, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-2 text-xs text-zinc-700 font-medium"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-[#7C1D26] shrink-0" />
                      <span>{h}</span>
                    </div>
                  ))}
                </div>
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
            opacity: scrollProgress > 0.08 ? 1 : 0,
            pointerEvents: scrollProgress > 0.08 ? "auto" : "none",
            transform: `scale(${scrollProgress > 0.08 ? 1 : 0.8})`,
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