/** Opt-in dashboard design fixtures. Never used as an API fallback or business rules. */
export interface SampleWeek {
  week: string;
  present: number;
  late: number;
  absent: number;
  excused: number;
  unrecorded: number;
  missing: number;
  submitted: number;
  graded: number;
  returned: number;
}

export interface SampleClass {
  id: string;
  name: string;
  program: string;
  course: string;
  mentor: string;
  enrolled: number;
  capacity: number;
  health: number | null;
  risk: { supported: number; watch: number; priority: number; unknown: number };
  weeks: SampleWeek[];
}

const definitions = [
  [
    "Foundation A1",
    "Hope English",
    "Foundations",
    "Demo mentor Avery",
    24,
    30,
    88,
  ],
  [
    "Foundation A2",
    "Hope English",
    "Foundations",
    "Demo mentor Avery",
    27,
    30,
    64,
  ],
  [
    "Speaking B1",
    "Hope English",
    "Communication",
    "Demo mentor Morgan",
    18,
    25,
    82,
  ],
  [
    "Speaking B2",
    "Hope English",
    "Communication",
    "Demo mentor Morgan",
    21,
    25,
    73,
  ],
  [
    "Reading C1",
    "Learning Pathways",
    "Reading",
    "Demo mentor Casey",
    22,
    25,
    91,
  ],
  [
    "Reading C2",
    "Learning Pathways",
    "Reading",
    "Demo mentor Casey",
    20,
    25,
    57,
  ],
  [
    "Writing D1",
    "Learning Pathways",
    "Writing",
    "Demo mentor Quinn",
    17,
    20,
    79,
  ],
  [
    "Writing D2",
    "Learning Pathways",
    "Writing",
    "Demo mentor Quinn",
    12,
    20,
    null,
  ],
] as const;

export const sampleClasses: SampleClass[] = definitions.map((row, index) => {
  const [name, program, course, mentor, enrolled, capacity, health] = row;
  const priority = index === 5 ? 4 : index === 1 ? 3 : 1;
  const watch = index === 1 || index === 5 ? 5 : 2;
  const unknown = index === 7 ? 5 : 1;
  return {
    id: `sample-class-${index + 1}`,
    name,
    program,
    course,
    mentor,
    enrolled,
    capacity,
    health,
    risk: {
      priority,
      watch,
      unknown,
      supported: enrolled - priority - watch - unknown,
    },
    weeks: Array.from({ length: 8 }, (_, week) => {
      const slipping = index === 1 || index === 5;
      const opportunities = enrolled * 2;
      const absent = Math.round(
        opportunities * (slipping ? 0.08 + week * 0.018 : 0.06),
      );
      const late = 3 + (index % 3);
      const excused = 2;
      const unrecorded = index === 7 ? 6 : 2;
      const missing = Math.round(
        enrolled * (slipping ? 0.1 + week * 0.022 : 0.08),
      );
      const submitted = slipping ? 5 : 2;
      const graded = 2;
      return {
        week: new Date(Date.UTC(2026, 7, 10 + week * 7))
          .toISOString()
          .slice(0, 10),
        present: opportunities - absent - late - excused - unrecorded,
        late,
        absent,
        excused,
        unrecorded,
        missing,
        submitted,
        graded,
        returned: enrolled - missing - submitted - graded,
      };
    }),
  };
});

export const sampleSupport = [
  {
    name: "Demo learner Alex",
    classId: "sample-class-2",
    level: "Priority",
    reason: "Repeated absences and missing work",
    evidence: "3 absent sessions · 2 missing assignments",
  },
  {
    name: "Demo learner Jordan",
    classId: "sample-class-6",
    level: "Priority",
    reason: "Attendance has fallen over four weeks",
    evidence: "4 absent sessions · attendance declining",
  },
  {
    name: "Demo learner Taylor",
    classId: "sample-class-4",
    level: "Watch",
    reason: "Assignment engagement needs follow-up",
    evidence: "2 missing assignments · 1 submitted late",
  },
  {
    name: "Demo learner Riley",
    classId: "sample-class-8",
    level: "Unknown",
    reason: "Not enough recorded evidence",
    evidence: "6 unrecorded attendance opportunities in class",
  },
] as const;

export function percentage(
  numerator: number,
  denominator: number,
): number | null {
  return denominator > 0
    ? Math.round((numerator / denominator) * 1000) / 10
    : null;
}

export function selectSampleClasses(
  program: string,
  course: string,
): SampleClass[] {
  return sampleClasses.filter(
    (item) =>
      (!program || item.program === program) &&
      (!course || item.course === course),
  );
}

export function aggregateWeeks(classes: SampleClass[], count: number) {
  return sampleClasses[0].weeks.slice(-count).map((template) => {
    const sum: SampleWeek = {
      ...template,
      present: 0,
      late: 0,
      absent: 0,
      excused: 0,
      unrecorded: 0,
      missing: 0,
      submitted: 0,
      graded: 0,
      returned: 0,
    };
    for (const item of classes) {
      const week = item.weeks.find((entry) => entry.week === template.week)!;
      for (const key of [
        "present",
        "late",
        "absent",
        "excused",
        "unrecorded",
        "missing",
        "submitted",
        "graded",
        "returned",
      ] as const)
        sum[key] += week[key];
    }
    const recorded = sum.present + sum.late + sum.absent + sum.excused;
    const due = sum.missing + sum.submitted + sum.graded + sum.returned;
    return {
      ...sum,
      attendance: percentage(sum.present + sum.late, recorded),
      coverage: percentage(recorded, recorded + sum.unrecorded),
      completion: percentage(due - sum.missing, due),
      due,
    };
  });
}

/** Vietnam-local date only, matching session API dates without browser timezone drift. */
export function vietnamDate(now = new Date()): string {
  return new Date(now.getTime() + 7 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

export function dateLabel(date: string, short = false): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: short ? "short" : "long",
    ...(short ? {} : { year: "numeric" }),
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

export function comparisonRows(
  classes: SampleClass[],
  level: "Class" | "Course" | "Program",
  weeks: number,
) {
  const groups = new Map<string, SampleClass[]>();
  for (const item of classes) {
    const key =
      level === "Class"
        ? item.id
        : level === "Course"
          ? `${item.program}/${item.course}`
          : item.program;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.entries()].map(([id, group]) => {
    const totals = aggregateWeeks(group, weeks);
    const recorded = totals.reduce(
      (sum, item) =>
        sum + item.present + item.late + item.absent + item.excused,
      0,
    );
    const attended = totals.reduce(
      (sum, item) => sum + item.present + item.late,
      0,
    );
    const due = totals.reduce((sum, item) => sum + item.due, 0);
    const latest = totals.at(-1)!;
    const enrolled = group.reduce((sum, item) => sum + item.enrolled, 0);
    const capacity = group.reduce((sum, item) => sum + item.capacity, 0);
    return {
      id,
      name:
        level === "Class"
          ? group[0].name
          : level === "Course"
            ? group[0].course
            : group[0].program,
      context: level === "Class" ? group[0].course : `${group.length} classes`,
      enrolled,
      capacity,
      utilization: percentage(enrolled, capacity),
      attendance: percentage(attended, recorded),
      coverage: percentage(
        recorded,
        recorded + totals.reduce((sum, item) => sum + item.unrecorded, 0),
      ),
      completion: percentage(
        due - totals.reduce((sum, item) => sum + item.missing, 0),
        due,
      ),
      grading: latest.submitted,
      unreleased: latest.graded,
      priority: group.reduce((sum, item) => sum + item.risk.priority, 0),
      group,
    };
  });
}
