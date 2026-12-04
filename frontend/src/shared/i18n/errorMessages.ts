import { formatImportIssue, importErrorKeys } from "./importErrors";
import type { ValidationIssue } from "@/shared/api/apiError";
import { formatNumber } from "./formatting";
import { translate } from "./config";

const errorKeys = {
  ...importErrorKeys,
  SELF_STUDY_UNAVAILABLE: "selfStudy:errors.unavailable",
  SELF_STUDY_NO_CONTENT: "selfStudy:errors.noContent",
  SELF_STUDY_ALREADY_ANSWERED: "selfStudy:errors.alreadyAnswered",
  SELF_STUDY_SESSION_CLOSED: "selfStudy:errors.sessionClosed",
  SELF_STUDY_NOT_ANSWERED: "selfStudy:errors.notAnswered",
  SELF_STUDY_ALREADY_REPORTED: "selfStudy:errors.alreadyReported",
  SELF_STUDY_REPORT_LIMIT: "selfStudy:errors.reportLimit",
  SELF_STUDY_CHANGED: "selfStudy:errors.changed",
  SELF_STUDY_NOTHING_TO_RETRY: "selfStudy:errors.nothingToRetry",
  HTTP_400: "errors:review",
  HTTP_401: "errors:sessionExpired",
  HTTP_403: "errors:forbidden",
  HTTP_404: "errors:notFound",
  HTTP_409: "errors:conflict",
  HTTP_429: "errors:tooMany",
  NETWORK_ERROR: "errors:network",
  ERR_NETWORK: "errors:network",
  CANCELLED: "errors:cancelled",
  UNEXPECTED_ERROR: "errors:unexpected",
  PASSWORD_TOO_SHORT: "auth:passwordMinimum",
  PASSWORD_MISMATCH: "auth:passwordMismatch",
  ACTIVATION_TOKEN_MISSING: "auth:activationTokenMissing",
  RESET_TOKEN_MISSING: "auth:resetTokenMissing",
  GOOGLE_CREDENTIAL_MISSING: "auth:googleCredentialMissing",
  GOOGLE_SIGN_IN_CANCELLED: "auth:googleCancelled",
  AUTH_INVALID_CREDENTIALS: "auth:invalidCredentials",
  AUTH_ACCOUNT_LOCKED: "auth:accountLocked",
  AUTH_GOOGLE_SIGN_IN_UNAVAILABLE: "auth:googleNotProvisioned",
  AUTH_GOOGLE_TOKEN_INVALID: "auth:googleTokenInvalid",
  AUTH_GOOGLE_UNAVAILABLE: "auth:googleTemporarilyUnavailable",
  ACCOUNT_CURRENT_PASSWORD_INCORRECT: "account:errors.currentPasswordIncorrect",
  ACCOUNT_PASSWORD_ATTEMPTS_LOCKED: "account:errors.attemptsLocked",
  ACCOUNT_PASSWORD_UNCHANGED: "account:errors.passwordUnchanged",
  ACCOUNT_PASSWORD_NOT_SET: "account:errors.passwordNotSet",
  ACCOUNT_PASSWORD_ALREADY_SET: "account:errors.passwordAlreadySet",
  ACCOUNT_NAME_MANAGED_BY_SCHOOL: "account:errors.nameManagedBySchool",
  ACCOUNT_AVATAR_INVALID: "account:errors.avatarInvalid",
  ACCOUNT_AVATAR_TOO_LARGE: "account:errors.avatarTooLarge",
  MATERIAL_POPUP_BLOCKED: "academic:classContent.popupBlocked",
  MATERIAL_LINK_UNAVAILABLE: "academic:classContent.linkUnavailable",
  MATERIAL_DOWNLOAD_ONLY: "materials:downloadOnly",
  ATTACHMENT_POPUP_BLOCKED: "academic:classContent.attachmentPopup",
  ATTACHMENT_LINK_UNAVAILABLE: "academic:classContent.attachmentUnavailable",
  USER_EMAIL_EXISTS: "admin:userErrors.emailExists",
  USER_SELF_ROLE_CHANGE: "admin:userErrors.selfRoleChange",
  USER_SELF_STATUS_CHANGE: "admin:userErrors.selfStatusChange",
  USER_LAST_ACTIVE_ADMIN: "admin:userErrors.lastActiveAdmin",
  USER_NO_SIGN_IN_CREDENTIAL: "admin:userErrors.noSignInCredential",
  USER_MENTOR_STILL_TEACHING: "admin:userErrors.mentorStillTeaching",
  USER_STUDENT_STILL_ENROLLED: "admin:userErrors.studentStillEnrolled",
  USER_ACTIVATION_NOT_PENDING: "admin:userErrors.activationNotPending",
  USER_ACTIVATION_RECENTLY_SENT: "admin:userErrors.activationRecentlySent",
  USER_CHANGED: "admin:userErrors.userChanged",
  USER_ACTIVATION_IMPORT_UNREVIEWED:
    "admin:userErrors.activationImportUnreviewed",
  ASSIGNMENT_HAS_SUBMISSIONS: "mentor:deleteSubmissionsChanged",
  ENROLLMENT_CLASS_CLOSED: "admin:userErrors.enrollmentClassClosed",
  ENROLLMENT_NOT_ACTIVE: "admin:userErrors.enrollmentNotActive",
  ENROLLMENT_ALREADY_ACTIVE: "admin:userErrors.enrollmentAlreadyActive",
  QUESTION_CHANGED: "errors:questionChanged",
  QUESTION_PUBLISHED_EDIT: "errors:questionPublishedEdit",
  QUESTION_PUBLISHED_DEACTIVATE: "errors:questionPublishedDeactivate",
  ASSESSMENT_CHANGED: "errors:assessmentChanged",
  ASSESSMENT_DRAFT_ONLY: "errors:assessmentDraftOnly",
  ASSESSMENT_QUESTION_VERSION_MISSING: "errors:questionReload",
  ASSESSMENT_QUESTION_MISSING: "assessments:noQuestionSelected",
  EXERCISE_LEGACY_WORD: "mentor:exerciseErrorLegacyWord",
  EXERCISE_AI_NOT_CONFIGURED: "mentor:exerciseAiNotConfigured",
  EXERCISE_DOCUMENT_SIZE: "mentor:exerciseErrorDocumentSize",
  EXERCISE_DOCUMENT_NO_TEXT: "mentor:exerciseErrorNoText",
  EXERCISE_DOCUMENT_SCANNED: "mentor:exerciseErrorScanned",
  EXERCISE_DOCUMENT_TOO_LONG: "mentor:exerciseErrorTooLong",
  EXERCISE_DOCUMENT_INVALID: "mentor:exerciseErrorInvalid",
  EXERCISE_DOCUMENT_FORMAT: "mentor:exerciseErrorInvalid",
  EXERCISE_EXTRACTION_RUNNING: "mentor:exerciseErrorRunning",
  EXERCISE_AI_TIMEOUT: "mentor:exerciseErrorAiTimeout",
  EXERCISE_AI_RATE_LIMITED: "mentor:exerciseErrorAiBusy",
  EXERCISE_AI_INVALID_OUTPUT: "mentor:exerciseErrorAiInvalid",
  EXERCISE_AI_UNAVAILABLE: "mentor:exerciseErrorAiUnavailable",
  ASSISTANT_NOT_CONFIGURED: "errors:assistantNotConfigured",
  ASSISTANT_CONVERSATION_FULL: "errors:assistantConversationFull",
  ASSISTANT_CONVERSATION_COMPLETED: "errors:assistantConversationCompleted",
  ASSISTANT_CONVERSATION_CHANGED: "errors:assistantConversationChanged",
  ASSISTANT_DUPLICATE_MESSAGE: "errors:assistantDuplicateMessage",
} as const;

const validationFields = {
  Name: "validation:fields.name",
  Title: "validation:fields.title",
  Description: "validation:fields.description",
  HopeSchoolLink: "validation:fields.schoolReference",
  Goal: "validation:fields.goal",
  Capacity: "validation:fields.capacity",
  StartDate: "validation:fields.startDate",
  EndDate: "validation:fields.endDate",
  TimeLimitMinutes: "validation:fields.timeLimit",
  QuestionCount: "validation:fields.questionCount",
  Content: "validation:fields.content",
  Points: "validation:fields.points",
  BankId: "validation:fields.bank",
  ProgramId: "validation:fields.program",
  CourseId: "validation:fields.course",
  MaxAbsences: "validation:fields.absenceThreshold",
  MaxAttempts: "validation:fields.attempts",
} as const;

function validationMessage(
  issue: ValidationIssue | undefined,
): string | undefined {
  if (!issue) return;
  const fieldKey =
    validationFields[issue.field as keyof typeof validationFields];
  if (typeof fieldKey !== "string") return;
  const label = translate(fieldKey);
  const field = label.charAt(0).toUpperCase() + label.slice(1);
  const p = issue.parameters ?? {};
  const choices = {
    BankId: "validation:chooseBank",
    ProgramId: "validation:chooseProgram",
    CourseId: "validation:chooseCourse",
  } as const;
  const choice = choices[issue.field as keyof typeof choices];
  if (
    typeof choice === "string" &&
    (issue.code === "NotEmptyValidator" ||
      issue.code === "NotNullValidator" ||
      (issue.code === "GreaterThanValidator" && p.ComparisonValue === 0))
  )
    return translate(choice);
  const number = (value: number) =>
    formatNumber(value, { maximumFractionDigits: 20 });
  switch (issue.code) {
    case "NotEmptyValidator":
    case "NotNullValidator":
      return translate("validation:requiredField", { field });
    case "MaximumLengthValidator":
      if (typeof p.MaxLength === "number")
        return translate("validation:maximumLength", {
          field,
          max: number(p.MaxLength),
        });
      break;
    case "MinimumLengthValidator":
      if (typeof p.MinLength === "number")
        return translate("validation:minimumLength", {
          field,
          min: number(p.MinLength),
        });
      break;
    case "GreaterThanValidator":
      if (typeof p.ComparisonValue === "number")
        return translate("validation:greaterThan", {
          field,
          value: number(p.ComparisonValue),
        });
      break;
    case "LessThanOrEqualValidator":
      if (typeof p.ComparisonValue === "number")
        return translate("validation:atMost", {
          field,
          value: number(p.ComparisonValue),
        });
      break;
    case "GreaterThanOrEqualValidator":
      if (typeof p.ComparisonValue === "number")
        return translate("validation:atLeast", {
          field,
          value: number(p.ComparisonValue),
        });
      break;
    case "InclusiveBetweenValidator":
      if (typeof p.From === "number" && typeof p.To === "number")
        return translate("validation:between", {
          field,
          min: number(p.From),
          max: number(p.To),
        });
  }
}

/** Resolve only recognized codes/rules at render time. Unknown server details stay intact. */
export function getErrorMessage(
  error:
    | { code?: string; message?: string; validationIssues?: ValidationIssue[] }
    | null
    | undefined,
): string {
  if (!error) return "";
  if (error.code === "IMPORT_EMAIL_EXISTS")
    return translate("imports:validation.listEmailExists");
  if (error.code === "IMPORT_EMAIL_PENDING")
    return translate("imports:validation.listEmailPending");
  if (
    error.code === "AUTH_INVALID_CREDENTIALS" ||
    error.message === "Invalid email or password."
  )
    return translate("auth:invalidCredentials");
  if (
    error.code === "IMPORT_FILE_SHEET" ||
    error.message?.includes("sheet named 'Students'")
  )
    return translate("imports:validation.IMPORT_FILE_SHEET");
  if (
    error.code === "IMPORT_FILE_EMPTY" ||
    error.message?.includes("The uploaded file contains no data rows")
  )
    return translate("imports:validation.IMPORT_FILE_EMPTY");
  if (
    error.code === "IMPORT_FILE_FORMAT" ||
    error.code === "IMPORT_FILE_INVALID" ||
    error.message?.includes("not a valid Excel")
  )
    return translate("imports:validation.IMPORT_FILE_INVALID");
  const firstIssue = error.validationIssues?.[0];
  if (firstIssue?.code === "IMPORT_FILE_HEADERS")
    return formatImportIssue(firstIssue);

  const key =
    errorKeys[error.code as keyof typeof errorKeys] ??
    errorKeys[error.validationIssues?.[0]?.code as keyof typeof errorKeys];
  return key
    ? translate(key)
    : validationMessage(error.validationIssues?.[0]) ||
        error.message ||
        translate("errors:unexpected");
}
