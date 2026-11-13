import type { YoutubeListeningLesson } from "../types";

export const DEFAULT_LISTENING_LESSONS: YoutubeListeningLesson[] = [
  {
    id: "cafe-ordering-a1",
    videoId: "ba_MupFp91E",
    title: "Ordering at a Cafe - Daily English Conversation",
    description:
      "Practice listening to natural everyday conversations when ordering food and drinks in an English-speaking cafe.",
    cefrLevel: "A1",
    topic: "Daily Life",
    channelTitle: "Easy English Conversations",
    thumbnailUrl: "https://img.youtube.com/vi/ba_MupFp91E/hqdefault.jpg",
    durationFormatted: "2:45",
    segments: [
      {
        id: "cafe-seg-1",
        orderIndex: 1,
        title: "Greeting & Order Request",
        startSeconds: 0,
        endSeconds: 24,
        transcriptSnippet:
          "Good morning! Welcome to Sunny Cafe. What can I get started for you today? Hi! Could I please get a large iced latte?",
        challengeType: "comprehension",
        challenge: {
          type: "comprehension",
          question: "What drink did the customer ask for first?",
          options: [
            { id: "A", text: "A small hot black coffee" },
            { id: "B", text: "A large iced latte" },
            { id: "C", text: "A cup of hot green tea" },
            { id: "D", text: "A bottle of cold mineral water" },
          ],
          correctOptionId: "B",
          explanation:
            "The customer said clearly: 'Could I please get a large iced latte?'.",
        },
      },
      {
        id: "cafe-seg-2",
        orderIndex: 2,
        title: "Milk & Sweetness Options",
        startSeconds: 25,
        endSeconds: 52,
        transcriptSnippet:
          "Sure thing! What kind of milk would you prefer? We have whole milk, oat milk, and almond milk. Oat milk sounds great, please.",
        challengeType: "missing-words",
        challenge: {
          type: "missing-words",
          sentenceWithBlanks:
            "What kind of [blank_1] would you prefer? Oat milk sounds [blank_2], please.",
          missingWords: ["milk", "great"],
          wordBank: ["milk", "tea", "great", "water", "sugar", "expensive"],
          explanation:
            "The barista asks for the milk preference ('milk') and the customer answers that oat milk sounds 'great'.",
        },
      },
      {
        id: "cafe-seg-3",
        orderIndex: 3,
        title: "Total Price & Payment",
        startSeconds: 53,
        endSeconds: 84,
        transcriptSnippet:
          "That comes out to four dollars and fifty cents. Will you be paying with cash or credit card today?",
        challengeType: "dictation",
        challenge: {
          type: "dictation",
          targetSentence:
            "Will you be paying with cash or credit card today?",
          vietnameseMeaning:
            "Hôm nay bạn sẽ thanh toán bằng tiền mặt hay thẻ tín dụng?",
          allowedTolerancePercent: 95,
        },
      },
      {
        id: "cafe-seg-4",
        orderIndex: 4,
        title: "Takeaway or Dine-in",
        startSeconds: 85,
        endSeconds: 112,
        transcriptSnippet:
          "Would you like that for here or to go? To go, thank you so much! Have a wonderful day!",
        challengeType: "shadowing",
        challenge: {
          type: "shadowing",
          quote: "Would you like that for here or to go?",
          speaker: "Barista",
          phoneticFocus:
            "Notice the natural intonation rise on 'here' and drop on 'to go'.",
          vietnameseMeaning: "Bạn dùng tại đây hay mang đi ạ?",
        },
      },
      {
        id: "cafe-seg-5",
        orderIndex: 5,
        title: "Order Pick-up Check",
        startSeconds: 113,
        endSeconds: 140,
        transcriptSnippet:
          "Your iced latte is ready at the pickup counter. Don't forget a straw and napkin on your way out.",
        challengeType: "fact-detective",
        challenge: {
          type: "fact-detective",
          statement:
            "The customer was told their drink would take 15 minutes to prepare.",
          answer: "False",
          evidenceSnippet:
            "Your iced latte is ready right now at the pickup counter.",
          explanation:
            "The barista says the drink is ready immediately at the pickup counter, not taking 15 minutes.",
        },
      },
    ],
  },
  {
    id: "why-do-we-dream-a2",
    videoId: "2W85Dwxx218",
    title: "Why Do We Dream? (TED-Ed)",
    description:
      "Explore the fascinating science of human dreams, sleep cycles, and brain memory consolidation.",
    cefrLevel: "A2",
    topic: "Science",
    channelTitle: "TED-Ed",
    thumbnailUrl: "https://img.youtube.com/vi/2W85Dwxx218/hqdefault.jpg",
    durationFormatted: "4:32",
    segments: [
      {
        id: "dream-seg-1",
        orderIndex: 1,
        title: "The Mystery of Nightly Dreams",
        startSeconds: 0,
        endSeconds: 32,
        transcriptSnippet:
          "Every night, our minds take us on wild adventures through vivid landscapes and strange scenarios that feel completely real.",
        challengeType: "comprehension",
        challenge: {
          type: "comprehension",
          question: "How does the speaker describe our experience of dreams?",
          options: [
            { id: "A", text: "Boring memories we easily forget" },
            { id: "B", text: "Wild adventures that feel completely real" },
            { id: "C", text: "Physical movements our body makes while awake" },
            { id: "D", text: "Dangerous visions that always cause sickness" },
          ],
          correctOptionId: "B",
          explanation:
            "The speaker explicitly states that dreams take us on 'wild adventures through vivid landscapes and strange scenarios that feel completely real'.",
        },
      },
      {
        id: "dream-seg-2",
        orderIndex: 2,
        title: "REM Sleep & Brain Activity",
        startSeconds: 33,
        endSeconds: 70,
        transcriptSnippet:
          "Most dreaming occurs during REM sleep, a stage where brain activity looks almost identical to when we are wide awake.",
        challengeType: "missing-words",
        challenge: {
          type: "missing-words",
          sentenceWithBlanks:
            "Most dreaming occurs during [blank_1] sleep, where brain activity looks almost [blank_2] to when awake.",
          missingWords: ["REM", "identical"],
          wordBank: ["REM", "deep", "identical", "different", "slow", "quiet"],
          explanation:
            "Dreams happen primarily during REM sleep, and brain activity is almost identical to being awake.",
        },
      },
      {
        id: "dream-seg-3",
        orderIndex: 3,
        title: "Memory Consolidation Theory",
        startSeconds: 71,
        endSeconds: 110,
        transcriptSnippet:
          "Scientists believe dreaming helps our brain sort through memories and organize new information from the day.",
        challengeType: "dictation",
        challenge: {
          type: "dictation",
          targetSentence:
            "Scientists believe dreaming helps our brain sort through memories.",
          vietnameseMeaning:
            "Các nhà khoa học tin rằng giấc mơ giúp não bộ của chúng ta sắp xếp các ký ức.",
          allowedTolerancePercent: 95,
        },
      },
      {
        id: "dream-seg-4",
        orderIndex: 4,
        title: "Emotional Regulation",
        startSeconds: 111,
        endSeconds: 150,
        transcriptSnippet:
          "Dreams provide a safe biological space to process intense feelings without stress chemicals.",
        challengeType: "shadowing",
        challenge: {
          type: "shadowing",
          quote: "Dreams provide a safe biological space to process intense feelings.",
          speaker: "Narrator",
          phoneticFocus:
            "Stress on 'safe biological space' and smooth transition into 'process intense feelings'.",
          vietnameseMeaning:
            "Giấc mơ mang lại một không gian sinh học an toàn để xử lý những cảm xúc mãnh liệt.",
        },
      },
      {
        id: "dream-seg-5",
        orderIndex: 5,
        title: "Fact Detective on Sleep Stages",
        startSeconds: 151,
        endSeconds: 195,
        transcriptSnippet:
          "Animals like dogs, cats, and birds also experience REM sleep patterns similar to humans.",
        challengeType: "fact-detective",
        challenge: {
          type: "fact-detective",
          statement:
            "Humans are the only living creatures on Earth that experience REM sleep.",
          answer: "False",
          evidenceSnippet:
            "Animals like dogs, cats, and birds also experience REM sleep patterns similar to humans.",
          explanation:
            "The narrator points out that dogs, cats, and birds also have REM sleep, proving humans are not the only ones.",
        },
      },
    ],
  },
  {
    id: "memory-trust-b1",
    videoId: "HVWbrNls-Kw",
    title: "Can You Trust Your Own Memory? (TED-Ed)",
    description:
      "Understand why human memory is not like a video recorder and how memories are reconstructed every time we recall them.",
    cefrLevel: "B1",
    topic: "Science",
    channelTitle: "TED-Ed",
    thumbnailUrl: "https://img.youtube.com/vi/HVWbrNls-Kw/hqdefault.jpg",
    durationFormatted: "4:56",
    segments: [
      {
        id: "mem-seg-1",
        orderIndex: 1,
        title: "The Video Camera Myth",
        startSeconds: 0,
        endSeconds: 35,
        transcriptSnippet:
          "Many people assume our memory works like a digital recording device that can replay events with perfect fidelity.",
        challengeType: "comprehension",
        challenge: {
          type: "comprehension",
          question:
            "What common belief about human memory does the narrator challenge?",
          options: [
            { id: "A", text: "That memory is completely lost every year" },
            { id: "B", text: "That memory works like a perfect video recording" },
            { id: "C", text: "That humans can remember everything before birth" },
            { id: "D", text: "That animals have much stronger memory than people" },
          ],
          correctOptionId: "B",
          explanation:
            "The narrator explains people mistakenly assume memory works like a digital camera capturing events with perfect fidelity.",
        },
      },
      {
        id: "mem-seg-2",
        orderIndex: 2,
        title: "Reconstruction Process",
        startSeconds: 36,
        endSeconds: 78,
        transcriptSnippet:
          "Every time you recall an event, your brain actively reconstructs the memory from scattered neural pieces.",
        challengeType: "missing-words",
        challenge: {
          type: "missing-words",
          sentenceWithBlanks:
            "Every time you [blank_1] an event, your brain actively [blank_2] the memory.",
          missingWords: ["recall", "reconstructs"],
          wordBank: ["recall", "forget", "reconstructs", "erases", "draws", "stops"],
          explanation:
            "Memory recall is an active process of reconstruction rather than passive playback.",
        },
      },
      {
        id: "mem-seg-3",
        orderIndex: 3,
        title: "Malleability of Memories",
        startSeconds: 79,
        endSeconds: 120,
        transcriptSnippet:
          "External suggestions and emotional states can subtly reshape our recollections over time.",
        challengeType: "dictation",
        challenge: {
          type: "dictation",
          targetSentence:
            "External suggestions can subtly reshape our recollections over time.",
          vietnameseMeaning:
            "Những gợi ý bên ngoài có thể tinh tế tái định hình những hồi ức của chúng ta theo thời gian.",
          allowedTolerancePercent: 95,
        },
      },
      {
        id: "mem-seg-4",
        orderIndex: 4,
        title: "Memory Quote Shadowing",
        startSeconds: 121,
        endSeconds: 165,
        transcriptSnippet:
          "Memories are not passive archives; they are creative acts of imagination.",
        challengeType: "shadowing",
        challenge: {
          type: "shadowing",
          quote: "Memories are not passive archives; they are creative acts of imagination.",
          speaker: "Cognitive Scientist",
          phoneticFocus:
            "Clear contrast between 'passive archives' and 'creative acts of imagination'.",
          vietnameseMeaning:
            "Ký ức không phải là những kho lưu trữ thụ động; chúng là những hành vi sáng tạo của trí tưởng tượng.",
        },
      },
      {
        id: "mem-seg-5",
        orderIndex: 5,
        title: "Eyewitness Reliability Detective",
        startSeconds: 166,
        endSeconds: 210,
        transcriptSnippet:
          "Psychological studies demonstrated that confident witnesses can still accurately misremember critical details.",
        challengeType: "fact-detective",
        challenge: {
          type: "fact-detective",
          statement:
            "A person who feels 100% confident about a memory is guaranteed to be completely accurate.",
          answer: "False",
          evidenceSnippet:
            "Confident witnesses can still sincerely misremember critical details.",
          explanation:
            "The speaker proves confidence does not guarantee accuracy; confident people frequently misremember details.",
        },
      },
    ],
  },
  {
    id: "count-on-me-lyrics",
    videoId: "4JNtAtGGNRU",
    title: "Count On Me - Bruno Mars (Lyrics & Kindness)",
    description:
      "Sing along and practice natural English lyrics, friendship expressions, and conditional clauses.",
    cefrLevel: "A2",
    topic: "Music",
    channelTitle: "Bruno Mars Official",
    thumbnailUrl: "https://img.youtube.com/vi/4JNtAtGGNRU/hqdefault.jpg",
    durationFormatted: "3:17",
    segments: [
      {
        id: "song-seg-1",
        orderIndex: 1,
        title: "Opening Verse & Metaphor",
        startSeconds: 0,
        endSeconds: 28,
        transcriptSnippet:
          "If you ever find yourself stuck in the middle of the sea, I'll sail the world to find you.",
        challengeType: "missing-words",
        challenge: {
          type: "missing-words",
          sentenceWithBlanks:
            "If you ever find yourself stuck in the [blank_1] of the sea, I'll [blank_2] the world to find you.",
          missingWords: ["middle", "sail"],
          wordBank: ["middle", "bottom", "sail", "fly", "walk", "ocean"],
          explanation:
            "The lyric uses 'middle of the sea' and 'sail the world to find you'.",
        },
      },
      {
        id: "song-seg-2",
        orderIndex: 2,
        title: "The Iconic Chorus",
        startSeconds: 29,
        endSeconds: 65,
        transcriptSnippet:
          "You can count on me like one, two, three, I'll be there. And I know when I need it, I can count on you like four, three, two.",
        challengeType: "dictation",
        challenge: {
          type: "dictation",
          targetSentence:
            "You can count on me like one, two, three, I'll be there.",
          vietnameseMeaning:
            "Bạn có thể trông cậy vào tôi như đếm một, hai, ba, tôi sẽ ở ngay đó.",
          allowedTolerancePercent: 95,
        },
      },
      {
        id: "song-seg-3",
        orderIndex: 3,
        title: "Friendship Meaning Shadowing",
        startSeconds: 66,
        endSeconds: 98,
        transcriptSnippet:
          "Cause that's what friends are supposed to do, oh yeah.",
        challengeType: "shadowing",
        challenge: {
          type: "shadowing",
          quote: "Cause that's what friends are supposed to do.",
          speaker: "Bruno Mars",
          phoneticFocus:
            "Natural contraction 'that's what' and linking 'supposed to do'.",
          vietnameseMeaning: "Vì đó chính là điều mà bạn bè sinh ra để làm cho nhau.",
        },
      },
      {
        id: "song-seg-4",
        orderIndex: 4,
        title: "Song Theme Comprehension",
        startSeconds: 99,
        endSeconds: 135,
        transcriptSnippet:
          "If you're tossin' and you're turnin' and you just can't fall asleep, I'll sing a song beside you.",
        challengeType: "comprehension",
        challenge: {
          type: "comprehension",
          question: "What does the singer offer to do if his friend cannot fall asleep?",
          options: [
            { id: "A", text: "Turn on bright lights" },
            { id: "B", text: "Sing a gentle song beside them" },
            { id: "C", text: "Leave them alone in silence" },
            { id: "D", text: "Call an ambulance" },
          ],
          correctOptionId: "B",
          explanation:
            "The lyric says: 'I'll sing a song beside you' to help them fall asleep.",
        },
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

export function generateFallbackLessonForVideo(
  videoId: string,
  customTitle?: string,
): YoutubeListeningLesson {
  return {
    id: `custom-${videoId}`,
    videoId,
    title: customTitle || "Custom YouTube English Challenge",
    description:
      "Interactive segmented practice generated for this video. Watch each segment and conquer the challenge to unlock the next part!",
    cefrLevel: "A2",
    topic: "Daily Life",
    channelTitle: "YouTube Creator",
    thumbnailUrl: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
    durationFormatted: "3:00",
    segments: [
      {
        id: `seg-${videoId}-1`,
        orderIndex: 1,
        title: "Segment 1: Key Detail Check",
        startSeconds: 0,
        endSeconds: 30,
        transcriptSnippet:
          "Listen carefully to the speaker's main introduction and tone.",
        challengeType: "comprehension",
        challenge: {
          type: "comprehension",
          question:
            "Did the speaker speak in a confident and natural tone in this opening segment?",
          options: [
            { id: "A", text: "Yes, fluent and conversational" },
            { id: "B", text: "No, completely silent" },
            { id: "C", text: "Speaking only in whispers" },
            { id: "D", text: "Speaking in robotic monotone" },
          ],
          correctOptionId: "A",
          explanation:
            "Great job paying attention to tone, pace, and vocal inflection in spoken English!",
        },
      },
      {
        id: `seg-${videoId}-2`,
        orderIndex: 2,
        title: "Segment 2: Focused Dictation",
        startSeconds: 31,
        endSeconds: 65,
        transcriptSnippet:
          "Replay this segment as many times as you need to capture the exact phrase.",
        challengeType: "dictation",
        challenge: {
          type: "dictation",
          targetSentence: "I can understand spoken English clearly.",
          vietnameseMeaning: "Tôi có thể hiểu tiếng Anh nói một cách rõ ràng.",
          allowedTolerancePercent: 95,
        },
      },
      {
        id: `seg-${videoId}-3`,
        orderIndex: 3,
        title: "Segment 3: Native Shadowing",
        startSeconds: 66,
        endSeconds: 100,
        transcriptSnippet:
          "Practice mimicking the speaker's rhythm and pronunciation.",
        challengeType: "shadowing",
        challenge: {
          type: "shadowing",
          quote: "Practice makes progress every single day.",
          speaker: "Speaker",
          phoneticFocus: "Notice the rhythm and natural speech flow.",
          vietnameseMeaning: "Luyện tập mang lại tiến bộ mỗi ngày.",
        },
      },
    ],
  };
}
