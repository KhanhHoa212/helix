import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Flag,
} from "lucide-react";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import type { Session } from "@/features/sessions/types";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { voyageProgress } from "./voyageProgress";
import {
  sessionInstant,
  vnDateKey,
  shortDayMonth,
  weekdayLabel,
} from "@/features/student/home/homeTime";

export interface ClassTrack {
  classId: number;
  className: string;
  mentorName: string;
  sessions: Session[];
}

const PAD = 52;
const HEIGHT = 216;
const MID = 138;
const SWING = 22;
/** Lessons sit at least this far apart; on wide screens they spread out to fill the row. */
const MIN_STEP = 62;
const MAX_STEP = 112;

function routeY(index: number) {
  return MID + Math.sin(index * 0.85) * SWING;
}

function curveThrough(points: Array<[number, number]>) {
  if (points.length < 2) return "";
  return points.reduce((path, [x, y], index) => {
    if (index === 0) return `M${x} ${y}`;
    const [px, py] = points[index - 1];
    const mid = (px + x) / 2;
    return `${path} C${mid} ${py} ${mid} ${y} ${x} ${y}`;
  }, "");
}

/**
 * Every lesson of a class as a stop on one wavy route across the full width.
 * Lessons already taught are pearls, the next one glows orange, the last one
 * is the finish flag.
 */
export function VoyageMap({
  tracks,
  initialClassId,
  now,
  onOpenSession,
  onOpenClass,
  onOpenTimetable,
}: {
  tracks: ClassTrack[];
  initialClassId: number | null;
  now: number;
  onOpenSession: (session: Session) => void;
  onOpenClass?: (classId: number) => void;
  onOpenTimetable: () => void;
}) {
  const { t } = useTranslation("studentHome");
  const [classId, setClassId] = useState(
    initialClassId ?? tracks[0]?.classId ?? null,
  );
  const scroller = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const [boxWidth, setBoxWidth] = useState(0);
  const [edges, setEdges] = useState({ start: false, end: false });
  const track = tracks.find((item) => item.classId === classId) ?? tracks[0];

  const sessions = track?.sessions ?? [];
  const total = sessions.length;
  const doneCount = sessions.filter(
    (s) => sessionInstant(s, "end") <= now,
  ).length;
  // A rescheduled lesson can move ahead of or behind its neighbours, so the next lesson
  // is the earliest one that has not ended yet, wherever it sits in the numbered route.
  const currentSession = sessions
    .filter((s) => sessionInstant(s, "end") > now)
    .reduce<
      (typeof sessions)[number] | null
    >((best, s) => (!best || sessionInstant(s, "start") < sessionInstant(best, "start") ? s : best), null);
  const current = currentSession ? sessions.indexOf(currentSession) : -1;
  const focus = current === -1 ? total - 1 : current;
  const fitted = total > 1 ? (boxWidth - PAD * 2) / (total - 1) : MAX_STEP;
  const step = Math.min(MAX_STEP, Math.max(MIN_STEP, fitted || MIN_STEP));
  const width = Math.max(boxWidth, PAD * 2 + Math.max(total - 1, 0) * step);
  const points = sessions.map(
    (_, index) => [PAD + index * step, routeY(index)] as [number, number],
  );
  const progress = voyageProgress(
    sessions.map((session) => session.sessionDate),
    vnDateKey(now),
  );
  const reachedPaths = progress.runs.map(([start, end]) =>
    curveThrough(points.slice(start, end + 1)),
  );
  const walked = reachedPaths.join(" ");
  // Glide only along the reached run ending at today's (or the latest past) stop.
  const rideIndex = progress.runs.findIndex(
    ([, end]) => end === progress.lastIndex,
  );
  const ridePath = reachedPaths[rideIndex] ?? "";
  const anchorX = points[progress.lastIndex]?.[0];
  const anchorY = points[progress.lastIndex]?.[1];
  const walkedPath = useRef<SVGPathElement>(null);
  const phin = useRef<HTMLDivElement>(null);

  // Phin glides along the walked route. The route is sampled into transform keyframes so
  // the browser can run the glide off the main thread: it stays smooth even while the
  // page is still busy loading. Phin keeps level; only its height follows the curve.
  useLayoutEffect(() => {
    const path = walkedPath.current;
    const rider = phin.current;
    if (!rider || anchorX === undefined || anchorY === undefined) return;
    const end = path && ridePath ? path.getTotalLength() : 0;
    const w = rider.offsetWidth;
    const h = rider.offsetHeight;
    const at = (distance: number) => {
      const point =
        path && ridePath
          ? path.getPointAtLength(distance)
          : { x: anchorX, y: anchorY };
      return `translate(${point.x - w / 2}px, ${point.y - h * 2.28}px)`;
    };
    rider.style.transform = at(end);
    if (!end || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const samples = 90;
    const keyframes = Array.from({ length: samples + 1 }, (_, i) => ({
      transform: at((end * i) / samples),
    }));
    const ride = rider.animate(keyframes, {
      duration: 5500,
      delay: 800,
      easing: "cubic-bezier(.45,0,.25,1)",
      fill: "backwards",
    });
    return () => ride.cancel();
  }, [ridePath, classId, step, anchorX, anchorY]);

  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setBoxWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const updateEdges = () => {
    const el = scroller.current;
    if (!el) return;
    setEdges({
      start: el.scrollLeft > 4,
      end: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    });
  };

  // Bring the next lesson into view whenever the class or the layout changes.
  useEffect(() => {
    const el = scroller.current;
    if (!el || focus < 0) return;
    el.scrollLeft = Math.max(0, PAD + focus * step - el.clientWidth / 2);
    updateEdges();
  }, [focus, classId, step]);

  const nudge = (direction: 1 | -1) =>
    scroller.current?.scrollBy({
      left: direction * scroller.current.clientWidth * 0.7,
      behavior: "smooth",
    });

  // Drag to move along the route with a mouse; touch keeps native scrolling.
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || !scroller.current) return;
    drag.current = {
      x: event.clientX,
      left: scroller.current.scrollLeft,
      moved: false,
    };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || !scroller.current) return;
    const dx = event.clientX - state.x;
    if (Math.abs(dx) > 4) state.moved = true;
    scroller.current.scrollLeft = state.left - dx;
  };
  const endDrag = () => {
    window.setTimeout(() => (drag.current = null), 0);
  };

  if (!track) return null;

  return (
    <section
      aria-labelledby="voyage-title"
      className="relative overflow-hidden rounded-[22px] border border-[var(--blue-100)] [background:var(--voyage-surface)] shadow-[var(--shadow-card)]"
    >
      <style>{`
        .voyage-scroll{scrollbar-width:none}
        .voyage-scroll::-webkit-scrollbar{display:none}
        @media (prefers-reduced-motion:no-preference){
          .voyage-glow{animation:voyage-glow 2.4s ease-out infinite}
          .voyage-walked{stroke-dasharray:1;stroke-dashoffset:1;animation:voyage-draw 5.5s cubic-bezier(.45,0,.25,1) .8s forwards}
          .voyage-phin{will-change:transform}
          .voyage-phin-bob{animation:voyage-bob 2.2s ease-in-out infinite;will-change:transform}
          .voyage-drop{animation:voyage-drop .7s ease-out infinite}
          .voyage-drop:nth-child(2){animation-delay:.23s}
          .voyage-drop:nth-child(3){animation-delay:.46s}
          .voyage-spray{animation:voyage-spray-off .6s ease-out 6.1s forwards}
        }
                @keyframes voyage-bob{0%,100%{transform:translateY(0) rotate(2deg)}50%{transform:translateY(-4px) rotate(-5deg)}}
        @keyframes voyage-drop{0%{transform:translate(0,0) scale(1);opacity:.9}100%{transform:translate(-14px,-9px) scale(.3);opacity:0}}
        @keyframes voyage-spray-off{to{opacity:0}}
        @keyframes voyage-glow{0%{transform:scale(.85);opacity:.7}100%{transform:scale(1.6);opacity:0}}
        @keyframes voyage-draw{to{stroke-dashoffset:0}}
      `}</style>
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 pb-1 pt-5 sm:px-6">
        <div className="min-w-0">
          <h2 id="voyage-title" className="m-0 text-base font-bold text-ink">
            {t("journeyTitle")}
          </h2>
          <p className="m-0 mt-0.5 text-[13px] text-ink-muted">
            {t("journeyMeta", {
              mentor: track.mentorName,
              done: doneCount,
              total,
            })}
          </p>
        </div>
        {tracks.length > 1 && (
          <div
            role="tablist"
            aria-label={t("journeyChooseClass")}
            className="flex max-w-full gap-1 overflow-x-auto rounded-full bg-[var(--blue-50)] p-1"
          >
            {tracks.map((item) => (
              <button
                key={item.classId}
                type="button"
                role="tab"
                aria-selected={item.classId === track.classId}
                onClick={() => setClassId(item.classId)}
                className={cn(
                  "min-h-8 max-w-44 shrink-0 truncate rounded-full px-3 text-[13px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]",
                  item.classId === track.classId
                    ? "bg-white text-[var(--blue-800)] shadow-sm"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                {item.className}
              </button>
            ))}
          </div>
        )}
        <div className="ml-auto flex items-center gap-3">
          <span className="hidden text-[13px] font-semibold tabular-nums text-[var(--blue-800)] sm:inline">
            {total ? Math.round((doneCount / total) * 100) : 0}%
          </span>
          <div
            className="hidden h-1.5 w-36 overflow-hidden rounded-full bg-[var(--blue-50)] sm:block"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={doneCount}
            aria-label={t("journeyProgress")}
          >
            <div
              className="h-full rounded-full bg-[linear-gradient(90deg,var(--blue-400),var(--orange-500))]"
              style={{ width: `${total ? (doneCount / total) * 100 : 0}%` }}
            />
          </div>
          {onOpenClass && (
            <button
              type="button"
              onClick={() => onOpenClass(track.classId)}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 text-[13px] font-semibold text-white shadow-xs transition-colors hover:bg-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              {t("journeyOpenClass")}
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenTimetable}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold text-[var(--blue-700)] hover:bg-[var(--blue-50)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
          >
            <CalendarDays size={15} aria-hidden="true" />
            {t("openTimetable")}
          </button>
        </div>
      </header>

      {sessions.length === 0 ? (
        <div className="mx-5 mb-5 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--blue-100)] bg-[var(--blue-50)]/60 px-4 py-4 sm:mx-6">
          <p className="m-0 text-sm text-ink-muted">{t("journeyNoSessions")}</p>
          {onOpenClass && (
            <button
              type="button"
              onClick={() => onOpenClass(track.classId)}
              className="inline-flex min-h-9 items-center rounded-xl bg-white px-3.5 text-[13px] font-semibold text-[var(--blue-700)] shadow-xs ring-1 ring-[var(--blue-100)] transition-colors hover:bg-[var(--blue-50)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
            >
              {t("journeyOpenClass")}
            </button>
          )}
        </div>
      ) : (
        <div className="relative">
          {edges.start && (
            <button
              type="button"
              onClick={() => nudge(-1)}
              aria-label={t("journeyEarlier")}
              className="absolute left-2 top-1/2 z-10 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-[var(--blue-100)] bg-white text-[var(--blue-700)] shadow-md hover:bg-[var(--blue-50)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
          )}
          {edges.end && (
            <button
              type="button"
              onClick={() => nudge(1)}
              aria-label={t("journeyLater")}
              className="absolute right-2 top-1/2 z-10 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-[var(--blue-100)] bg-white text-[var(--blue-700)] shadow-md hover:bg-[var(--blue-50)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          )}
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-y-0 left-0 z-[5] w-16 [background:linear-gradient(90deg,var(--surface)_18%,transparent)] transition-opacity",
              edges.start ? "opacity-100" : "opacity-0",
            )}
          />
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-y-0 right-0 z-[5] w-16 [background:linear-gradient(270deg,var(--surface)_18%,transparent)] transition-opacity",
              edges.end ? "opacity-100" : "opacity-0",
            )}
          />
          <div
            ref={scroller}
            onScroll={updateEdges}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerLeave={endDrag}
            onClickCapture={(event) => {
              if (drag.current?.moved) event.stopPropagation();
            }}
            className="voyage-scroll overflow-x-auto overflow-y-hidden overscroll-x-contain"
          >
            <ol
              className="relative m-0 list-none p-0"
              style={{ width, height: HEIGHT }}
            >
              <svg
                aria-hidden="true"
                className="absolute inset-0"
                width={width}
                height={HEIGHT}
              >
                <path
                  d={curveThrough(points)}
                  fill="none"
                  stroke="var(--line-dark)"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray="1 11"
                />
                <path
                  key={`${classId}-${step}`}
                  data-voyage-progress
                  className="voyage-walked"
                  pathLength={1}
                  d={walked}
                  fill="none"
                  stroke="var(--blue-300)"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
                <path ref={walkedPath} d={ridePath} fill="none" stroke="none" />
              </svg>
              {anchorX !== undefined && (
                <div
                  key={`phin-${classId}-${step}`}
                  aria-hidden="true"
                  className="voyage-phin pointer-events-none absolute left-0 top-0 z-[4] drop-shadow-[0_3px_4px_rgba(8,46,79,0.22)]"
                  ref={phin}
                >
                  <div className="voyage-phin-bob relative">
                    <span className="voyage-spray absolute -left-1 top-[72%] block h-0 w-0">
                      <span className="voyage-drop absolute h-1.5 w-1.5 rounded-full bg-[var(--blue-300)]" />
                      <span className="voyage-drop absolute h-1 w-1 rounded-full bg-[var(--blue-200)]" />
                      <span className="voyage-drop absolute h-1 w-1 rounded-full bg-white ring-1 ring-[var(--blue-200)]" />
                    </span>
                    <DolphinMascot size={50} mood="happy" swim />
                  </div>
                </div>
              )}
              {sessions.map((session, index) => {
                const [x, y] = points[index];
                const isLast = index === total - 1;
                const state =
                  sessionInstant(session, "end") <= now
                    ? "done"
                    : index === current
                      ? "current"
                      : "next";
                const date = `${weekdayLabel(session.sessionDate, "short")} ${shortDayMonth(session.sessionDate)}`;
                const number = session.classSessionNumber ?? index + 1;
                const size = state === "current" ? 56 : 42;
                const live =
                  state === "current" &&
                  now >= sessionInstant(session, "start") &&
                  now < sessionInstant(session, "end");
                return (
                  <li
                    key={session.id}
                    data-voyage-stop={state}
                    className="absolute flex flex-col items-center"
                    style={{
                      left: x,
                      top: y - size / 2,
                      transform: "translateX(-50%)",
                    }}
                  >
                    {state === "current" && (
                      <span className="absolute bottom-full left-1/2 mb-2.5 -translate-x-1/2 whitespace-nowrap rounded-lg bg-[var(--blue-950)] px-2.5 py-1 text-center text-[11px] font-medium leading-tight text-white shadow-lg ring-1 ring-white/15">
                        {live
                          ? t("liveNow")
                          : t("journeyUpNext", {
                              time: session.startTime.slice(0, 5),
                            })}
                        <span
                          aria-hidden="true"
                          className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 bg-[var(--blue-950)]"
                        />
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenSession(session)}
                      aria-current={state === "current" ? "step" : undefined}
                      aria-label={
                        isLast
                          ? t("journeyFinishLabel", { date })
                          : t(
                              state === "done"
                                ? "journeyStopDone"
                                : state === "current"
                                  ? "journeyStopCurrent"
                                  : "journeyStopNext",
                              { number, date },
                            )
                      }
                      className={cn(
                        "relative grid place-items-center rounded-full font-bold tabular-nums transition-transform duration-200 hover:-translate-y-1 hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--blue-700)]",
                        state === "done" &&
                          "[background:var(--pearl-bg)] text-[var(--pearl-fg)] shadow-[0_3px_0_var(--blue-300)]",
                        state === "current" &&
                          "bg-[var(--orange-500)] text-lg text-white shadow-[0_4px_0_var(--orange-700)]",
                        state === "next" &&
                          (isLast
                            ? "bg-[var(--orange-100)] text-[var(--orange-700)] shadow-[0_3px_0_var(--orange-shadow)]"
                            : "bg-surface text-sm text-[var(--blue-700)] shadow-[0_3px_0_var(--blue-100)] ring-2 ring-inset ring-[var(--blue-200)]"),
                      )}
                      style={{ width: size, height: size }}
                    >
                      {state === "current" && (
                        <span
                          aria-hidden="true"
                          className="voyage-glow absolute inset-0 rounded-full border-[3px] border-[var(--orange-500)]"
                        />
                      )}
                      {isLast && state !== "current" ? (
                        <Flag size={17} aria-hidden="true" />
                      ) : state === "done" ? (
                        <Check size={19} strokeWidth={3} aria-hidden="true" />
                      ) : (
                        number
                      )}
                    </button>
                    <span
                      className={cn(
                        "mt-1.5 whitespace-nowrap text-[11px] capitalize",
                        state === "current"
                          ? "font-semibold text-[var(--orange-700)]"
                          : state === "done"
                            ? "text-ink-muted"
                            : "text-ink-subtle",
                      )}
                    >
                      {isLast ? t("journeyFinish") : date}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}
    </section>
  );
}
