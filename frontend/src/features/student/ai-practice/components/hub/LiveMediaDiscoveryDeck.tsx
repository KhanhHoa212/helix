import { useState } from "react";
import {
  Headphones,
  MessagesSquare,
  Mic,
  Play,
  Shuffle,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { getScenarioPersona } from "../../data/scenarios";
import type { AiScenarioPreset, ListeningVideo } from "../../types";

const youtubeThumb = (videoId: string) =>
  `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

export interface LiveMediaDiscoveryDeckProps {
  speakingLevel: string | null;
  speakingScenarios: AiScenarioPreset[];
  listeningVideos: ListeningVideo[];
  onQuickStartScenario: (scenario: AiScenarioPreset) => void;
  onOpenSpeakingLobby: () => void;
  onOpenFreeChat: () => void;
  onQuickOpenVideo: (video: ListeningVideo) => void;
  onOpenListeningLobby: () => void;
}

/**
 * Clean, high-contrast 50/50 Media studio (AI Speaking & Listening Video):
 * sharp side-by-side media frames (portrait avatar / full-color 16:9 video thumb)
 * paired with crisp typography on a clean surface so text never collides with
 * YouTube thumbnail graphics in any of the 4 themes.
 */
export function LiveMediaDiscoveryDeck({
  speakingLevel,
  speakingScenarios,
  listeningVideos,
  onQuickStartScenario,
  onOpenSpeakingLobby,
  onOpenFreeChat,
  onQuickOpenVideo,
  onOpenListeningLobby,
}: LiveMediaDiscoveryDeckProps) {
  const { t, i18n } = useTranslation();
  const isVi = i18n.language.startsWith("vi");
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const [videoIdx, setVideoIdx] = useState(0);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const [failedThumbId, setFailedThumbId] = useState<string | null>(null);

  const featuredScenario =
    speakingScenarios[scenarioIdx % Math.max(1, speakingScenarios.length)];
  const featuredVideo =
    listeningVideos.length > 0
      ? listeningVideos[videoIdx % listeningVideos.length]
      : null;

  const persona = getScenarioPersona(featuredScenario);
  const avatarFailed =
    Boolean(persona.avatarUrl) && failedAvatarUrl === persona.avatarUrl;
  const thumbFailed =
    Boolean(featuredVideo) && failedThumbId === featuredVideo?.videoId;
  const scenarioTitle =
    isVi && featuredScenario.titleVi
      ? featuredScenario.titleVi
      : featuredScenario.title;
  const rawCategory = featuredScenario.category ?? "";
  const scenarioCategory = rawCategory
    ? t(`studentHome:hub.media.topics.${rawCategory.trim().toLowerCase()}`, {
        defaultValue: rawCategory,
      })
    : "";
  const videoTopic = featuredVideo
    ? t(
        `studentHome:hub.media.topics.${featuredVideo.topic.trim().toLowerCase()}`,
        { defaultValue: featuredVideo.topic },
      )
    : "";
  const videoMinutes = featuredVideo
    ? Math.max(1, Math.round(featuredVideo.durationSeconds / 60))
    : null;

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface divide-y divide-line">
      {/* ROW 1: AI SPEAKING */}
      <article data-hub-speaking-card className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <span
              className="size-1.5 rounded-full bg-emerald-500"
              aria-hidden
            />
            <span className="font-semibold text-ink">
              {speakingLevel
                ? t("studentHome:hub.media.speakingBadgeLevel", {
                    level: speakingLevel,
                  })
                : t("studentHome:hub.speakingTitle")}
            </span>
            <span aria-hidden>·</span>
            <span className="tabular-nums">
              {t("selfStudy:hub.minutesShort", {
                count: featuredScenario.estimatedMinutes ?? 4,
              })}
            </span>
          </p>

          {speakingScenarios.length > 1 && (
            <button
              type="button"
              data-hub-swap-speaking
              title={t("studentHome:hub.media.swapScenario")}
              aria-label={t("studentHome:hub.media.swapScenario")}
              onClick={() => setScenarioIdx((n) => n + 1)}
              className="grid size-7 cursor-pointer place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Shuffle size={13} aria-hidden />
            </button>
          )}
        </div>

        <div className="flex items-center gap-3.5">
          <div
            role="button"
            tabIndex={0}
            onClick={() => onQuickStartScenario(featuredScenario)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onQuickStartScenario(featuredScenario);
              }
            }}
            className="group flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="relative shrink-0">
              <div className="grid size-14 place-items-center overflow-hidden rounded-xl border border-line bg-gradient-to-br from-sky-400 to-brand-700 text-base font-bold text-white">
                {!avatarFailed && persona.avatarUrl ? (
                  <img
                    src={persona.avatarUrl}
                    alt={persona.name}
                    loading="lazy"
                    onError={() =>
                      setFailedAvatarUrl(persona.avatarUrl ?? null)
                    }
                    className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <span>{persona.name.slice(0, 1).toUpperCase()}</span>
                )}
              </div>
              <span
                aria-hidden
                className="absolute -bottom-1 -right-1 flex h-5 items-end gap-0.5 rounded-full border-2 border-surface bg-slate-900 px-1 py-0.5"
              >
                <span className="hub-eq-bar h-1.5 w-0.5 rounded-full bg-emerald-400" />
                <span
                  className="hub-eq-bar h-2.5 w-0.5 rounded-full bg-emerald-400"
                  style={{ animationDelay: "0.16s" }}
                />
                <span
                  className="hub-eq-bar h-2 w-0.5 rounded-full bg-emerald-400"
                  style={{ animationDelay: "0.3s" }}
                />
              </span>
            </div>

            <div className="min-w-0 flex-1 space-y-0.5">
              <h3 className="line-clamp-2 text-sm font-bold leading-snug text-ink transition-colors group-hover:text-[var(--hub-brand-ink)]">
                {scenarioTitle}
              </h3>
              <p className="truncate text-xs text-ink-muted">
                {scenarioCategory
                  ? `${persona.name} · ${scenarioCategory}`
                  : persona.name}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onQuickStartScenario(featuredScenario)}
            aria-label={`${t("studentHome:hub.speakingTitle")}: ${persona.name}`}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Mic size={13} className="text-[var(--hub-brand-ink)]" aria-hidden />
            <span>
              {t("studentHome:hub.media.callCharacter", {
                character: persona.name,
              })}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs font-medium text-ink-muted">
          <button
            type="button"
            data-hub-free-chat
            onClick={onOpenFreeChat}
            className="inline-flex cursor-pointer items-center gap-1 transition-colors hover:text-[var(--hub-brand-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MessagesSquare size={12} aria-hidden />
            <span>{t("studentHome:hub.media.freeChat")}</span>
          </button>
          <span aria-hidden className="text-ink-subtle">
            ·
          </span>
          <button
            type="button"
            onClick={onOpenSpeakingLobby}
            className="cursor-pointer transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("studentHome:hub.media.allScenarios")}
          </button>
        </div>
      </article>

      {/* ROW 2: LISTENING VIDEO */}
      <article data-hub-listening-card className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <Headphones
              size={13}
              className="text-[var(--hub-teal-ink)]"
              aria-hidden
            />
            <span className="font-semibold text-ink">
              {featuredVideo
                ? t("studentHome:hub.media.listeningBadgeLevel", {
                    level: featuredVideo.cefrLevel,
                  })
                : t("studentHome:hub.cardListeningTitle")}
            </span>
            {videoMinutes !== null && (
              <>
                <span aria-hidden>·</span>
                <span className="tabular-nums">
                  {t("selfStudy:hub.minutesShort", { count: videoMinutes })}
                </span>
              </>
            )}
          </p>

          {listeningVideos.length > 1 && (
            <button
              type="button"
              data-hub-swap-listening
              title={t("studentHome:hub.media.swapVideo")}
              aria-label={t("studentHome:hub.media.swapVideo")}
              onClick={() => setVideoIdx((n) => n + 1)}
              className="grid size-7 cursor-pointer place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Shuffle size={13} aria-hidden />
            </button>
          )}
        </div>

        <div className="flex items-center gap-3.5">
          <div
            role="button"
            tabIndex={0}
            onClick={() =>
              featuredVideo
                ? onQuickOpenVideo(featuredVideo)
                : onOpenListeningLobby()
            }
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                if (featuredVideo) onQuickOpenVideo(featuredVideo);
                else onOpenListeningLobby();
              }
            }}
            className="group flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="relative h-[60px] w-[106px] shrink-0 overflow-hidden rounded-xl border border-line bg-[var(--hub-teal-soft)]">
              {featuredVideo && !thumbFailed ? (
                <img
                  src={youtubeThumb(featuredVideo.videoId)}
                  alt=""
                  loading="lazy"
                  onError={() => setFailedThumbId(featuredVideo.videoId)}
                  className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              ) : (
                <div aria-hidden className="hub-listen-stage size-full" />
              )}
              <span
                aria-hidden
                className="absolute inset-0 grid place-items-center bg-slate-950/20 transition-colors group-hover:bg-slate-950/30"
              >
                <span className="grid size-8 place-items-center rounded-full border border-[var(--hub-play-ring)] bg-slate-950/75 text-white shadow-sm transition-transform duration-200 group-hover:scale-110">
                  <Play size={13} className="translate-x-0.5 fill-current" />
                </span>
              </span>
            </div>

            <div className="min-w-0 flex-1 space-y-0.5">
              <h3 className="line-clamp-2 text-sm font-bold leading-snug text-ink transition-colors group-hover:text-[var(--hub-teal-ink)]">
                {featuredVideo
                  ? featuredVideo.title
                  : t("studentHome:hub.cardListeningTitle")}
              </h3>
              <p className="truncate text-xs text-ink-muted">
                {featuredVideo
                  ? `${featuredVideo.channelTitle} · ${videoTopic}`
                  : t("studentHome:hub.cardListeningDesc")}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              featuredVideo
                ? onQuickOpenVideo(featuredVideo)
                : onOpenListeningLobby()
            }
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>{t("studentHome:hub.media.watchAndAnswer")}</span>
          </button>
        </div>

        <div className="flex items-center pt-0.5 text-xs font-medium text-ink-muted">
          <button
            type="button"
            onClick={onOpenListeningLobby}
            className="cursor-pointer transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {featuredVideo
              ? t("studentHome:hub.media.videoLibraryLevel", {
                  level: featuredVideo.cefrLevel,
                })
              : t("studentHome:hub.media.videoLibrary")}
          </button>
        </div>
      </article>
    </div>
  );
}
