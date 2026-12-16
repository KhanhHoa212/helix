import { useState } from "react";
import { MessagesSquare, Play, Shuffle } from "lucide-react";
import { SKILL_VISUALS } from "@/features/student/proficiency/components/skillVisuals";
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
 * Full-width 50/50 Live Media Studio (AI Speaking & Listening Video):
 * Gives real visual room to the caller portrait and 16:9 YouTube thumbnail,
 * removes decorative pastel icon boxes, and anchors clean action bars along the bottom.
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

  const SpeakingIcon = SKILL_VISUALS.Speaking.icon;
  const ListeningIcon = SKILL_VISUALS.Listening.icon;

  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
      {/* CARD 1: AI SPEAKING */}
      <article
        data-hub-speaking-card
        className="flex flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface transition-colors hover:border-brand-200/80"
      >
        <div className="flex-1 space-y-4 p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="inline-flex min-w-0 items-center gap-1.5 truncate text-xs font-medium text-ink-muted">
              <SpeakingIcon
                size={14}
                className="shrink-0 text-rose-600"
                aria-hidden
              />
              <span className="font-bold text-ink">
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
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-2.5"
              >
                <Shuffle size={12} aria-hidden />
                <span className="hidden sm:inline">
                  {t("studentHome:hub.media.swapScenario")}
                </span>
              </button>
            )}
          </div>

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
            className="group flex cursor-pointer items-center gap-4 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {/* Large natural caller portrait */}
            <div className="relative shrink-0">
              <div className="grid size-[68px] place-items-center overflow-hidden rounded-full border-2 border-line bg-gradient-to-br from-sky-400 to-brand-700 text-lg font-bold text-white shadow-xs transition-transform duration-200 group-hover:scale-[1.03]">
                {!avatarFailed && persona.avatarUrl ? (
                  <img
                    src={persona.avatarUrl}
                    alt={persona.name}
                    loading="lazy"
                    onError={() =>
                      setFailedAvatarUrl(persona.avatarUrl ?? null)
                    }
                    className="size-full object-cover"
                  />
                ) : (
                  <span>{persona.name.slice(0, 1).toUpperCase()}</span>
                )}
              </div>
              <span
                aria-hidden
                className="absolute bottom-0.5 right-0.5 size-3.5 rounded-full border-2 border-surface bg-emerald-500"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <h3 className="line-clamp-2 text-base font-bold leading-snug text-ink transition-colors group-hover:text-[var(--hub-brand-ink)] sm:text-[17px]">
                {scenarioTitle}
              </h3>
              <p className="truncate text-xs font-medium text-ink-muted">
                {scenarioCategory
                  ? `${persona.name} · ${scenarioCategory}`
                  : persona.name}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-line bg-surface-muted/40 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onQuickStartScenario(featuredScenario)}
              aria-label={`${t("studentHome:hub.speakingTitle")}: ${persona.name}`}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-brand-200/70 bg-surface px-3.5 py-1.5 text-xs font-bold text-brand-700 shadow-2xs transition-colors hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <SpeakingIcon size={13} aria-hidden />
              <span>
                {t("studentHome:hub.media.callCharacter", {
                  character: persona.name,
                })}
              </span>
            </button>

            <button
              type="button"
              data-hub-free-chat
              onClick={onOpenFreeChat}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <MessagesSquare size={12} aria-hidden />
              <span>{t("studentHome:hub.media.freeChat")}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenSpeakingLobby}
            className="cursor-pointer whitespace-nowrap text-xs font-medium text-ink-muted transition-colors hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("studentHome:hub.media.allScenarios")}
          </button>
        </div>
      </article>

      {/* CARD 2: LISTENING VIDEO */}
      <article
        data-hub-listening-card
        className="flex flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface transition-colors hover:border-brand-200/80"
      >
        <div className="flex-1 space-y-4 p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="inline-flex min-w-0 items-center gap-1.5 truncate text-xs font-medium text-ink-muted">
              <ListeningIcon
                size={14}
                className="shrink-0 text-amber-600"
                aria-hidden
              />
              <span className="font-bold text-ink">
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
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-2.5"
              >
                <Shuffle size={12} aria-hidden />
                <span className="hidden sm:inline">
                  {t("studentHome:hub.media.swapVideo")}
                </span>
              </button>
            )}
          </div>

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
            className="group flex cursor-pointer items-center gap-4 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {/* Generous 16:9 YouTube preview frame */}
            <div className="relative h-[68px] w-[120px] shrink-0 overflow-hidden rounded-xl border border-line bg-surface-muted sm:h-[84px] sm:w-[150px]">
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
                <span className="grid size-9 place-items-center rounded-full border border-[var(--hub-play-ring)] bg-slate-950/75 text-white shadow-sm transition-transform duration-200 group-hover:scale-110">
                  <Play size={14} className="translate-x-0.5 fill-current" />
                </span>
              </span>
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <h3 className="line-clamp-2 text-base font-bold leading-snug text-ink transition-colors group-hover:text-[var(--hub-brand-ink)] sm:text-[17px]">
                {featuredVideo
                  ? featuredVideo.title
                  : t("studentHome:hub.cardListeningTitle")}
              </h3>
              <p className="truncate text-xs font-medium text-ink-muted">
                {featuredVideo
                  ? `${featuredVideo.channelTitle} · ${videoTopic}`
                  : t("studentHome:hub.cardListeningDesc")}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-line bg-surface-muted/40 px-5 py-3">
          <button
            type="button"
            onClick={() =>
              featuredVideo
                ? onQuickOpenVideo(featuredVideo)
                : onOpenListeningLobby()
            }
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-brand-200/70 bg-surface px-3.5 py-1.5 text-xs font-bold text-brand-700 shadow-2xs transition-colors hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Play size={12} className="fill-current" aria-hidden />
            <span>{t("studentHome:hub.media.watchAndAnswer")}</span>
          </button>

          <button
            type="button"
            onClick={onOpenListeningLobby}
            className="cursor-pointer whitespace-nowrap text-xs font-medium text-ink-muted transition-colors hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
