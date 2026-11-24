import type { QueryClient } from "@tanstack/react-query";
import { hopeSchoolApi } from "./api/hopeSchoolApi";

/** One student inside one class of the read-only class workspace. */
export interface ReportStudentTarget {
  classId: number;
  studentId: number;
}

/**
 * Query options shared by the student modal and the hover prefetch, so both use the
 * same cache entry (opening the modal after hovering shows the data immediately).
 */
export function reportStudentQuery(
  userId: number | undefined,
  target: ReportStudentTarget,
) {
  return {
    queryKey: [
      "hope-school",
      userId,
      "classes",
      target.classId,
      "student",
      target.studentId,
    ] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      hopeSchoolApi.getClassStudent(target.classId, target.studentId, signal),
    staleTime: 60 * 1000,
  };
}

/** The modal's code, loaded on first use (and on hover/focus intent). */
export const loadReportStudentModal = () =>
  import("./components/ReportStudentModal");

/** Warm both the modal bundle and the student's data while the user points at a name. */
export function prefetchReportStudent(
  queryClient: QueryClient,
  userId: number | undefined,
  target: ReportStudentTarget,
) {
  void loadReportStudentModal();
  void queryClient.prefetchQuery(reportStudentQuery(userId, target));
}

/** Query options of one class (header, slots, figures); shared with hover prefetch. */
export function classQuery(userId: number | undefined, classId: number) {
  return {
    queryKey: ["hope-school", userId, "classes", classId] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      hopeSchoolApi.getClass(classId, signal),
    staleTime: 60 * 1000,
  };
}

/** Query options of one lesson of a class; shared with hover prefetch on the slot list. */
export function classSessionQuery(
  userId: number | undefined,
  classId: number,
  sessionId: number,
) {
  return {
    queryKey: [
      "hope-school",
      userId,
      "classes",
      classId,
      "sessions",
      sessionId,
    ] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      hopeSchoolApi.getClassSession(classId, sessionId, signal),
    staleTime: 60 * 1000,
  };
}

/** Class-wide materials (Materials view of the workspace). */
export function classMaterialsQuery(
  userId: number | undefined,
  classId: number,
) {
  return {
    queryKey: ["hope-school", userId, "classes", classId, "materials"] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      hopeSchoolApi.getClassMaterials(classId, signal),
    staleTime: 60 * 1000,
  };
}

/** Class-wide assignments with per-student results (Assignments view). */
export function classAssignmentsQuery(
  userId: number | undefined,
  classId: number,
) {
  return {
    queryKey: [
      "hope-school",
      userId,
      "classes",
      classId,
      "assignments",
    ] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      hopeSchoolApi.getClassAssignments(classId, signal),
    staleTime: 60 * 1000,
  };
}

/** Classes the representative can switch between (first 100, filtered locally). */
export function classSwitcherQuery(userId: number | undefined) {
  return {
    queryKey: ["hope-school", userId, "class-switcher"] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      hopeSchoolApi.getClasses({ pageNumber: 1, pageSize: 100 }, signal),
    staleTime: 60 * 1000,
  };
}
