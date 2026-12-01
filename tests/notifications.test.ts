import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatAttendanceNotification,
  formatGradeNotification,
  formatJoinNotification,
  formatExcuseNotification,
  formatClassRemovedNotification,
  formatDropWarningNotification,
  formatDroppedNotification,
} from "../src/lib/data/notifications.ts";
import { isPdfUrlOrFile } from "../src/lib/student/student-portal-engine.ts";

describe("Notifications Engine", () => {
  it("formatAttendanceNotification formats status codes into human labels and includes course and date", () => {
    const present = formatAttendanceNotification("P", "CS 101", "2026-11-07");
    assert.equal(present.title, "Attendance: Present in CS 101");
    assert.match(present.body, /marked Present for CS 101/);
    assert.match(present.body, /Nov 07, 2026/);

    const absent = formatAttendanceNotification("A", "MATH 202", "2026-11-08");
    assert.equal(absent.title, "Attendance: Absent in MATH 202");
    assert.match(absent.body, /marked Absent for MATH 202/);

    const late = formatAttendanceNotification("L", "PHYS 101", "2026-11-09");
    assert.equal(late.title, "Attendance: Late in PHYS 101");

    const excused = formatAttendanceNotification("E", "ENG 105", "2026-11-10");
    assert.equal(excused.title, "Attendance: Excused in ENG 105");
  });

  it("formatGradeNotification computes exact score, max score, percentage, and feedback", () => {
    const midterm = formatGradeNotification(95, 100, "Midterm Exam", "CS 101", "Excellent work");
    assert.equal(midterm.title, "Grade: CS 101");
    assert.match(midterm.body, /Score recorded: 95\/100 \(95\.0%\) for "Midterm Exam"/);
    assert.match(midterm.body, /Feedback: "Excellent work"/);

    const quiz = formatGradeNotification(18, 20, "Quiz 1", "MATH 101");
    assert.equal(quiz.title, "Grade: MATH 101");
    assert.match(quiz.body, /Score recorded: 18\/20 \(90\.0%\) for "Quiz 1"/);
    assert.ok(!quiz.body.includes("Feedback:"));

    const zeroMax = formatGradeNotification(10, 0, "Extra Credit", "CS 101");
    assert.match(zeroMax.body, /Score recorded: 10 for "Extra Credit"/);
  });

  it("formatJoinNotification handles approved and declined requests with reasons", () => {
    const approved = formatJoinNotification("approved", "CS 101", "Intro to CS");
    assert.equal(approved.kind, "join_approved");
    assert.equal(approved.title, "Join Request Approved: CS 101");
    assert.match(approved.body, /has been approved/);

    const declined = formatJoinNotification("declined", "CS 101", "Intro to CS", "Roster full");
    assert.equal(declined.kind, "join_declined");
    assert.equal(declined.title, "Join Request Declined: CS 101");
    assert.match(declined.body, /declined/);
    assert.match(declined.body, /Reason: Roster full/);
  });

  it("formatExcuseNotification formats approved and declined excuse slips", () => {
    const approved = formatExcuseNotification("approved", "2026-11-07", "CS 101");
    assert.equal(approved.kind, "excuse_approved");
    assert.equal(approved.title, "Excuse Slip Approved: CS 101");
    assert.match(approved.body, /approved/);
    assert.match(approved.body, /Nov 07, 2026/);

    const declined = formatExcuseNotification(
      "declined",
      "2026-11-07",
      "CS 101",
      "Missing physician stamp"
    );
    assert.equal(declined.kind, "excuse_declined");
    assert.equal(declined.title, "Excuse Slip Declined: CS 101");
    assert.match(declined.body, /declined/);
    assert.match(declined.body, /Missing physician stamp/);
  });

  it("formatClassRemovedNotification informs enrolled students of deleted class", () => {
    const removed = formatClassRemovedNotification("CS 101", "Data Structures");
    assert.equal(removed.kind, "class_removed");
    assert.equal(removed.title, "Class Removed: CS 101");
    assert.match(removed.body, /"CS 101 - Data Structures" was removed by the instructor/);
  });

  it("formatDropWarningNotification and formatDroppedNotification format drop alerts", () => {
    const warn = formatDropWarningNotification("CS 101", "FDA Exceeded (4 abs)");
    assert.equal(warn.kind, "drop_warning");
    assert.equal(warn.title, "Academic Warning: CS 101");
    assert.match(warn.body, /danger of being dropped from CS 101 \(FDA Exceeded \(4 abs\)\)/);

    const dropped = formatDroppedNotification("CS 101", "Incomplete / NG");
    assert.equal(dropped.kind, "student_dropped");
    assert.equal(dropped.title, "Dropped from Class: CS 101");
    assert.match(dropped.body, /marked as dropped from CS 101/);
    assert.match(dropped.body, /Reason: Incomplete \/ NG/);
  });

  it("isPdfUrlOrFile correctly distinguishes PDF documents from images", () => {
    assert.equal(isPdfUrlOrFile("https://example.com/certificate.pdf"), true);
    assert.equal(isPdfUrlOrFile("https://example.com/certificate.PDF"), true);
    assert.equal(isPdfUrlOrFile("data:application/pdf;base64,JVBERi0xLjc..."), true);
    assert.equal(isPdfUrlOrFile("https://example.com/certificate.png"), false);
    assert.equal(isPdfUrlOrFile("https://example.com/photo.jpeg"), false);
    assert.equal(isPdfUrlOrFile(undefined, { name: "medical.pdf", type: "application/pdf" }), true);
    assert.equal(isPdfUrlOrFile(undefined, { name: "note.jpg", type: "image/jpeg" }), false);
    assert.equal(isPdfUrlOrFile(null, null), false);
  });
});
