"use client";

import React from "react";
import { InstructorHub } from "@/components/instructor-hub";
import { usePortal } from "@/components/portal-shell";

export default function InstructorClassesPage() {
  const { classes, isLoadingClasses, classesError, createClass, deleteClass, openClass } =
    usePortal();

  return (
    <InstructorHub
      activeTab="classes"
      classes={classes}
      isLoading={isLoadingClasses}
      errorMessage={classesError}
      onCreateClass={createClass}
      onDeleteClass={deleteClass}
      onOpenClass={openClass}
    />
  );
}
