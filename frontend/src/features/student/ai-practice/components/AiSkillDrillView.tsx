import { useState } from "react";
import {
  CheckCircle2,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button, Card } from "@/components/ui";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { cn } from "@/shared/utils/cn";
import { aiPracticeApi } from "../api/aiPracticeApi";
import type { SkillArea } from "@/features/student/placement/types";
import type { AiWorkoutQuestion, StudentAiContextSummary } from "../types";

interface AiSkillDrillViewProps {
  context: StudentAiContextSummary;
  skillAreas: SkillArea[];
  isLoadingSkills?: boolean;
}

export function AiSkillDrillView({
  context,
  skillAreas,
  isLoadingSkills = false,
}: AiSkillDrillViewProps) {
  const [userSelectedSkillId, setUserSelectedSkillId] = useState<number | null>(null);
  const [questions, setQuestions] = useState<AiWorkoutQuestion[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  // Đặt kỹ năng mặc định ban đầu là kỹ năng yếu nhất của học sinh (nếu có trong danh sách)
  const fallbackSkillId =
    skillAreas.find((s) => s.id === context.weakestSkill?.id)?.id ??
    skillAreas[0]?.id ??
    null;

  const selectedSkillId = userSelectedSkillId ?? fallbackSkillId;

  const activeSkill = skillAreas.find((s) => s.id === selectedSkillId);

  const fetchQuestionsForSkill = async (skillId: number) => {
    setIsGenerating(true);
    setSelectedAnswers({});
    setRevealedIds({});
    try {
      const result = await aiPracticeApi.generateSkillWorkout(skillId);
      setQuestions(result);
    } catch (err) {
      toast.error(
        getApiErrorMessage(
          err,
          "Không thể tạo bộ câu hỏi luyện tập cho kỹ năng này. Vui lòng thử lại.",
        ),
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSelectSkill = (skillId: number) => {
    if (skillId === selectedSkillId && questions.length > 0) return;
    setUserSelectedSkillId(skillId);
    fetchQuestionsForSkill(skillId);
  };

  const handleSelectOption = (questionId: string, optionId: string) => {
    if (revealedIds[questionId]) return;
    setSelectedAnswers((prev) => ({ ...prev, [questionId]: optionId }));
  };

  const handleCheckAnswer = (questionId: string) => {
    if (!selectedAnswers[questionId]) return;
    setRevealedIds((prev) => ({ ...prev, [questionId]: true }));
  };

  return (
    <div className="h-full overflow-y-auto bg-canvas p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Header & Skill Selector */}
        <div className="rounded-3xl border border-line bg-white p-5 sm:p-6 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div className="space-y-1">
              <span className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-indigo-700">
                <Layers size={14} /> SKILL-FOCUSED TRAINING
              </span>
              <h3 className="text-lg font-extrabold text-brand-950">
                Luyện tập theo từng Kỹ năng cụ thể
              </h3>
              <p className="text-xs text-ink-muted">
                Chọn một kỹ năng bạn muốn rèn luyện chuyên sâu. AI sẽ tự động sinh bộ 5 câu hỏi sát với trình độ CEFR {context.effectiveCefrLevel} của bạn.
              </p>
            </div>

            {selectedSkillId !== null && (
              <Button
                variant="secondary"
                icon={RefreshCw}
                disabled={isGenerating}
                onClick={() => fetchQuestionsForSkill(selectedSkillId)}
              >
                {isGenerating ? "Đang tạo..." : "Sinh bộ câu hỏi mới"}
              </Button>
            )}
          </div>

          {/* Skill Selector Pills */}
          <div className="space-y-2">
            <span className="text-xs font-bold text-ink">
              Chọn kỹ năng cần luyện:
            </span>
            <div className="flex flex-wrap gap-2.5">
              {isLoadingSkills ? (
                <div className="flex items-center gap-2 py-2 text-xs text-ink-muted">
                  <Loader2 size={14} className="animate-spin" />
                  <span>Đang tải danh sách kỹ năng...</span>
                </div>
              ) : (
                skillAreas.map((skill) => {
                  const isSelected = skill.id === selectedSkillId;
                  const isWeakest = skill.id === context.weakestSkill?.id;
                  const isStrongest = skill.id === context.strongestSkill?.id;

                  return (
                    <button
                      key={skill.id}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => handleSelectSkill(skill.id)}
                      className={cn(
                        "flex items-center gap-2 rounded-2xl border px-4 py-2 text-xs font-bold transition-all cursor-pointer",
                        isSelected
                          ? "border-indigo-600 bg-indigo-50 text-indigo-950 shadow-xs ring-2 ring-indigo-600/20"
                          : "border-line bg-surface-muted text-ink-muted hover:border-indigo-300 hover:bg-white hover:text-ink",
                      )}
                    >
                      <span>{skill.name}</span>
                      {isWeakest && (
                        <span className="rounded-md bg-accent-100 px-1.5 py-0.5 text-[9px] font-extrabold text-accent-800">
                          Điểm yếu
                        </span>
                      )}
                      {isStrongest && (
                        <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-800">
                          Thế mạnh
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Loading card */}
        {isGenerating && questions.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-line bg-white p-12 text-center shadow-2xs">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-indigo-600 text-white shadow-md shadow-indigo-600/30">
              <Loader2 size={24} className="animate-spin" />
            </div>
            <div className="space-y-1">
              <h4 className="text-sm font-extrabold text-brand-950">
                HELIX AI đang tạo 5 câu hỏi cho kỹ năng {activeSkill?.name || ""}...
              </h4>
              <p className="text-xs text-ink-muted">
                Điều chỉnh độ khó phù hợp với cấp độ {context.effectiveCefrLevel} ({context.effectiveCourseLevel}).
              </p>
            </div>
          </div>
        )}

        {/* Empty state when haven't started generation */}
        {!isGenerating && questions.length === 0 && selectedSkillId !== null && (
          <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-line bg-white/70 p-12 text-center">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-700">
              <Sparkles size={24} />
            </div>
            <div className="space-y-1">
              <h4 className="text-sm font-extrabold text-brand-950">
                Sẵn sàng rèn luyện kỹ năng {activeSkill?.name}?
              </h4>
              <p className="text-xs text-ink-muted">
                Bấm nút bên dưới để AI tổng hợp bài tập trắc nghiệm riêng biệt cho kỹ năng này.
              </p>
            </div>
            <Button
              variant="primary"
              icon={RefreshCw}
              onClick={() => fetchQuestionsForSkill(selectedSkillId)}
              className="mt-2"
            >
              Bắt đầu tạo câu hỏi
            </Button>
          </div>
        )}

        {/* Question Cards */}
        {questions.map((q, index) => {
          const picked = selectedAnswers[q.id];
          const revealed = Boolean(revealedIds[q.id]);
          const isCorrect = picked && q.acceptedAnswers.includes(picked);

          return (
            <Card key={q.id} className="p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-extrabold text-indigo-900">
                  {index + 1}
                </span>
                <div className="flex-1 space-y-3 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-800">
                      {q.skillAreaName}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-ink break-words">
                    {q.prompt}
                  </p>

                  <div className="space-y-2">
                    {q.options.map((opt) => {
                      const active = picked === opt.id;
                      const isRightOption = q.acceptedAnswers.includes(opt.id);

                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectOption(q.id, opt.id)}
                          className={cn(
                            "flex w-full items-center gap-3 rounded-xl border px-4 py-2.5 text-left text-xs transition-all cursor-pointer",
                            !revealed &&
                              (active
                                ? "border-indigo-600 bg-indigo-50 font-bold text-indigo-950"
                                : "border-line bg-white text-ink hover:border-indigo-300"),
                            revealed &&
                              isRightOption &&
                              "border-emerald-500 bg-emerald-50 font-bold text-emerald-950",
                            revealed &&
                              active &&
                              !isRightOption &&
                              "border-rose-400 bg-rose-50 font-bold text-rose-900",
                          )}
                        >
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line bg-surface-muted font-extrabold text-[11px]">
                            {opt.id}
                          </span>
                          <span className="flex-1 break-words">
                            {opt.content}
                          </span>
                          {revealed && isRightOption && (
                            <CheckCircle2
                              size={16}
                              className="shrink-0 text-emerald-600"
                            />
                          )}
                          {revealed && active && !isRightOption && (
                            <XCircle
                              size={16}
                              className="shrink-0 text-rose-600"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {!revealed ? (
                    <div className="pt-1">
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={!picked}
                        onClick={() => handleCheckAnswer(q.id)}
                      >
                        Kiểm tra đáp án
                      </Button>
                    </div>
                  ) : (
                    <div
                      className={cn(
                        "rounded-xl border p-3.5 text-xs space-y-1",
                        isCorrect
                          ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                          : "border-amber-200 bg-amber-50/80 text-amber-950",
                      )}
                    >
                      <div className="flex items-center gap-1.5 font-extrabold">
                        <Sparkles size={14} />
                        <span>
                          {isCorrect
                            ? "Chính xác! Làm rất tốt."
                            : `Đáp án đúng: ${q.acceptedAnswers.join(", ")}`}
                        </span>
                      </div>
                      <p className="leading-relaxed">{q.explanation}</p>
                    </div>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
