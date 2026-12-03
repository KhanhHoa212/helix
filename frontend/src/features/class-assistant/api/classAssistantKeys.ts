export const classAssistantKeys = {
  all: ["class-assistant"] as const,
  conversations: (page: number, size: number) =>
    ["class-assistant", "conversations", page, size] as const,
  conversation: (id: number) =>
    ["class-assistant", "conversation", id] as const,
  mentorOptions: (id: number, search: string, language: string) =>
    ["class-assistant", "mentor-options", id, search, language] as const,
  stats: (days: number) => ["class-assistant", "stats", days] as const,
  report: (days: number) => ["class-assistant", "report", days] as const,
  reportUsers: (days: number, page: number, size: number) =>
    ["class-assistant", "report-users", days, page, size] as const,
};
