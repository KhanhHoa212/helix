import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Bot, Layers, Target } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { LEARNING_GOAL_PRESETS } from "@/features/student/constants";
import { placementApi } from "@/features/student/placement/api/placementApi";
import { aiPracticeApi } from "../api/aiPracticeApi";
import {
  AiContextSidebar,
  DEFAULT_SCENARIOS,
} from "../components/AiContextSidebar";
import {
  AiPracticeHubView,
  type PracticeCategory,
} from "../components/AiPracticeHubView";
import { AiRoleplayWorkspace } from "../components/AiRoleplayWorkspace";
import { AiSkillDrillView } from "../components/AiSkillDrillView";
import { AiSkillWorkoutView } from "../components/AiSkillWorkoutView";
import type {
  AiConversationTurn,
  AiPracticeMode,
  AiScenarioPreset,
  AiWorkoutQuestion,
  StudentAiContextSummary,
} from "../types";

export default function AiPracticePage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeCategory = searchParams.get("category") as PracticeCategory | null;

  // Roleplay state
  const [selectedScenario, setSelectedScenario] = useState<AiScenarioPreset>(
    DEFAULT_SCENARIOS[0],
  );
  const [currentSessionId, setCurrentSessionId] = useState<number | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [turns, setTurns] = useState<AiConversationTurn[]>([
    {
      id: "turn-init",
      role: "assistant",
      content: DEFAULT_SCENARIOS[0].openingPrompt,
      createdAt: new Date().toISOString(),
      suggestedReplies: DEFAULT_SCENARIOS[0].suggestedStarters,
    },
  ]);

  // Workout state
  const [workoutQuestions, setWorkoutQuestions] = useState<AiWorkoutQuestion[]>([]);
  const [isGeneratingWorkout, setIsGeneratingWorkout] = useState(false);

  // 1. Lấy ngữ cảnh cá nhân hóa AI của học sinh từ backend
  const contextQuery = useQuery({
    queryKey: ["ai-practice", "context"],
    queryFn: () => aiPracticeApi.getContextSummary(),
    staleTime: 5 * 60 * 1000,
  });

  // 2. Lấy danh sách Skill Areas cho chế độ Skill-by-Skill
  const skillAreasQuery = useQuery({
    queryKey: ["skill-areas"],
    queryFn: placementApi.getSkillAreas,
    staleTime: 10 * 60 * 1000,
  });

  const contextSummary: StudentAiContextSummary = useMemo(() => {
    if (contextQuery.data) return contextQuery.data;
    return {
      effectiveCefrLevel: "A2",
      effectiveCourseLevel: "Elementary",
      learningGoals: [LEARNING_GOAL_PRESETS[0], LEARNING_GOAL_PRESETS[2]],
      deviceAvailability: ["Laptop"],
      weakestSkill: { id: 1, name: "Listening", percent: 48 },
      activeWeaknesses: [
        "Chú ý chia động từ thì quá khứ đơn (Past Simple) khi kể lại sự việc",
        "Nghe bắt từ khóa trong các câu giao tiếp hàng ngày",
      ],
      lastMentorFeedback: null,
    };
  }, [contextQuery.data]);

  // 3. Khởi tạo phiên Roleplay trên backend
  const initRoleplaySession = useCallback(async (scenario: AiScenarioPreset) => {
    setTurns([
      {
        id: `init-${scenario.id}`,
        role: "assistant",
        content: scenario.openingPrompt,
        createdAt: new Date().toISOString(),
        suggestedReplies: scenario.suggestedStarters,
      },
    ]);

    try {
      const session = await aiPracticeApi.startSession({
        scenarioId: scenario.id,
        scenarioTitle: scenario.title,
        aiRole: scenario.aiRole,
        cefrLevel: scenario.cefrLevel,
        targetSkillName: scenario.targetSkill,
        openingPrompt: scenario.openingPrompt,
        suggestedStarters: scenario.suggestedStarters,
      });
      setCurrentSessionId(session.id);
      if (session.turns && session.turns.length > 0) {
        setTurns(session.turns);
      }
    } catch (err) {
      toast.error(
        getApiErrorMessage(err, "Không thể kết nối với AI Studio. Vui lòng thử lại."),
      );
    }
  }, []);

  const handleSelectScenario = (scenario: AiScenarioPreset) => {
    setSelectedScenario(scenario);
    initRoleplaySession(scenario);
  };

  // 4. Gửi lượt thoại Roleplay (Text hoặc Audio)
  const handleSendTurn = async (payload: { text?: string; audioBlob?: Blob }) => {
    if (!payload.text && !payload.audioBlob) return;
    if (isSending) return;

    let sessionId = currentSessionId;
    setIsSending(true);

    if (!sessionId) {
      try {
        const session = await aiPracticeApi.startSession({
          scenarioId: selectedScenario.id,
          scenarioTitle: selectedScenario.title,
          aiRole: selectedScenario.aiRole,
          cefrLevel: selectedScenario.cefrLevel,
          targetSkillName: selectedScenario.targetSkill,
          openingPrompt: selectedScenario.openingPrompt,
          suggestedStarters: selectedScenario.suggestedStarters,
        });
        sessionId = session.id;
        setCurrentSessionId(session.id);
      } catch (err) {
        toast.error(
          getApiErrorMessage(err, "Không thể khởi tạo phiên luyện tập."),
        );
        setIsSending(false);
        return;
      }
    }

    const tempTurnId = `temp-${Date.now()}`;
    if (payload.text) {
      setTurns((prev) => [
        ...prev,
        {
          id: tempTurnId,
          role: "user",
          content: payload.text!,
          createdAt: new Date().toISOString(),
        },
      ]);
    }

    try {
      const responseTurns = await aiPracticeApi.sendTurn(sessionId, payload);
      setTurns((prev) => {
        const filtered = prev.filter((t) => t.id !== tempTurnId);
        return [...filtered, ...responseTurns];
      });

      queryClient.invalidateQueries({ queryKey: ["ai-practice", "context"] });
    } catch (err) {
      if (payload.text) {
        setTurns((prev) => prev.filter((t) => t.id !== tempTurnId));
      }
      toast.error(
        getApiErrorMessage(err, "Không thể gửi câu trả lời tới AI. Vui lòng thử lại."),
      );
    } finally {
      setIsSending(false);
    }
  };

  // 5. Sinh bài tập trắc nghiệm điểm yếu
  const handleGenerateWorkout = useCallback(async () => {
    setIsGeneratingWorkout(true);
    try {
      const questions = await aiPracticeApi.generateSkillWorkout(
        contextSummary.weakestSkill?.id,
      );
      setWorkoutQuestions(questions);
    } catch (err) {
      toast.error(
        getApiErrorMessage(
          err,
          "Không thể tạo bài luyện tập trắc nghiệm. Vui lòng thử lại.",
        ),
      );
    } finally {
      setIsGeneratingWorkout(false);
    }
  }, [contextSummary.weakestSkill]);

  // Tự động sinh câu hỏi khi vào thẳng mục workout qua URL nếu chưa có
  useEffect(() => {
    if (activeCategory !== "workout" || workoutQuestions.length > 0) return;
    let ignore = false;
    aiPracticeApi
      .generateSkillWorkout(contextSummary.weakestSkill?.id)
      .then((questions) => {
        if (!ignore) {
          setWorkoutQuestions(questions);
        }
      })
      .catch((err) => {
        if (!ignore) {
          toast.error(
            getApiErrorMessage(err, "Không thể tạo bài luyện tập trắc nghiệm."),
          );
        }
      });
    return () => {
      ignore = true;
    };
  }, [activeCategory, workoutQuestions.length, contextSummary.weakestSkill?.id]);

  // Tự động khởi tạo phiên roleplay khi vào thẳng mục roleplay qua URL
  useEffect(() => {
    if (activeCategory !== "roleplay" || currentSessionId !== null) return;
    let ignore = false;
    aiPracticeApi
      .startSession({
        scenarioId: DEFAULT_SCENARIOS[0].id,
        scenarioTitle: DEFAULT_SCENARIOS[0].title,
        aiRole: DEFAULT_SCENARIOS[0].aiRole,
        cefrLevel: DEFAULT_SCENARIOS[0].cefrLevel,
        targetSkillName: DEFAULT_SCENARIOS[0].targetSkill,
        openingPrompt: DEFAULT_SCENARIOS[0].openingPrompt,
        suggestedStarters: DEFAULT_SCENARIOS[0].suggestedStarters,
      })
      .then((session) => {
        if (!ignore) {
          setCurrentSessionId(session.id);
          if (session.turns && session.turns.length > 0) {
            setTurns(session.turns);
          }
        }
      })
      .catch((err) => {
        if (!ignore) {
          toast.error(
            getApiErrorMessage(err, "Không thể kết nối với AI Studio."),
          );
        }
      });
    return () => {
      ignore = true;
    };
  }, [activeCategory, currentSessionId]);

  const handleSelectCategory = (category: PracticeCategory) => {
    setSearchParams({ category });
    if (category === "workout" && workoutQuestions.length === 0) {
      handleGenerateWorkout();
    }
    if (category === "roleplay" && currentSessionId === null) {
      initRoleplaySession(DEFAULT_SCENARIOS[0]);
    }
  };

  const handleBackToHub = () => {
    setSearchParams({});
  };

  // Nếu chưa chọn Category -> Hiển thị Màn hình Hub dạng lưới
  if (!activeCategory) {
    return (
      <AiPracticeHubView
        context={contextSummary}
        onSelectCategory={handleSelectCategory}
      />
    );
  }

  // Tiêu đề và badge cho Top Bar khi đang ở trong một Category chuyên biệt
  const categoryMeta: Record<
    PracticeCategory,
    { title: string; subtitle: string; icon: typeof Bot }
  > = {
    roleplay: {
      title: "Hội thoại 2 chiều với AI",
      subtitle: "Roleplay Dialogue",
      icon: Bot,
    },
    workout: {
      title: "Bài tập trọng tâm điểm yếu",
      subtitle: "Targeted Workout",
      icon: Target,
    },
    "skill-drill": {
      title: "Luyện tập theo kỹ năng",
      subtitle: "Skill-Focused Training",
      icon: Layers,
    },
  };

  const currentMeta = categoryMeta[activeCategory] || categoryMeta.roleplay;
  const CategoryIcon = currentMeta.icon;

  return (
    <div className="flex h-full flex-col overflow-hidden bg-canvas">
      {/* Dedicated Workspace Navigation Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-white px-4 sm:px-6 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            variant="ghost"
            size="sm"
            icon={ArrowLeft}
            onClick={handleBackToHub}
            className="font-bold text-ink hover:text-brand-900"
          >
            Tất cả hình thức
          </Button>
          <div className="h-4 w-px bg-line max-sm:hidden" />
          <div className="flex items-center gap-2 min-w-0 max-sm:hidden">
            <span className="grid h-6 w-6 place-items-center rounded-lg bg-brand-50 text-brand-800">
              <CategoryIcon size={14} />
            </span>
            <span className="truncate text-xs font-extrabold text-brand-950">
              {currentMeta.title}
            </span>
            <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[10px] font-bold text-ink-muted">
              {currentMeta.subtitle}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full bg-brand-50 px-3 py-1 text-[11px] font-bold text-brand-900 border border-brand-200">
            {contextSummary.effectiveCefrLevel} ({contextSummary.effectiveCourseLevel})
          </span>
        </div>
      </header>

      {/* Main Dedicated Workspace Area */}
      <main className="flex-1 min-h-0 overflow-hidden">
        {activeCategory === "roleplay" && (
          <div className="grid h-full min-h-0 w-full grid-cols-1 lg:grid-cols-[340px_1fr]">
            <AiContextSidebar
              context={contextSummary}
              mode="roleplay"
              onModeChange={(newMode: AiPracticeMode) => {
                if (newMode === "workout") setSearchParams({ category: "workout" });
              }}
              selectedScenarioId={selectedScenario.id}
              onSelectScenario={handleSelectScenario}
            />
            <section className="h-full min-h-0 overflow-hidden">
              <AiRoleplayWorkspace
                context={contextSummary}
                scenario={selectedScenario}
                turns={turns}
                isSending={isSending}
                onSendTurn={handleSendTurn}
                onResetSession={() => initRoleplaySession(selectedScenario)}
              />
            </section>
          </div>
        )}

        {activeCategory === "workout" && (
          <AiSkillWorkoutView
            context={contextSummary}
            questions={workoutQuestions}
            isGenerating={isGeneratingWorkout}
            onRegenerate={handleGenerateWorkout}
          />
        )}

        {activeCategory === "skill-drill" && (
          <AiSkillDrillView
            context={contextSummary}
            skillAreas={skillAreasQuery.data ?? []}
            isLoadingSkills={skillAreasQuery.isLoading}
          />
        )}
      </main>
    </div>
  );
}