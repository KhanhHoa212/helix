import { Check, X } from "lucide-react";
import { cn } from "@/shared/utils/cn";

/**
 * The small mark after each check: right or not. Drawn again on every check (the caller keys it by the try), so a
 * second "Incorrect" is seen and read as a new answer, not the old one.
 */
export function CheckMark({ right, tries }: { right: boolean; tries: number }) {
  return (
    <p
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-semibold motion-safe:duration-200 motion-safe:animate-in motion-safe:zoom-in-90",
        right ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700",
      )}
    >
      {right ? <Check size={16} aria-hidden /> : <X size={16} aria-hidden />}
      {right ? "Correct!" : "Incorrect"}
      {right && tries > 1 && (
        <span className="font-medium tabular-nums opacity-80">
          in {tries} tries
        </span>
      )}
    </p>
  );
}
