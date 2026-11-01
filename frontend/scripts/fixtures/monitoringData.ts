import { vietnamDate } from "@/shared/utils/vietnamTime";
import type {
  AssignmentCounts,
  AttendanceCounts,
  ClassLearning,
  ClassOperation,
  CoordinatorLearning,
  CoordinatorOperations,
  CoordinatorStudentEvidence,
  MonitoringParams,
  StudentLearningEvidence,
} from "@/features/coordinator/types/monitoring";
import type { PagedResponse } from "@/shared/types/api";

/**
 * Explicit opt-in demo fixtures (`?demo=1`) for internal UX testing and
 * customer demos. They mirror the live API contracts exactly, so swapping to
 * real data only means switching the demo flag off. Scope filters (program /
 * course) are intentionally not applied; period and paging are.
 */

const programs = [
  { id: 1, name: "Hope English 2026" },
  { id: 2, name: "Hope School English Development 2026" },
];
const courses: Record<string, number> = {
  "Academic Writing & Reading": 11,
  "Elementary English": 12,
  "Pre-Intermediate Grammar": 13,
  "Communication B1": 14,
  "Communication B2": 15,
  "Listening Lab": 16,
  "Speaking Studio": 17,
  "IELTS Foundation": 18,
  "Grammar Essentials": 19,
};
const mentorIds: Record<string, number> = {
  "Mentor Alex Nguyen": 101,
  "Mentor Hana Tran": 102,
  "Mentor Daniel Do": 103,
  "Mentor Bao Pham": 104,
  "Mentor Tam Vo": 105,
};

const iso = (date: Date) => date.toISOString().slice(0, 10);
function currentMonday() {
  const d = new Date(`${vietnamDate()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
}

function paginate<T>(all: T[], number: number, size: number): PagedResponse<T> {
  const totalPages = Math.max(1, Math.ceil(all.length / size));
  const pageNumber = Math.min(Math.max(number, 1), totalPages);
  return {
    items: all.slice((pageNumber - 1) * size, pageNumber * size),
    pageNumber,
    pageSize: size,
    totalCount: all.length,
    totalPages,
    hasPreviousPage: pageNumber > 1,
    hasNextPage: pageNumber < totalPages,
  };
}

/* ───────────────────────────── Operations ───────────────────────────── */

type OpsRow = [
  name: string,
  course: string,
  program: 0 | 1,
  seats: number,
  capacity: number,
  mentor: string | null,
  hasPeriod: boolean,
  sessions: number,
  upcoming: number,
  status: "InProgress" | "Upcoming",
];
const opsRows: OpsRow[] = [
  [
    "AWR-01",
    "Academic Writing & Reading",
    0,
    24,
    25,
    "Mentor Alex Nguyen",
    true,
    18,
    11,
    "InProgress",
  ],
  [
    "ELE-01",
    "Elementary English",
    0,
    22,
    25,
    "Mentor Hana Tran",
    true,
    20,
    12,
    "InProgress",
  ],
  [
    "ELE-02",
    "Elementary English",
    0,
    25,
    25,
    "Mentor Hana Tran",
    true,
    20,
    12,
    "InProgress",
  ],
  [
    "PRE-01",
    "Pre-Intermediate Grammar",
    0,
    19,
    20,
    "Mentor Daniel Do",
    true,
    16,
    9,
    "InProgress",
  ],
  [
    "PRE-02",
    "Pre-Intermediate Grammar",
    0,
    12,
    20,
    "Mentor Bao Pham",
    true,
    16,
    9,
    "InProgress",
  ],
  [
    "COM-B1-A",
    "Communication B1",
    1,
    15,
    15,
    "Mentor Alex Nguyen",
    true,
    14,
    7,
    "InProgress",
  ],
  [
    "COM-B1-B",
    "Communication B1",
    1,
    9,
    15,
    "Mentor Tam Vo",
    true,
    14,
    7,
    "InProgress",
  ],
  [
    "COM-B2-A",
    "Communication B2",
    1,
    11,
    15,
    "Mentor Daniel Do",
    true,
    12,
    8,
    "InProgress",
  ],
  [
    "IEL-01",
    "IELTS Foundation",
    0,
    6,
    20,
    "Mentor Tam Vo",
    true,
    6,
    6,
    "Upcoming",
  ],
  ["COM-B2-B", "Communication B2", 1, 4, 15, null, true, 0, 0, "Upcoming"],
  [
    "LST-01",
    "Listening Lab",
    1,
    7,
    15,
    "Mentor Bao Pham",
    false,
    0,
    0,
    "Upcoming",
  ],
  ["SPK-01", "Speaking Studio", 1, 0, 15, null, false, 0, 0, "Upcoming"],
  ["GRM-01", "Grammar Essentials", 0, 3, 20, null, true, 0, 0, "Upcoming"],
];

export function demoOperations(scope: MonitoringParams): CoordinatorOperations {
  const classes: ClassOperation[] = opsRows.map((row, index) => ({
    classId: 9000 + index,
    name: row[0],
    courseId: courses[row[1]],
    courseName: row[1],
    programId: programs[row[2]].id,
    programName: programs[row[2]].name,
    status: row[9],
    enrollmentSeats: row[3],
    capacity: row[4],
    mentorName: row[5],
    missingMentor: row[5] === null,
    missingPeriod: !row[6],
    missingSessions: row[7] === 0,
    isTeachingSetupComplete: row[5] !== null && Boolean(row[6]) && row[7] > 0,
    sessions: row[7],
    nonCancelledSessions: row[7],
    upcomingSessions: row[8],
  }));
  const load = new Map<string, { classes: number; seats: number }>();
  for (const item of classes) {
    if (!item.mentorName) continue;
    const entry = load.get(item.mentorName) ?? { classes: 0, seats: 0 };
    entry.classes += 1;
    entry.seats += item.enrollmentSeats;
    load.set(item.mentorName, entry);
  }
  const seats = classes.reduce((sum, item) => sum + item.enrollmentSeats, 0);
  const inProgressClasses = classes.filter((c) => c.status === "InProgress");
  const upcomingClasses = classes.filter((c) => c.status === "Upcoming");
  return {
    asOfUtc: new Date().toISOString(),
    operationalClasses: classes.length,
    inProgressClasses: inProgressClasses.length,
    inProgressMissingSetup: inProgressClasses.filter(
      (c) => !c.isTeachingSetupComplete,
    ).length,
    upcomingClasses: upcomingClasses.length,
    upcomingMissingSetup: upcomingClasses.filter(
      (c) => !c.isTeachingSetupComplete,
    ).length,
    teachingSetupCompleteCount: classes.filter((c) => c.isTeachingSetupComplete)
      .length,
    enrollmentSeats: seats,
    inProgressSeats: inProgressClasses.reduce(
      (sum, c) => sum + c.enrollmentSeats,
      0,
    ),
    upcomingSeats: upcomingClasses.reduce(
      (sum, c) => sum + c.enrollmentSeats,
      0,
    ),
    uniqueStudents: Math.round(seats * 0.93),
    capacity: classes.reduce((sum, item) => sum + item.capacity, 0),
    mentorAssigned: classes.filter((c) => !c.missingMentor).length,
    scheduleConfigured: classes.filter(
      (c) => !c.missingPeriod && c.sessions > 0,
    ).length,
    missingPeriod: classes.filter((c) => c.missingPeriod).length,
    withoutSessions: classes.filter((c) => c.sessions === 0).length,
    upcomingSessions: 96,
    completedSessions: 54,
    cancelledSessions: 5,
    classes: paginate(classes, scope.pageNumber, scope.pageSize),
    mentorLoad: [...load.entries()]
      .sort((a, b) => b[1].classes - a[1].classes || b[1].seats - a[1].seats)
      .slice(0, 5)
      .map(([name, entry]) => ({
        mentorId: mentorIds[name],
        name,
        classes: entry.classes,
        enrollmentSeats: entry.seats,
      })),
  };
}

/* ───────────────────────────── Learning ───────────────────────────── */

const weekAttendance: AttendanceCounts[] = [
  [148, 12, 18, 6, 4],
  [152, 10, 15, 5, 3],
  [139, 14, 24, 7, 6],
  [156, 9, 14, 4, 2],
  [143, 16, 21, 8, 5],
  [161, 11, 12, 5, 3],
  [168, 10, 11, 4, 2],
  [94, 7, 9, 2, 38],
].map(([present, late, absent, excused, unrecorded]) => ({
  present,
  late,
  absent,
  excused,
  unrecorded,
}));
const weekAssignments: AssignmentCounts[] = [
  [14, 9, 3, 62],
  [11, 12, 4, 70],
  [19, 8, 2, 58],
  [9, 14, 5, 76],
  [16, 11, 3, 64],
  [8, 17, 6, 81],
  [7, 21, 8, 74],
  [5, 26, 12, 31],
].map(([missing, awaitingGrade, unreleased, returned]) => ({
  missing,
  awaitingGrade,
  unreleased,
  returned,
}));

function sumAttendance(list: AttendanceCounts[]): AttendanceCounts {
  return list.reduce(
    (a, b) => ({
      present: a.present + b.present,
      late: a.late + b.late,
      absent: a.absent + b.absent,
      excused: a.excused + b.excused,
      unrecorded: a.unrecorded + b.unrecorded,
    }),
    { present: 0, late: 0, absent: 0, excused: 0, unrecorded: 0 },
  );
}
function sumAssignments(list: AssignmentCounts[]): AssignmentCounts {
  return list.reduce(
    (a, b) => ({
      missing: a.missing + b.missing,
      awaitingGrade: a.awaitingGrade + b.awaitingGrade,
      unreleased: a.unreleased + b.unreleased,
      returned: a.returned + b.returned,
    }),
    { missing: 0, awaitingGrade: 0, unreleased: 0, returned: 0 },
  );
}

const att = (
  present: number,
  late: number,
  absent: number,
  excused: number,
  unrecorded: number,
): AttendanceCounts => ({ present, late, absent, excused, unrecorded });
const work = (
  missing: number,
  awaitingGrade: number,
  unreleased: number,
  returned: number,
): AssignmentCounts => ({ missing, awaitingGrade, unreleased, returned });

const learningRows: Array<
  [string, string, 0 | 1, AttendanceCounts, AssignmentCounts]
> = [
  [
    "AWR-01",
    "Academic Writing & Reading",
    0,
    att(168, 12, 10, 4, 2),
    work(3, 8, 2, 41),
  ],
  ["COM-B1-A", "Communication B1", 1, att(96, 9, 8, 3, 1), work(4, 5, 1, 30)],
  ["COM-B1-B", "Communication B1", 1, att(84, 11, 16, 5, 8), work(9, 6, 3, 18)],
  ["COM-B2-A", "Communication B2", 1, att(72, 8, 7, 2, 3), work(2, 7, 4, 24)],
  [
    "ELE-01",
    "Elementary English",
    0,
    att(180, 14, 22, 8, 6),
    work(7, 10, 3, 44),
  ],
  ["ELE-02", "Elementary English", 0, att(190, 10, 9, 5, 2), work(2, 9, 2, 52)],
  ["IEL-01", "IELTS Foundation", 0, att(24, 3, 2, 1, 14), work(1, 4, 5, 6)],
  [
    "PRE-01",
    "Pre-Intermediate Grammar",
    0,
    att(120, 10, 14, 6, 5),
    work(5, 6, 2, 36),
  ],
  [
    "PRE-02",
    "Pre-Intermediate Grammar",
    0,
    att(70, 9, 21, 4, 9),
    work(11, 4, 1, 15),
  ],
];

export function demoLearning(scope: MonitoringParams): CoordinatorLearning {
  const monday = currentMonday();
  const count = scope.weeks;
  const from = new Date(monday);
  from.setUTCDate(from.getUTCDate() - 7 * (count - 1));
  const trendAttendance = weekAttendance.slice(-count);
  const trendAssignments = weekAssignments.slice(-count);
  const classes: ClassLearning[] = learningRows.map((row, index) => ({
    currentMentorName: null,
    classId: 9000 + index,
    name: row[0],
    courseName: row[1],
    programName: programs[row[2]].name,
    attendance: row[3],
    assignments: row[4],
  }));
  const assignments = sumAssignments(trendAssignments);
  return {
    asOfUtc: new Date().toISOString(),
    fromDate: iso(from),
    toDate: vietnamDate(),
    attendance: sumAttendance(trendAttendance),
    assignments,
    trend: trendAttendance.map((attendance, index) => {
      const week = new Date(monday);
      week.setUTCDate(week.getUTCDate() - 7 * (count - 1 - index));
      return {
        weekStart: iso(week),
        attendance,
        assignments: trendAssignments[index],
      };
    }),
    classes: paginate(classes, scope.pageNumber, scope.pageSize),
    awaitingGrade: 38,
    unreleased: 17,
    mentorQueue: [
      {
        mentorId: 102,
        name: "Mentor Hana Tran",
        awaitingGrade: 14,
        unreleased: 4,
      },
      {
        mentorId: 101,
        name: "Mentor Alex Nguyen",
        awaitingGrade: 9,
        unreleased: 6,
      },
      {
        mentorId: 103,
        name: "Mentor Daniel Do",
        awaitingGrade: 7,
        unreleased: 3,
      },
      { mentorId: 105, name: "Mentor Tam Vo", awaitingGrade: 5, unreleased: 2 },
      {
        mentorId: 104,
        name: "Mentor Bao Pham",
        awaitingGrade: 3,
        unreleased: 2,
      },
    ],
    eligibilityNote:
      "Demo data: fictional counts generated for UX review. Live evidence only includes ended sessions with retained attendance and due assignments.",
  };
}

/* ───────────────────────── Student evidence ───────────────────────── */

const studentNames = [
  "Demo learner An Nguyen",
  "Demo learner Khoi Tran",
  "Demo learner Vy Le",
  "Demo learner Huy Pham",
  "Demo learner Lan Hoang",
  "Demo learner Han Dang",
  "Demo learner Tuan Bui",
  "Demo learner Linh Vu",
  "Demo learner Son Ngo",
  "Demo learner Chi Do",
  "Demo learner Nam Huynh",
  "Demo learner Anh Phan",
  "Demo learner Phuc Duong",
];

export function demoStudents(
  scope: MonitoringParams,
): CoordinatorStudentEvidence {
  const monday = currentMonday();
  const from = new Date(monday);
  from.setUTCDate(from.getUTCDate() - 7 * (scope.weeks - 1));
  const rows: StudentLearningEvidence[] = studentNames
    .flatMap((name, index) =>
      [index % learningRows.length, (index * 3 + 2) % learningRows.length]
        .filter((value, i, list) => list.indexOf(value) === i)
        .map((classIndex, slot) => {
          const seed = index * 2 + slot;
          const cls = learningRows[classIndex];
          return {
            studentId: 7000 + index,
            name,
            classId: 9000 + classIndex,
            className: cls[0],
            courseName: cls[1],
            programName: programs[cls[2]].name,
            attendance: att(
              15 - (seed % 6),
              seed % 3,
              (seed * 7) % 5,
              seed % 2,
              seed % 4 === 0 ? 3 : seed % 3 === 0 ? 1 : 0,
            ),
            assignments: work(
              (seed * 3) % 4,
              seed % 3,
              seed % 2,
              6 - (seed % 4),
            ),
          };
        }),
    )
    .sort(
      (a, b) =>
        b.attendance.absent - a.attendance.absent ||
        b.assignments.missing - a.assignments.missing ||
        a.name.localeCompare(b.name),
    );
  return {
    asOfUtc: new Date().toISOString(),
    fromDate: iso(from),
    toDate: vietnamDate(),
    students: paginate(rows, scope.pageNumber, scope.pageSize),
    eligibilityNote:
      "Demo data: fictional learners, not linked to real accounts. Unknown attendance is never converted into absence or risk.",
  };
}
