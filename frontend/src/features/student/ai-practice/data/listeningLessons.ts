/** A video offered in the lobby. Its sentences and quiz come from the video's captions when it is opened. */
export interface CatalogVideo {
  videoId: string;
  title: string;
  channelTitle: string;
  /** An editorial estimate from the series' own level and the language used, not a measured score. */
  cefrLevel: "A1" | "A2" | "B1" | "B2";
  topic: string;
  description: string;
  /** Length of the video, in seconds, as read from the video itself. */
  durationSeconds: number;
}

const BBC = "BBC Learning English";

/**
 * Add a video only after checking that it exists, can be embedded and has English captions (captions a person
 * wrote are better than automatic ones). Every video below was checked on 2026-11-18 and has captions written by
 * the publisher. Keep the list short and ordered from easiest to hardest: the lobby shows it in this order.
 */
export const CATALOG_VIDEOS: CatalogVideo[] = [
  // A1: slow, short conversations (BBC Easy English Conversations)
  {
    videoId: "I_tRSrPru94",
    title: "How to introduce yourself",
    channelTitle: BBC,
    cefrLevel: "A1",
    topic: "Daily life",
    description:
      "Easy English Conversations, episode 1. A short, slow chat to learn how people say hello and introduce themselves.",
    durationSeconds: 157,
  },
  {
    videoId: "bq6GBbh3uhU",
    title: "How to talk about your daily routine",
    channelTitle: BBC,
    cefrLevel: "A1",
    topic: "Daily life",
    description:
      "Easy English Conversations. Learn how to say what you do every day, with clear and slow speech.",
    durationSeconds: 297,
  },

  // A2: natural but easy conversations (BBC Easy English Conversations, Real Easy English)
  {
    videoId: "Te-UyphkKRk",
    title: "Describing your home",
    channelTitle: BBC,
    cefrLevel: "A2",
    topic: "Daily life",
    description:
      "Easy English Conversations, episode 20. Two people describe where they live and the rooms they like.",
    durationSeconds: 384,
  },
  {
    videoId: "ChYnYM0txRk",
    title: "Do you like spicy food?",
    channelTitle: BBC,
    cefrLevel: "A2",
    topic: "Food",
    description:
      "Real Easy English. Speakers share what they think about spicy food in natural, easy English.",
    durationSeconds: 342,
  },

  // B1: real topics at a steady pace (Real Easy English, TED-Ed)
  {
    videoId: "bGxdYW_6rjQ",
    title: "What are the pros and cons of living in a city?",
    channelTitle: BBC,
    cefrLevel: "B1",
    topic: "Society",
    description:
      "Real Easy English. A balanced conversation with reasons for and against city life.",
    durationSeconds: 342,
  },
  {
    videoId: "VFA53-P4yPo",
    title: "Tips for feeling confident in job interviews",
    channelTitle: BBC,
    cefrLevel: "B1",
    topic: "Work",
    description:
      "Real Easy English. Practical advice for job interviews, spoken in clear everyday English.",
    durationSeconds: 382,
  },
  {
    videoId: "2W85Dwxx218",
    title: "Why Do We Dream?",
    channelTitle: "TED-Ed",
    cefrLevel: "B1",
    topic: "Science",
    description:
      "Clear narration about dreams and sleep, with captions written by people. Good for a steady rhythm.",
    durationSeconds: 338,
  },

  // B2: faster speech and more abstract topics (6 Minute English, TED-Ed)
  {
    videoId: "CelIpn03m1w",
    title: "Why gold is so valuable",
    channelTitle: BBC,
    cefrLevel: "B2",
    topic: "Money",
    description:
      "6 Minute English. Why people have valued gold for thousands of years.",
    durationSeconds: 389,
  },
  {
    videoId: "h6CmKF-mN2U",
    title: "Which is better: Buying or renting a home?",
    channelTitle: "TED-Ed",
    cefrLevel: "B2",
    topic: "Money",
    description:
      "An animated lesson that weighs the costs and risks of owning against renting.",
    durationSeconds: 364,
  },
  {
    videoId: "GDwLjLHsGGg",
    title: "What can science tell us about the pain of a broken heart?",
    channelTitle: BBC,
    cefrLevel: "B2",
    topic: "Science",
    description:
      "6 Minute English. What research says about emotional pain and why it hurts.",
    durationSeconds: 365,
  },
];

/** "5 min" for the lobby: the length rounded to the nearest minute, never less than 1. */
export function formatDuration(seconds: number): string {
  return `${Math.max(1, Math.round(seconds / 60))} min`;
}

export function extractYoutubeVideoId(url: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();

  // If user pasted just the 11-char ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  // Matches standard and shortened youtube URLs
  const regExp =
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/;
  const match = trimmed.match(regExp);
  return match ? match[1] : null;
}
