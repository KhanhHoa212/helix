import { LEARNING_GOAL_PRESETS } from "@/features/student/constants";
import type {
  AiScenarioPreset,
  StudentAiContextSummary,
  StudentAiPracticeSessionSummary,
} from "../types";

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
    voiceName: "en-US-BrianMultilingualNeural",
    description:
      "Catch up with a classmate about classes, hobbies, and weekend activities.",
    objectives: [
      "Say how your week was",
      "Tell one thing you did after school",
      "Say which class you like and why",
      "Ask about your classmate's week",
    ],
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
    voiceName: "en-US-EmmaMultilingualNeural",
    description:
      "Order your favorite drink, specify size, milk options, and ask for the price.",
    objectives: [
      "Say hello and order a drink",
      "Choose hot or iced, small or large",
      "Ask how much it is",
    ],
    estimatedMinutes: 3,
    openingPrompt:
      "Good morning! Welcome to Central Brew. What can I get started for you today?",
    suggestedStarters: [
      "Could I please get an iced latte with oat milk?",
      "Hi! What special coffee drinks do you recommend today?",
    ],
    focusTags: [
      "speaking",
      "food",
      "drinks",
      "daily life",
      "ordering",
      "polite requests",
    ],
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
    voiceName: "en-US-AvaMultilingualNeural",
    description:
      "Talk about your upcoming weekend, outdoor activities, or relaxing at home.",
    objectives: [
      "Say what you are going to do this weekend",
      "Explain why you like it",
      "Invite your friend to join you",
      "Suggest another day when your friend is busy",
    ],
    estimatedMinutes: 4,
    openingPrompt:
      "Hey! The weekend is almost here. Do you have any exciting plans or places you want to visit?",
    suggestedStarters: [
      "I might go cycling near the river if the weather stays sunny.",
      "I plan to stay home and catch up on my favorite book series.",
    ],
    focusTags: [
      "vocabulary",
      "fluency",
      "hobbies",
      "weekend",
      "free time",
      "daily life",
    ],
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
    voiceName: "en-US-EmmaMultilingualNeural",
    description:
      "Practice checking in for an international flight, handling luggage, and asking for a window seat.",
    objectives: [
      "Say where you are flying and show your documents",
      "Ask for a window or aisle seat",
      "Decide what to do when your bag is too heavy",
      "Ask for the gate and boarding time",
    ],
    estimatedMinutes: 5,
    openingPrompt:
      "Good afternoon, welcome to SkyLink Airlines. May I please have your passport and ticket confirmation?",
    suggestedStarters: [
      "Here is my passport and booking code.",
      "Could I please check if a window seat is available?",
    ],
    focusTags: [
      "travel",
      "airport",
      "listening",
      "questions",
      "luggage",
      "transportation",
    ],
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
    voiceName: "en-US-AvaMultilingualNeural",
    description:
      "Check in to a hotel room, ask about breakfast hours, Wi-Fi passwords, and local tours.",
    objectives: [
      "Confirm your booking with your name and dates",
      "Ask about breakfast and the Wi-Fi",
      "Handle a problem with your room",
      "Ask for a local place to visit and why",
    ],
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
    voiceName: "en-AU-WilliamMultilingualNeural",
    description:
      "Ask for directions to the city museum, subway stations, or local landmark spots.",
    objectives: [
      'Say "excuse me" and ask the way to a place',
      "Repeat the directions to check",
      "Say thank you and goodbye",
    ],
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
    voiceName: "en-US-AndrewMultilingualNeural",
    description:
      "Practice introducing your background, strengths, and motivation for the role.",
    objectives: [
      "Introduce your background briefly",
      "Describe a strength with a real example",
      "Answer a question about your weakness",
      "Ask a question about the role",
    ],
    estimatedMinutes: 6,
    openingPrompt:
      "Thank you for joining our interview today. To start, could you please tell me a little bit about yourself and your background?",
    suggestedStarters: [
      "I am currently studying IT and have a strong passion for developing web applications.",
      "I enjoy solving complex technical problems and working in collaborative teams.",
    ],
    focusTags: [
      "workplace",
      "interview",
      "career",
      "professional",
      "fluency",
      "coherence",
    ],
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
    voiceName: "en-US-BrianMultilingualNeural",
    description:
      "Report on what you completed yesterday, what you are working on today, and any blockers.",
    objectives: [
      "Report what you finished yesterday",
      "Say what you will work on today",
      "Describe a blocker and how it affects your work",
      "Agree on who does what next",
    ],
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
    voiceName: "en-US-AndrewMultilingualNeural",
    description:
      "Address a customer's urgent service complaint with professional patience and clear solutions.",
    objectives: [
      "Apologize and show you understand the problem",
      "Ask questions to find the cause",
      "Offer a clear solution",
      "Handle the client rejecting your first solution",
      "Confirm the next steps and timing",
    ],
    estimatedMinutes: 5,
    openingPrompt:
      "Hello! I am calling because my recent order hasn't arrived, and the tracking link shows an error. Can someone help me?",
    suggestedStarters: [
      "I completely understand your frustration. Let me check your tracking number immediately.",
      "I apologize for the delay. Could you please share your order ID with me?",
    ],
    focusTags: [
      "workplace",
      "client",
      "problem resolution",
      "customer service",
      "empathy",
    ],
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
    voiceName: "en-US-AvaMultilingualNeural",
    description:
      "Discuss your language learning milestones, time management, and exam preparation.",
    objectives: [
      "Describe your study goal and why it matters",
      "Explain your weekly study routine",
      "Give an example of a difficulty you have",
      "Agree on one change and when you will start",
    ],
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
    voiceName: "en-US-BrianMultilingualNeural",
    description:
      "Exchange perspectives on artificial intelligence in education and defend your viewpoint.",
    objectives: [
      "State your position on AI in education",
      "Support it with evidence or an example",
      "Respond to your partner's counterargument",
      'Concede one point using "I agree that... however..."',
      "Propose a conclusion for the project",
    ],
    estimatedMinutes: 5,
    openingPrompt:
      "For our research presentation, do you think AI tools help students learn deeper, or do they make students overly reliant on technology?",
    suggestedStarters: [
      "In my opinion, AI is an effective personal tutor if used responsibly.",
      "While AI boosts productivity, students still need strong fundamental critical thinking skills.",
    ],
    focusTags: [
      "academic",
      "debate",
      "opinions",
      "research",
      "argumentation",
      "science",
    ],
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
    voiceName: "en-US-BrianMultilingualNeural",
    description:
      "Share your favorite music tracks, movie genres, and why you find them entertaining.",
    objectives: [
      "Name your favorite song, singer or movie",
      "Explain why you like it",
      "Ask what your friend likes",
      "Recommend something to your friend",
    ],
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
    voiceName: "en-US-EmmaMultilingualNeural",
    description:
      "Introduce yourself to someone new in your apartment building or neighborhood.",
    objectives: [
      "Introduce yourself and say which flat you live in",
      "Ask about shops or places nearby",
      "Say how long you have lived in the area",
      "Offer help or suggest meeting again",
    ],
    estimatedMinutes: 3,
    openingPrompt:
      "Hi! I just saw you moving in downstairs. Welcome to the neighborhood! Have you lived in this city long?",
    suggestedStarters: [
      "Hi! Nice to meet you. I just moved here last week for my university studies.",
      "Thank you! It seems like a very friendly and quiet neighborhood.",
    ],
    focusTags: ["social", "neighbor", "small talk", "greetings", "daily life"],
  },
  // --- CEFR ladder additions: 5 scenarios per level ---
  {
    id: "self-intro",
    title: "Introduce Yourself",
    category: "Daily Life",
    goalCategory: LEARNING_GOAL_PRESETS[0],
    targetSkill: "Speaking & Listening",
    cefrLevel: "A1",
    characterName: "Mia",
    avatarUrl:
      "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400&auto=format&fit=crop&q=80",
    aiRole: "New English Teacher",
    voiceName: "en-US-AvaMultilingualNeural",
    description:
      "Meet your new English teacher and tell her a little about yourself.",
    objectives: [
      "Say your name, age and where you are from",
      "Say your favorite subject and why",
      "Ask the teacher one question",
    ],
    estimatedMinutes: 3,
    openingPrompt:
      "Hello! I'm Mia, your new English teacher. What's your name?",
    suggestedStarters: [
      "Hello! My name is An. I am twelve years old.",
      "Hi Mia! Nice to meet you.",
    ],
    focusTags: [
      "speaking",
      "introductions",
      "school",
      "daily life",
      "beginner",
    ],
  },
  {
    id: "shopping-clothes",
    title: "Buying Clothes",
    category: "Daily Life",
    goalCategory: LEARNING_GOAL_PRESETS[3],
    targetSkill: "Vocabulary & Polite Requests",
    cefrLevel: "A1",
    characterName: "Lily",
    avatarUrl:
      "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&auto=format&fit=crop&q=80",
    aiRole: "Shop Assistant",
    voiceName: "en-US-EmmaMultilingualNeural",
    description:
      "Buy a T-shirt: say what you want, choose a size and color, and pay.",
    objectives: [
      "Say what you want to buy",
      "Ask for another size or color",
      "Ask the price and say you will take it",
    ],
    estimatedMinutes: 3,
    openingPrompt:
      "Hi there! Welcome to our shop. Can I help you find something?",
    suggestedStarters: [
      "Yes, please. I want a T-shirt.",
      "Hi! Do you have this in blue?",
    ],
    focusTags: [
      "vocabulary",
      "shopping",
      "clothes",
      "colors",
      "daily life",
      "beginner",
    ],
  },
  {
    id: "my-family",
    title: "Talking About My Family",
    category: "Social",
    goalCategory: LEARNING_GOAL_PRESETS[0],
    targetSkill: "Speaking & Describing People",
    cefrLevel: "A1",
    characterName: "Tom",
    avatarUrl:
      "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=400&auto=format&fit=crop&q=80",
    aiRole: "Pen Pal from London",
    voiceName: "en-GB-RyanNeural",
    description:
      "Video-call your pen pal and tell him about the people in your family.",
    objectives: [
      "Say who is in your family",
      "Describe one family member",
      "Ask about your pen pal's family",
    ],
    estimatedMinutes: 3,
    openingPrompt:
      "Hi! It's great to finally talk to you. Tell me about your family!",
    suggestedStarters: [
      "There are four people in my family.",
      "I live with my parents and my little sister.",
    ],
    focusTags: [
      "speaking",
      "family",
      "describing people",
      "social",
      "beginner",
    ],
  },
  {
    id: "doctor-visit",
    title: "At the Doctor's",
    category: "Daily Life",
    goalCategory: LEARNING_GOAL_PRESETS[0],
    targetSkill: "Speaking & Explaining Problems",
    cefrLevel: "B1",
    characterName: "Dr. Patel",
    avatarUrl:
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80",
    aiRole: "Family Doctor",
    voiceName: "en-US-AndrewMultilingualNeural",
    description:
      "Explain how you feel, answer the doctor's questions, and understand the advice.",
    objectives: [
      "Describe how you feel",
      "Say when it started and what you have tried",
      "Answer questions about allergies or medicine",
      "Ask how to take the medicine",
    ],
    estimatedMinutes: 4,
    openingPrompt:
      "Good afternoon, please have a seat. So, what brings you in today?",
    suggestedStarters: [
      "I've had a bad headache and a sore throat since Monday.",
      "I don't feel well. I think I have a fever.",
    ],
    focusTags: [
      "speaking",
      "health",
      "describing problems",
      "daily life",
      "present perfect",
    ],
  },
  {
    id: "apartment-negotiation",
    title: "Negotiating Rent",
    category: "Daily Life",
    goalCategory: LEARNING_GOAL_PRESETS[0],
    targetSkill: "Negotiation & Persuasion",
    cefrLevel: "B2",
    characterName: "Mr. Grant",
    avatarUrl:
      "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&auto=format&fit=crop&q=80",
    aiRole: "Landlord",
    voiceName: "en-US-AndrewMultilingualNeural",
    description:
      "View a flat, raise its problems, and negotiate a fair rent and contract.",
    objectives: [
      "Ask about the flat and the total costs",
      "Point out a problem with the place",
      "Make a counter-offer with a reason",
      'Make an offer using "If I..., would you...?"',
      "Summarize the final deal",
    ],
    estimatedMinutes: 5,
    openingPrompt:
      "So this is the flat. It's bright, close to the metro, and the rent is nine hundred a month. What do you think?",
    suggestedStarters: [
      "It's lovely, but does the rent include water and electricity?",
      "I like it, although I noticed the kitchen needs some repairs.",
    ],
    focusTags: [
      "speaking",
      "negotiation",
      "persuasion",
      "housing",
      "conditionals",
    ],
  },
  {
    id: "social-media-debate",
    title: "Social Media & Teenagers",
    category: "Academic",
    goalCategory: LEARNING_GOAL_PRESETS[5],
    targetSkill: "Argumentation & Opinions",
    cefrLevel: "B2",
    characterName: "Zoe",
    avatarUrl:
      "https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=400&auto=format&fit=crop&q=80",
    aiRole: "Debate Club Captain",
    voiceName: "en-US-AvaMultilingualNeural",
    description:
      "Debate whether social media does more harm than good for teenagers.",
    objectives: [
      "Give your opinion clearly",
      "Support it with a real-life example",
      "Respond politely to the opposite view",
      "Predict how things may change in ten years",
      "Suggest a balanced solution",
    ],
    estimatedMinutes: 5,
    openingPrompt:
      "Today's motion: social media does more harm than good for teenagers. Which side are you on, and why?",
    suggestedStarters: [
      "I believe social media can be harmful because it affects our sleep.",
      "In my opinion, it does more good than harm if we use it wisely.",
    ],
    focusTags: [
      "speaking",
      "debate",
      "opinions",
      "academic",
      "exam",
      "argumentation",
    ],
  },
  {
    id: "presentation-qa",
    title: "Project Presentation Q&A",
    category: "Academic",
    goalCategory: LEARNING_GOAL_PRESETS[1],
    targetSkill: "Presenting & Handling Questions",
    cefrLevel: "B2",
    characterName: "Dr. Hayes",
    avatarUrl:
      "https://images.unsplash.com/photo-1580489944761-15a19d654956?w=400&auto=format&fit=crop&q=80",
    aiRole: "Examiner",
    voiceName: "en-GB-SoniaNeural",
    description:
      "Present your school project briefly, then answer the examiner's follow-up questions.",
    objectives: [
      "Summarize your project in two or three sentences",
      "Explain your main result with numbers",
      "Answer a difficult question",
      "Admit a limitation",
      "Suggest next steps",
    ],
    estimatedMinutes: 5,
    openingPrompt:
      "Thank you for coming. Could you start by giving me a short overview of your project?",
    suggestedStarters: [
      "Our project studied how much plastic our school uses every week.",
      "Sure. We built a small app that helps students plan their revision.",
    ],
    focusTags: [
      "speaking",
      "presentation",
      "academic",
      "school",
      "exam",
      "explaining",
    ],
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

const CEFR_ORDER = ["A1", "A2", "B1", "B2", "C1", "C2"];

/** 0 for the learner's own level, 1 for a neighbouring one, ... (unknown levels sort last). */
export function cefrDistance(
  level: string | undefined,
  target: string | undefined,
): number {
  const a = CEFR_ORDER.indexOf(level ?? "");
  const b = CEFR_ORDER.indexOf(target ?? "");
  return a < 0 || b < 0 ? CEFR_ORDER.length : Math.abs(a - b);
}

/**
 * CEFR ladder: pick from the learner's own level first (the nearest level if it has none), then
 * prefer a scenario that trains the weakest skill or a learning goal.
 */
/** What the recommendation needs to know about a past call. */
export type RecommendationHistoryItem = Pick<
  StudentAiPracticeSessionSummary,
  "scenarioId" | "status" | "createdAt"
>;

/**
 * Picks the next topic from the learner's own level using their practice history:
 * a topic never tried comes first, then one started but not finished, then the one practised
 * longest ago. Inside the first group the weakest skill and learning goals break ties. A weakest
 * skill of "Speaking" is ignored: every topic here is speaking practice, so it tells nothing.
 */
export function recommendScenario(
  context?: StudentAiContextSummary | null,
  scenarios: AiScenarioPreset[] = DEFAULT_SCENARIOS,
  history: RecommendationHistoryItem[] = [],
): RecommendationResult {
  if (!scenarios.length) {
    throw new Error("No scenarios available");
  }

  if (!context) {
    return { recommendedScenario: scenarios[0] };
  }

  const level = context.effectiveCefrLevel;
  const nearest = Math.min(
    ...scenarios.map((s) => cefrDistance(level, s.cefrLevel)),
  );
  const pool = scenarios.filter(
    (s) => cefrDistance(level, s.cefrLevel) === nearest,
  );

  // 0 = never tried, 1 = started but not completed, 2 = completed (oldest practice first).
  const tried = new Map<string, { completed: boolean; lastAt: number }>();
  for (const item of history) {
    const previous = tried.get(item.scenarioId);
    tried.set(item.scenarioId, {
      completed: (previous?.completed ?? false) || item.status === "Completed",
      lastAt: Math.max(previous?.lastAt ?? 0, Date.parse(item.createdAt) || 0),
    });
  }
  const stage = (s: AiScenarioPreset) => {
    const entry = tried.get(s.id);
    return !entry ? 0 : entry.completed ? 2 : 1;
  };
  const bestStage = Math.min(...pool.map(stage));
  const candidates = pool.filter((s) => stage(s) === bestStage);

  if (bestStage === 2) {
    const oldest = [...candidates].sort(
      (a, b) => tried.get(a.id)!.lastAt - tried.get(b.id)!.lastAt,
    )[0];
    return {
      recommendedScenario: oldest,
      reason: `You have completed every ${level} topic: practise this one again to get smoother.`,
    };
  }

  if (bestStage === 1) {
    return {
      recommendedScenario: candidates[0],
      reason:
        "You started this topic but did not finish it: a good one to complete.",
    };
  }

  const matchesTag = (s: AiScenarioPreset, text: string) => {
    const norm = normalizeText(text);
    return s.focusTags?.some((tag) => {
      const tagNorm = normalizeText(tag);
      return tagNorm.includes(norm) || norm.includes(tagNorm);
    });
  };

  // Never-tried topics: the weakest skill (unless it is Speaking), then learning goals.
  const weakest = context.weakestSkill;
  if (weakest?.name && weakest.percent > 0 && !/speak/i.test(weakest.name)) {
    const matched = candidates.find((s) => matchesTag(s, weakest.name));
    if (matched) {
      return {
        recommendedScenario: matched,
        reason: `A new topic for your ${level} level, chosen because ${weakest.name} is your lowest skill (${weakest.percent}%).`,
      };
    }
  }

  for (const goal of context.learningGoals ?? []) {
    const matched = candidates.find((s) => matchesTag(s, goal));
    if (matched) {
      return {
        recommendedScenario: matched,
        reason: `A new topic for your ${level} level and your goal: "${goal}".`,
      };
    }
  }

  return {
    recommendedScenario: candidates[0],
    reason: `A new topic you have not tried yet at your ${level} level.`,
  };
}

export interface ScenarioPersona {
  name: string;
  role: string;
  avatarUrl: string;
}

export function getScenarioPersona(
  scenario?: Partial<AiScenarioPreset> | null,
): ScenarioPersona {
  const name = scenario?.characterName || scenario?.aiRole || "AI Partner";
  const role = scenario?.aiRole || "Speaking Partner";
  const avatarUrl =
    scenario?.avatarUrl ||
    "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80";

  return { name, role, avatarUrl };
}

export const SCENARIO_TRANSLATIONS: Record<string, { titleVi: string; descriptionVi: string }> = {
  "everyday-intro": {
    titleVi: "Trường học & Bạn bè",
    descriptionVi: "Trò chuyện với bạn cùng lớp về việc học, sở thích và các hoạt động cuối tuần.",
  },
  "cafe-order": {
    titleVi: "Gọi món tại quán cà phê",
    descriptionVi: "Thực hành gọi đồ uống yêu thích, chọn size, loại sữa và hỏi giá tiền.",
  },
  "weekend-hobbies": {
    titleVi: "Kế hoạch cuối tuần & Sở thích",
    descriptionVi: "Trò chuyện về kế hoạch cuối tuần sắp tới, các hoạt động ngoài trời hoặc thư giãn tại nhà.",
  },
  "airport-checkin": {
    titleVi: "Làm thủ tục tại sân bay",
    descriptionVi: "Thực hành làm thủ tục chuyến bay quốc tế, gửi hành lý và hỏi vị trí ghế ngồi.",
  },
  "hotel-inquiries": {
    titleVi: "Đặt phòng & Nhận phòng khách sạn",
    descriptionVi: "Hỏi thông tin đặt phòng, các tiện ích của khách sạn và giải quyết yêu cầu phòng.",
  },
  "asking-directions": {
    titleVi: "Hỏi đường & Khám phá thành phố",
    descriptionVi: "Hỏi đường đến điểm tham quan, trạm xe buýt và hiểu chỉ dẫn của người dân địa phương.",
  },
  "job-interview": {
    titleVi: "Phỏng vấn xin việc đầu tiên",
    descriptionVi: "Trả lời các câu hỏi phỏng vấn phổ biến về bản thân, kinh nghiệm và mục tiêu công việc.",
  },
  "team-standup": {
    titleVi: "Họp nhanh đầu ngày cùng nhóm",
    descriptionVi: "Cập nhật tiến độ công việc hôm qua, dự định hôm nay và khó khăn cần hỗ trợ.",
  },
  "client-support": {
    titleVi: "Mô phỏng hỗ trợ khách hàng",
    descriptionVi: "Lắng nghe vấn đề của khách hàng, thể hiện sự đồng cảm và đưa ra giải pháp rõ ràng.",
  },
  "school-grades": {
    titleVi: "Mục tiêu học tập & Thói quen học",
    descriptionVi: "Thảo luận về kết quả bài thi, cách cải thiện điểm số và kế hoạch ôn tập cùng gia sư.",
  },
  "science-debate": {
    titleVi: "Tranh luận dự án nhóm",
    descriptionVi: "Bảo vệ quan điểm, lắng nghe ý kiến phản biện và thống nhất giải pháp cho dự án nhóm.",
  },
  "music-movies": {
    titleVi: "Nhạc & Phim ảnh yêu thích",
    descriptionVi: "Chia sẻ về thể loại nhạc, bộ phim bạn thích và đề xuất những tác phẩm hay cho bạn bè.",
  },
  "neighbor-greeting": {
    titleVi: "Làm quen với hàng xóm mới",
    descriptionVi: "Giới thiệu bản thân, trò chuyện thân thiện và hỏi thăm về khu dân cư đang sống.",
  },
  "self-intro": {
    titleVi: "Giới thiệu bản thân cơ bản",
    descriptionVi: "Tự giới thiệu tên tuổi, quê quán, nghề nghiệp và sở thích bằng các mẫu câu đơn giản.",
  },
  "shopping-clothes": {
    titleVi: "Mua sắm quần áo",
    descriptionVi: "Hỏi kích cỡ, màu sắc, phòng thử đồ và thanh toán tại cửa hàng thời trang.",
  },
  "my-family": {
    titleVi: "Kể về gia đình tôi",
    descriptionVi: "Mô tả các thành viên trong gia đình, nghề nghiệp và những khoảnh khắc sum họp.",
  },
  "doctor-visit": {
    titleVi: "Đi khám tại phòng khám",
    descriptionVi: "Mô tả triệu chứng bệnh, trả lời câu hỏi của bác sĩ và lắng nghe lời khuyên điều trị.",
  },
  "apartment-negotiation": {
    titleVi: "Hỏi thuê & Đàm phán giá phòng",
    descriptionVi: "Hỏi thăm điều kiện căn hộ, các chi phí dịch vụ và thương lượng tiền thuê với chủ nhà.",
  },
  "social-media-debate": {
    titleVi: "Mạng xã hội & Giới trẻ",
    descriptionVi: "Thảo luận về lợi ích và tác hại của mạng xã hội đối với thói quen học tập của học sinh.",
  },
  "presentation-qa": {
    titleVi: "Hỏi đáp sau bài thuyết trình",
    descriptionVi: "Lắng nghe câu hỏi từ khán giả, trả lời tự tin và làm rõ các số liệu trong bài thuyết trình.",
  },
};

export function getLocalizedScenario(
  scenario: AiScenarioPreset,
  isVi: boolean,
): AiScenarioPreset {
  if (!isVi) return scenario;
  const trans = SCENARIO_TRANSLATIONS[scenario.id];
  if (!trans) return scenario;
  return {
    ...scenario,
    title: trans.titleVi || scenario.title,
    description: trans.descriptionVi || scenario.description,
  };
}
