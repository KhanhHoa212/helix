import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Link, Play, Search } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { aiPracticeApi } from "../../api/aiPracticeApi";
import {
  SHADOWING_LESSONS,
  buildCustomLesson,
  extractYoutubeVideoId,
} from "../../data/listeningLessons";
import type { ShadowingLesson } from "../../types/listening";

interface ListeningLobbyViewProps {
  onSelectLesson: (lesson: ShadowingLesson) => void;
}

const LEVELS = ["All", "A1", "A2", "B1", "B2"];
const MAX_CLIP_SECONDS = 30;
const MAX_WORDS = 30;

/** "83" or "1:23" to seconds; null when it is not a time. */
function parseTime(value: string): number | null {
  const match = value.trim().match(/^(?:(\d{1,3}):)?(\d{1,5})$/);
  if (!match) return null;
  const minutes = match[1] ? Number(match[1]) : 0;
  return minutes * 60 + Number(match[2]);
}

const inputClass =
  "min-h-11 w-full rounded-xl border border-line bg-white px-3.5 text-[15px] text-ink outline-none transition-colors focus:border-brand-600 focus:ring-2 focus:ring-brand-200";

function CustomClipForm({
  onSelectLesson,
}: {
  onSelectLesson: (lesson: ShadowingLesson) => void;
}) {
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const videoId = extractYoutubeVideoId(url);
    const startSeconds = parseTime(start);
    const endSeconds = parseTime(end);
    const sentence = text.trim().replace(/\s+/g, " ");

    if (!videoId) return setError("That does not look like a YouTube link.");
    if (!sentence) return setError("Type the sentence you hear in the clip.");
    if (sentence.split(" ").length > MAX_WORDS)
      return setError(`Use a sentence of at most ${MAX_WORDS} words.`);
    if (startSeconds === null || endSeconds === null)
      return setError("Write the times as seconds (83) or minutes:seconds (1:23).");
    if (endSeconds <= startSeconds)
      return setError("The end time must be after the start time.");
    if (endSeconds - startSeconds > MAX_CLIP_SECONDS)
      return setError(`Keep the clip under ${MAX_CLIP_SECONDS} seconds.`);

    setError(null);
    onSelectLesson(
      buildCustomLesson({ videoId, text: sentence, startSeconds, endSeconds }),
    );
  };

  return (
    <form
      onSubmit={submit}
      className="mx-auto max-w-xl space-y-4 rounded-2xl border border-line bg-white p-5 sm:p-6"
    >
      <div className="space-y-1">
        <h3 className="text-lg font-semibold text-ink">Practise a clip you like</h3>
        <p className="text-sm text-ink-muted">
          Paste a YouTube link, then type the sentence you hear and when it
          starts and ends. Scores for your own clips are not saved.
        </p>
      </div>

      <label className="block space-y-1.5">
        <span className="text-sm font-semibold text-ink">YouTube link</span>
        <div className="relative">
          <Link
            size={16}
            aria-hidden
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
          />
          <input
            type="text"
            inputMode="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className={cn(inputClass, "pl-10")}
          />
        </div>
      </label>

      <label className="block space-y-1.5">
        <span className="text-sm font-semibold text-ink">
          The sentence you hear
        </span>
        <textarea
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type it exactly as it is said"
          className={cn(inputClass, "py-2.5")}
        />
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold text-ink">Starts at</span>
          <input
            type="text"
            inputMode="numeric"
            value={start}
            onChange={(e) => setStart(e.target.value)}
            placeholder="1:23"
            className={inputClass}
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold text-ink">Ends at</span>
          <input
            type="text"
            inputMode="numeric"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            placeholder="1:30"
            className={inputClass}
          />
        </label>
      </div>

      {error && (
        <p role="alert" className="text-sm font-semibold text-accent-800">
          {error}
        </p>
      )}

      <Button type="submit" className="w-full justify-center">
        Start shadowing
      </Button>
    </form>
  );
}

export function ListeningLobbyView({ onSelectLesson }: ListeningLobbyViewProps) {
  const [tab, setTab] = useState<"videos" | "clip">("videos");
  const [level, setLevel] = useState("All");
  const [search, setSearch] = useState("");

  const { data: progress } = useQuery({
    queryKey: ["ai-practice", "shadowing-progress"],
    queryFn: aiPracticeApi.getShadowingProgress,
  });

  const lessons = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SHADOWING_LESSONS.filter(
      (lesson) =>
        (level === "All" || lesson.cefrLevel === level) &&
        (!q ||
          lesson.title.toLowerCase().includes(q) ||
          lesson.channelTitle.toLowerCase().includes(q) ||
          lesson.topic.toLowerCase().includes(q)),
    );
  }, [level, search]);

  const doneIn = (lesson: ShadowingLesson) =>
    lesson.sentences.filter((s) =>
      progress?.some(
        (p) => p.lessonId === lesson.id && p.segmentId === s.id && p.passed,
      ),
    ).length;

  return (
    <div className="h-full overflow-y-auto bg-canvas p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="space-y-1">
          <h2 className="text-2xl font-semibold tracking-tight text-ink">
            Shadowing
          </h2>
          <p className="max-w-2xl text-[15px] text-ink-muted">
            Listen to a sentence from a real video, say it right after the
            speaker, and see which words were not clear.
          </p>
        </div>

        <div role="tablist" className="flex gap-2 border-b border-line">
          {(
            [
              ["videos", "Videos"],
              ["clip", "My clip"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                "-mb-px min-h-11 cursor-pointer border-b-2 px-4 text-[15px] font-semibold transition-colors",
                tab === id
                  ? "border-brand-600 text-brand-800"
                  : "border-transparent text-ink-muted hover:text-ink",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "clip" ? (
          <CustomClipForm onSelectLesson={onSelectLesson} />
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex flex-wrap gap-1.5" aria-label="Level">
                {LEVELS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={level === item}
                    onClick={() => setLevel(item)}
                    className={cn(
                      "min-h-9 cursor-pointer rounded-full px-3.5 text-[13px] font-semibold transition-colors",
                      level === item
                        ? "bg-brand-600 text-white"
                        : "bg-white text-ink hover:bg-brand-50 border border-line",
                    )}
                  >
                    {item}
                  </button>
                ))}
              </div>
              <div className="relative min-w-52 flex-1 sm:max-w-xs">
                <Search
                  size={16}
                  aria-hidden
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search videos"
                  aria-label="Search videos"
                  className={cn(inputClass, "min-h-9 pl-10")}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {lessons.map((lesson) => {
                const done = doneIn(lesson);
                const total = lesson.sentences.length;
                return (
                  <article
                    key={lesson.id}
                    className="flex flex-col overflow-hidden rounded-2xl border border-line bg-white"
                  >
                    <div className="relative aspect-video bg-slate-900">
                      <img
                        src={lesson.thumbnailUrl}
                        alt=""
                        loading="lazy"
                        className="size-full object-cover"
                      />
                      <span className="absolute left-3 top-3 rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-brand-800">
                        {lesson.cefrLevel}
                      </span>
                    </div>
                    <div className="flex flex-1 flex-col gap-3 p-4">
                      <div className="space-y-1">
                        <h3 className="text-base font-semibold text-ink">
                          {lesson.title}
                        </h3>
                        <p className="text-sm text-ink-muted">
                          {lesson.channelTitle} · {lesson.topic}
                        </p>
                        <p className="line-clamp-2 text-sm text-ink-muted">
                          {lesson.description}
                        </p>
                      </div>
                      <div className="mt-auto flex items-center justify-between gap-3">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 text-[13px] font-semibold",
                            done === total ? "text-brand-800" : "text-ink-muted",
                          )}
                        >
                          {done === total && <Check size={14} aria-hidden />}
                          {done} of {total} sentences done
                        </span>
                        <Button
                          icon={Play}
                          onClick={() => onSelectLesson(lesson)}
                        >
                          {done > 0 ? "Continue" : "Start"}
                        </Button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {lessons.length === 0 && (
              <p className="rounded-2xl border border-dashed border-line bg-white p-10 text-center text-sm text-ink-muted">
                No videos match. Try another level or search.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
