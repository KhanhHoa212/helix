import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check } from "lucide-react";
import {
  changeLanguage,
  useLanguage,
  useTranslation,
  type Language,
} from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { vietnameseUiEnabled } from "@/shared/i18n/config";

function FlagVN({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 512 512"
      className={cn("shrink-0 rounded-full overflow-hidden", className)}
      aria-hidden="true"
    >
      <circle cx="256" cy="256" r="256" fill="#da251d" />
      <polygon
        fill="#ff0"
        points="256,101 291,208 403,208 312,274 347,381 256,315 165,381 200,274 109,208 221,208"
      />
    </svg>
  );
}

function FlagUK({ className }: { className?: string }) {
  const clipId = useId();
  return (
    <svg
      viewBox="0 0 512 512"
      className={cn("shrink-0 rounded-full overflow-hidden", className)}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="256" cy="256" r="256" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <path fill="#012169" d="M0 0h512v512H0z" />
        <path stroke="#fff" strokeWidth="60" d="M0 0l512 512M512 0L0 512" />
        <path stroke="#c8102e" strokeWidth="36" d="M0 0l512 512M512 0L0 512" />
        <path stroke="#fff" strokeWidth="100" d="M256 0v512M0 256h512" />
        <path stroke="#c8102e" strokeWidth="60" d="M256 0v512M0 256h512" />
      </g>
    </svg>
  );
}

function FlagIcon({
  language,
  className,
}: {
  language: Language;
  className?: string;
}) {
  if (language === "vi") {
    return <FlagVN className={className} />;
  }
  return <FlagUK className={className} />;
}

const languages: Array<{ value: Language; label: string }> = [
  { value: "en", label: "English" },
  { value: "vi", label: "Tiếng Việt" },
];

export default function LanguageSelector({
  className,
}: {
  className?: string;
}) {
  const { t } = useTranslation();
  const language = useLanguage();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    root.current
      ?.querySelector<HTMLButtonElement>(`[data-language="${language}"]`)
      ?.focus();
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target))
        setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open, language]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    }
    if (open && ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const items = Array.from(
        root.current?.querySelectorAll<HTMLButtonElement>("[data-language]") ??
          [],
      );
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      const next =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? items.length - 1
            : (index + (event.key === "ArrowUp" ? -1 : 1) + items.length) %
              items.length;
      items[next]?.focus();
    }
  };

  if (!vietnameseUiEnabled) return null;

  return (
    <div
      ref={root}
      className={cn("relative shrink-0", className)}
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={t("language.choose")}
        title={t("language.choose")}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (!open && ["ArrowDown", "ArrowUp"].includes(event.key)) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className="inline-flex h-8 w-[64px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold text-slate-700 transition-colors hover:bg-brand-100 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <FlagIcon
          language={language}
          className="h-4 w-4 ring-1 ring-slate-900/10 shadow-xs"
        />
        <span aria-hidden="true">{language.toUpperCase()}</span>
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={t("language.choose")}
          className="absolute right-0 top-full z-[80] mt-2 w-44 rounded-xl border border-line bg-white p-1.5 font-normal normal-case tracking-normal shadow-lg"
        >
          {languages.map((item) => (
            <button
              key={item.value}
              type="button"
              role="menuitemradio"
              aria-checked={item.value === language}
              data-language={item.value}
              lang={item.value}
              onClick={() => {
                void changeLanguage(item.value);
                setOpen(false);
                trigger.current?.focus();
              }}
              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-brand-50 focus-visible:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <span className="flex items-center gap-2.5">
                <FlagIcon
                  language={item.value}
                  className="h-5 w-5 ring-1 ring-slate-900/10 shadow-xs"
                />
                <span className="font-medium text-slate-800">{item.label}</span>
              </span>
              {item.value === language && (
                <Check size={16} aria-hidden="true" className="text-brand-600 shrink-0" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
