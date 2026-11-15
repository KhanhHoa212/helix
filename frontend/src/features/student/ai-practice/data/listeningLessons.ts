import type { ShadowingLesson } from "../types";

/**
 * Sample lessons. The sentences and their start/end seconds are estimates: check them against
 * the video and adjust before relying on them.
 */
export const SHADOWING_LESSONS: ShadowingLesson[] = [
  {
    id: "cafe-ordering-a1",
    videoId: "ba_MupFp91E",
    title: "Ordering at a Cafe",
    description:
      "Everyday sentences from a cafe counter: ordering a drink, choosing milk and paying.",
    cefrLevel: "A1",
    topic: "Daily Life",
    channelTitle: "Easy English Conversations",
    thumbnailUrl: "https://img.youtube.com/vi/ba_MupFp91E/hqdefault.jpg",
    durationFormatted: "2:45",
    sentences: [
      {
        id: "cafe-1",
        text: "What can I get started for you today?",
        speaker: "Barista",
        vietnameseMeaning: "Hôm nay tôi có thể lấy gì cho bạn ạ?",
        tip: "Say \"get started\" smoothly, like one word.",
        startSeconds: 7,
        endSeconds: 14,
      },
      {
        id: "cafe-2",
        text: "Could I please get a large iced latte?",
        speaker: "Customer",
        vietnameseMeaning: "Cho tôi một ly latte đá cỡ lớn được không?",
        tip: "Link \"get a\" and \"iced latte\".",
        startSeconds: 15,
        endSeconds: 24,
      },
      {
        id: "cafe-3",
        text: "What kind of milk would you prefer?",
        speaker: "Barista",
        vietnameseMeaning: "Bạn thích loại sữa nào hơn?",
        startSeconds: 28,
        endSeconds: 35,
      },
      {
        id: "cafe-4",
        text: "Will you be paying with cash or credit card today?",
        speaker: "Barista",
        vietnameseMeaning: "Hôm nay bạn sẽ thanh toán bằng tiền mặt hay thẻ tín dụng?",
        startSeconds: 68,
        endSeconds: 80,
      },
      {
        id: "cafe-5",
        text: "Would you like that for here or to go?",
        speaker: "Barista",
        vietnameseMeaning: "Bạn dùng tại đây hay mang đi ạ?",
        tip: "The voice goes up on \"here\" and down on \"to go\".",
        startSeconds: 85,
        endSeconds: 95,
      },
    ],
  },
  {
    id: "why-do-we-dream-a2",
    videoId: "2W85Dwxx218",
    title: "Why Do We Dream?",
    description:
      "Clear narration about dreams, sleep and memory. Good for steady, even rhythm.",
    cefrLevel: "A2",
    topic: "Science",
    channelTitle: "TED-Ed",
    thumbnailUrl: "https://img.youtube.com/vi/2W85Dwxx218/hqdefault.jpg",
    durationFormatted: "4:32",
    sentences: [
      {
        id: "dream-1",
        text: "Every night, our minds take us on wild adventures.",
        speaker: "Narrator",
        vietnameseMeaning: "Mỗi đêm, tâm trí đưa chúng ta vào những cuộc phiêu lưu hoang dã.",
        startSeconds: 0,
        endSeconds: 8,
      },
      {
        id: "dream-2",
        text: "Most dreaming occurs during REM sleep.",
        speaker: "Narrator",
        vietnameseMeaning: "Phần lớn giấc mơ xảy ra trong giai đoạn ngủ REM.",
        tip: "REM is said letter by letter: R, E, M.",
        startSeconds: 33,
        endSeconds: 42,
      },
      {
        id: "dream-3",
        text: "Scientists believe dreaming helps our brain sort through memories.",
        speaker: "Narrator",
        vietnameseMeaning: "Các nhà khoa học tin rằng giấc mơ giúp não bộ sắp xếp các ký ức.",
        startSeconds: 71,
        endSeconds: 82,
      },
      {
        id: "dream-4",
        text: "Dreams provide a safe biological space to process intense feelings.",
        speaker: "Narrator",
        vietnameseMeaning:
          "Giấc mơ mang lại một không gian sinh học an toàn để xử lý những cảm xúc mãnh liệt.",
        tip: "Stress \"safe\", \"biological\" and \"space\".",
        startSeconds: 111,
        endSeconds: 123,
      },
    ],
  },
  {
    id: "memory-trust-b1",
    videoId: "HVWbrNls-Kw",
    title: "Can You Trust Your Own Memory?",
    description:
      "Longer sentences about how memory works. Practise keeping your breath for the whole sentence.",
    cefrLevel: "B1",
    topic: "Science",
    channelTitle: "TED-Ed",
    thumbnailUrl: "https://img.youtube.com/vi/HVWbrNls-Kw/hqdefault.jpg",
    durationFormatted: "4:56",
    sentences: [
      {
        id: "mem-1",
        text: "Many people assume our memory works like a digital recording device.",
        speaker: "Narrator",
        vietnameseMeaning:
          "Nhiều người cho rằng trí nhớ hoạt động như một thiết bị ghi âm kỹ thuật số.",
        startSeconds: 0,
        endSeconds: 10,
      },
      {
        id: "mem-2",
        text: "Every time you recall an event, your brain actively reconstructs the memory.",
        speaker: "Narrator",
        vietnameseMeaning:
          "Mỗi lần bạn nhớ lại một sự kiện, não bộ chủ động dựng lại ký ức đó.",
        startSeconds: 36,
        endSeconds: 48,
      },
      {
        id: "mem-3",
        text: "External suggestions can subtly reshape our recollections over time.",
        speaker: "Narrator",
        vietnameseMeaning:
          "Những gợi ý từ bên ngoài có thể âm thầm thay đổi hồi ức của chúng ta theo thời gian.",
        tip: "\"Subtly\" has a silent b: SUT-lee.",
        startSeconds: 79,
        endSeconds: 90,
      },
      {
        id: "mem-4",
        text: "Memories are not passive archives; they are creative acts of imagination.",
        speaker: "Narrator",
        vietnameseMeaning:
          "Ký ức không phải kho lưu trữ thụ động; chúng là hành động sáng tạo của trí tưởng tượng.",
        tip: "Pause briefly at the semicolon.",
        startSeconds: 121,
        endSeconds: 133,
      },
    ],
  },
  {
    id: "count-on-me-lyrics",
    videoId: "4JNtAtGGNRU",
    title: "Count On Me",
    description:
      "Sing-along lines about friendship. Songs are fast, so use the slow speed first.",
    cefrLevel: "A2",
    topic: "Music",
    channelTitle: "Bruno Mars",
    thumbnailUrl: "https://img.youtube.com/vi/4JNtAtGGNRU/hqdefault.jpg",
    durationFormatted: "3:17",
    sentences: [
      {
        id: "song-1",
        text: "If you ever find yourself stuck in the middle of the sea, I'll sail the world to find you.",
        speaker: "Bruno Mars",
        vietnameseMeaning:
          "Nếu bạn từng bị mắc kẹt giữa biển khơi, tôi sẽ đi khắp thế giới để tìm bạn.",
        startSeconds: 0,
        endSeconds: 12,
      },
      {
        id: "song-2",
        text: "You can count on me like one, two, three, I'll be there.",
        speaker: "Bruno Mars",
        vietnameseMeaning: "Bạn có thể trông cậy vào tôi như đếm một, hai, ba, tôi sẽ ở đó.",
        startSeconds: 29,
        endSeconds: 40,
      },
      {
        id: "song-3",
        text: "Cause that's what friends are supposed to do.",
        speaker: "Bruno Mars",
        vietnameseMeaning: "Vì đó chính là điều bạn bè nên làm cho nhau.",
        tip: "\"That's what\" and \"supposed to\" are said together, fast.",
        startSeconds: 66,
        endSeconds: 74,
      },
    ],
  },
];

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

/** A one-sentence lesson from a clip the student picked. Its scores are not saved. */
export function buildCustomLesson(input: {
  videoId: string;
  text: string;
  startSeconds: number;
  endSeconds: number;
}): ShadowingLesson {
  return {
    id: `custom-${input.videoId}`,
    videoId: input.videoId,
    title: "My clip",
    description: "A sentence you picked from a YouTube video.",
    cefrLevel: "A2",
    topic: "My clip",
    channelTitle: "YouTube",
    thumbnailUrl: `https://img.youtube.com/vi/${input.videoId}/hqdefault.jpg`,
    durationFormatted: "",
    sentences: [
      {
        id: "custom-1",
        text: input.text,
        vietnameseMeaning: "",
        startSeconds: input.startSeconds,
        endSeconds: input.endSeconds,
      },
    ],
  };
}

/** Custom clips are not saved, so they have no progress. */
export const isCustomLesson = (lesson: ShadowingLesson) =>
  lesson.id.startsWith("custom-");
