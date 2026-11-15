import type en from "@/shared/i18n/locales/en.json";
import { translate } from "@/shared/i18n/config";
import { useTranslation } from "@/shared/i18n";
import {
  formatUiMessage,
  type UiError,
  type UiMessage,
} from "@/shared/i18n/message";

export type StudentCopyKey = keyof typeof en.studentAssignments;
type Values = Record<string, string | number>;

export function studentText(key: StudentCopyKey, values?: Values): string {
  return translate(`studentAssignments:${key}`, values);
}

export function studentMessage(
  key: StudentCopyKey,
  values?: Values,
): UiMessage {
  return { key: `studentAssignments:${key}`, values };
}

export function studentSkillName(name: string | null | undefined): string {
  if (!name) return studentText("generalEnglish");
  const labels = {
    reading: "navigation:reading",
    writing: "navigation:writing",
    listening: "navigation:listening",
    speaking: "navigation:speaking",
    grammar: "studentAssignments:grammarSkill",
    vocabulary: "studentAssignments:vocabularySkill",
    pronunciation: "studentAssignments:pronunciationSkill",
  } as const;
  const key = name.trim().toLowerCase();
  return Object.hasOwn(labels, key)
    ? translate(labels[key as keyof typeof labels])
    : name;
}

export interface StudentFeedback {
  tone: "success" | "danger" | "warning" | "info";
  text: UiError | string;
}

/** State keeps semantic messages so an error or save status also changes language. */
export function StudentNotice({ message }: { message: UiError | string }) {
  useTranslation();
  return (
    <>{typeof message === "string" ? message : formatUiMessage(message)}</>
  );
}
