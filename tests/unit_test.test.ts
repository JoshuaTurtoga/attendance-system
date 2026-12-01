import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mapRosterRow, type RosterRow } from "../src/lib/data/roster.ts";
import { validateScoreInput } from "../src/lib/grades/gradebook-engine.ts";
import { calculateEffectiveAbsencesWithSessions } from "../src/lib/attendance/session-engine.ts";

describe("Todo List Features (Drop Status, TPS Validation, At-Risk FDA)", () => {
  it("mapRosterRow maps drop status, timestamp, and reason", () => {
    const row: RosterRow = {
      id: "r1",
      class_id: "c1",
      user_id: "u1",
      student_number: "2024-0001",
      last_name: "Abad",
      first_name: "Juan",
      middle_initial: "D.",
      program: "BSCS",
      academic_level: "3rd Year",
      avatar_url: null,
      is_dropped: true,
      dropped_at: "2026-12-01T00:00:00Z",
      drop_reason: "FDA Exceeded",
    };

    const mapped = mapRosterRow(row);
    assert.equal(mapped.isDropped, true);
    assert.equal(mapped.droppedAt, "2026-12-01T00:00:00Z");
    assert.equal(mapped.dropReason, "FDA Exceeded");

    const activeMapped = mapRosterRow({
      ...row,
      is_dropped: false,
      dropped_at: null,
      drop_reason: null,
    });
    assert.equal(activeMapped.isDropped, false);
    assert.equal(activeMapped.droppedAt, undefined);
    assert.equal(activeMapped.dropReason, undefined);
  });

  it("validateScoreInput distinguishes blank (null) from 0 and enforces TPS bounds", () => {
    const blank = validateScoreInput("", 50);
    assert.equal(blank.valid, true);
    assert.equal(blank.score, null);

    const zero = validateScoreInput("0", 50);
    assert.equal(zero.valid, true);
    assert.equal(zero.score, 0);

    const overMax = validateScoreInput("51", 50);
    assert.equal(overMax.valid, false);
  });

  it("calculateEffectiveAbsencesWithSessions flags WARNING and FDA_RISK accurately", () => {
    // 3 lates = 1 effective absence, plus 2 absences = 3 effective absences (warning near limit 4)
    const nearLimit = calculateEffectiveAbsencesWithSessions(
      [
        { status: "L", sessionType: "regular" },
        { status: "L", sessionType: "regular" },
        { status: "L", sessionType: "regular" },
        { status: "A", sessionType: "regular" },
        { status: "A", sessionType: "regular" },
      ],
      4
    );
    assert.equal(nearLimit.effectiveAbsences, 3);
    assert.equal(nearLimit.isWarning, true);
    assert.equal(nearLimit.isFDA, false);

    // Exempt holiday absences do not count toward FDA
    const withHoliday = calculateEffectiveAbsencesWithSessions(
      [
        { status: "A", sessionType: "holiday" },
        { status: "A", sessionType: "regular" },
      ],
      4
    );
    assert.equal(withHoliday.effectiveAbsences, 1);
    assert.equal(withHoliday.isFDA, false);
  });
});
