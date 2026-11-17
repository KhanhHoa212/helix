/** Initials of a name: first letter of the first and last word (Unicode-safe). */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = Array.from(words[0])[0] ?? "";
  const last = words.length > 1 ? (Array.from(words.at(-1)!)[0] ?? "") : "";
  return (first + last).toLocaleUpperCase();
}

/** Decorative initials badge for a Hope School student; the name is always shown beside it. */
export default function StudentAvatar({
  name,
  size = "sm",
}: {
  name: string;
  size?: "sm" | "lg";
}) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full bg-brand-50 font-bold text-brand-700 ring-1 ring-brand-100 ${
        size === "lg" ? "h-12 w-12 text-base" : "h-9 w-9 text-xs"
      }`}
    >
      {initials(name)}
    </span>
  );
}
