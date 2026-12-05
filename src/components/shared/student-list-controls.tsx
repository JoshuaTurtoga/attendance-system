"use client";

import React from "react";
import type {
  StudentFilterOption,
  StudentSortOption,
} from "@/lib/roster/list-filter-engine";
import { Search, ArrowUpDown, Filter } from "lucide-react";

interface StudentListControlsProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  sortBy: StudentSortOption;
  onSortChange: (sort: StudentSortOption) => void;
  filterBy: StudentFilterOption;
  onFilterChange: (filter: StudentFilterOption) => void;
  placeholder?: string;
}

export function StudentListControls({
  searchQuery,
  onSearchChange,
  sortBy,
  onSortChange,
  filterBy,
  onFilterChange,
  placeholder = "Search student name, ID, program...",
}: StudentListControlsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-56 shrink-0">
        <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={placeholder}
          className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-zinc-200/90 bg-white w-full focus:outline-none focus:ring-2 focus:ring-[#7C1D26]/30 font-medium"
        />
      </div>

      <div className="flex items-center gap-1.5">
        <ArrowUpDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
        <select
          aria-label="Sort students"
          value={sortBy}
          onChange={(e) => onSortChange(e.target.value as StudentSortOption)}
          className="px-2.5 py-1.5 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-700 focus:outline-none focus:ring-2 focus:ring-[#7C1D26]/30 cursor-pointer"
        >
          <option value="name-asc">Name (A–Z)</option>
          <option value="name-desc">Name (Z–A)</option>
          <option value="id-asc">Student ID</option>
          <option value="program-asc">Program</option>
        </select>
      </div>

      <div className="flex items-center gap-1.5">
        <Filter className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
        <select
          aria-label="Filter students"
          value={filterBy}
          onChange={(e) => onFilterChange(e.target.value as StudentFilterOption)}
          className="px-2.5 py-1.5 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-700 focus:outline-none focus:ring-2 focus:ring-[#7C1D26]/30 cursor-pointer"
        >
          <option value="all">All Students</option>
          <option value="active">Active Only</option>
          <option value="dropped">Dropped Only</option>
          <option value="linked">Linked Accounts</option>
          <option value="unlinked">Unlinked Accounts</option>
        </select>
      </div>
    </div>
  );
}
