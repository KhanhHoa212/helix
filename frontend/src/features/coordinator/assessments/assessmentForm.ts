import {
  fromVietnamDateTimeInput,
  toVietnamDateTimeInput,
} from "@/shared/utils/vietnamTime";

type FormError =
  | "assessments:titleRequired"
  | "assessments:titleLimit"
  | "assessments:timeLimitRange"
  | "assessments:questionCountRange"
  | "assessments:invalidDeadline";
export function validateAssessmentForm(value: {
  title: string;
  timeLimit: number;
  deadline: string;
  questionCount?: number | "";
  available?: number;
}): Partial<
  Record<"title" | "timeLimit" | "deadline" | "questionCount", FormError>
> {
  const errors: ReturnType<typeof validateAssessmentForm> = {};
  if (!value.title.trim()) errors.title = "assessments:titleRequired";
  else if (value.title.length > 255) errors.title = "assessments:titleLimit";
  if (
    !Number.isInteger(value.timeLimit) ||
    value.timeLimit < 1 ||
    value.timeLimit > 480
  )
    errors.timeLimit = "assessments:timeLimitRange";
  if (value.deadline && !fromVietnamDateTimeInput(value.deadline))
    errors.deadline = "assessments:invalidDeadline";
  // An empty draw count intentionally creates a draft without drawing questions.
  if (
    value.questionCount !== undefined &&
    value.questionCount !== "" &&
    (!Number.isInteger(value.questionCount) ||
      value.questionCount < 1 ||
      value.questionCount > Math.min(500, value.available ?? 500))
  )
    errors.questionCount = "assessments:questionCountRange";
  return errors;
}

/** The native editor uses minutes. Keep the original server precision if untouched. */
export function assessmentDeadlineForSave(
  value: string,
  original: string | null,
): string | null {
  if (!value) return null;
  return original && value === toVietnamDateTimeInput(original).slice(0, 16)
    ? original
    : fromVietnamDateTimeInput(value);
}
