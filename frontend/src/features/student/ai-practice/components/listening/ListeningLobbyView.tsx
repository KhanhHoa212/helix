import { useMemo, useState } from "react";
import {
  ArrowRight,
  ExternalLink,
  Film,
  Headphones,
  Link,
  Play,
  Search,
  Sparkles,
  Youtube,
} from "lucide-react";
import { toast } from "sonner";
import { Button, Card } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import {
  DEFAULT_LISTENING_LESSONS,
  extractYoutubeVideoId,
  generateFallbackLessonForVideo,
} from "../../data/listeningLessons";
import type { YoutubeListeningLesson } from "../../types/listening";

interface ListeningLobbyViewProps {
  onSelectLesson: (lesson: YoutubeListeningLesson) => void;
}

export function ListeningLobbyView({ onSelectLesson }: ListeningLobbyViewProps) {
  const [activeTab, setActiveTab] = useState<"catalog" | "custom">("catalog");
  const [selectedCefr, setSelectedCefr] = useState<string>("All");
  const [selectedTopic, setSelectedTopic] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [customTitle, setCustomTitle] = useState("");

  const cefrFilters = ["All", "A1", "A2", "B1", "B2"];
  const topicFilters = ["All", "Daily Life", "Science", "Music"];

  const filteredLessons = useMemo(() => {
    return DEFAULT_LISTENING_LESSONS.filter((lesson) => {
      if (selectedCefr !== "All" && lesson.cefrLevel !== selectedCefr) {
        return false;
      }
      if (selectedTopic !== "All" && lesson.topic !== selectedTopic) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = lesson.title.toLowerCase().includes(q);
        const matchesDesc = lesson.description.toLowerCase().includes(q);
        const matchesChannel = lesson.channelTitle.toLowerCase().includes(q);
        if (!matchesTitle && !matchesDesc && !matchesChannel) return false;
      }
      return true;
    });
  }, [selectedCefr, selectedTopic, searchQuery]);

  const handleStartCustomVideo = (e: React.FormEvent) => {
    e.preventDefault();
    const videoId = extractYoutubeVideoId(customUrl);
    if (!videoId) {
      toast.error(
        "Invalid YouTube URL. Please enter a valid link like https://www.youtube.com/watch?v=... or https://youtu.be/...",
      );
      return;
    }

    const customLesson = generateFallbackLessonForVideo(
      videoId,
      customTitle.trim() || undefined,
    );
    toast.success("YouTube video loaded! Segments & challenges ready.");
    onSelectLesson(customLesson);
  };

  return (
    <div className="h-full overflow-y-auto bg-canvas p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Header Hero Banner */}
        <div className="relative overflow-hidden rounded-3xl border border-indigo-200/80 bg-gradient-to-br from-indigo-900 via-indigo-800 to-slate-900 p-6 sm:p-8 text-white shadow-md">
          <div className="relative z-10 max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-extrabold text-indigo-200 backdrop-blur-md">
              <Headphones size={13} />
              <span>SEGMENTED YOUTUBE INTERACTIVE LISTENING</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Listen, Pause & Conquer Challenges
            </h2>
            <p className="text-xs sm:text-sm text-indigo-100/90 leading-relaxed">
              Never watch passively again. The video pauses at key checkpoints
              and challenges you with Dictation, Gap-fill, Comprehension,
              Shadowing, and Fact Detective before unlocking the next part!
            </p>
          </div>
          <div className="absolute right-4 bottom-2 opacity-15 pointer-events-none sm:opacity-20">
            <Youtube size={160} />
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-line gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("catalog")}
            className={cn(
              "flex items-center gap-2 pb-3 px-4 text-xs sm:text-sm font-extrabold transition-all cursor-pointer border-b-2 -mb-px",
              activeTab === "catalog"
                ? "border-indigo-600 text-indigo-700"
                : "border-transparent text-ink-muted hover:text-ink",
            )}
          >
            <Film size={16} />
            <span>Curated Video Library</span>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] text-indigo-700">
              {DEFAULT_LISTENING_LESSONS.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("custom")}
            className={cn(
              "flex items-center gap-2 pb-3 px-4 text-xs sm:text-sm font-extrabold transition-all cursor-pointer border-b-2 -mb-px",
              activeTab === "custom"
                ? "border-indigo-600 text-indigo-700"
                : "border-transparent text-ink-muted hover:text-ink",
            )}
          >
            <Link size={16} />
            <span>Paste YouTube URL</span>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] text-emerald-700 font-bold">
              Custom
            </span>
          </button>
        </div>

        {/* TAB 1: CURATED CATALOG */}
        {activeTab === "catalog" && (
          <div className="space-y-6">
            {/* Filters Row */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-white p-4 shadow-2xs">
              {/* CEFR Level Selector */}
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-extrabold text-ink-muted mr-1">
                  CEFR:
                </span>
                {cefrFilters.map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setSelectedCefr(level)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-xs font-extrabold transition-all cursor-pointer",
                      selectedCefr === level
                        ? "bg-indigo-600 text-white shadow-2xs"
                        : "bg-surface-muted text-ink-muted hover:text-ink",
                    )}
                  >
                    {level}
                  </button>
                ))}
              </div>

              {/* Topic Selector */}
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-extrabold text-ink-muted mr-1">
                  Topic:
                </span>
                {topicFilters.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => setSelectedTopic(topic)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-xs font-bold transition-all cursor-pointer",
                      selectedTopic === topic
                        ? "bg-indigo-50 text-indigo-900 border border-indigo-200"
                        : "text-ink-muted hover:text-ink",
                    )}
                  >
                    {topic}
                  </button>
                ))}
              </div>

              {/* Search Bar */}
              <div className="relative min-w-56">
                <Search
                  size={14}
                  className="absolute left-3 top-2.5 text-slate-400"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search videos, topics..."
                  className="w-full rounded-xl border border-line bg-canvas pl-9 pr-3 py-1.5 text-xs font-medium outline-none focus:border-indigo-600 focus:bg-white"
                />
              </div>
            </div>

            {/* Video Cards Grid */}
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {filteredLessons.map((lesson) => (
                <Card
                  key={lesson.id}
                  className="group overflow-hidden rounded-2xl border border-line bg-white shadow-xs hover:border-indigo-300 hover:shadow-md transition-all flex flex-col"
                >
                  {/* Thumbnail with overlay duration & level */}
                  <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                    <img
                      src={lesson.thumbnailUrl}
                      alt={lesson.title}
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20" />

                    {/* CEFR Level Pill */}
                    <span className="absolute left-3 top-3 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow-xs">
                      {lesson.cefrLevel}
                    </span>

                    {/* Topic Badge */}
                    <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                      {lesson.topic}
                    </span>

                    {/* Play Icon hover cue */}
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <div className="grid h-12 w-12 place-items-center rounded-full bg-indigo-600 text-white shadow-lg shadow-indigo-600/40">
                        <Play size={22} className="ml-0.5" />
                      </div>
                    </div>

                    {/* Duration & Segment Count */}
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-[11px] font-bold text-white/90">
                      <span>{lesson.channelTitle}</span>
                      <span>
                        {lesson.segments.length} Checkpoints ·{" "}
                        {lesson.durationFormatted}
                      </span>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    <div className="space-y-1.5">
                      <h3 className="text-base font-extrabold text-brand-950 group-hover:text-indigo-600 transition-colors line-clamp-1">
                        {lesson.title}
                      </h3>
                      <p className="text-xs text-ink-muted line-clamp-2 leading-relaxed">
                        {lesson.description}
                      </p>
                    </div>

                    {/* Challenge type tags */}
                    <div className="flex flex-wrap gap-1.5 pt-1 border-t border-line">
                      {lesson.segments.map((seg, sIdx) => (
                        <span
                          key={seg.id}
                          className="rounded-md bg-surface-muted px-2 py-0.5 text-[10px] font-bold text-ink-muted"
                        >
                          {sIdx + 1}. {seg.challengeType}
                        </span>
                      ))}
                    </div>

                    <Button
                      type="button"
                      variant="primary"
                      icon={Play}
                      onClick={() => onSelectLesson(lesson)}
                      className="w-full justify-center text-xs font-bold"
                    >
                      Start Listening Quest
                    </Button>
                  </div>
                </Card>
              ))}
            </div>

            {filteredLessons.length === 0 && (
              <div className="rounded-2xl border border-dashed border-line bg-white p-12 text-center text-xs text-ink-muted">
                No videos match your active filter. Try selecting "All".
              </div>
            )}
          </div>
        )}

        {/* TAB 2: CUSTOM YOUTUBE URL */}
        {activeTab === "custom" && (
          <div className="rounded-3xl border border-line bg-white p-6 sm:p-8 shadow-xs max-w-2xl mx-auto space-y-6">
            <div className="space-y-1">
              <span className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-indigo-700">
                <Youtube size={16} /> PASTE ANY ENGLISH VIDEO
              </span>
              <h3 className="text-xl font-extrabold text-brand-950">
                Turn your favorite YouTube video into a Listening Challenge
              </h3>
              <p className="text-xs text-ink-muted leading-relaxed">
                Paste any YouTube video link with English audio or captions.
                Our engine automatically divides the video into segments and generates
                live listening challenges!
              </p>
            </div>

            <form onSubmit={handleStartCustomVideo} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="custom-url-input"
                  className="text-xs font-bold text-ink"
                >
                  YouTube Video Link:
                </label>
                <div className="relative">
                  <Link
                    size={15}
                    className="absolute left-3.5 top-3 text-slate-400"
                  />
                  <input
                    id="custom-url-input"
                    type="text"
                    required
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                    className="w-full rounded-xl border border-line bg-canvas pl-9 pr-4 py-2.5 text-xs sm:text-sm font-medium outline-none focus:border-indigo-600 focus:bg-white"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="custom-title-input"
                  className="text-xs font-bold text-ink"
                >
                  Custom Title (Optional):
                </label>
                <input
                  id="custom-title-input"
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="e.g. My Favorite English Podcast clip"
                  className="w-full rounded-xl border border-line bg-canvas px-4 py-2 text-xs sm:text-sm font-medium outline-none focus:border-indigo-600 focus:bg-white"
                />
              </div>

              <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3.5 text-xs text-indigo-950 space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <Sparkles size={14} className="text-indigo-600" />
                  <span>Zero-cost & Free Streaming</span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Video plays directly through the official YouTube player.
                  No ads injected by HELIX, 0 bandwidth fee!
                </p>
              </div>

              <Button
                type="submit"
                variant="primary"
                icon={ArrowRight}
                className="w-full justify-center font-bold"
              >
                Launch Segmented Quest →
              </Button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
