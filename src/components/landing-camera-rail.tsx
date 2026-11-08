"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import * as THREE from "three";
import { ArrowRight, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import Link from "next/link";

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
   SYNCHRONIZED CAPTION DATA (No em dashes, Righteous font headings)
   ========================================================================= */
interface CaptionItem {
  id: string;
  step: string;
  role: string;
  title: string;
  body: string;
  range: [number, number]; // [startProgress, endProgress]
}

const CAPTIONS: CaptionItem[] = [
  {
    id: "cap-1",
    step: "01 / 05",
    role: "FACULTY ROLL-CALL",
    title: "RAPID ATTENDANCE",
    body: "Single-key capture with P, L, E, A statuses, live count tracking, and automatic session logging.",
    range: [0.0, 0.22],
  },
  {
    id: "cap-2",
    step: "02 / 05",
    role: "ACADEMIC GRADING",
    title: "CATEGORIZED GRADEBOOK",
    body: "Quizzes, performance tasks, and major exams with strict blank score handling and weighted calculations.",
    range: [0.2, 0.42],
  },
  {
    id: "cap-3",
    step: "03 / 05",
    role: "STUDENT PORTAL",
    title: "LIVE STANDING & CLEARANCE",
    body: "Real-time attendance rates, transmuted academic marks, and digital medical excuse clearance.",
    range: [0.4, 0.62],
  },
  {
    id: "cap-4",
    step: "04 / 05",
    role: "ADMINISTRATIVE ENGINE",
    title: "INSTITUTIONAL FDA RULES",
    body: "Configurable tardy-to-absence ratios, failure thresholds, and automatic dropout warning alerts.",
    range: [0.6, 0.82],
  },
  {
    id: "cap-5",
    step: "05 / 05",
    role: "DATA GOVERNANCE",
    title: "ISOLATION & XML EXPORT",
    body: "Permanent academic isolation locking admins from mutating grades, plus official Excel XML exports.",
    range: [0.8, 1.0],
  },
];

/* =========================================================================
   EIGHT DISTINCT SYSTEM CARDS (Student, Faculty, Admin features)
   ========================================================================= */
interface SystemCardDef {
  id: string;
  badge: string;
  badgeColor: string;
  title: string;
  role: string;
  u: number; // Parameter on the curve
  renderCanvas: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  // Fallback data for accessible reduced-motion view
  summary: string;
  highlights: string[];
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const SYSTEM_CARDS: SystemCardDef[] = [
  // 1. Rapid Roll-Call Terminal (Faculty)
  {
    id: "rapid-rollcall",
    badge: "FACULTY ENGINE",
    badgeColor: "#7C1D26",
    title: "Rapid Roll-Call Spotlight",
    role: "Instructors & Faculty",
    u: 0.08,
    summary:
      "Instant keystroke attendance capture with dedicated hotkeys for Present, Late, Excused, and Absent.",
    highlights: [
      "P, L, E, A instant hotkey navigation",
      "Live status counters: 34 Present, 2 Late, 1 Excused, 1 Absent",
      "Active Student Spotlight with portrait and student number",
    ],
    renderCanvas: (ctx, w, h) => {
      // Base Card
      ctx.fillStyle = "#FFFFFF";
      drawRoundedRect(ctx, 4, 4, w - 8, h - 8, 24);
      ctx.fill();
      ctx.strokeStyle = "#E4E4E7";
      ctx.lineWidth = 3;
      ctx.stroke();

      // Top Header
      ctx.fillStyle = "#FDF2F3";
      drawRoundedRect(ctx, 4, 4, w - 8, 70, 24);
      ctx.fill();
      ctx.fillRect(4, 50, w - 8, 24); // flatten bottom corners of header

      // Badge
      ctx.fillStyle = "#7C1D26";
      drawRoundedRect(ctx, 28, 20, 140, 30, 8);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("FACULTY ENGINE", 42, 40);

      // System Tag
      ctx.fillStyle = "#71717A";
      ctx.font = "13px -apple-system, sans-serif";
      ctx.fillText("CS-301 • Section 3A", w - 170, 40);

      // Title in Righteous font
      ctx.fillStyle = "#09090B";
      ctx.font = "bold 26px Righteous, -apple-system, sans-serif";
      ctx.fillText("Rapid Roll-Call Spotlight", 28, 115);

      // Subtitle
      ctx.fillStyle = "#52525B";
      ctx.font = "14px -apple-system, sans-serif";
      ctx.fillText("Single-key roll-call capture with zero latency", 28, 140);

      // Spotlight Box
      ctx.fillStyle = "#F4F4F5";
      drawRoundedRect(ctx, 28, 160, w - 56, 120, 16);
      ctx.fill();

      // Student avatar circle
      ctx.fillStyle = "#7C1D26";
      ctx.beginPath();
      ctx.arc(75, 220, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 20px -apple-system, sans-serif";
      ctx.fillText("JC", 63, 227);

      // Student details
      ctx.fillStyle = "#09090B";
      ctx.font = "bold 18px -apple-system, sans-serif";
      ctx.fillText("DELA CRUZ, Juan Carlos M.", 125, 210);
      ctx.fillStyle = "#71717A";
      ctx.font = "13px -apple-system, sans-serif";
      ctx.fillText("Student ID: 2023-01492 • BS Computer Science", 125, 235);

      // Status indicator pill
      ctx.fillStyle = "#ECFDF5";
      drawRoundedRect(ctx, w - 165, 200, 110, 32, 8);
      ctx.fill();
      ctx.strokeStyle = "#A7F3D0";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "#047857";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("[P] PRESENT", w - 150, 221);

      // Hotkey row
      const keys = [
        { key: "P", label: "Present (34)", bg: "#ECFDF5", text: "#047857" },
        { key: "L", label: "Late (2)", bg: "#FFFBEB", text: "#B45309" },
        { key: "E", label: "Excused (1)", bg: "#EFF6FF", text: "#1D4ED8" },
        { key: "A", label: "Absent (1)", bg: "#FFF1F2", text: "#BE123C" },
      ];

      const keyW = (w - 56 - 36) / 4;
      keys.forEach((k, idx) => {
        const xPos = 28 + idx * (keyW + 12);
        ctx.fillStyle = k.bg;
        drawRoundedRect(ctx, xPos, 305, keyW, 48, 12);
        ctx.fill();
        ctx.fillStyle = k.text;
        ctx.font = "bold 14px -apple-system, sans-serif";
        ctx.fillText(`${k.key}: ${k.label}`, xPos + 14, 335);
      });

      // Bottom footer info
      ctx.fillStyle = "#A1A1AA";
      ctx.font = "12px -apple-system, sans-serif";
      ctx.fillText("Session Status: 38 of 38 Students Recorded (94.7% Attendance Rate)", 28, 385);
    },
  },

  // 2. Categorized Master Gradebook (Faculty)
  {
    id: "gradebook",
    badge: "ACADEMIC GRADES",
    badgeColor: "#6B21A8",
    title: "Categorized Gradebook",
    role: "Instructors & Faculty",
    u: 0.2,
    summary:
      "Weighted category calculations with strict distinction between zero (0) and unrecorded blank cells.",
    highlights: [
      "Quizzes (25%), Performance Tasks (45%), Exams (30%)",
      "Strict blank cell preservation prevents unintended failure marks",
      "Instant weighted transmutation calculation",
    ],
    renderCanvas: (ctx, w, h) => {
      ctx.fillStyle = "#FFFFFF";
      drawRoundedRect(ctx, 4, 4, w - 8, h - 8, 24);
      ctx.fill();
      ctx.strokeStyle = "#E4E4E7";
      ctx.lineWidth = 3;
      ctx.stroke();

      // Top Header
      ctx.fillStyle = "#FAF5FF";
      drawRoundedRect(ctx, 4, 4, w - 8, 70, 24);
      ctx.fill();
      ctx.fillRect(4, 50, w - 8, 24);

      // Badge
      ctx.fillStyle = "#6B21A8";
      drawRoundedRect(ctx, 28, 20, 140, 30, 8);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("ACADEMIC GRADES", 35, 40);

      // Category rule
      ctx.fillStyle = "#6B21A8";
      ctx.font = "bold 12px -apple-system, sans-serif";
      ctx.fillText("Strict Blank-vs-Zero Logic Active", w - 240, 40);

      // Title
      ctx.fillStyle = "#09090B";
      ctx.font = "bold 26px Righteous, -apple-system, sans-serif";
      ctx.fillText("Categorized Gradebook", 28, 115);

      ctx.fillStyle = "#52525B";
      ctx.font = "14px -apple-system, sans-serif";
      ctx.fillText("Dynamic category weight distribution with grade preservation", 28, 140);

      // Gradebook Table Representation
      const tableY = 165;
      ctx.fillStyle = "#F4F4F5";
      drawRoundedRect(ctx, 28, tableY, w - 56, 38, 8);
      ctx.fill();

      // Column Headers
      ctx.fillStyle = "#27272A";
      ctx.font = "bold 12px -apple-system, sans-serif";
      ctx.fillText("ASSESSMENT CATEGORY", 40, tableY + 24);
      ctx.fillText("WEIGHT", 320, tableY + 24);
      ctx.fillText("RAW SCORE", 440, tableY + 24);
      ctx.fillText("WEIGHTED %", 580, tableY + 24);

      // Rows
      const rows = [
        { name: "Quizzes (Q1 - Q5)", weight: "25%", score: "92 / 100", pct: "23.00%" },
        { name: "Performance Tasks (PT1 - PT4)", weight: "45%", score: "96 / 100", pct: "43.20%" },
        { name: "Major Examination (Midterm)", weight: "30%", score: "90 / 100", pct: "27.00%" },
      ];

      rows.forEach((r, idx) => {
        const ry = tableY + 46 + idx * 40;
        ctx.fillStyle = idx % 2 === 0 ? "#FAFAFA" : "#FFFFFF";
        ctx.fillRect(28, ry, w - 56, 36);

        ctx.fillStyle = "#09090B";
        ctx.font = "13px -apple-system, sans-serif";
        ctx.fillText(r.name, 40, ry + 23);
        ctx.fillStyle = "#52525B";
        ctx.fillText(r.weight, 320, ry + 23);
        ctx.fillText(r.score, 440, ry + 23);
        ctx.fillStyle = "#047857";
        ctx.font = "bold 13px -apple-system, sans-serif";
        ctx.fillText(r.pct, 580, ry + 23);
      });

      // Bottom Total Banner
      ctx.fillStyle = "#ECFDF5";
      drawRoundedRect(ctx, 28, 325, w - 56, 52, 12);
      ctx.fill();
      ctx.strokeStyle = "#A7F3D0";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = "#065F46";
      ctx.font = "bold 15px -apple-system, sans-serif";
      ctx.fillText("Computed Academic Mark: 1.25 (93.20%)", 45, 356);

      ctx.fillStyle = "#047857";
      ctx.font = "12px -apple-system, sans-serif";
      ctx.fillText("Dean's Honors Standing", w - 210, 356);
    },
  },

  // 3. Real-Time Academic Standing (Student)
  {
    id: "student-standing",
    badge: "STUDENT PORTAL",
    badgeColor: "#1D4ED8",
    title: "Live Academic Standing",
    role: "Students",
    u: 0.32,
    summary:
      "Instant transparency into attendance percentages, weighted grades, and official honors eligibility.",
    highlights: [
      "94.8% Live Attendance Standing",
      "1.25 Transmuted Academic Mark",
      "Immediate alerts for pending excused sessions",
    ],
    renderCanvas: (ctx, w, h) => {
      ctx.fillStyle = "#FFFFFF";
      drawRoundedRect(ctx, 4, 4, w - 8, h - 8, 24);
      ctx.fill();
      ctx.strokeStyle = "#E4E4E7";
      ctx.lineWidth = 3;
      ctx.stroke();

      // Top Header
      ctx.fillStyle = "#EFF6FF";
      drawRoundedRect(ctx, 4, 4, w - 8, 70, 24);
      ctx.fill();
      ctx.fillRect(4, 50, w - 8, 24);

      // Badge
      ctx.fillStyle = "#1D4ED8";
      drawRoundedRect(ctx, 28, 20, 140, 30, 8);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("STUDENT PORTAL", 38, 40);

      // Student info pill
      ctx.fillStyle = "#1E40AF";
      ctx.font = "bold 12px -apple-system, sans-serif";
      ctx.fillText("Term: First Semester AY 2026-2027", w - 250, 40);

      // Title
      ctx.fillStyle = "#09090B";
      ctx.font = "bold 26px Righteous, -apple-system, sans-serif";
      ctx.fillText("Live Academic Standing", 28, 115);

      ctx.fillStyle = "#52525B";
      ctx.font = "14px -apple-system, sans-serif";
      ctx.fillText("Real-time performance metrics and institutional standing overview", 28, 140);

      // Two Metric Metric Cards side by side
      const halfW = (w - 56 - 16) / 2;

      // Card A: Attendance
      ctx.fillStyle = "#F8FAFC";
      drawRoundedRect(ctx, 28, 165, halfW, 140, 16);
      ctx.fill();
      ctx.strokeStyle = "#E2E8F0";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#64748B";
      ctx.font = "bold 12px -apple-system, sans-serif";
      ctx.fillText("SESSION ATTENDANCE RATE", 45, 195);

      ctx.fillStyle = "#0F172A";
      ctx.font = "bold 38px Righteous, -apple-system, sans-serif";
      ctx.fillText("94.8%", 45, 245);

      ctx.fillStyle = "#047857";
      ctx.font = "bold 12px -apple-system, sans-serif";
      ctx.fillText("Status: Clear of FDA Warning", 45, 280);

      // Card B: Current Mark
      ctx.fillStyle = "#F8FAFC";
      drawRoundedRect(ctx, 28 + halfW + 16, 165, halfW, 140, 16);
      ctx.fill();
      ctx.strokeStyle = "#E2E8F0";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#64748B";
      ctx.font = "bold 12px -apple-system, sans-serif";
      ctx.fillText("CURRENT TRANSMUTED MARK", 28 + halfW + 33, 195);

      ctx.fillStyle = "#7C1D26";
      ctx.font = "bold 38px Righteous, -apple-system, sans-serif";
      ctx.fillText("1.25", 28 + halfW + 33, 245);

      ctx.fillStyle = "#1E40AF";
      ctx.font = "bold 12px -apple-system, sans-serif";
      ctx.fillText("Grade Equivalent: 93% to 95%", 28 + halfW + 33, 280);

      // Bottom Status Pill
      ctx.fillStyle = "#F0FDF4";
      drawRoundedRect(ctx, 28, 325, w - 56, 48, 12);
      ctx.fill();
      ctx.strokeStyle = "#BBF7D0";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = "#166534";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("Academic Standing: Dean's Honor List Eligible (Above 1.50 Institutional Threshold)", 45, 354);
    },
  },

  // 4. Excuse Clearance & Medical Slip (Student)
  {
    id: "excuse-clearance",
    badge: "STUDENT CLEARANCE",
    badgeColor: "#B45309",
    title: "Absence Excuse Clearance",
    role: "Students",
    u: 0.44,
    summary:
      "Submit medical certificates and institutional excuses with instructor review and verification trails.",
    highlights: [
      "Direct digital upload of medical and official documentation",
      "Automatic absence deduction upon faculty verification",
      "Full audit trail protecting student rights",
    ],
    renderCanvas: (ctx, w, h) => {
      ctx.fillStyle = "#FFFFFF";
      drawRoundedRect(ctx, 4, 4, w - 8, h - 8, 24);
      ctx.fill();
      ctx.strokeStyle = "#E4E4E7";
      ctx.lineWidth = 3;
      ctx.stroke();

      // Top Header
      ctx.fillStyle = "#FFFBEB";
      drawRoundedRect(ctx, 4, 4, w - 8, 70, 24);
      ctx.fill();
      ctx.fillRect(4, 50, w - 8, 24);

      // Badge
      ctx.fillStyle = "#B45309";
      drawRoundedRect(ctx, 28, 20, 160, 30, 8);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("STUDENT CLEARANCE", 36, 40);

      ctx.fillStyle = "#92400E";
      ctx.font = "bold 12px -apple-system, sans-serif";
      ctx.fillText("Slip Ref: #EXC-2026-0881", w - 210, 40);

      // Title
      ctx.fillStyle = "#09090B";
      ctx.font = "bold 26px Righteous, -apple-system, sans-serif";
      ctx.fillText("Absence Excuse Clearance", 28, 115);

      ctx.fillStyle = "#52525B";
      ctx.font = "14px -apple-system, sans-serif";
      ctx.fillText("Medical and official clearance verification with instant status update", 28, 140);

      // Main Clearance Card
      ctx.fillStyle = "#F8FAFC";
      drawRoundedRect(ctx, 28, 165, w - 56, 145, 16);
      ctx.fill();
      ctx.strokeStyle = "#E2E8F0";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#0F172A";
      ctx.font = "bold 16px -apple-system, sans-serif";
      ctx.fillText("University Clinic Medical Certificate", 45, 200);

      ctx.fillStyle = "#64748B";
      ctx.font = "13px -apple-system, sans-serif";
      ctx.fillText("Filed Date: November 04, 2026 • Absence Session: Oct 30, 2026 (CS-301)", 45, 225);

      // Verification Badge
      ctx.fillStyle = "#EFF6FF";
      drawRoundedRect(ctx, 45, 245, 180, 36, 8);
      ctx.fill();
      ctx.strokeStyle = "#BFDBFE";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = "#1D4ED8";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("Verified by Instructor", 60, 268);

      // Absence adjustment notice
      ctx.fillStyle = "#047857";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("Adjusted Record: 1 Absences Converted to Excused (E)", 245, 268);

      // Clearance Rule
      ctx.fillStyle = "#FEF3C7";
      drawRoundedRect(ctx, 28, 325, w - 56, 48, 12);
      ctx.fill();
      ctx.strokeStyle = "#FDE68A";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = "#92400E";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("Institutional Rule: Approved excuse slips deduct 1.0 from penalized FDA count.", 45, 354);
    },
  },

  // 5. Smart Class Timetable & Conflict Shield (Faculty & Student)
  {
    id: "timetable-conflict",
    badge: "TIMETABLE ENGINE",
    badgeColor: "#0284C7",
    title: "Smart Class Schedule",
    role: "Faculty & Students",
    u: 0.56,
    summary:
      "Interactive weekly schedule grid with automatic detection of room and instructor time collisions.",
    highlights: [
      "Room Lab 3B, MWF 09:00 - 10:30 AM",
      "Zero schedule collisions detected across enrolled modules",
      "Synchronized daily class roster navigation",
    ],
    renderCanvas: (ctx, w, h) => {
      ctx.fillStyle = "#FFFFFF";
      drawRoundedRect(ctx, 4, 4, w - 8, h - 8, 24);
      ctx.fill();
      ctx.strokeStyle = "#E4E4E7";
      ctx.lineWidth = 3;
      ctx.stroke();

      // Top Header
      ctx.fillStyle = "#F0F9FF";
      drawRoundedRect(ctx, 4, 4, w - 8, 70, 24);
      ctx.fill();
      ctx.fillRect(4, 50, w - 8, 24);

      // Badge
      ctx.fillStyle = "#0284C7";
      drawRoundedRect(ctx, 28, 20, 150, 30, 8);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("TIMETABLE ENGINE", 36, 40);

      ctx.fillStyle = "#0369A1";
      ctx.font = "bold 12px -apple-system, sans-serif";
      ctx.fillText("Conflict Shield: 0 Collisions", w - 210, 40);

      // Title
      ctx.fillStyle = "#09090B";
      ctx.font = "bold 26px Righteous, -apple-system, sans-serif";
      ctx.fillText("Smart Class Schedule", 28, 115);

      ctx.fillStyle = "#52525B";
      ctx.font = "14px -apple-system, sans-serif";
      ctx.fillText("Room allocation monitoring and multi-class conflict prevention", 28, 140);

      // Schedule Visual Blocks
      const days = ["MON", "TUE", "WED", "THU", "FRI"];
      const dayW = (w - 56 - 40) / 5;

      days.forEach((day, idx) => {
        const dx = 28 + idx * (dayW + 10);
        ctx.fillStyle = "#F1F5F9";
        drawRoundedRect(ctx, dx, 165, dayW, 145, 12);
        ctx.fill();

        ctx.fillStyle = "#475569";
        ctx.font = "bold 12px -apple-system, sans-serif";
        ctx.fillText(day, dx + dayW / 2 - 14, 188);

        // Class Block for MWF
        if (idx === 0 || idx === 2 || idx === 4) {
          ctx.fillStyle = "#E0F2FE";
          drawRoundedRect(ctx, dx + 6, 200, dayW - 12, 95, 8);
          ctx.fill();
          ctx.strokeStyle = "#BAE6FD";
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.fillStyle = "#0369A1";
          ctx.font = "bold 12px -apple-system, sans-serif";
          ctx.fillText("CS-301", dx + 12, 222);
          ctx.fillStyle = "#0284C7";
          ctx.font = "11px -apple-system, sans-serif";
          ctx.fillText("09:00 - 10:30", dx + 12, 242);
          ctx.fillText("Lab 3B", dx + 12, 260);
          ctx.fillStyle = "#059669";
          ctx.font = "bold 10px -apple-system, sans-serif";
          ctx.fillText("Verified", dx + 12, 280);
        } else {
          ctx.fillStyle = "#94A3B8";
          ctx.font = "11px -apple-system, sans-serif";
          ctx.fillText("Open Slot", dx + 16, 245);
        }
      });

      // Bottom Safety Indicator
      ctx.fillStyle = "#ECFDF5";
      drawRoundedRect(ctx, 28, 325, w - 56, 48, 12);
      ctx.fill();
      ctx.strokeStyle = "#A7F3D0";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = "#047857";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("Schedule Integrity Check: All rooms and faculty periods verified without overlaps.", 45, 354);
    },
  },

  // 6. FDA Institutional Policy Engine (Admin)
  {
    id: "fda-policy",
    badge: "ADMINISTRATIVE CONTROL",
    badgeColor: "#BE123C",
    title: "FDA Policy Rule Engine",
    role: "Administrators",
    u: 0.68,
    summary:
      "Automated institutional threshold enforcement across all departments for Failure-Due-to-Absence policies.",
    highlights: [
      "Configurable Tardy-to-Absent ratio: 3 Tardies = 1 Absence",
      "Official 4-absence warning threshold enforcement",
      "Automatic notification dispatch to department chairs",
    ],
    renderCanvas: (ctx, w, h) => {
      ctx.fillStyle = "#FFFFFF";
      drawRoundedRect(ctx, 4, 4, w - 8, h - 8, 24);
      ctx.fill();
      ctx.strokeStyle = "#E4E4E7";
      ctx.lineWidth = 3;
      ctx.stroke();

      // Top Header
      ctx.fillStyle = "#FFF1F2";
      drawRoundedRect(ctx, 4, 4, w - 8, 70, 24);
      ctx.fill();
      ctx.fillRect(4, 50, w - 8, 24);

      // Badge
      ctx.fillStyle = "#BE123C";
      drawRoundedRect(ctx, 28, 20, 185, 30, 8);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("ADMINISTRATIVE CONTROL", 35, 40);

      ctx.fillStyle = "#9F1239";
      ctx.font = "bold 12px -apple-system, sans-serif";
      ctx.fillText("Enforcement: Active Term-Wide", w - 240, 40);

      // Title
      ctx.fillStyle = "#09090B";
      ctx.font = "bold 26px Righteous, -apple-system, sans-serif";
      ctx.fillText("FDA Policy Rule Engine", 28, 115);

      ctx.fillStyle = "#52525B";
      ctx.font = "14px -apple-system, sans-serif";
      ctx.fillText("Institutional tardy ratios and failure-due-to-absence threshold automation", 28, 140);

      // Policy Parameter Display
      const halfW = (w - 56 - 16) / 2;

      ctx.fillStyle = "#FAFAFA";
      drawRoundedRect(ctx, 28, 165, halfW, 140, 16);
      ctx.fill();
      ctx.strokeStyle = "#E4E4E7";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#71717A";
      ctx.font = "bold 12px -apple-system, sans-serif";
      ctx.fillText("TARDY CONVERSION RATIO", 45, 195);
      ctx.fillStyle = "#09090B";
      ctx.font = "bold 28px Righteous, -apple-system, sans-serif";
      ctx.fillText("3 : 1", 45, 240);
      ctx.fillStyle = "#52525B";
      ctx.font = "13px -apple-system, sans-serif";
      ctx.fillText("3 Tardies automatically equal 1 Absence", 45, 275);

      // Policy Limit
      ctx.fillStyle = "#FAFAFA";
      drawRoundedRect(ctx, 28 + halfW + 16, 165, halfW, 140, 16);
      ctx.fill();
      ctx.strokeStyle = "#E4E4E7";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#71717A";
      ctx.font = "bold 12px -apple-system, sans-serif";
      ctx.fillText("FDA DROPOUT THRESHOLD", 28 + halfW + 33, 195);
      ctx.fillStyle = "#BE123C";
      ctx.font = "bold 28px Righteous, -apple-system, sans-serif";
      ctx.fillText("4 Absences", 28 + halfW + 33, 240);
      ctx.fillStyle = "#52525B";
      ctx.font = "13px -apple-system, sans-serif";
      ctx.fillText("Automatic institutional notice to Dean's Office", 28 + halfW + 33, 275);

      // Bottom rule summary
      ctx.fillStyle = "#FFF1F2";
      drawRoundedRect(ctx, 28, 325, w - 56, 48, 12);
      ctx.fill();
      ctx.strokeStyle = "#FECDD3";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = "#9F1239";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("Audit Rule: Policy adjustments apply uniformly to active term classes without manual overrides.", 45, 354);
    },
  },

  // 7. User Provisioning & Isolation Lock (Admin)
  {
    id: "isolation-lock",
    badge: "SECURITY KERNEL",
    badgeColor: "#4338CA",
    title: "Account Provisioning & Isolation",
    role: "Administrators",
    u: 0.8,
    summary:
      "Full administrative user management with strict kernel isolation preventing grade or attendance mutations.",
    highlights: [
      "Provision instructor and faculty accounts across 11 official departments",
      "Academic Isolation Lock permanently blocks administrative grade tampering",
      "Role-based privilege separation enforced at database level",
    ],
    renderCanvas: (ctx, w, h) => {
      ctx.fillStyle = "#FFFFFF";
      drawRoundedRect(ctx, 4, 4, w - 8, h - 8, 24);
      ctx.fill();
      ctx.strokeStyle = "#E4E4E7";
      ctx.lineWidth = 3;
      ctx.stroke();

      // Top Header
      ctx.fillStyle = "#EEF2FF";
      drawRoundedRect(ctx, 4, 4, w - 8, 70, 24);
      ctx.fill();
      ctx.fillRect(4, 50, w - 8, 24);

      // Badge
      ctx.fillStyle = "#4338CA";
      drawRoundedRect(ctx, 28, 20, 160, 30, 8);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("SECURITY KERNEL", 38, 40);

      ctx.fillStyle = "#3730A3";
      ctx.font = "bold 12px -apple-system, sans-serif";
      ctx.fillText("Kernel Isolation: Active", w - 210, 40);

      // Title
      ctx.fillStyle = "#09090B";
      ctx.font = "bold 26px Righteous, -apple-system, sans-serif";
      ctx.fillText("Account Provisioning & Isolation", 28, 115);

      ctx.fillStyle = "#52525B";
      ctx.font = "14px -apple-system, sans-serif";
      ctx.fillText("Administrative account creation paired with tamper-proof grade isolation", 28, 140);

      // Security Card Box
      ctx.fillStyle = "#F8FAFC";
      drawRoundedRect(ctx, 28, 165, w - 56, 145, 16);
      ctx.fill();
      ctx.strokeStyle = "#E2E8F0";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Row 1: Faculty Provisioning
      ctx.fillStyle = "#0F172A";
      ctx.font = "bold 15px -apple-system, sans-serif";
      ctx.fillText("Faculty Account Provisioning Active", 45, 200);

      ctx.fillStyle = "#64748B";
      ctx.font = "13px -apple-system, sans-serif";
      ctx.fillText("18 Instructors Assigned Across 11 University Academic Departments", 45, 225);

      // Row 2: Isolation status
      ctx.fillStyle = "#ECFDF5";
      drawRoundedRect(ctx, 45, 245, 210, 36, 8);
      ctx.fill();
      ctx.strokeStyle = "#A7F3D0";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = "#047857";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("Academic Isolation: LOCKED", 55, 268);

      ctx.fillStyle = "#BE123C";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("Admin Mutation Rights: Forbidden by Architecture", 270, 268);

      // Security disclaimer
      ctx.fillStyle = "#F1F5F9";
      drawRoundedRect(ctx, 28, 325, w - 56, 48, 12);
      ctx.fill();
      ctx.strokeStyle = "#CBD5E1";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = "#334155";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("System Guarantee: Administrators can never edit, delete, or fabricate student scores.", 45, 354);
    },
  },

  // 8. Multi-Sheet Excel XML Export (Faculty & Admin)
  {
    id: "excel-export",
    badge: "REGISTRAR STANDARD",
    badgeColor: "#059669",
    title: "Official XML Class Record Export",
    role: "Faculty & Registrar",
    u: 0.91,
    summary:
      "One-click export of structured academic records compatible with university archives and spreadsheet software.",
    highlights: [
      "Microsoft Excel 2003 XML SpreadsheetML format",
      "Worksheets: Attendance Matrix, Assessment Breakdown, Final Transmutation",
      "100% offline archival and registrar submission ready",
    ],
    renderCanvas: (ctx, w, h) => {
      ctx.fillStyle = "#FFFFFF";
      drawRoundedRect(ctx, 4, 4, w - 8, h - 8, 24);
      ctx.fill();
      ctx.strokeStyle = "#E4E4E7";
      ctx.lineWidth = 3;
      ctx.stroke();

      // Top Header
      ctx.fillStyle = "#ECFDF5";
      drawRoundedRect(ctx, 4, 4, w - 8, 70, 24);
      ctx.fill();
      ctx.fillRect(4, 50, w - 8, 24);

      // Badge
      ctx.fillStyle = "#059669";
      drawRoundedRect(ctx, 28, 20, 175, 30, 8);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("REGISTRAR STANDARD", 36, 40);

      ctx.fillStyle = "#047857";
      ctx.font = "bold 12px -apple-system, sans-serif";
      ctx.fillText("Format: Excel XML (.xml)", w - 210, 40);

      // Title
      ctx.fillStyle = "#09090B";
      ctx.font = "bold 26px Righteous, -apple-system, sans-serif";
      ctx.fillText("Official XML Class Record Export", 28, 115);

      ctx.fillStyle = "#52525B";
      ctx.font = "14px -apple-system, sans-serif";
      ctx.fillText("Multi-sheet formatted class record generation for official archival", 28, 140);

      // Three Worksheet Representation Tabs
      const sheets = [
        { title: "Sheet 1: Attendance Matrix", desc: "Complete daily P/L/E/A logs and summary metrics" },
        { title: "Sheet 2: Assessment Breakdown", desc: "Quizzes, PT, and Exam scores with weights" },
        { title: "Sheet 3: Final Transmutation", desc: "Transmuted marks and institutional standing" },
      ];

      sheets.forEach((sh, idx) => {
        const sy = 165 + idx * 46;
        ctx.fillStyle = "#F8FAFC";
        drawRoundedRect(ctx, 28, sy, w - 56, 40, 8);
        ctx.fill();
        ctx.strokeStyle = "#E2E8F0";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = "#047857";
        ctx.font = "bold 13px -apple-system, sans-serif";
        ctx.fillText(sh.title, 45, sy + 25);

        ctx.fillStyle = "#64748B";
        ctx.font = "12px -apple-system, sans-serif";
        ctx.fillText(sh.desc, 300, sy + 25);
      });

      // Bottom Ready Indicator
      ctx.fillStyle = "#ECFDF5";
      drawRoundedRect(ctx, 28, 325, w - 56, 48, 12);
      ctx.fill();
      ctx.strokeStyle = "#A7F3D0";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = "#065F46";
      ctx.font = "bold 13px -apple-system, sans-serif";
      ctx.fillText("Export Status: Ready for Registrar Submission • Compliant with Institutional Standards", 45, 354);
    },
  },
];

/* =========================================================================
   HELPER: Radial Gradient Shadow Canvas
   ========================================================================= */
function createRadialShadowCanvas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 15, 128, 128, 125);
    grad.addColorStop(0, "rgba(0, 0, 0, 0.28)");
    grad.addColorStop(0.45, "rgba(0, 0, 0, 0.12)");
    grad.addColorStop(0.85, "rgba(0, 0, 0, 0.02)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  return c;
}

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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [scrollProgress, setScrollProgress] = useState<number>(0);
  const [reducedStopIndex, setReducedStopIndex] = useState<number>(0);

  // Sync scroll position to calculate progress in [0, 1]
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
    if (isReducedMotion || !canvasRef.current || !containerRef.current) return;

    const canvas = canvasRef.current;
    const scene = new THREE.Scene();

    // Fog in page color (#FAFAFA)
    const fogColor = new THREE.Color(0xfafafa);
    scene.background = fogColor;
    scene.fog = new THREE.Fog(fogColor, 4.0, 18.0);

    // Renderer
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    renderer.setClearColor(fogColor, 1);

    // Camera
    const camera = new THREE.PerspectiveCamera(
      48,
      canvas.clientWidth / canvas.clientHeight,
      0.1,
      60
    );

    // Define curve of 10 points that snakes ~38 units along -z (centripetal type)
    const curvePoints = [
      new THREE.Vector3(0, 0.25, 2.5),
      new THREE.Vector3(0.9, 0.35, -2.5),
      new THREE.Vector3(-1.1, 0.1, -7.0),
      new THREE.Vector3(1.2, 0.45, -12.0),
      new THREE.Vector3(-1.0, 0.15, -17.0),
      new THREE.Vector3(1.1, 0.35, -22.0),
      new THREE.Vector3(-1.1, 0.1, -27.0),
      new THREE.Vector3(1.0, 0.4, -32.0),
      new THREE.Vector3(-0.7, 0.2, -36.5),
      new THREE.Vector3(0, 0.25, -40.0),
    ];

    const curve = new THREE.CatmullRomCurve3(curvePoints, false, "centripetal");

    // Route points drawn a little below the path in accent blue
    const spacedPoints = curve.getSpacedPoints(180);
    const routePositions: number[] = [];
    spacedPoints.forEach((p) => {
      routePositions.push(p.x, p.y - 0.45, p.z);
    });

    const routeGeometry = new THREE.BufferGeometry();
    routeGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(routePositions, 3)
    );
    const routeMaterial = new THREE.PointsMaterial({
      color: 0x2563eb, // Accent Blue
      size: 0.05,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.8,
    });
    const routePoints = new THREE.Points(routeGeometry, routeMaterial);
    scene.add(routePoints);

    // Create 8 UI card meshes with CanvasTexture and radial shadow planes
    const cardMeshes: THREE.Mesh[] = [];
    const shadowMeshes: THREE.Mesh[] = [];
    const baseCardPositions: THREE.Vector3[] = [];

    const cardGeometry = new THREE.PlaneGeometry(1.92, 1.2);
    const shadowGeometry = new THREE.PlaneGeometry(2.3, 1.5);
    const shadowCanvas = createRadialShadowCanvas();
    const shadowTexture = new THREE.CanvasTexture(shadowCanvas);

    SYSTEM_CARDS.forEach((cardDef, idx) => {
      // Offscreen canvas for UI card texture
      const offscreen = document.createElement("canvas");
      offscreen.width = 800;
      offscreen.height = 500;
      const ctx = offscreen.getContext("2d");
      if (ctx) {
        cardDef.renderCanvas(ctx, 800, 500);
      }

      const cardTexture = new THREE.CanvasTexture(offscreen);
      cardTexture.colorSpace = THREE.SRGBColorSpace;
      cardTexture.minFilter = THREE.LinearFilter;

      const cardMaterial = new THREE.MeshBasicMaterial({
        map: cardTexture,
        transparent: true,
        side: THREE.DoubleSide,
      });

      const cardMesh = new THREE.Mesh(cardGeometry, cardMaterial);

      // Positioning along curve:
      // Offset 1.35 units sideways along cross(tangent, up) alternating left and right
      const u = cardDef.u;
      const point = curve.getPointAt(u);
      const tangent = curve.getTangentAt(u).normalize();
      const up = new THREE.Vector3(0, 1, 0);
      const normal = new THREE.Vector3().crossVectors(tangent, up).normalize();
      const sideOffset = idx % 2 === 0 ? 1.35 : -1.35;

      const pos = point.clone().addScaledVector(normal, sideOffset);
      cardMesh.position.copy(pos);
      baseCardPositions.push(pos.clone());

      // Turn card back toward the oncoming camera (oncoming camera is before the card on the curve)
      const lookTarget = point.clone().sub(tangent.clone().multiplyScalar(2.0));
      lookTarget.y = pos.y;
      cardMesh.lookAt(lookTarget);

      scene.add(cardMesh);
      cardMeshes.push(cardMesh);

      // Radial-gradient shadow plane behind each card
      const shadowMaterial = new THREE.MeshBasicMaterial({
        map: shadowTexture,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      });

      const shadowMesh = new THREE.Mesh(shadowGeometry, shadowMaterial);
      shadowMesh.position.copy(cardMesh.position);
      shadowMesh.quaternion.copy(cardMesh.quaternion);
      shadowMesh.translateZ(-0.06);
      scene.add(shadowMesh);
      shadowMeshes.push(shadowMesh);
    });

    // Smooth scroll tracking variables
    let smoothProgress = 0;
    let targetProgress = 0;
    let animationFrameId = 0;
    const clock = new THREE.Clock();

    // Render loop
    const render = () => {
      animationFrameId = requestAnimationFrame(render);

      // Calculate current scroll progress
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const total = rect.height - window.innerHeight;
        if (total > 0) {
          targetProgress = Math.max(0, Math.min(1, -rect.top / total));
        }
      }

      // Smooth progress with critically damped spring
      smoothProgress += (targetProgress - smoothProgress) * 0.085;

      // Set camera to curve.getPointAt(0.02 + progress * 0.84) plus a small height offset
      const camU = Math.min(0.999, Math.max(0.001, 0.02 + smoothProgress * 0.84));
      const camPos = curve.getPointAt(camU);
      camera.position.set(camPos.x, camPos.y + 0.35, camPos.z);

      // Look at point 5% further along
      const lookU = Math.min(0.999, camU + 0.05);
      const lookTarget = curve.getPointAt(lookU);
      camera.lookAt(lookTarget.x, lookTarget.y + 0.08, lookTarget.z);

      // Scale card for current section up 20% and bob all cards with a sine
      const elapsed = clock.getElapsedTime();
      const currentActiveIndex = Math.min(
        SYSTEM_CARDS.length - 1,
        Math.max(0, Math.floor(smoothProgress * SYSTEM_CARDS.length))
      );

      cardMeshes.forEach((mesh, i) => {
        const isCurrent = i === currentActiveIndex;
        const targetScale = isCurrent ? 1.2 : 1.0;
        const currentScale = THREE.MathUtils.lerp(mesh.scale.x, targetScale, 0.1);
        mesh.scale.set(currentScale, currentScale, currentScale);

        if (shadowMeshes[i]) {
          shadowMeshes[i].scale.set(currentScale, currentScale, currentScale);
        }

        // Bob all cards with a sine wave
        const base = baseCardPositions[i];
        if (base) {
          const bob = Math.sin(elapsed * 2.2 + i * 0.8) * 0.035;
          mesh.position.y = base.y + bob;
          if (shadowMeshes[i]) {
            shadowMeshes[i].position.y = base.y + bob;
          }
        }
      });

      renderer.render(scene, camera);
    };

    render();

    // Resize handler
    const handleResize = () => {
      if (!canvas || !containerRef.current) return;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };

    window.addEventListener("resize", handleResize);

    // Dispose textures, geometries, and materials on unmount
    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener("resize", handleResize);

      // Dispose all objects
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
          if (obj.geometry) {
            obj.geometry.dispose();
          }
          if (obj.material) {
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => {
                if (m.map) m.map.dispose();
                m.dispose();
              });
            } else {
              if (obj.material.map) obj.material.map.dispose();
              obj.material.dispose();
            }
          }
        }
      });

      shadowTexture.dispose();
      renderer.dispose();
    };
  }, [isReducedMotion]);

  // If user prefers reduced motion, render accessible stop-by-stop view
  if (isReducedMotion) {
    const activeCard = SYSTEM_CARDS[reducedStopIndex];
    return (
      <section className="w-full max-w-5xl mx-auto px-4 md:px-8 py-12 md:py-20">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#7C1D26]/10 text-[#7C1D26] text-xs font-bold uppercase tracking-wider mb-4">
            <Sparkles className="w-3.5 h-3.5" />
            AcademiaTrack Interactive Capabilities
          </span>
          <h2 className="text-3xl md:text-5xl font-bold font-righteous text-zinc-950 tracking-tight">
            Explore System Architecture
          </h2>
          <p className="text-sm md:text-base text-zinc-600 mt-3">
            Navigate through all eight core capabilities designed for students, faculty, and administrators.
          </p>
        </div>

        {/* Stop Selector Pills */}
        <div className="flex flex-wrap justify-center gap-2 mb-8">
          {SYSTEM_CARDS.map((card, idx) => (
            <button
              key={card.id}
              onClick={() => setReducedStopIndex(idx)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                reducedStopIndex === idx
                  ? "bg-[#7C1D26] text-white shadow-sm"
                  : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
              }`}
            >
              0{idx + 1}: {card.title}
            </button>
          ))}
        </div>

        {/* Selected Card Presentation */}
        {activeCard && (
          <div className="p-8 md:p-12 rounded-3xl bg-white border border-zinc-200/80 shadow-lg space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-100 pb-5">
              <span
                className="px-3.5 py-1.5 rounded-full text-xs font-bold text-white shadow-xs"
                style={{ backgroundColor: activeCard.badgeColor }}
              >
                {activeCard.badge}
              </span>
              <span className="text-xs font-semibold text-zinc-500">
                Audience: {activeCard.role}
              </span>
            </div>

            <div>
              <h3 className="text-2xl md:text-3xl font-bold font-righteous text-zinc-950">
                {activeCard.title}
              </h3>
              <p className="text-sm md:text-base text-zinc-600 mt-2 leading-relaxed">
                {activeCard.summary}
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-zinc-50 border border-zinc-100 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                Core System Deliverables
              </h4>
              <ul className="space-y-2">
                {activeCard.highlights.map((h, i) => (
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
                    prev > 0 ? prev - 1 : SYSTEM_CARDS.length - 1
                  )
                }
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-zinc-200 text-xs font-bold text-zinc-700 hover:bg-zinc-50 transition"
              >
                <ChevronLeft className="w-4 h-4" />
                Previous Stop
              </button>

              <span className="text-xs text-zinc-400 font-mono">
                Stop {reducedStopIndex + 1} of {SYSTEM_CARDS.length}
              </span>

              <button
                onClick={() =>
                  setReducedStopIndex((prev) =>
                    prev < SYSTEM_CARDS.length - 1 ? prev + 1 : 0
                  )
                }
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#7C1D26] text-white text-xs font-bold hover:bg-[#5E141B] transition"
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

  // Camera-on-a-Rail Continuous 3D Viewport with Synchronized Righteous Captions
  return (
    <div
      ref={containerRef}
      className="relative w-full h-[450vh] bg-[#FAFAFA]"
      aria-label="Interactive 3D Camera on a Rail Feature Showcase"
    >
      {/* Sticky 3D WebGL Canvas */}
      <div className="sticky top-0 h-screen w-full overflow-hidden">
        <canvas
          ref={canvasRef}
          className="w-full h-full block"
          style={{ width: "100%", height: "100%" }}
        />

        {/* Hero Overlay at Start of Rail */}
        <div
          className="pointer-events-none absolute top-20 left-0 right-0 z-20 flex flex-col items-center text-center px-4 transition-opacity duration-300"
          style={{
            opacity: Math.max(0, 1 - scrollProgress * 6.5),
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
            Scroll down to ride the rail through real-time roll-call, categorized grading, student clearance, and institutional policy enforcement.
          </p>

          <div className="flex items-center gap-2 mt-5 text-xs text-[#7C1D26] font-bold animate-pulse">
            <span>Scroll down to navigate the rail</span>
            <ArrowRight className="w-4 h-4 rotate-90" />
          </div>
        </div>

        {/* 5 Synchronized Overlay Captions Fading in Sync with Progress */}
        <div className="pointer-events-none absolute bottom-12 left-0 right-0 z-20 flex justify-center px-4">
          {CAPTIONS.map((cap) => {
            const [start, end] = cap.range;
            const mid = (start + end) / 2;
            const halfSpan = (end - start) / 2;
            const dist = Math.abs(scrollProgress - mid);

            // Compute opacity: peaks at 1 in middle, fades to 0 at edges
            let opacity = 0;
            if (scrollProgress >= start && scrollProgress <= end) {
              opacity = Math.max(0, 1 - dist / halfSpan);
            }

            return (
              <div
                key={cap.id}
                className="absolute max-w-xl w-full mx-auto p-6 rounded-3xl bg-white/92 backdrop-blur-md border border-zinc-200/90 shadow-xl transition-all duration-300 pointer-events-auto"
                style={{
                  opacity,
                  visibility: opacity > 0.02 ? "visible" : "hidden",
                  transform: `translateY(${(1 - opacity) * 18}px) scale(${
                    0.96 + opacity * 0.04
                  })`,
                }}
              >
                <div className="flex items-center justify-between border-b border-zinc-100 pb-3 mb-3">
                  <span className="px-2.5 py-1 rounded-lg bg-[#7C1D26] text-white text-[10px] font-bold tracking-wider uppercase">
                    {cap.role}
                  </span>
                  <span className="text-[11px] font-mono text-zinc-400 font-bold">
                    {cap.step}
                  </span>
                </div>

                <h3 className="text-xl sm:text-2xl font-bold font-righteous text-zinc-950 tracking-tight">
                  {cap.title}
                </h3>
                <p className="text-xs sm:text-sm text-zinc-600 mt-1.5 leading-relaxed">
                  {cap.body}
                </p>
              </div>
            );
          })}
        </div>

        {/* Rail Progress Bar Indicator */}
        <div className="absolute top-20 right-6 z-20 hidden md:flex flex-col items-center gap-2">
          <div className="h-32 w-1.5 bg-zinc-200/80 rounded-full overflow-hidden">
            <div
              className="w-full bg-[#7C1D26] rounded-full transition-all duration-75"
              style={{ height: `${scrollProgress * 100}%` }}
            />
          </div>
          <span className="text-[10px] font-mono font-bold text-zinc-400">
            {Math.round(scrollProgress * 100)}%
          </span>
        </div>

        {/* Direct Link to Login at Rail End */}
        <div
          className="absolute bottom-6 right-6 z-20 transition-opacity duration-300"
          style={{
            opacity: scrollProgress > 0.85 ? 1 : 0,
            pointerEvents: scrollProgress > 0.85 ? "auto" : "none",
          }}
        >
          <Link
            href="/login"
            className="flex items-center gap-2 px-5 py-3 rounded-2xl bg-[#7C1D26] text-white text-xs font-bold hover:bg-[#5E141B] shadow-md transition"
          >
            <span>Proceed to Login</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}

export default LandingCameraRail;
