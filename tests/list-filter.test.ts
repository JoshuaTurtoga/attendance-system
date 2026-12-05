import test from "node:test";
import assert from "node:assert/strict";
import type { RosterStudent } from "../src/types/index.ts";
import {
  filterAndSortStudents,
  type StudentSortOption,
  type StudentFilterOption,
} from "../src/lib/roster/list-filter-engine.ts";

const sampleStudents: RosterStudent[] = [
  {
    id: "1",
    classId: "c1",
    studentNumber: "2024-0003",
    lastName: "Zeta",
    firstName: "Ana",
    program: "BSIT",
    academicLevel: "2nd Year",
    userId: "u1",
    isDropped: false,
  },
  {
    id: "2",
    classId: "c1",
    studentNumber: "2024-0001",
    lastName: "Aquino",
    firstName: "Sofia",
    program: "BSCS",
    academicLevel: "3rd Year",
    isDropped: true,
    dropReason: "Dropped",
  },
  {
    id: "3",
    classId: "c1",
    studentNumber: "2024-0002",
    lastName: "Bautista",
    firstName: "Clara",
    program: "BSCS",
    academicLevel: "1st Year",
    userId: "u3",
    isDropped: false,
  },
];

test("List Filter Engine: sorts by name-asc, name-desc, id-asc, and program-asc", () => {
  const byNameAsc = filterAndSortStudents(sampleStudents, { sortBy: "name-asc" });
  assert.deepEqual(byNameAsc.map((s) => s.lastName), ["Aquino", "Bautista", "Zeta"]);

  const byNameDesc = filterAndSortStudents(sampleStudents, { sortBy: "name-desc" });
  assert.deepEqual(byNameDesc.map((s) => s.lastName), ["Zeta", "Bautista", "Aquino"]);

  const byIdAsc = filterAndSortStudents(sampleStudents, { sortBy: "id-asc" });
  assert.deepEqual(byIdAsc.map((s) => s.studentNumber), ["2024-0001", "2024-0002", "2024-0003"]);

  const byProg = filterAndSortStudents(sampleStudents, { sortBy: "program-asc" });
  assert.deepEqual(byProg.map((s) => s.lastName), ["Aquino", "Bautista", "Zeta"]);
});

test("List Filter Engine: filters by status (active/dropped/linked/unlinked) and search query", () => {
  assert.equal(
    filterAndSortStudents(sampleStudents, { filterBy: "active" }).length,
    2
  );
  assert.equal(
    filterAndSortStudents(sampleStudents, { filterBy: "dropped" }).length,
    1
  );
  assert.equal(
    filterAndSortStudents(sampleStudents, { filterBy: "linked" }).length,
    2
  );
  assert.equal(
    filterAndSortStudents(sampleStudents, { filterBy: "unlinked" }).length,
    1
  );

  const searchResult = filterAndSortStudents(sampleStudents, {
    searchQuery: "bautista",
    filterBy: "active" satisfies StudentFilterOption,
    sortBy: "name-asc" satisfies StudentSortOption,
  });
  assert.equal(searchResult.length, 1);
  assert.equal(searchResult[0].id, "3");
});
