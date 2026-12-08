import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  FolderKanban,
  GraduationCap,
} from "lucide-react";
import { DolphinSpinner } from "@/components/common/DolphinMascot";
import { Badge } from "@/components/ui";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { useTranslation } from "@/shared/i18n";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import type {
  AssistantLanguage,
  ClassAssistantDraftEdit,
  ClassAssistantNotice,
  ClassAssistantPayload,
  CourseLevel,
  DraftChoice,
} from "../types";
import { editForChoice } from "../hooks/useClassAssistant";
import { groupSlots } from "../utils/draftFormat";
import MentorSearchResults from "./MentorSearchResults";
import ScheduleEditor from "./ScheduleEditor";
import SessionsPreview from "./SessionsPreview";
import {
  DraftCardShell,
  DraftFooter,
  DraftNotices,
  DraftRow,
  EditActions,
  footerKey,
  inputClass,
  type DraftNoticeAction,
} from "./draftCardParts";

type EditableRow =
  | "programName"
  | "programDates"
  | "courseName"
  | "courseLevel"
  | "name"
  | "dates"
  | "schedule"
  | "capacity"
  | "mentor";

const LEVELS: CourseLevel[] = ["Beginner", "Elementary", "Intermediate"];

function SectionHeader({
  icon: Icon,
  title,
  tag,
  isNew,
}: {
  icon: typeof GraduationCap;
  title: string;
  tag: string;
  isNew: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2 bg-surface-muted/55 px-3.5 py-2">
      <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-ink">
        <Icon
          size={13}
          className="shrink-0 text-brand-600"
          aria-hidden="true"
        />
        <span className="truncate">{title}</span>
      </div>
      <Badge tone={isNew ? "info" : "neutral"}>{tag}</Badge>
    </div>
  );
}

/**
 * Unified summary & confirmation table shown once the assistant finishes collecting all details
 * across an optional new Program, optional new Course, and new Class. Supports inline edits
 * before final 1-click atomic creation.
 */
export default function AssistantReviewCard({
  payload,
  conversationId,
  language,
  busy,
  confirming,
  variant = "card",
  headerRight,
  onEdit,
  onConfirm,
  onMentorPickerChange,
}: {
  payload: ClassAssistantPayload;
  /** The conversation the mentor search reads its availability from. */
  conversationId: number | null;
  language: AssistantLanguage;
  busy: boolean;
  confirming: boolean;
  variant?: "card" | "panel";
  headerRight?: React.ReactNode;
  onEdit(edit: ClassAssistantDraftEdit): Promise<boolean>;
  onConfirm: () => void;
  /** Tells the chat that the mentor picker is open, so it does not draw the same buttons in the log. */
  onMentorPickerChange?: (open: boolean) => void;
}) {
  const { t } = useTranslation("classAssistant");
  const { draft, program, course } = payload;
  const [editing, setEditing] = useState<EditableRow | null>(null);
  const [programName, setProgramName] = useState("");
  const [programStart, setProgramStart] = useState("");
  const [programEnd, setProgramEnd] = useState("");
  const [courseName, setCourseName] = useState("");
  const [className, setClassName] = useState("");
  const [classStart, setClassStart] = useState("");
  const [classEnd, setClassEnd] = useState("");
  const [capacity, setCapacity] = useState("");

  const [mentorLoading, setMentorLoading] = useState(false);
  const [mentorSearch, setMentorSearch] = useState("");
  const mentorTerm = mentorSearch.trim();
  const mentorQueryTerm = useDebounce(mentorTerm, 250);
  const bodyRef = useRef<HTMLDivElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const mentorFocused = useRef(false);
  const [mentorPrev, setMentorPrev] = useState<{
    id: number | null;
    deferred: boolean;
  }>({ id: null, deferred: false });

  const locked = busy || confirming;
  const mentorChoices = payload.choices.filter(
    (choice) => choice.field === "mentor",
  );
  const mentorEditing = editing === "mentor";

  useEffect(() => {
    onMentorPickerChange?.(mentorEditing);
  }, [mentorEditing, onMentorPickerChange]);
  useEffect(() => () => onMentorPickerChange?.(false), [onMentorPickerChange]);

  // Focus the first option once the suggestions are there and nothing is running. Without scrolling the page.
  useEffect(() => {
    if (!mentorEditing || mentorLoading || locked || mentorFocused.current)
      return;
    const first = pickerRef.current?.querySelector<HTMLButtonElement>(
      "button:not(:disabled)",
    );
    if (!first) return;
    mentorFocused.current = true;
    first.focus({ preventScroll: true });
  }, [mentorEditing, mentorLoading, locked]);

  // Keep the picker inside the card's own scroll area; only that area moves, never the chat or the page.
  useEffect(() => {
    if (!mentorEditing) return;
    const body = bodyRef.current;
    const picker = pickerRef.current;
    if (!body || !picker) return;
    const bodyBox = body.getBoundingClientRect();
    const box = picker.getBoundingClientRect();
    if (box.bottom > bodyBox.bottom)
      body.scrollTop += box.bottom - bodyBox.bottom;
    else if (box.top < bodyBox.top) body.scrollTop -= bodyBox.top - box.top;
  }, [mentorEditing, mentorLoading, mentorChoices.length]);

  // Keep any newly opened inline row editor visible inside the card's scroll area and focus its input.
  useEffect(() => {
    if (!editing || editing === "mentor") return;
    const body = bodyRef.current;
    if (!body) return;
    const editor = body.querySelector<HTMLElement>("[data-row-editing='true']");
    if (!editor) return;
    const bodyBox = body.getBoundingClientRect();
    const box = editor.getBoundingClientRect();
    if (box.bottom > bodyBox.bottom)
      body.scrollTop += box.bottom - bodyBox.bottom + 20;
    else if (box.top < bodyBox.top)
      body.scrollTop -= bodyBox.top - box.top + 28;
    editor
      .querySelector<HTMLInputElement>("input")
      ?.focus({ preventScroll: true });
  }, [editing]);
  const isNewProgram =
    Boolean(program) &&
    (payload.creatingProgram || payload.target === "Program");
  const isNewCourse =
    Boolean(course) && (payload.creatingCourse || payload.target === "Course");
  const hasClassSection =
    payload.target === "Class" || Boolean(payload.isBundle);
  const hasCourseSection = isNewCourse || hasClassSection;
  const hasProgramSection = isNewProgram || hasCourseSection;

  const effectiveProgramName =
    program?.name ?? course?.programName ?? draft.programName;
  const effectiveProgramStart =
    program?.startDate ?? draft.programStart ?? null;
  const effectiveProgramEnd = program?.endDate ?? draft.programEnd ?? null;
  const effectiveCourseName = course?.name ?? draft.courseName;

  const close = () => setEditing(null);
  const apply = async (edit: ClassAssistantDraftEdit) => {
    if (await onEdit(edit)) close();
  };

  const open = (row: EditableRow) => {
    setProgramName(effectiveProgramName ?? "");
    setProgramStart(effectiveProgramStart ?? "");
    setProgramEnd(effectiveProgramEnd ?? "");
    setCourseName(effectiveCourseName ?? "");
    setClassName(draft.name ?? "");
    setClassStart(draft.startDate ?? "");
    setClassEnd(draft.endDate ?? "");
    setCapacity(String(draft.capacity));
    setEditing(row);
  };

  const openMentorPicker = async () => {
    setMentorPrev({ id: draft.mentorId, deferred: draft.mentorDeferred });
    setMentorSearch("");
    mentorFocused.current = false;
    setMentorLoading(true);
    setEditing("mentor");
    const ok = await onEdit({ reaskMentor: true });
    setMentorLoading(false);
    if (!ok) setEditing((current) => (current === "mentor" ? null : current));
  };
  const pickMentor = (choice: DraftChoice) => void apply(editForChoice(choice));
  const pickSearchedMentor = (mentorId: number) => void apply({ mentorId });
  // From the search box, the arrow moves into the list below it (suggestions or search results).
  const focusFirstMentor = () =>
    pickerRef.current
      ?.querySelector<HTMLButtonElement>(
        "[data-mentor-list] button:not(:disabled)",
      )
      ?.focus({ preventScroll: true });
  const chooseMentorLater = () =>
    void apply(editForChoice({ field: "mentorLater", value: "", label: "" }));
  const cancelMentorPicker = () => {
    const prev = mentorPrev;
    if (prev.id !== null) void apply({ mentorId: prev.id });
    else if (prev.deferred) void apply({ mentorDeferred: true });
    else close();
  };

  const saveProgramName = () => {
    const next = programName.trim();
    if (next === (effectiveProgramName ?? "")) return close();
    void apply({ programName: next });
  };
  const saveProgramDates = () => {
    const edit: ClassAssistantDraftEdit = {};
    if (programStart !== (effectiveProgramStart ?? ""))
      edit.programStartDate = programStart;
    if (programEnd !== (effectiveProgramEnd ?? ""))
      edit.programEndDate = programEnd;
    if (!Object.keys(edit).length) return close();
    void apply(edit);
  };
  const saveCourseName = () => {
    const next = courseName.trim();
    if (next === (effectiveCourseName ?? "")) return close();
    void apply({ newCourseName: next });
  };
  const chooseCourseLevel = (level: CourseLevel) => {
    if (level === course?.level) return close();
    void apply({ courseLevel: level });
  };
  const saveClassName = () => {
    const next = className.trim();
    if (next === (draft.name ?? "")) return close();
    void apply({ name: next });
  };
  const saveClassDates = () => {
    const edit: ClassAssistantDraftEdit = {};
    if (classStart !== (draft.startDate ?? "")) edit.startDate = classStart;
    if (classEnd !== (draft.endDate ?? "")) edit.endDate = classEnd;
    if (!Object.keys(edit).length) return close();
    void apply(edit);
  };
  const saveCapacity = () => {
    const next = Number(capacity);
    if (next === draft.capacity) return close();
    void apply({ capacity: next });
  };

  const programDatesValid =
    Boolean(programStart) && Boolean(programEnd) && programEnd >= programStart;
  const classDatesValid =
    Boolean(classStart) && Boolean(classEnd) && classEnd >= classStart;
  const capacityValue = Number(capacity);
  const capacityValid =
    Number.isInteger(capacityValue) &&
    capacityValue >= 1 &&
    capacityValue <= 200;

  const groups = groupSlots(draft.slots);
  const mentorText =
    draft.mentorName ??
    (draft.pendingMentorText
      ? t("draft.pendingMentor", { text: draft.pendingMentorText })
      : draft.mentorDeferred || payload.canConfirm
        ? t("draft.mentorLater")
        : draft.mentorId
          ? t("draft.mentorChosen")
          : t("draft.notSet"));
  const willGenerate = payload.canConfirm && draft.mentorId !== null;

  const cardTitle = payload.isBundle
    ? t("review.bundleTitle")
    : payload.target === "Program"
      ? t("draft.programTitle")
      : payload.target === "Course"
        ? t("draft.courseTitle")
        : t("review.classTitle");

  const cardIcon = payload.isBundle
    ? ClipboardCheck
    : payload.target === "Program"
      ? FolderKanban
      : payload.target === "Course"
        ? BookOpen
        : GraduationCap;

  const confirmLabel = payload.isBundle
    ? t("review.confirmBundle")
    : payload.target === "Program"
      ? t("draft.createProgram")
      : payload.target === "Course"
        ? t("draft.createCourse")
        : t("review.confirmClass");

  const footerText = !payload.canConfirm
    ? t(footerKey(payload.canConfirm, payload.missing.length, payload.notices))
    : hasClassSection && !willGenerate
      ? t("draft.noSessionsYet")
      : t("draft.ready");

  const resolvedNoticeCodes = new Set(
    (payload.notices ?? [])
      .map(
        (notice, index) => notice.code ?? payload.issues?.[index]?.code ?? null,
      )
      .filter((code): code is string => Boolean(code)),
  );
  const hasDuplicateProgram = resolvedNoticeCodes.has("duplicate_program_name");
  const hasDuplicateCourse = resolvedNoticeCodes.has("duplicate_course_name");
  const hasDuplicateClass = resolvedNoticeCodes.has("duplicate_class_name");

  const useExistingProgramChoice = payload.choices.find(
    (choice) =>
      choice.field === "useExisting" && choice.value.startsWith("program:"),
  );
  const useExistingCourseChoice = payload.choices.find(
    (choice) =>
      choice.field === "useExisting" && choice.value.startsWith("course:"),
  );
  const applyDatesChoice = payload.choices.find(
    (choice) => choice.field === "applyDates",
  );

  const noticeScope = (
    notice: ClassAssistantNotice,
    index: number,
  ): string | null => {
    const code = notice.code ?? payload.issues?.[index]?.code ?? null;
    if (
      code === "duplicate_program_name" ||
      code === "program_name_too_long" ||
      code === "program_end_before_start" ||
      code === "program_description_too_long" ||
      code === "hope_school_link_too_long" ||
      code === "program_not_found" ||
      code === "program_ambiguous" ||
      code === "program_closed" ||
      code === "program_dates_missing"
    )
      return t("review.sectionProgram");
    if (
      code === "duplicate_course_name" ||
      code === "course_name_too_long" ||
      code === "course_goal_too_long" ||
      code === "course_description_too_long" ||
      code === "course_level_unclear" ||
      code === "course_not_found" ||
      code === "course_ambiguous"
    )
      return t("review.sectionCourse");
    if (hasClassSection) return t("review.sectionClass");
    return null;
  };

  const noticeActions = (
    notice: ClassAssistantNotice,
    index: number,
  ): DraftNoticeAction[] => {
    const code = notice.code ?? payload.issues?.[index]?.code ?? null;
    const actions: DraftNoticeAction[] = [];
    switch (code) {
      case "duplicate_class_name":
      case "name_invalid":
        if (hasClassSection) {
          actions.push({
            label: t("draft.noticeActions.renameClass"),
            icon: "edit",
            onClick: () => open("name"),
          });
        }
        break;
      case "duplicate_course_name":
        if (useExistingCourseChoice) {
          actions.push({
            label: t("draft.noticeActions.useExistingCourse"),
            icon: "use",
            onClick: () => void apply(editForChoice(useExistingCourseChoice)),
          });
        }
        if (isNewCourse) {
          actions.push({
            label: t("draft.noticeActions.renameCourse"),
            icon: "edit",
            onClick: () => open("courseName"),
          });
        }
        break;
      case "course_name_too_long":
        if (isNewCourse) {
          actions.push({
            label: t("draft.noticeActions.renameCourse"),
            icon: "edit",
            onClick: () => open("courseName"),
          });
        }
        break;
      case "duplicate_program_name":
        if (useExistingProgramChoice) {
          actions.push({
            label: t("draft.noticeActions.useExistingProgram"),
            icon: "use",
            onClick: () => void apply(editForChoice(useExistingProgramChoice)),
          });
        }
        if (isNewProgram) {
          actions.push({
            label: t("draft.noticeActions.renameProgram"),
            icon: "edit",
            onClick: () => open("programName"),
          });
        }
        break;
      case "program_name_too_long":
        if (isNewProgram) {
          actions.push({
            label: t("draft.noticeActions.renameProgram"),
            icon: "edit",
            onClick: () => open("programName"),
          });
        }
        break;
      case "dates_outside_program":
        if (applyDatesChoice) {
          actions.push({
            label: t("draft.noticeActions.applySuggestedDates"),
            icon: "use",
            onClick: () => void apply(editForChoice(applyDatesChoice)),
          });
        }
        if (hasClassSection) {
          actions.push({
            label: t("draft.noticeActions.editDates"),
            icon: "edit",
            onClick: () => open("dates"),
          });
        }
        break;
      case "end_before_start":
      case "sessions_in_past":
      case "no_sessions_in_period":
        if (hasClassSection) {
          actions.push({
            label: t("draft.noticeActions.editDates"),
            icon: "edit",
            onClick: () => open("dates"),
          });
        }
        break;
      case "slot_not_in_timetable":
      case "schedule_invalid":
        if (hasClassSection) {
          actions.push({
            label: t("draft.noticeActions.editSchedule"),
            icon: "edit",
            onClick: () => open("schedule"),
          });
        }
        break;
      case "mentor_conflict":
        if (hasClassSection) {
          actions.push({
            label: t("draft.noticeActions.changeMentor"),
            icon: "edit",
            onClick: () => void openMentorPicker(),
          });
        }
        break;
      case "capacity_out_of_range":
        if (hasClassSection) {
          actions.push({
            label: t("draft.noticeActions.editCapacity"),
            icon: "edit",
            onClick: () => open("capacity"),
          });
        }
        break;
      default:
        break;
    }
    return actions;
  };

  return (
    <DraftCardShell
      label={cardTitle}
      title={cardTitle}
      icon={cardIcon}
      canConfirm={payload.canConfirm}
      notices={payload.notices}
      variant={variant}
      headerRight={headerRight}
    >
      <div
        ref={bodyRef}
        className={cn(
          "divide-y divide-line overflow-y-auto overscroll-contain",
          variant === "panel" ? "min-h-0 flex-1" : "max-h-[min(360px,46dvh)]",
        )}
      >
        {hasProgramSection ? (
          <div>
            {payload.target !== "Program" ? (
              <SectionHeader
                icon={FolderKanban}
                title={t("review.sectionProgram")}
                tag={
                  isNewProgram
                    ? t("review.tagNewDraft")
                    : t("review.tagExisting")
                }
                isNew={isNewProgram}
              />
            ) : null}
            <dl className="m-0 divide-y divide-line/70 px-3.5">
              <DraftRow
                label={t("draft.programName")}
                editLabel={t("draft.edit", { field: t("draft.programName") })}
                onEdit={
                  isNewProgram
                    ? () => open("programName")
                    : isNewCourse
                      ? () => void apply({ reaskProgram: true })
                      : undefined
                }
                editing={editing === "programName"}
                disabled={locked}
              >
                {editing === "programName" ? (
                  <div data-row-editing="true">
                    <input
                      value={programName}
                      maxLength={200}
                      aria-label={t("draft.programName")}
                      onChange={(event) => setProgramName(event.target.value)}
                      className={inputClass}
                    />
                    <EditActions
                      busy={locked}
                      canSave={programName.trim().length > 0}
                      onSave={saveProgramName}
                      onCancel={close}
                    />
                  </div>
                ) : effectiveProgramName ? (
                  <span className="inline-flex flex-wrap items-center gap-1.5 font-medium text-ink">
                    <span>{effectiveProgramName}</span>
                    {isNewProgram && hasDuplicateProgram ? (
                      <Badge tone="warning">{t("draft.duplicateBadge")}</Badge>
                    ) : null}
                  </span>
                ) : (
                  <span className="text-ink-subtle">{t("draft.notSet")}</span>
                )}
              </DraftRow>
              {isNewProgram ||
              (effectiveProgramStart && effectiveProgramEnd) ? (
                <DraftRow
                  label={t("draft.programPeriod")}
                  editLabel={t("draft.edit", {
                    field: t("draft.programPeriod"),
                  })}
                  onEdit={isNewProgram ? () => open("programDates") : undefined}
                  editing={editing === "programDates"}
                  disabled={locked}
                >
                  {editing === "programDates" ? (
                    <div data-row-editing="true">
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-xs text-ink-muted">
                          {t("draft.startDate")}
                          <input
                            type="date"
                            value={programStart}
                            onChange={(event) =>
                              setProgramStart(event.target.value)
                            }
                            className={cn(inputClass, "mt-1")}
                          />
                        </label>
                        <label className="text-xs text-ink-muted">
                          {t("draft.endDate")}
                          <input
                            type="date"
                            value={programEnd}
                            min={programStart || undefined}
                            onChange={(event) =>
                              setProgramEnd(event.target.value)
                            }
                            className={cn(inputClass, "mt-1")}
                          />
                        </label>
                      </div>
                      <EditActions
                        busy={locked}
                        canSave={programDatesValid}
                        onSave={saveProgramDates}
                        onCancel={close}
                      />
                    </div>
                  ) : effectiveProgramStart && effectiveProgramEnd ? (
                    `${formatDate(effectiveProgramStart)} – ${formatDate(effectiveProgramEnd)}`
                  ) : (
                    <span className="text-ink-subtle">{t("draft.notSet")}</span>
                  )}
                </DraftRow>
              ) : null}
              {program?.hopeSchoolLink ? (
                <DraftRow
                  label={t("draft.hopeSchoolLink")}
                  editLabel=""
                  disabled={locked}
                >
                  <span className="break-all text-xs">
                    {program.hopeSchoolLink}
                  </span>
                </DraftRow>
              ) : null}
              {program?.description ? (
                <DraftRow
                  label={t("draft.description")}
                  editLabel=""
                  disabled={locked}
                >
                  <span className="whitespace-pre-wrap text-xs">
                    {program.description}
                  </span>
                </DraftRow>
              ) : null}
            </dl>
          </div>
        ) : null}

        {hasCourseSection ? (
          <div>
            {payload.target !== "Course" ? (
              <SectionHeader
                icon={BookOpen}
                title={t("review.sectionCourse")}
                tag={
                  isNewCourse
                    ? t("review.tagNewActive")
                    : t("review.tagExisting")
                }
                isNew={isNewCourse}
              />
            ) : null}
            <dl className="m-0 divide-y divide-line/70 px-3.5">
              <DraftRow
                label={t("draft.courseName")}
                editLabel={t("draft.edit", { field: t("draft.courseName") })}
                onEdit={
                  isNewCourse
                    ? () => open("courseName")
                    : () => void apply({ reaskCourse: true })
                }
                editing={editing === "courseName"}
                disabled={locked}
              >
                {editing === "courseName" ? (
                  <div data-row-editing="true">
                    <input
                      value={courseName}
                      maxLength={200}
                      aria-label={t("draft.courseName")}
                      onChange={(event) => setCourseName(event.target.value)}
                      className={inputClass}
                    />
                    <EditActions
                      busy={locked}
                      canSave={courseName.trim().length > 0}
                      onSave={saveCourseName}
                      onCancel={close}
                    />
                  </div>
                ) : effectiveCourseName ? (
                  <span className="inline-flex flex-wrap items-center gap-1.5 font-medium text-ink">
                    <span>{effectiveCourseName}</span>
                    {isNewCourse && hasDuplicateCourse ? (
                      <Badge tone="warning">{t("draft.duplicateBadge")}</Badge>
                    ) : null}
                  </span>
                ) : (
                  <span className="text-ink-subtle">{t("draft.notSet")}</span>
                )}
              </DraftRow>
              {isNewCourse && course ? (
                <>
                  <DraftRow
                    label={t("draft.level")}
                    editLabel={t("draft.edit", { field: t("draft.level") })}
                    onEdit={() => open("courseLevel")}
                    editing={editing === "courseLevel"}
                    disabled={locked}
                  >
                    {editing === "courseLevel" ? (
                      <div data-row-editing="true" className="space-y-2">
                        <div className="flex flex-wrap gap-1.5">
                          {LEVELS.map((level) => (
                            <button
                              key={level}
                              type="button"
                              disabled={locked}
                              onClick={() => chooseCourseLevel(level)}
                              className={cn(
                                "h-8 cursor-pointer rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40",
                                course.level === level
                                  ? "border-brand-600 bg-brand-600 text-white"
                                  : "border-line bg-surface text-ink-muted hover:bg-surface-hover hover:text-ink",
                              )}
                            >
                              {t(`levels.${level}`)}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={close}
                          disabled={locked}
                          className="cursor-pointer text-xs font-semibold text-ink-muted hover:underline"
                        >
                          {t("draft.cancel")}
                        </button>
                      </div>
                    ) : course.level ? (
                      t(`levels.${course.level}`)
                    ) : (
                      <span className="text-ink-subtle">
                        {t("draft.notSet")}
                      </span>
                    )}
                  </DraftRow>
                  {course.goal ? (
                    <DraftRow
                      label={t("draft.courseGoal")}
                      editLabel=""
                      disabled={locked}
                    >
                      <span className="whitespace-pre-wrap text-xs">
                        {course.goal}
                      </span>
                    </DraftRow>
                  ) : null}
                  {course.description ? (
                    <DraftRow
                      label={t("draft.description")}
                      editLabel=""
                      disabled={locked}
                    >
                      <span className="whitespace-pre-wrap text-xs">
                        {course.description}
                      </span>
                    </DraftRow>
                  ) : null}
                </>
              ) : null}
            </dl>
          </div>
        ) : null}

        {hasClassSection ? (
          <div>
            <SectionHeader
              icon={GraduationCap}
              title={t("review.sectionClass")}
              tag={t("review.tagNewUpcoming")}
              isNew
            />
            <dl className="m-0 divide-y divide-line/70 px-3.5">
              <DraftRow
                label={t("draft.name")}
                editLabel={t("draft.edit", { field: t("draft.name") })}
                onEdit={() => open("name")}
                editing={editing === "name"}
                disabled={locked}
              >
                {editing === "name" ? (
                  <div data-row-editing="true">
                    <input
                      value={className}
                      maxLength={200}
                      aria-label={t("draft.name")}
                      placeholder={t("draft.namePlaceholder")}
                      onChange={(event) => setClassName(event.target.value)}
                      className={inputClass}
                    />
                    <EditActions
                      busy={locked}
                      canSave
                      onSave={saveClassName}
                      onCancel={close}
                    />
                  </div>
                ) : draft.name ? (
                  <span className="inline-flex flex-wrap items-center gap-1.5 font-medium text-ink">
                    <span>
                      {draft.name}{" "}
                      {draft.nameIsTemplate ? (
                        <span className="font-normal text-ink-muted">
                          {t("draft.automatic")}
                        </span>
                      ) : null}
                    </span>
                    {hasDuplicateClass ? (
                      <Badge tone="warning">{t("draft.duplicateBadge")}</Badge>
                    ) : null}
                  </span>
                ) : (
                  <span className="text-ink-subtle">{t("draft.notSet")}</span>
                )}
              </DraftRow>

              <DraftRow
                label={t("draft.dates")}
                editLabel={t("draft.edit", { field: t("draft.dates") })}
                onEdit={() => open("dates")}
                editing={editing === "dates"}
                disabled={locked}
              >
                {editing === "dates" ? (
                  <div data-row-editing="true">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs text-ink-muted">
                        {t("draft.startDate")}
                        <input
                          type="date"
                          value={classStart}
                          onChange={(event) =>
                            setClassStart(event.target.value)
                          }
                          className={cn(inputClass, "mt-1")}
                        />
                      </label>
                      <label className="text-xs text-ink-muted">
                        {t("draft.endDate")}
                        <input
                          type="date"
                          value={classEnd}
                          min={classStart || undefined}
                          onChange={(event) => setClassEnd(event.target.value)}
                          className={cn(inputClass, "mt-1")}
                        />
                      </label>
                    </div>
                    <EditActions
                      busy={locked}
                      canSave={classDatesValid}
                      onSave={saveClassDates}
                      onCancel={close}
                    />
                  </div>
                ) : draft.startDate && draft.endDate ? (
                  `${formatDate(draft.startDate)} – ${formatDate(draft.endDate)}`
                ) : (
                  <span className="text-ink-subtle">{t("draft.notSet")}</span>
                )}
              </DraftRow>

              <DraftRow
                label={t("draft.schedule")}
                editLabel={t("draft.edit", { field: t("draft.schedule") })}
                onEdit={() => open("schedule")}
                editing={editing === "schedule"}
                disabled={locked}
              >
                {editing === "schedule" ? (
                  <div data-row-editing="true">
                    <ScheduleEditor
                      draft={draft}
                      busy={locked}
                      onCancel={close}
                      onSave={(edit) => void apply(edit)}
                    />
                  </div>
                ) : groups.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {groups.map((group, index) => {
                      const days = group.days
                        .map((day) => t(`days.short.${day}`))
                        .join(", ");
                      const time =
                        group.start && group.end
                          ? `${group.start}–${group.end}`
                          : (group.start ?? t("draft.noTime"));
                      return (
                        <span
                          key={`${index}-${days}-${time}`}
                          className="inline-flex items-center rounded-lg border border-line bg-surface-muted px-2 py-0.5 text-xs font-medium text-ink"
                        >
                          {days} · {time}
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <span className="text-ink-subtle">{t("draft.notSet")}</span>
                )}
              </DraftRow>

              <DraftRow
                label={t("draft.mentor")}
                editLabel={t("draft.edit", { field: t("draft.mentor") })}
                onEdit={() => void openMentorPicker()}
                editing={mentorEditing}
                disabled={locked}
              >
                {mentorEditing ? (
                  <div
                    ref={pickerRef}
                    role="group"
                    aria-label={t("draft.mentorPicker")}
                    onKeyDown={(event) => {
                      if (event.key !== "Escape" || locked) return;
                      event.preventDefault();
                      event.stopPropagation();
                      cancelMentorPicker();
                    }}
                  >
                    {mentorLoading ? (
                      <p
                        role="status"
                        className="m-0 inline-flex items-center gap-2 text-xs font-medium text-ink-muted"
                      >
                        <DolphinSpinner size={14} className="text-brand-600" />
                        {t("draft.mentorLoading")}
                      </p>
                    ) : (
                      <>
                        <input
                          type="search"
                          value={mentorSearch}
                          disabled={locked}
                          maxLength={100}
                          autoComplete="off"
                          placeholder={t("draft.mentorSearchPlaceholder")}
                          aria-label={t("draft.mentorSearchLabel")}
                          onChange={(event) =>
                            setMentorSearch(event.target.value)
                          }
                          onKeyDown={(event) => {
                            if (event.key !== "ArrowDown") return;
                            event.preventDefault();
                            focusFirstMentor();
                          }}
                          className={cn(inputClass, "mb-2 max-w-xs")}
                        />
                        {mentorTerm && conversationId !== null ? (
                          <MentorSearchResults
                            conversationId={conversationId}
                            language={language}
                            term={mentorTerm}
                            queryTerm={mentorQueryTerm}
                            locked={locked}
                            currentId={mentorPrev.id}
                            onPick={pickSearchedMentor}
                          />
                        ) : mentorChoices.length ? (
                          <ul
                            data-mentor-list
                            className="m-0 flex list-none flex-wrap gap-1.5 p-0"
                          >
                            {mentorChoices.map((choice) => {
                              const current =
                                mentorPrev.id !== null &&
                                String(mentorPrev.id) === choice.value;
                              return (
                                <li key={choice.value}>
                                  <button
                                    type="button"
                                    disabled={locked}
                                    aria-current={current ? "true" : undefined}
                                    onClick={() => pickMentor(choice)}
                                    className={cn(
                                      "cursor-pointer rounded-xl border px-3 py-1.5 text-left text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40",
                                      current
                                        ? "border-brand-500 bg-brand-50 text-brand-800"
                                        : "border-line-dark bg-surface text-ink hover:border-brand-400 hover:bg-surface-hover",
                                    )}
                                  >
                                    {choice.label}
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        ) : (
                          <p
                            role="status"
                            className="m-0 text-xs font-medium text-ink-muted"
                          >
                            {t("draft.mentorNone")}
                          </p>
                        )}
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={locked}
                            onClick={chooseMentorLater}
                            className="cursor-pointer whitespace-nowrap rounded-xl border border-dashed border-line-dark bg-surface px-3 py-1 text-xs font-medium text-ink-muted transition-colors hover:border-brand-400 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {t("draft.mentorLaterOption")}
                          </button>
                          <button
                            type="button"
                            disabled={locked}
                            onClick={cancelMentorPicker}
                            className="cursor-pointer text-xs font-semibold text-ink-muted hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                          >
                            {t("draft.cancel")}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ) : draft.mentorId ? (
                  mentorText
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <span>{mentorText}</span>
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => void openMentorPicker()}
                      className="cursor-pointer rounded-lg border border-brand-400/70 bg-brand-50/70 px-2 py-0.5 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {t("draft.pickMentorNow")}
                    </button>
                  </div>
                )}
              </DraftRow>

              <DraftRow
                label={t("draft.capacity")}
                editLabel={t("draft.edit", { field: t("draft.capacity") })}
                onEdit={() => open("capacity")}
                editing={editing === "capacity"}
                disabled={locked}
              >
                {editing === "capacity" ? (
                  <div data-row-editing="true">
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={capacity}
                      aria-label={t("draft.capacity")}
                      onChange={(event) => setCapacity(event.target.value)}
                      className={inputClass}
                    />
                    <EditActions
                      busy={locked}
                      canSave={capacityValid}
                      onSave={saveCapacity}
                      onCancel={close}
                    />
                  </div>
                ) : (
                  draft.capacity
                )}
              </DraftRow>

              {payload.canConfirm ? (
                <DraftRow
                  label={t("review.sessionsPreview")}
                  editLabel=""
                  disabled={locked}
                >
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 text-xs font-semibold",
                      willGenerate ? "text-emerald-700" : "text-ink-muted",
                    )}
                  >
                    {willGenerate ? (
                      <CheckCircle2 size={13} aria-hidden="true" />
                    ) : null}
                    {willGenerate
                      ? t("draft.willGenerate", {
                          count: draft.sessionsPreviewCount ?? 0,
                        })
                      : t("draft.noSessionsYet")}
                  </span>
                  {willGenerate && draft.sessionsPreview?.length ? (
                    <SessionsPreview
                      sessions={draft.sessionsPreview}
                      total={draft.sessionsPreviewCount ?? 0}
                    />
                  ) : null}
                </DraftRow>
              ) : null}
            </dl>
          </div>
        ) : null}
      </div>

      <DraftNotices
        notices={payload.notices}
        actionsFor={noticeActions}
        scopeFor={noticeScope}
        disabled={locked}
      />

      <DraftFooter
        text={footerText}
        canConfirm={payload.canConfirm}
        locked={locked}
        confirming={confirming}
        createLabel={confirmLabel}
        onConfirm={onConfirm}
      />
    </DraftCardShell>
  );
}
