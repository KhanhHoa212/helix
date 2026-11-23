import { toDateTimeInput } from "@/shared/utils/dateTimeInput";

export function getDefaultDeadline(): string {
  const deadline = new Date();
  deadline.setDate(deadline.getDate() + 7);
  deadline.setHours(23, 59, 0, 0);
  return toDateTimeInput(deadline.toISOString());
}
