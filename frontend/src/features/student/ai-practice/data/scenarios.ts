import { LEARNING_GOAL_PRESETS } from "@/features/student/constants";
import type { AiScenarioPreset, StudentAiContextSummary } from "../types";

export const DEFAULT_SCENARIOS: AiScenarioPreset[] = [
  // --- DAILY LIFE ---
  {
    id: "everyday-intro",
    title: "School & Friends",
    category: "Daily Life",
    goalCategory: LEARNING_GOAL_PRESETS[0],
    targetSkill: "Listening & Speaking",
    cefrLevel: "A2",
    characterName: "Alex",
    avatarUrl:
      "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=400&auto=format&fit=crop&q=80",
    aiRole: "Classmate",
    voiceName: "en-US-GuyNeural",
    description: "Catch up with a classmate about classes, hobbies, and weekend activities.",
    estimatedMinutes: 4,
    openingPrompt:
      "Hi there! How was your week at school? Did you do anything fun after class?",
    suggestedStarters: [
      "My week was great! Yesterday I played football with my friends.",
      "It was a bit busy because we had an English test.",
    ],
    focusTags: [
      "listening",
      "speaking",
      "school",
      "daily life",
      "friends",
      "classmates",
      "conversation",
    ],
  },
  {
    id: "cafe-order",
    title: "Ordering at a Cafe",
    category: "Daily Life",
    goalCategory: LEARNING_GOAL_PRESETS[0],
    targetSkill: "Speaking & Politeness",
    cefrLevel: "A1",
    characterName: "Emma",
    avatarUrl:
      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80",
    aiRole: "Friendly Barista",
    voiceName: "en-US-JennyNeural",
    description: "Order your favorite drink, specify size, milk options, and ask for the price.",
    estimatedMinutes: 3,
    openingPrompt:
      "Good morning! Welcome to Central Brew. What can I get started for you today?",
    suggestedStarters: [
      "Could I please get an iced latte with oat milk?",
      "Hi! What special coffee drinks do you recommend today?",
    ],
    focusTags: ["speaking", "food", "drinks", "daily life", "ordering", "polite requests"],
  },
  {
    id: "weekend-hobbies",
    title: "Weekend Plans & Free Time",
    category: "Daily Life",
    goalCategory: LEARNING_GOAL_PRESETS[2],
    targetSkill: "Vocabulary & Fluency",
    cefrLevel: "A2",
    characterName: "Chloe",
    avatarUrl:
      "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&auto=format&fit=crop&q=80",
    aiRole: "Close Friend",
    voiceName: "en-US-JennyNeural",
    description: "Talk about your upcoming weekend, outdoor activities, or relaxing at home.",
    estimatedMinutes: 4,
    openingPrompt:
      "Hey! The weekend is almost here. Do you have any exciting plans or places you want to visit?",
    suggestedStarters: [
      "I might go cycling near the river if the weather stays sunny.",
      "I plan to stay home and catch up on my favorite book series.",
    ],
    focusTags: ["vocabulary", "fluency", "hobbies", "weekend", "free time", "daily life"],
  },

  // --- TRAVEL & PLACES ---
  {
    id: "airport-checkin",
    title: "Airport Check-in & Baggage",
    category: "Travel",
    goalCategory: LEARNING_GOAL_PRESETS[0],
    targetSkill: "Listening & Question Forms",
    cefrLevel: "A2",
    characterName: "Sarah",
    avatarUrl:
      "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=400&auto=format&fit=crop&q=80",
    aiRole: "Airline Check-in Agent",
    voiceName: "en-US-MichelleNeural",
    description: "Practice checking in for an international flight, handling luggage, and asking for a window seat.",
    estimatedMinutes: 5,
    openingPrompt:
      "Good afternoon, welcome to SkyLink Airlines. May I please have your passport and ticket confirmation?",
    suggestedStarters: [
      "Here is my passport and booking code.",
      "Could I please check if a window seat is available?",
    ],
    focusTags: ["travel", "airport", "listening", "questions", "luggage", "transportation"],
  },
  {
    id: "hotel-inquiries",
    title: "Hotel Reservation & Check-in",
    category: "Travel",
    goalCategory: LEARNING_GOAL_PRESETS[0],
    targetSkill: "Spoken Grammar & Accuracy",
    cefrLevel: "B1",
    characterName: "Grace",
    avatarUrl:
      "https://images.unsplash.com/photo-1580489944761-15a19d654956?w=400&auto=format&fit=crop&q=80",
    aiRole: "Hotel Front Desk",
    voiceName: "en-US-MichelleNeural",
    description: "Check in to a hotel room, ask about breakfast hours, Wi-Fi passwords, and local tours.",
    estimatedMinutes: 5,
    openingPrompt:
      "Welcome to Grand River Hotel! Are you checking in with us today?",
    suggestedStarters: [
      "Yes, I have a reservation under the name John for two nights.",
      "Could you tell me what time breakfast is served in the morning?",
    ],
    focusTags: ["travel", "hotel", "grammar", "accuracy", "hospitality"],
  },
  {
    id: "asking-directions",
    title: "Exploring the City",
    category: "Travel",
    goalCategory: LEARNING_GOAL_PRESETS[0],
    targetSkill: "Directions & Prepositions",
    cefrLevel: "A1",
    characterName: "Oliver",
    avatarUrl:
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80",
    aiRole: "Local Resident",
    voiceName: "en-AU-NatashaNeural",
    description: "Ask for directions to the city museum, subway stations, or local landmark spots.",
    estimatedMinutes: 3,
    openingPrompt:
      "Excuse me! You look a little lost. Can I help you find what you are looking for?",
    suggestedStarters: [
      "Excuse me, could you tell me how to get to the Central Train Station?",
      "Is the art museum within walking distance from here?",
    ],
    focusTags: ["travel", "directions", "prepositions", "city", "landmarks"],
  },

  // --- WORKPLACE & CAREER ---
  {
    id: "job-interview",
    title: "First Job Interview",
    category: "Workplace",
    goalCategory: LEARNING_GOAL_PRESETS[1],
    targetSkill: "Professional Fluency & Coherence",
    cefrLevel: "B1",
    characterName: "David",
    avatarUrl:
      "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&auto=format&fit=crop&q=80",
    aiRole: "HR Hiring Manager",
    voiceName: "en-US-ChristopherNeural",
    description: "Practice introducing your background, strengths, and motivation for the role.",
    estimatedMinutes: 6,
    openingPrompt:
      "Thank you for joining our interview today. To start, could you please tell me a little bit about yourself and your background?",
    suggestedStarters: [
      "I am currently studying IT and have a strong passion for developing web applications.",
      "I enjoy solving complex technical problems and working in collaborative teams.",
    ],
    focusTags: ["workplace", "interview", "career", "professional", "fluency", "coherence"],
  },
  {
    id: "team-standup",
    title: "Daily Standup Meeting",
    category: "Workplace",
    goalCategory: LEARNING_GOAL_PRESETS[1],
    targetSkill: "Past & Present Tenses",
    cefrLevel: "B1",
    characterName: "Marcus",
    avatarUrl:
      "https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?w=400&auto=format&fit=crop&q=80",
    aiRole: "Scrum Master / Team Lead",
    voiceName: "en-US-EricNeural",
    description: "Report on what you completed yesterday, what you are working on today, and any blockers.",
    estimatedMinutes: 4,
    openingPrompt:
      "Morning team! Let's do our quick 5-minute standup. Who wants to give their project update first?",
    suggestedStarters: [
      "Yesterday I finished the API integration for user authentication.",
      "Today I am writing unit tests, and I don't have any blockers right now.",
    ],
    focusTags: ["workplace", "standup", "team", "tenses", "project", "updates"],
  },
  {
    id: "client-support",
    title: "Customer Support Simulation",
    category: "Workplace",
    goalCategory: LEARNING_GOAL_PRESETS[1],
    targetSkill: "Empathy & Problem Resolution",
    cefrLevel: "B2",
    characterName: "Lucas",
    avatarUrl:
      "https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=400&auto=format&fit=crop&q=80",
    aiRole: "Concerned Client",
    voiceName: "en-US-GuyNeural",
    description: "Address a customer's urgent service complaint with professional patience and clear solutions.",
    estimatedMinutes: 5,
    openingPrompt:
      "Hello! I am calling because my recent order hasn't arrived, and the tracking link shows an error. Can someone help me?",
    suggestedStarters: [
      "I completely understand your frustration. Let me check your tracking number immediately.",
      "I apologize for the delay. Could you please share your order ID with me?",
    ],
    focusTags: ["workplace", "client", "problem resolution", "customer service", "empathy"],
  },

  // --- ACADEMIC & GOALS ---
  {
    id: "school-grades",
    title: "Learning Goals & Study Habits",
    category: "Academic",
    goalCategory: LEARNING_GOAL_PRESETS[1],
    targetSkill: "Spoken Grammar",
    cefrLevel: "B1",
    characterName: "Sophia",
    avatarUrl:
      "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400&auto=format&fit=crop&q=80",
    aiRole: "Study Coach",
    voiceName: "en-GB-SoniaNeural",
    description: "Discuss your language learning milestones, time management, and exam preparation.",
    estimatedMinutes: 4,
    openingPrompt:
      "Let's practice building accurate sentences! Tell me about a goal you want to achieve this semester.",
    suggestedStarters: [
      "This semester, I want to improve my listening and speaking scores.",
      "I am practicing speaking every day to feel more confident in conversations.",
    ],
    focusTags: [
      "grammar",
      "goals",
      "study",
      "accuracy",
      "sentences",
      "academic",
    ],
  },
  {
    id: "science-debate",
    title: "Group Project Debate",
    category: "Academic",
    goalCategory: LEARNING_GOAL_PRESETS[2],
    targetSkill: "Argumentation & Opinions",
    cefrLevel: "B2",
    characterName: "Liam",
    avatarUrl:
      "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=400&auto=format&fit=crop&q=80",
    aiRole: "Research Partner",
    voiceName: "en-GB-RyanNeural",
    description: "Exchange perspectives on artificial intelligence in education and defend your viewpoint.",
    estimatedMinutes: 5,
    openingPrompt:
      "For our research presentation, do you think AI tools help students learn deeper, or do they make students overly reliant on technology?",
    suggestedStarters: [
      "In my opinion, AI is an effective personal tutor if used responsibly.",
      "While AI boosts productivity, students still need strong fundamental critical thinking skills.",
    ],
    focusTags: ["academic", "debate", "opinions", "research", "argumentation", "science"],
  },

  // --- SOCIAL & CULTURE ---
  {
    id: "music-movies",
    title: "Music & Movies",
    category: "Social",
    goalCategory: LEARNING_GOAL_PRESETS[2],
    targetSkill: "Vocabulary & Opinions",
    cefrLevel: "A2",
    characterName: "Noah",
    avatarUrl:
      "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&auto=format&fit=crop&q=80",
    aiRole: "Music Club Friend",
    voiceName: "en-US-GuyNeural",
    description: "Share your favorite music tracks, movie genres, and why you find them entertaining.",
    estimatedMinutes: 4,
    openingPrompt:
      "I love listening to English songs to learn new words! What kind of music or movies do you enjoy watching?",
    suggestedStarters: [
      "I really like pop music and animated movies.",
      "I often watch action movies with English subtitles.",
    ],
    focusTags: [
      "vocabulary",
      "opinions",
      "music",
      "movies",
      "hobbies",
      "entertainment",
      "social",
    ],
  },
  {
    id: "neighbor-greeting",
    title: "Meeting New Neighbors",
    category: "Social",
    goalCategory: LEARNING_GOAL_PRESETS[0],
    targetSkill: "Small Talk & Social Inquiries",
    cefrLevel: "A2",
    characterName: "Aria",
    avatarUrl:
      "https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=400&auto=format&fit=crop&q=80",
    aiRole: "Friendly Neighbor",
    voiceName: "en-US-AriaNeural",
    description: "Introduce yourself to someone new in your apartment building or neighborhood.",
    estimatedMinutes: 3,
    openingPrompt:
      "Hi! I just saw you moving in downstairs. Welcome to the neighborhood! Have you lived in this city long?",
    suggestedStarters: [
      "Hi! Nice to meet you. I just moved here last week for my university studies.",
      "Thank you! It seems like a very friendly and quiet neighborhood.",
    ],
    focusTags: ["social", "neighbor", "small talk", "greetings", "daily life"],
  },
];

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0111/g, "d")
    .trim();
}

export interface RecommendationResult {
  recommendedScenario: AiScenarioPreset;
  reason?: string;
}

export function recommendScenario(
  context?: StudentAiContextSummary | null,
  scenarios: AiScenarioPreset[] = DEFAULT_SCENARIOS,
): RecommendationResult {
  if (!scenarios.length) {
    throw new Error("No scenarios available");
  }

  const fallback = scenarios[0];
  if (!context) {
    return { recommendedScenario: fallback };
  }

  // 1. Check weakest skill first
  if (context.weakestSkill?.name) {
    const skillNorm = normalizeText(context.weakestSkill.name);
    const matched = scenarios.find((s) =>
      s.focusTags?.some((tag) => {
        const tagNorm = normalizeText(tag);
        return tagNorm.includes(skillNorm) || skillNorm.includes(tagNorm);
      }),
    );

    if (matched) {
      return {
        recommendedScenario: matched,
        reason: `Recommended for you because ${context.weakestSkill.name} is currently your lowest skill (${context.weakestSkill.percent}%).`,
      };
    }
  }

  // 2. Check learning goals
  if (context.learningGoals && context.learningGoals.length > 0) {
    for (const goal of context.learningGoals) {
      const goalNorm = normalizeText(goal);
      const matched = scenarios.find((s) =>
        s.focusTags?.some((tag) => {
          const tagNorm = normalizeText(tag);
          return goalNorm.includes(tagNorm) || tagNorm.includes(goalNorm);
        }),
      );
      if (matched) {
        return {
          recommendedScenario: matched,
          reason: `Recommended based on your goal: "${goal}".`,
        };
      }
    }
  }

  return { recommendedScenario: fallback };
}

export interface ScenarioPersona {
  name: string;
  role: string;
  avatarUrl: string;
}

export function getScenarioPersona(scenario?: Partial<AiScenarioPreset> | null): ScenarioPersona {
  const name = scenario?.characterName || scenario?.aiRole || "AI Partner";
  const role = scenario?.aiRole || "Speaking Partner";
  const avatarUrl =
    scenario?.avatarUrl ||
    "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80";

  return { name, role, avatarUrl };
}
