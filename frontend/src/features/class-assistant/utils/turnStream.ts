import type { AssistantProgress, ClassAssistantTurn } from "../types";

/** One line of the newline-delimited JSON the streaming endpoint writes. */
export type TurnStreamLine =
  | { type: "progress"; progress: AssistantProgress }
  | { type: "turn"; turn: ClassAssistantTurn }
  | {
      type: "error";
      status: number;
      code: string;
      message: string;
      errors: Record<string, string[]> | null;
    };

/**
 * The complete lines in `text` from `offset` on. A trailing piece without a newline is left for later unless `flush`
 * is set (the response has ended). `offset` is where the next call must start.
 */
export function readCompleteLines(
  text: string,
  offset: number,
  flush = false,
): { lines: string[]; offset: number } {
  const lines: string[] = [];
  let start = offset;
  for (;;) {
    const end = text.indexOf("\n", start);
    if (end < 0) break;
    lines.push(text.slice(start, end));
    start = end + 1;
  }
  if (flush && start < text.length) {
    lines.push(text.slice(start));
    start = text.length;
  }
  return { lines, offset: start };
}

/** One line to its meaning, or null for a blank line or one that is not part of the protocol. */
export function parseTurnStreamLine(line: string): TurnStreamLine | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  let value: unknown;
  try {
    value = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (record.type === "progress" && typeof record.step === "string") {
    return {
      type: "progress",
      progress: {
        step: record.step as AssistantProgress["step"],
        tool: typeof record.tool === "string" ? record.tool : undefined,
        hop: typeof record.hop === "number" ? record.hop : undefined,
      },
    };
  }
  if (record.type === "turn" && record.turn && typeof record.turn === "object")
    return { type: "turn", turn: record.turn as ClassAssistantTurn };
  if (record.type === "error") {
    return {
      type: "error",
      status: typeof record.status === "number" ? record.status : 500,
      code: typeof record.code === "string" ? record.code : "",
      message: typeof record.message === "string" ? record.message : "",
      errors:
        record.errors && typeof record.errors === "object"
          ? (record.errors as Record<string, string[]>)
          : null,
    };
  }
  return null;
}

/** The translation key of the sentence for a step; an unknown tool or step reads as generic work. */
export function progressLabelKey(
  progress: AssistantProgress | null,
):
  | "messages.progress.thinking"
  | "messages.progress.catalog"
  | "messages.progress.mentors"
  | "messages.progress.draft"
  | "messages.progress.flow"
  | "messages.progress.saving"
  | "messages.progress.working"
  | null {
  if (!progress) return null;
  if (progress.step === "Thinking") return "messages.progress.thinking";
  if (progress.step === "Saving") return "messages.progress.saving";
  if (progress.step !== "ToolStarted") return "messages.progress.working";
  switch (progress.tool) {
    case "get_school_catalog":
      return "messages.progress.catalog";
    case "check_mentor_availability":
      return "messages.progress.mentors";
    case "select_existing_program_or_course":
    case "configure_new_program_draft":
    case "configure_new_course_draft":
    case "configure_class_draft":
      return "messages.progress.draft";
    case "manage_conversation_flow":
      return "messages.progress.flow";
    default:
      return "messages.progress.working";
  }
}
