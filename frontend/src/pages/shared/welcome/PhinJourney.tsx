import { useEffect, useRef, useState } from "react";
import { CalendarDays, Fish, MessageCircleHeart, Mic2 } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import { PhinBubble } from "./PhinBubble";

const STEPS = [
  { key: "lessons", icon: CalendarDays, tone: "bg-brand-100 text-brand-700" },
  { key: "speaking", icon: Mic2, tone: "bg-accent-100 text-accent-700" },
  {
    key: "feedback",
    icon: MessageCircleHeart,
    tone: "bg-emerald-100 text-emerald-700",
  },
  { key: "pond", icon: Fish, tone: "bg-sky-100 text-sky-700" },
] as const;

/**
 * "A day with Phin": as the visitor scrolls, Phin swims down the path to the
 * step in view and explains it.
 */
export default function PhinJourney() {
  const { t } = useTranslation();
  const [active, setActive] = useState(0);
  const [offset, setOffset] = useState(0);
  const items = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting)
            setActive(Number((entry.target as HTMLElement).dataset.index));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    items.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = items.current[active];
    if (el) setOffset(el.offsetTop);
  }, [active]);

  return (
    <section className="mx-auto w-[min(1080px,calc(100%-32px))] py-20 max-sm:py-14">
      <h2 className="m-0 text-center text-[clamp(28px,3.4vw,42px)] font-black tracking-[-0.03em] text-brand-950">
        {t("public:phinDay.title")}
      </h2>
      <p className="mx-auto mb-0 mt-3 max-w-[560px] text-center text-ink-muted">
        {t("public:phinDay.intro")}
      </p>

      <div className="relative mt-14 grid grid-cols-[minmax(0,380px)_1fr] gap-10 max-md:grid-cols-1">
        <div className="relative max-md:hidden">
          <div
            className="absolute inset-x-0 top-0 transition-transform duration-700 ease-[cubic-bezier(.3,1.3,.5,1)]"
            style={{ transform: `translateY(${offset}px)` }}
            aria-hidden="true"
          >
            <div className="flex items-start gap-2">
              <DolphinMascot
                size={140}
                swim
                mood={active === 3 ? "excited" : "happy"}
                className="shrink-0"
              />
              <PhinBubble
                key={active}
                text={t(`public:phinDay.${STEPS[active].key}.tip`)}
                className="mt-2 text-sm"
              />
            </div>
          </div>
        </div>

        <ol className="relative m-0 grid list-none gap-6 p-0 before:absolute before:bottom-10 before:left-[27px] before:top-10 before:w-[3px] before:rounded-full before:bg-[repeating-linear-gradient(to_bottom,theme(colors.brand.200)_0_10px,transparent_10px_20px)]">
          {STEPS.map(({ key, icon: Icon, tone }, i) => (
            <li
              key={key}
              ref={(el) => {
                items.current[i] = el;
              }}
              data-index={i}
              className={cn(
                "relative flex min-h-[150px] gap-5 rounded-[24px] border-2 bg-white p-5 transition-[border-color,box-shadow,transform] duration-300 sm:p-6",
                active === i
                  ? "border-brand-300 shadow-[0_18px_40px_rgba(7,59,102,0.12)]"
                  : "border-transparent",
              )}
            >
              <span
                className={cn(
                  "relative z-10 grid size-14 shrink-0 place-items-center rounded-2xl",
                  tone,
                )}
              >
                <Icon size={26} aria-hidden="true" />
              </span>
              <div>
                <p className="m-0 text-xs font-bold text-ink-subtle">
                  {t("public:phinDay.stepLabel", { n: i + 1 })}
                </p>
                <h3 className="mb-0 mt-1 text-xl font-black text-brand-950">
                  {t(`public:phinDay.${key}.title`)}
                </h3>
                <p className="mb-0 mt-2 text-[15px] leading-relaxed text-ink-muted">
                  {t(`public:phinDay.${key}.body`)}
                </p>
                <p className="mb-0 mt-3 rounded-xl bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-800 md:hidden">
                  {t(`public:phinDay.${key}.tip`)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
