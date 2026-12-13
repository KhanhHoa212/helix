/*
 * Video and work side by side on a wide screen, the same in the quiz and in dictation. The video column is never wider
 * than the video can be at the screen's height; the work column keeps a readable width (24rem to 36rem, about 38% of
 * the row) and takes all the room left over. So on a laptop the video is about 60% of the row, and on a wide but short
 * screen the space the video cannot use goes to the questions, not to a gap between the two.
 *
 * The heights are measured on the page's scrolling area (a size container): the quiz keeps 13.5rem under its video
 * for the script plus its padding (1.5rem above from lg, 2rem from xl, 1.5rem below); dictation keeps its padding.
 */

/** The quiz: the scrolling area is the size container. */
export const QUIZ_COLUMNS =
  "lg:grid-cols-[minmax(0,calc((100cqh-16.5rem)*16/9))_minmax(clamp(24rem,38%,36rem),1fr)] xl:grid-cols-[minmax(0,calc((100cqh-17rem)*16/9))_minmax(clamp(24rem,38%,36rem),1fr)]";

/** Dictation: the scrolling area is the size container. */
export const DICTATION_COLUMNS =
  "lg:grid-cols-[minmax(0,calc((100cqh-4.5rem)*16/9))_minmax(clamp(24rem,38%,36rem),1fr)]";
