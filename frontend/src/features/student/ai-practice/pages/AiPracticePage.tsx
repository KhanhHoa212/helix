import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { placementApi } from "@/features/student/placement/api/placementApi";
import { LEARNING_GOAL_PRESETS } from "@/features/student/constants";
import {
  AiContextSidebar,
  DEFAULT_SCENARIOS,
} from "../components/AiContextSidebar";
import { AiRoleplayWorkspace } from "../components/AiRoleplayWorkspace";
import { AiSkillWorkoutView } from "../components/AiSkillWorkoutView";
import type {
  AiConversationTurn,
  AiPracticeMode,
  AiScenarioPreset,
  AiWorkoutQuestion,
  StudentAiContextSummary,
} from "../types";

const INITIAL_WORKOUT_QUESTIONS: AiWorkoutQuestion[] = [
  {
    id: "wq-1",
    skillAreaName: "Grammar & Past Simple",
    type: "SingleChoice",
    prompt: "Yesterday, my friends and I ____ a great English movie after class.",
    options: [
      { id: "A", content: "watch" },
      { id: "B", content: "watched" },
      { id: "C", content: "watching" },
      { id: "D", content: "watches" },
    ],
    acceptedAnswers: ["B"],
    explanation:
      "Vì câu có trạng từ chỉ thời gian trong quá khứ 'Yesterday', động từ 'watch' cần chia ở thì quá khứ đơn là 'watched'.",
  },
  {
    id: "wq-2",
    skillAreaName: "Listening & Daily Expressions",
    type: "SingleChoice",
    prompt:
      "When your classmate asks: 'How was your weekend?', which response is the most natural?",
    options: [
      { id: "A", content: "It was relaxing! I listened to my favorite songs." },
      { id: "B", content: "Yes, I am a student at Hope School." },
      { id: "C", content: "Tomorrow at 7 PM." },
      { id: "D", content: "Because it is raining." },
    ],
    acceptedAnswers: ["A"],
    explanation:
      "Câu hỏi 'How was your weekend?' hỏi về cảm nhận/hoạt động cuối tuần vừa qua, nên đáp án A là tự nhiên và đúng ngữ cảnh nhất.",
  },
];

export default function AiPracticePage() {
  const [mode, setMode] = useState<AiPracticeMode>("roleplay");
  const [selectedScenario, setSelectedScenario] = useState<AiScenarioPreset>(
    DEFAULT_SCENARIOS[0],
  );
  const [turns, setTurns] = useState<AiConversationTurn[]>([
    {
      id: "turn-init",
      role: "assistant",
      content: DEFAULT_SCENARIOS[0].openingPrompt,
      createdAt: new Date().toISOString(),
      suggestedReplies: DEFAULT_SCENARIOS[0].suggestedStarters,
    },
  ]);

  // Đọc dữ liệu Placement Test thực tế của học sinh nếu đã từng làm bài
  const activeAssessmentsQuery = useQuery({
    queryKey: ["placement", "active"],
    queryFn: () => placementApi.getActive(),
  });

  const completedAttemptId = useMemo(() => {
    const list = activeAssessmentsQuery.data ?? [];
    const found = list.find(
      (a) =>
        a.studentAttemptId &&
        (a.studentAttemptStatus === "Submitted" ||
          a.studentAttemptStatus === "Graded"),
    );
    return found?.studentAttemptId ?? null;
  }, [activeAssessmentsQuery.data]);

  const placementResultQuery = useQuery({
    queryKey: ["placement", "attempt", completedAttemptId, "result"],
    queryFn: () => placementApi.getAttemptResult(Number(completedAttemptId)),
    enabled: Boolean(completedAttemptId),
  });

  const skillAreasQuery = useQuery({
    queryKey: ["skill-areas"],
    queryFn: placementApi.getSkillAreas,
    staleTime: 10 * 60 * 1000,
  });

  // Hợp nhất dữ liệu thành StudentAiContextSummary
  const contextSummary: StudentAiContextSummary = useMemo(() => {
    const placement = placementResultQuery.data;
    const skills = skillAreasQuery.data ?? [];
    const getSkillName = (id: string) =>
      skills.find((s) => String(s.id) === String(id))?.name ?? `Skill ${id}`;

    let weakestSkill: StudentAiContextSummary["weakestSkill"] = {
      id: 1,
      name: "Listening",
      percent: 48,
    };

    if (placement?.skillScores) {
      const sorted = Object.entries(placement.skillScores).sort(
        (a, b) => a[1].percent - b[1].percent,
      );
      if (sorted.length > 0) {
        weakestSkill = {
          id: Number(sorted[0][0]) || 1,
          name: getSkillName(sorted[0][0]),
          percent: sorted[0][1].percent,
        };
      }
    }

    return {
      effectiveCefrLevel: placement?.cefrLevel ?? "A2",
      effectiveCourseLevel: placement?.suggestedLevel ?? "Elementary",
      learningGoals: [LEARNING_GOAL_PRESETS[0], LEARNING_GOAL_PRESETS[2]],
      deviceAvailability: ["Laptop"],
      weakestSkill,
      activeWeaknesses: [
        "Chú ý chia động từ thì quá khứ đơn (Past Simple) khi kể lại sự việc",
        "Nghe bắt từ khóa trong các câu giao tiếp hàng ngày",
      ],
    };
  }, [placementResultQuery.data, skillAreasQuery.data]);

  const handleSelectScenario = (scenario: AiScenarioPreset) => {
    setSelectedScenario(scenario);
    setTurns([
      {
        id: `init-${scenario.id}`,
        role: "assistant",
        content: scenario.openingPrompt,
        createdAt: new Date().toISOString(),
        suggestedReplies: scenario.suggestedStarters,
      },
    ]);
  };

  const handleSendTurn = (payload: { text?: string; audioBlob?: Blob }) => {
    const studentText =
      payload.text || "Yesterday I watch an English movie with my friends.";

    const userTurn: AiConversationTurn = {
      id: `user-${Date.now()}`,
      role: "user",
      content: studentText,
      createdAt: new Date().toISOString(),
      feedback: {
        score: 88,
        correctedSentence:
          "Yesterday I watched an English movie with my friends.",
        grammarNote:
          "Khi có 'Yesterday', em nhớ thêm đuôi '-ed' vào động từ 'watch' -> 'watched' nhé!",
        pronunciationNote:
          "Nhịp điệu câu tốt, chú ý phát âm rõ âm cuối /d/ trong 'watched'.",
      },
    };

    const aiReply: AiConversationTurn = {
      id: `ai-${Date.now() + 1}`,
      role: "assistant",
      content:
        "That sounds awesome! What was the movie about, and did you learn any cool English phrases from it?",
      createdAt: new Date().toISOString(),
      suggestedReplies: [
        "It was an adventure movie, and the characters spoke very clearly.",
        "I learned the phrase 'Never give up' from the main character!",
      ],
    };

    setTurns((prev) => [...prev, userTurn, aiReply]);
  };

  return (
    <div className="grid h-full min-h-0 w-full grid-cols-1 lg:grid-cols-[340px_1fr]">
      <AiContextSidebar
        context={contextSummary}
        mode={mode}
        onModeChange={setMode}
        selectedScenarioId={selectedScenario.id}
        onSelectScenario={handleSelectScenario}
      />

      <section className="h-full min-h-0 overflow-hidden">
        {mode === "roleplay" ? (
          <AiRoleplayWorkspace
            context={contextSummary}
            scenario={selectedScenario}
            turns={turns}
            isSending={false}
            onSendTurn={handleSendTurn}
            onResetSession={() => handleSelectScenario(selectedScenario)}
          />
        ) : (
          <AiSkillWorkoutView
            context={contextSummary}
            questions={INITIAL_WORKOUT_QUESTIONS}
            isGenerating={false}
            onRegenerate={() => undefined}
          />
        )}
      </section>
    </div>
  );
}