// The learning snapshot (GET /api/student/learning-snapshot) for a browser audit that already mocks the older reads it replaces.
// It asks the audit's own route handler for each of them and puts the answers together the way the server does, so an audit keeps
// one source of mock data and its modes (errors, held responses, levels) carry over to the snapshot:
//   - recommendations failing (5xx) fails the snapshot, and none mocked (404) gives none;
//   - today's plan failing gives "no plan yet", the placement failing gives no placement (the server leaves them out the same way);
//   - the AI context only lends the skills, the evidence, the streak and the speaking level, as the server reads those itself.

const SKILLS = [
  "Speaking",
  "Pronunciation",
  "Grammar",
  "Vocabulary",
  "Reading",
  "Listening",
  "Writing",
];

const PATHS = {
  recommendations: "/api/student/self-study/recommendations",
  plan: "/api/student/self-study/daily-plan",
  placement: "/api/AdaptivePlacement/availability",
  context: "/api/student/ai-practice/context",
};

export const LEARNING_SNAPSHOT_PATH = "/api/student/learning-snapshot";

/**
 * Answers the snapshot request through `handle`, the audit's own `context.route` handler. `log` is the audit's list of requested
 * paths, if it keeps one: the reads made here are taken back out of it, so it still lists what the page itself asked for. `extra`
 * replaces parts of the answer, such as the topics that need review, which no older read carries.
 */
export async function replyLearningSnapshot(route, handle, log, extra = {}) {
  const origin = new URL(route.request().url()).origin;
  const read = async (path) => {
    let answer = { status: 404, body: null };
    await handle({
      request: () => ({
        url: () => origin + path,
        method: () => "GET",
        headers: () => ({}),
        postData: () => null,
        postDataJSON: () => null,
      }),
      fulfill: async ({ status = 200, body }) => {
        answer = { status, body: body ? JSON.parse(body) : null };
      },
      continue: async () => {},
      fallback: async () => {},
      abort: async () => {},
    });
    const index = log?.lastIndexOf(path) ?? -1;
    if (index >= 0) log.splice(index, 1);
    return answer;
  };
  const fulfill = (status, body) =>
    route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(body),
    });

  // A server error fails the snapshot; an audit that mocks no recommendations (404) gets none, as a server with nothing to suggest.
  const asked = await read(PATHS.recommendations);
  if (asked.status >= 500)
    return fulfill(asked.status, { message: "Temporary service error" });
  const recommendations = {
    body:
      asked.status < 400 && asked.body
        ? asked.body
        : {
            items: [],
            selfStudyAvailable: false,
            sessionsReady: false,
            skills: [],
            openMistakeCount: 0,
            generatedAt: new Date().toISOString(),
            aiEnabled: false,
          },
  };
  const plan = await read(PATHS.plan);
  const placement = await read(PATHS.placement);
  const context = await read(PATHS.context);
  const ai = context.status < 400 && context.body ? context.body : {};
  const levels = new Map(
    (ai.skillLevels ?? []).map((level) => [level.skill, level]),
  );
  const items = recommendations.body.items ?? [];

  return fulfill(200, {
    generatedAt: new Date().toISOString(),
    skills: SKILLS.map(
      (skill) =>
        levels.get(skill) ?? {
          skill,
          level: null,
          heldLevel: null,
          status: "NoData",
          score: 0,
          confidence: 0,
          source: null,
          measuredAt: null,
        },
    ),
    weakestSkill: null,
    strongestSkill: null,
    reviewTopics: items
      .filter((item) => item.kind === "Review" && item.topic)
      .slice(0, 6)
      .map((item) => ({ ...item.topic, skill: item.skill ?? "Grammar" })),
    recommendations: recommendations.body,
    dailyPlan:
      plan.status < 400 && plan.body
        ? plan.body
        : {
            ready: false,
            planDate: new Date().toISOString().slice(0, 10),
            goalMinutes: 15,
            steps: [],
            doneCount: 0,
            completed: false,
            nextStepIndex: null,
          },
    placement: placement.status < 400 ? placement.body : null,
    placementEvidence: ai.placementEvidence ?? null,
    speakingLevel: ai.speakingLevel ?? "A1",
    streakDays: ai.streakDays ?? 0,
    weeklyActiveDays: ai.weeklyActiveDays ?? [],
    ...extra,
  });
}
