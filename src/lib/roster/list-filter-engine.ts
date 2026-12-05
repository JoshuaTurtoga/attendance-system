import type { RosterStudent } from "../../types/index.ts";

export type StudentSortOption =
  | "name-asc"
  | "name-desc"
  | "id-asc"
  | "program-asc";

export type StudentFilterOption =
  | "all"
  | "active"
  | "dropped"
  | "linked"
  | "unlinked";

export interface FilterAndSortStudentsOptions {
  searchQuery?: string;
  sortBy?: StudentSortOption;
  filterBy?: StudentFilterOption;
}

/**
 * Filters and sorts roster students uniformly across Roster, Attendance, and Grades lists.
 */
export function filterAndSortStudents<T extends RosterStudent>(
  students: T[],
  options: FilterAndSortStudentsOptions = {}
): T[] {
  const { searchQuery = "", sortBy = "name-asc", filterBy = "all" } = options;
  const q = searchQuery.trim().toLowerCase();

  const filtered = students.filter((s) => {
    if (filterBy === "active" && s.isDropped) return false;
    if (filterBy === "dropped" && !s.isDropped) return false;
    if (filterBy === "linked" && !s.userId) return false;
    if (filterBy === "unlinked" && Boolean(s.userId)) return false;

    if (!q) return true;
    const full = `${s.lastName} ${s.firstName} ${s.middleInitial || ""} ${s.studentNumber} ${s.program} ${s.academicLevel}`.toLowerCase();
    return full.includes(q);
  });

  return [...filtered].sort((a, b) => {
    if (sortBy === "name-desc") {
      const diff = b.lastName.localeCompare(a.lastName);
      return diff !== 0 ? diff : b.firstName.localeCompare(a.firstName);
    }
    if (sortBy === "id-asc") {
      return a.studentNumber.localeCompare(b.studentNumber);
    }
    if (sortBy === "program-asc") {
      const diff = a.program.localeCompare(b.program);
      return diff !== 0 ? diff : a.lastName.localeCompare(b.lastName);
    }
    const diff = a.lastName.localeCompare(b.lastName);
    return diff !== 0 ? diff : a.firstName.localeCompare(b.firstName);
  });
}
