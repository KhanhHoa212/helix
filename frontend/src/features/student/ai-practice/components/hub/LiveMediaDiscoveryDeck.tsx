import { useState } from "react";
import { ArrowRight, Headphones, Mic, Play } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { getScenarioPersona } from "../../data/scenarios";
import type { AiScenarioPreset, ListeningVideo } from "../../types";

const youtubeThumb = (videoId: string) =>
  `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

export interface LiveMediaDiscoveryDeckProps {
  speakingLevel: string | null;
  featuredScenario: AiScenarioPreset;
  featuredVideo: ListeningVideo | null;
  onQuickStartScenario: (scenario: AiScenarioPreset) => void;
  onOpenSpeakingLobby: () => void;
  onQuickOpenVideo: (video: ListeningVideo) => void;
  onOpenListeningLobby: () => void;
}

/**
 * Perfectly symmetric 50/50 Rich Media discovery cards (AI Speaking & Listening Video):
 * identical h-44 visual media stage, identical tactile 3D shell, and identical bottom
 * action bar — zero tonal mismatch across all four HELIX themes.
 */
export function LiveMediaDiscoveryDeck({
  speakingLevel,
  featuredScenario,
  featuredVideo,
  onQuickStartScenario,
  onOpenSpeakingLobby,
  onQuickOpenVideo,
  onOpenListeningLobby,
}: LiveMediaDiscoveryDeckProps) {
  const { t, i18n } = useTranslation();
  const isVi = i18n.language.startsWith("vi");
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const [failedThumbId, setFailedThumbId] = useState<string | null>(null);

  const persona = getScenarioPersona(featuredScenario);
  const avatarFailed =
    Boolean(persona.avatarUrl) && failedAvatarUrl === persona.avatarUrl;
  const thumbFailed =
    Boolean(featuredVideo) && failedThumbId === featuredVideo?.videoId;
  const scenarioTitle =
    isVi && featuredScenario.titleVi
      ? featuredScenario.titleVi
      : featuredScenario.title;
  const scenarioHint =
    isVi && featuredScenario.descriptionVi
      ? featuredScenario.descriptionVi
      : (featuredScenario.description ?? "");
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
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* LEFT: AI SPEAKING CARD */}
      <article
        data-hub-speaking-card
        className="hub-tactile-card group flex flex-col justify-between overflow-hidden rounded-[24px]"
      >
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
          className="hub-speak-stage relative flex h-44 w-full cursor-pointer flex-col justify-between overflow-hidden p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--hub-border)] bg-[var(--hub-surface)]/85 px-2.5 py-1 text-xs font-bold text-ink backdrop-blur-xs">
              <span
                className="size-2 rounded-full bg-emerald-500"
                aria-hidden
              />
              <span>
                {speakingLevel
                  ? t("studentHome:hub.media.speakingBadgeLevel", {
                      level: speakingLevel,
                    })
                  : t("studentHome:hub.speakingTitle")}
              </span>
            </span>
            <span className="rounded-lg bg-[var(--hub-surface)]/85 px-2 py-0.5 text-xs font-bold tabular-nums text-ink-muted backdrop-blur-xs">
              {t("selfStudy:hub.minutesShort", {
                count: featuredScenario.estimatedMinutes ?? 4,
              })}
            </span>
          </div>

          <div className="flex items-center gap-3.5">
            <div className="relative shrink-0">
              <div className="grid size-14 place-items-center overflow-hidden rounded-2xl border-2 border-[var(--hub-play-ring)] bg-gradient-to-br from-sky-400 to-brand-700 text-base font-extrabold text-white shadow-md">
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
                className="absolute -bottom-1.5 -right-1.5 flex h-6 items-end gap-0.5 rounded-full border border-[var(--hub-play-ring)] bg-sky-950/90 px-1.5 py-1 shadow-sm"
              >
                <span className="hub-eq-bar h-2 w-0.5 rounded-full bg-emerald-400" />
                <span
                  className="hub-eq-bar h-3.5 w-0.5 rounded-full bg-emerald-400"
                  style={{ animationDelay: "0.16s" }}
                />
                <span
                  className="hub-eq-bar h-2.5 w-0.5 rounded-full bg-emerald-400"
                  style={{ animationDelay: "0.3s" }}
                />
              </span>
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <h3 className="truncate text-sm font-extrabold leading-tight text-ink sm:text-base">
                {t("studentHome:hub.media.speakingCardTitle", {
                  character: persona.name,
                  topic: scenarioTitle,
                })}
              </h3>
              <div className="rounded-xl rounded-tl-xs border border-[var(--hub-border)] bg-[var(--hub-surface)]/85 px-3 py-1.5 text-xs leading-snug backdrop-blur-xs">
                <p className="truncate font-bold text-ink">
                  “{featuredScenario.openingPrompt}”
                </p>
                {scenarioHint && (
                  <p className="truncate text-ink-muted">{scenarioHint}</p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Unified Bottom Action Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-[var(--hub-border)] px-4 py-3.5">
          <button
            type="button"
            onClick={onOpenSpeakingLobby}
            className="cursor-pointer text-xs font-bold text-ink-muted underline-offset-4 transition-colors hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("studentHome:hub.media.allScenarios")}
          </button>
          <button
            type="button"
            onClick={() => onQuickStartScenario(featuredScenario)}
            aria-label={`${t("studentHome:hub.speakingTitle")}: ${persona.name}`}
            className="hub-tactile-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl border-b-[3px] border-[var(--hub-brand-lip)] bg-[var(--hub-brand)] px-4 py-2 text-xs font-extrabold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Mic size={14} aria-hidden />
            <span>
              {t("studentHome:hub.media.callCharacter", {
                character: persona.name,
              })}
            </span>
          </button>
        </div>
      </article>

      {/* RIGHT: FEATURED LISTENING VIDEO CARD */}
      <article
        data-hub-listening-card
        className="hub-tactile-card group flex flex-col justify-between overflow-hidden rounded-[24px]"
      >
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
          className="hub-listen-stage relative flex h-44 w-full cursor-pointer flex-col justify-between overflow-hidden p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-5"
        >
          {/* Real YouTube thumbnail delicately blended under theme-safe scrim */}
          {featuredVideo && !thumbFailed && (
            <>
              <img
                src={youtubeThumb(featuredVideo.videoId)}
                alt=""
                loading="lazy"
                onError={() => setFailedThumbId(featuredVideo.videoId)}
                className="pointer-events-none absolute inset-0 size-full object-cover opacity-30 transition-transform duration-500 group-hover:scale-[1.04]"
              />
              <span
                aria-hidden
                className="hub-listen-scrim pointer-events-none absolute inset-0"
              />
            </>
          )}

          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--hub-border)] bg-[var(--hub-surface)]/85 px-2.5 py-1 text-xs font-bold text-ink backdrop-blur-xs">
              <Headphones
                size={13}
                className="text-[var(--hub-teal-ink)]"
                aria-hidden
              />
              <span>
                {featuredVideo
                  ? t("studentHome:hub.media.listeningBadgeLevel", {
                      level: featuredVideo.cefrLevel,
                    })
                  : t("studentHome:hub.cardListeningTitle")}
              </span>
            </span>
            {videoMinutes !== null ? (
              <span className="rounded-lg bg-[var(--hub-surface)]/85 px-2 py-0.5 text-xs font-extrabold tabular-nums text-ink backdrop-blur-xs">
                {t("selfStudy:hub.minutesShort", { count: videoMinutes })}
              </span>
            ) : (
              <span className="rounded-lg bg-[var(--hub-surface)]/85 px-2 py-0.5 text-xs font-bold text-ink-muted backdrop-blur-xs">
                {t("studentHome:hub.tagYoutube")}
              </span>
            )}
          </div>

          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <h3 className="line-clamp-2 text-sm font-extrabold leading-tight text-ink sm:text-base">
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

            <span
              aria-hidden
              className="hub-play-disc grid size-[50px] shrink-0 place-items-center rounded-full shadow-lg transition-transform duration-200 group-hover:scale-110"
            >
              <Play size={20} className="translate-x-0.5 fill-current" />
            </span>
          </div>
        </div>

        {/* Unified Bottom Action Footer (IDENTICAL chrome to Speaking card) */}
        <div className="flex items-center justify-between gap-2 border-t border-[var(--hub-border)] px-4 py-3.5">
          <button
            type="button"
            onClick={onOpenListeningLobby}
            className="cursor-pointer text-xs font-bold text-ink-muted underline-offset-4 transition-colors hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {featuredVideo
              ? t("studentHome:hub.media.videoLibraryLevel", {
                  level: featuredVideo.cefrLevel,
                })
              : t("studentHome:hub.media.videoLibrary")}
          </button>
          <button
            type="button"
            onClick={() =>
              featuredVideo
                ? onQuickOpenVideo(featuredVideo)
                : onOpenListeningLobby()
            }
            className="hub-tactile-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl border-b-[3px] border-[var(--hub-teal-lip)] bg-[var(--hub-teal)] px-4 py-2 text-xs font-extrabold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>{t("studentHome:hub.media.watchAndAnswer")}</span>
            <ArrowRight size={14} aria-hidden />
          </button>
        </div>
      </article>
    </div>
  );
}
