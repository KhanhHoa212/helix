/** Mirrors the class assistant DTOs of the backend. Enums are PascalCase strings. */
export type AssistantMessageRole = "User" | "Assistant" | "System";
export type AssistantMessageKind =
  | "Text"
  | "DraftEdit"
  | "Error"
  | "ClassCreated"
  | "ProgramCreated"
  | "CourseCreated";
export type AssistantConversationStatus = "Drafting" | "Completed";
/** Which thing the draft is assembling. */
export type DraftTarget = "Class" | "Course" | "Program";
export type CourseLevel = "Beginner" | "Elementary" | "Intermediate";
export type DraftField =
  | "Course"
  | "Schedule"
  | "Dates"
  | "ProgramName"
  | "ProgramDates"
  | "CourseProgram"
  | "CourseName"
  | "CourseLevel";
export type DayOfWeekName =
  | "Sunday"
  | "Monday"
  | "Tuesday"
  | "Wednesday"
  | "Thursday"
  | "Friday"
  | "Saturday";
export type AssistantLanguage = "vi" | "en";

/** Sent with a manual schedule edit: both times are required ("HH:mm:ss"). */
export interface ClassAssistantSlot {
  day: DayOfWeekName;
  start: string;
  end: string;
}

/** In the draft card: the times may still be empty. */
export interface ClassAssistantDraftSlot {
  day: DayOfWeekName;
  start: string | null;
  end: string | null;
}

export interface DraftIssue {
  code: string;
  args: Record<string, string>;
  blocking: boolean;
}

export interface DraftChoice {
  field:
    | "course"
    | "mentor"
    | "mentorLater"
    | "slot"
    | "applyDates"
    | "program"
    | "newProgram"
    | "newCourse"
    | "level"
    | "useExisting"
    | "continue"
    | "finish"
    | "browsePrograms"
    | "backToStep";
  value: string;
  label: string;
}

export interface ClassAssistantDraft {
  courseId: number | null;
  courseName: string | null;
  programName: string | null;
  name: string | null;
  nameIsTemplate: boolean;
  startDate: string | null;
  endDate: string | null;
  slots: ClassAssistantDraftSlot[];
  mentorId: number | null;
  mentorName: string | null;
  mentorDeferred: boolean;
  capacity: number;
  sessionsPreviewCount: number | null;
  /** The first planned sessions in date order (capped by the server), only when dates and slots are complete. */
  sessionsPreview?: ClassAssistantSessionPreview[] | null;
  pendingMentorText?: string | null;
  programStart?: string | null;
  programEnd?: string | null;
}

/** One planned session: a date ("2026-12-08") and times of day ("19:00:00"). */
export interface ClassAssistantSessionPreview {
  date: string;
  start: string;
  end: string;
}

export interface ProgramDraft {
  name: string | null;
  startDate: string | null;
  endDate: string | null;
  description: string | null;
  hopeSchoolLink: string | null;
}

export interface CourseDraft {
  programId: number | null;
  programName: string | null;
  name: string | null;
  level: CourseLevel | null;
  goal: string | null;
  description: string | null;
}

export interface ClassAssistantNotice {
  text: string;
  blocking: boolean;
  code?: string | null;
}

export interface ClassAssistantPayload {
  draft: ClassAssistantDraft;
  missing: DraftField[];
  issues: DraftIssue[];
  choices: DraftChoice[];
  askMentor: boolean;
  canConfirm: boolean;
  /** Absent on drafts stored before notices existed. */
  notices: ClassAssistantNotice[] | null;
  /** Absent on payloads stored before targets existed: those are class payloads. */
  target: DraftTarget;
  program: ProgramDraft | null;
  course: CourseDraft | null;
  /** Set while a yes/no question about the next step is open: there is no draft card then. */
  awaiting: DraftTarget | null;
  isBundle?: boolean;
  creatingProgram?: boolean;
  creatingCourse?: boolean;
}

export interface ClassCreatedPayload {
  classId: number | null;
  className: string;
  sessionsCount: number;
  mentorDeferred: boolean;
  createdProgramId?: number | null;
  createdProgramName?: string | null;
  createdCourseId?: number | null;
  createdCourseName?: string | null;
}

/** Payload of the message written when a program or a course was created: what it is and the yes/no buttons. */
export interface CreatedItemPayload {
  kind: DraftTarget;
  id: number | null;
  name: string;
  choices: DraftChoice[];
}

export interface ClassAssistantMessage {
  id: number;
  role: AssistantMessageRole;
  kind: AssistantMessageKind;
  content: string;
  payload: ClassAssistantPayload | null;
  classCreated: ClassCreatedPayload | null;
  createdItem: CreatedItemPayload | null;
  feedback: 1 | -1 | null;
  createdAt: string;
  clientMessageId: string | null;
}

export interface ClassAssistantTurn {
  status: AssistantConversationStatus;
  conversationId: number;
  version: string;
  userMessage: ClassAssistantMessage;
  assistantMessage: ClassAssistantMessage;
}

/** What a running turn is doing, as the server reports it. It never carries user text. */
export interface AssistantProgress {
  step: "Thinking" | "ToolStarted" | "Saving";
  /** For ToolStarted: a tool name from a fixed list, or "unknown". */
  tool?: string;
  hop?: number;
}

/** A direct change to the draft. An omitted field means "unchanged". */
export interface ClassAssistantDraftEdit {
  courseId?: number;
  name?: string;
  startDate?: string;
  endDate?: string;
  slots?: ClassAssistantSlot[];
  mentorId?: number;
  mentorDeferred?: boolean;
  capacity?: number;
  reaskCourse?: boolean;
  reaskMentor?: boolean;
  /** "HH:mm-HH:mm", from a time-slot button. */
  applySlot?: string;
  programId?: number;
  programName?: string;
  programStartDate?: string;
  programEndDate?: string;
  newCourseName?: string;
  courseLevel?: CourseLevel;
  /** Go up one step: the program name (empty when it is not known yet). */
  createProgram?: string;
  createCourse?: string;
  /** "program:12" or "course:7". */
  useExisting?: string;
  reaskProgram?: boolean;
  /** The answers to the yes/no question after a program or course was created. */
  continueNext?: boolean;
  finish?: boolean;
  browsePrograms?: boolean;
  backToStep?: "course" | "class";
}

export interface ClassAssistantDraftUpdated {
  conversationId: number;
  version: string;
  editMessage: ClassAssistantMessage | null;
  /** The template reply that follows a move to another step. */
  assistantMessage: ClassAssistantMessage | null;
}

export interface ClassAssistantConversationSummary {
  id: number;
  title: string | null;
  status: AssistantConversationStatus;
  createdClassId: number | null;
  createdClassRemoved: boolean;
  lastMessageAt: string;
}

export interface ClassAssistantConversation {
  currentPayload?: ClassAssistantPayload | null;
  id: number;
  title: string | null;
  status: AssistantConversationStatus;
  version: string;
  createdClassId: number | null;
  createdClassRemoved: boolean;
  messages: ClassAssistantMessage[];
  createdProgramId: number | null;
  createdCourseId: number | null;
  createdProgramRemoved: boolean;
  createdCourseRemoved: boolean;
}

export interface ClassAssistantConfirmResult {
  conversationId: number;
  version: string;
  classId: number;
  className: string;
  sessionsCount: number;
  mentorDeferred: boolean;
  systemMessage: ClassAssistantMessage;
  createdProgramId?: number | null;
  createdProgramName?: string | null;
  createdCourseId?: number | null;
  createdCourseName?: string | null;
}

/** Result of creating a program or a course. */
export interface ClassAssistantCreatedResult {
  conversationId: number;
  version: string;
  createdId: number;
  name: string;
  systemMessage: ClassAssistantMessage;
}

/** A vote moves the conversation's version: take the new one with the message. */
export interface ClassAssistantFeedbackResult {
  message: ClassAssistantMessage;
  version: string;
}

export interface ClassAssistantStats {
  days: number;
  conversations: number;
  classesCreated: number;
  completionRate: number;
  averageResponseSeconds: number | null;
  aiErrors: number;
  inputTokens: number;
  outputTokens: number;
  thumbsUp: number;
  thumbsDown: number;
  positiveRate: number | null;
  programsCreated: number;
  coursesCreated: number;
}

export type ClassAssistantTurnPath =
  | "Agent"
  | "Interpreter"
  | "InterpreterFallback";

/** One Vietnam-local day. Records are counted on the day they were created. */
export interface ClassAssistantDailyPoint {
  date: string;
  conversationsStarted: number;
  programsCreated: number;
  coursesCreated: number;
  classesCreated: number;
  turns: number;
  failedTurns: number;
}

export interface ClassAssistantModelRow {
  path: ClassAssistantTurnPath;
  model: string | null;
  promptVersion: string | null;
  turns: number;
  succeeded: number;
  successRate: number;
  averageLatencySeconds: number | null;
  p95LatencySeconds: number | null;
  inputTokens: number;
  outputTokens: number;
  averageToolHops: number | null;
  fallbackModelTurns: number;
}

export interface ClassAssistantErrorRow {
  errorCode: string;
  count: number;
}

/** The Admin report. Counts, timings and tokens only: no chat content. */
export interface ClassAssistantReport {
  days: number;
  periodStart: string;
  summary: ClassAssistantStats;
  previous: ClassAssistantStats;
  daily: ClassAssistantDailyPoint[];
  byModel: ClassAssistantModelRow[];
  errors: ClassAssistantErrorRow[];
  feedback: {
    thumbsUp: number;
    thumbsDown: number;
    positiveRate: number | null;
  };
  metricsSince: string | null;
}

export interface ClassAssistantUserUsage {
  userId: number;
  fullName: string;
  role: string;
  conversations: number;
  programsCreated: number;
  coursesCreated: number;
  classesCreated: number;
  turns: number;
  failedTurns: number;
  thumbsUp: number;
  thumbsDown: number;
  lastUsedAt: string;
}

/** One mentor in the search of the review card. `conflict` explains why a busy mentor cannot take the class. */
export interface ClassAssistantMentorOption {
  id: number;
  fullName: string;
  available: boolean;
  conflict: string | null;
  activeClassCount: number;
}
