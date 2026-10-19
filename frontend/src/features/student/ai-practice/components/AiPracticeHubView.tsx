import {
  Award,
  Bot,
  CheckCircle2,
  ChevronRight,
  Flame,
  Layers,
  Mic2,
  Target,
  Zap,
} from "lucide-react";
import { Button, Card } from "@/components/ui";
import { CEFR_LABEL, type CefrLevel } from "@/features/student/placement/types";
import type { StudentAiContextSummary } from "../types";

export type PracticeCategory = "roleplay" | "workout" | "skill-drill";

interface AiPracticeHubViewProps {
  context: StudentAiContextSummary;
  onSelectCategory: (category: PracticeCategory) => void;
}

export function AiPracticeHubView({
  context,
  onSelectCategory,
}: AiPracticeHubViewProps) {
  const cefrBadge =
    CEFR_LABEL[context.effectiveCefrLevel as CefrLevel] ||
    context.effectiveCefrLevel;

  return (
    <div className="h-full overflow-y-auto bg-canvas p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-6xl space-y-8">
        {/* Hero Personalized Summary Banner */}
        <section className="relative overflow-hidden rounded-3xl border border-brand-800/10 bg-gradient-to-br from-brand-950 via-brand-900 to-brand-850 p-6 sm:p-8 text-white shadow-xl">
          <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-accent-500/10 blur-3xl" />
          <div className="absolute -left-16 -bottom-16 h-64 w-64 rounded-full bg-brand-600/20 blur-3xl" />

          <div className="relative z-10 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent-600 text-white shadow-md shadow-accent-600/30">
                  <Bot size={26} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-widest text-accent-400">
                      HELIX AI STUDIO
                    </span>
                    <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-300 border border-emerald-500/30">
                      Live Personalized
                    </span>
                  </div>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-white">
                    Trung tâm Luyện tập Trí tuệ Nhân tạo
                  </h1>
                </div>
              </div>

              {/* CEFR Level Tag */}
              <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-4 py-2 backdrop-blur-md">
                <span className="text-xs text-white/70">Trình độ thực tế:</span>
                <span className="rounded-lg bg-accent-500 px-2.5 py-1 text-xs font-black text-white shadow-xs">
                  {cefrBadge}
                </span>
                <span className="text-xs font-bold text-white/90">
                  ({context.effectiveCourseLevel})
                </span>
              </div>
            </div>

            {/* Quick Context Summary Insights */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 pt-2">
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xs">
                <div className="flex items-center gap-2 text-xs font-bold text-accent-400">
                  <Target size={15} />
                  <span>Kỹ năng cần ưu tiên cải thiện:</span>
                </div>
                <p className="mt-1 text-sm font-extrabold text-white">
                  {context.weakestSkill?.name || "Listening & Past Simple"}{" "}
                  <span className="text-xs font-medium text-white/70">
                    ({context.weakestSkill?.percent || 48}%)
                  </span>
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xs">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
                  <CheckCircle2 size={15} />
                  <span>Kỹ năng nổi bật hiện tại:</span>
                </div>
                <p className="mt-1 text-sm font-extrabold text-white">
                  {context.strongestSkill?.name || "Vocabulary Recognition"}{" "}
                  <span className="text-xs font-medium text-white/70">
                    ({context.strongestSkill?.percent || 75}%)
                  </span>
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xs sm:col-span-2 lg:col-span-1">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                  <Zap size={15} />
                  <span>Mục tiêu học tập:</span>
                </div>
                <p className="mt-1 truncate text-xs font-medium text-white/80">
                  {context.learningGoals.join(" • ") || "Tự tin giao tiếp"}
                </p>
              </div>
            </div>

            {/* Active Weaknesses Callout */}
            {context.activeWeaknesses.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-4 text-xs">
                <span className="font-bold text-white/70">Lưu ý sửa lỗi:</span>
                {context.activeWeaknesses.slice(0, 2).map((weakness, i) => (
                  <span
                    key={i}
                    className="inline-flex items-center rounded-xl bg-white/10 px-3 py-1 text-[11px] text-white/90 border border-white/10"
                  >
                    💡 {weakness}
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Categories Section */}
        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-extrabold text-brand-950">
              Chọn hình thức luyện tập hôm nay
            </h2>
            <p className="text-xs text-ink-muted">
              Lựa chọn chế độ học phù hợp với thời gian và mục tiêu phát triển của bạn.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {/* 1. AI Conversation Roleplay */}
            <Card
              className="group relative flex flex-col justify-between overflow-hidden p-6 transition-all duration-200 hover:-translate-y-1 hover:border-brand-500 hover:shadow-lg cursor-pointer"
              onClick={() => onSelectCategory("roleplay")}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-700 transition-colors group-hover:bg-brand-900 group-hover:text-white">
                    <Bot size={24} />
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-700 border border-emerald-200">
                    Phổ biến nhất
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-base font-extrabold text-brand-950 group-hover:text-brand-700">
                    Hội thoại 2 chiều với AI
                  </h3>
                  <p className="text-xs font-semibold text-accent-700 uppercase tracking-wider">
                    Roleplay Dialogue
                  </p>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    Luyện nói và đàm thoại phản xạ theo tình huống tự nhiên (đời sống, trường lớp, âm nhạc). AI lắng nghe qua micro, đánh giá điểm phát âm và ngữ pháp tức thì.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 text-[11px] font-medium text-ink-muted">
                  <span className="rounded-lg bg-surface-muted px-2.5 py-1">
                    🎙️ Voice & Text
                  </span>
                  <span className="rounded-lg bg-surface-muted px-2.5 py-1">
                    ⏱️ 5-10 phút
                  </span>
                  <span className="rounded-lg bg-surface-muted px-2.5 py-1">
                    A1 - B2
                  </span>
                </div>
              </div>

              <div className="mt-6 border-t border-line pt-4">
                <Button
                  variant="primary"
                  className="w-full justify-between"
                  icon={ChevronRight}
                >
                  Bắt đầu hội thoại
                </Button>
              </div>
            </Card>

            {/* 2. Targeted Error Workout */}
            <Card
              className="group relative flex flex-col justify-between overflow-hidden p-6 transition-all duration-200 hover:-translate-y-1 hover:border-brand-500 hover:shadow-lg cursor-pointer border-brand-200 bg-brand-50/20"
              onClick={() => onSelectCategory("workout")}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-accent-50 text-accent-700 transition-colors group-hover:bg-accent-600 group-hover:text-white">
                    <Target size={24} />
                  </div>
                  <span className="rounded-full bg-accent-50 px-2.5 py-0.5 text-[10px] font-extrabold text-accent-700 border border-accent-200">
                    Khắc phục điểm yếu
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-base font-extrabold text-brand-950 group-hover:text-accent-700">
                    Bài tập trọng tâm điểm yếu
                  </h3>
                  <p className="text-xs font-semibold text-accent-700 uppercase tracking-wider">
                    Targeted Workout Set
                  </p>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    Bộ 5 câu trắc nghiệm được AI sinh động nhắm chính xác vào kỹ năng yếu nhất ({context.weakestSkill?.name || "Listening"}) và các lỗi sai thường gặp. Có giải thích chi tiết.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 text-[11px] font-medium text-ink-muted">
                  <span className="rounded-lg bg-surface-muted px-2.5 py-1">
                    📝 5 câu trắc nghiệm
                  </span>
                  <span className="rounded-lg bg-surface-muted px-2.5 py-1">
                    ⏱️ 3-5 phút
                  </span>
                  <span className="rounded-lg bg-surface-muted px-2.5 py-1">
                    Tự động tối ưu
                  </span>
                </div>
              </div>

              <div className="mt-6 border-t border-line pt-4">
                <Button
                  variant="secondary"
                  className="w-full justify-between"
                  icon={ChevronRight}
                >
                  Luyện bài tập điểm yếu
                </Button>
              </div>
            </Card>

            {/* 3. Skill-Focused Practice */}
            <Card
              className="group relative flex flex-col justify-between overflow-hidden p-6 transition-all duration-200 hover:-translate-y-1 hover:border-brand-500 hover:shadow-lg cursor-pointer"
              onClick={() => onSelectCategory("skill-drill")}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-700 transition-colors group-hover:bg-indigo-600 group-hover:text-white">
                    <Layers size={24} />
                  </div>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-extrabold text-indigo-700 border border-indigo-200">
                    Tự chọn kỹ năng
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-base font-extrabold text-brand-950 group-hover:text-indigo-700">
                    Luyện tập theo kỹ năng
                  </h3>
                  <p className="text-xs font-semibold text-indigo-700 uppercase tracking-wider">
                    Skill-by-Skill Lab
                  </p>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    Chủ động lựa chọn kỹ năng bạn muốn ôn luyện: Nghe (Listening), Đọc (Reading), Ngữ pháp (Grammar), hay Từ vựng (Vocabulary). Sinh đề tức thì.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 text-[11px] font-medium text-ink-muted">
                  <span className="rounded-lg bg-surface-muted px-2.5 py-1">
                    🎯 Tự chọn kỹ năng
                  </span>
                  <span className="rounded-lg bg-surface-muted px-2.5 py-1">
                    ⏱️ Linh hoạt
                  </span>
                  <span className="rounded-lg bg-surface-muted px-2.5 py-1">
                    5 câu/lượt
                  </span>
                </div>
              </div>

              <div className="mt-6 border-t border-line pt-4">
                <Button
                  variant="outline"
                  className="w-full justify-between"
                  icon={ChevronRight}
                >
                  Chọn kỹ năng luyện tập
                </Button>
              </div>
            </Card>

            {/* 4. Pronunciation & Shadowing (Phase 2 Preview) */}
            <Card className="relative flex flex-col justify-between overflow-hidden p-6 opacity-75 border-dashed bg-surface-muted/50">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-surface-muted text-ink-muted">
                    <Mic2 size={24} />
                  </div>
                  <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[10px] font-bold text-ink-muted border border-line">
                    Pha 2 • Sắp ra mắt
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-base font-bold text-ink">
                    Phòng luyện phát âm & Ngữ điệu
                  </h3>
                  <p className="text-xs font-medium text-ink-muted uppercase tracking-wider">
                    Shadowing & Pronunciation
                  </p>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    Luyện nhại theo giọng bản xứ từng câu ngắn, nhận dạng trọng âm, nối âm và ngữ điệu câu (intonation) theo thời gian thực.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 text-[11px] text-ink-subtle">
                  <span className="rounded-lg bg-white px-2 py-0.5 border border-line">
                    🗣️ Shadowing
                  </span>
                  <span className="rounded-lg bg-white px-2 py-0.5 border border-line">
                    Chấm âm chi tiết
                  </span>
                </div>
              </div>

              <div className="mt-6 border-t border-line pt-4 text-xs font-bold text-ink-muted text-center">
                Đang hoàn thiện tính năng
              </div>
            </Card>

            {/* 5. 3-Min Daily Quick Quest (Phase 2 Preview) */}
            <Card className="relative flex flex-col justify-between overflow-hidden p-6 opacity-75 border-dashed bg-surface-muted/50">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-surface-muted text-ink-muted">
                    <Flame size={24} />
                  </div>
                  <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[10px] font-bold text-ink-muted border border-line">
                    Pha 2 • Sắp ra mắt
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-base font-bold text-ink">
                    Thử thách 3 phút mỗi ngày
                  </h3>
                  <p className="text-xs font-medium text-ink-muted uppercase tracking-wider">
                    Daily 3-Min Quest
                  </p>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    3 câu hỏi phản xạ nhanh mỗi ngày giúp học sinh Hope School giữ chuỗi học tập (Streak) và duy trì sự nhạy bén ngôn ngữ.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 text-[11px] text-ink-subtle">
                  <span className="rounded-lg bg-white px-2 py-0.5 border border-line">
                    ⚡ 3 phút
                  </span>
                  <span className="rounded-lg bg-white px-2 py-0.5 border border-line">
                    Giữ chuỗi Streak
                  </span>
                </div>
              </div>

              <div className="mt-6 border-t border-line pt-4 text-xs font-bold text-ink-muted text-center">
                Đang hoàn thiện tính năng
              </div>
            </Card>

            {/* 6. Placement & Exam Booster (Phase 2 Preview) */}
            <Card className="relative flex flex-col justify-between overflow-hidden p-6 opacity-75 border-dashed bg-surface-muted/50">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-surface-muted text-ink-muted">
                    <Award size={24} />
                  </div>
                  <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[10px] font-bold text-ink-muted border border-line">
                    Pha 2 • Sắp ra mắt
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-base font-bold text-ink">
                    Cọ xát định dạng bài thi
                  </h3>
                  <p className="text-xs font-medium text-ink-muted uppercase tracking-wider">
                    Exam & Placement Booster
                  </p>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    Mô phỏng bài kiểm tra xếp lớp (Placement Test) và kiểm tra định kỳ của trường với áp lực thời gian thực tế.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 text-[11px] text-ink-subtle">
                  <span className="rounded-lg bg-white px-2 py-0.5 border border-line">
                    📋 Bấm giờ
                  </span>
                  <span className="rounded-lg bg-white px-2 py-0.5 border border-line">
                    Phân tích điểm số
                  </span>
                </div>
              </div>

              <div className="mt-6 border-t border-line pt-4 text-xs font-bold text-ink-muted text-center">
                Đang hoàn thiện tính năng
              </div>
            </Card>
          </div>
        </section>
      </div>
    </div>
  );
}
