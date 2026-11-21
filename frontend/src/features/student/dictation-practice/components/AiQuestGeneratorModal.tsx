import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "@/shared/i18n";
import { Button, Modal } from "@/components/ui";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { toast } from "@/shared/utils/toast";
import { Sparkles, Wand2 } from "lucide-react";
import { dictationPracticeApi } from "../api/dictationPracticeApi";
import type { PracticeStageDetail } from "../types";

const CEFR_OPTIONS = ["A1", "A2", "B1", "B2"] as const;
const CATEGORY_OPTIONS = [
  "DailyLife",
  "Travel",
  "Work",
  "Academic",
  "Pronunciation",
] as const;

const SUGGESTED_TOPICS = [
  "Ordering Vietnamese street food in English",
  "Tech internship daily standup meeting",
  "Asking directions at Tokyo train station",
  "Discussing climate solutions in an essay",
];

interface AiQuestGeneratorModalProps {
  open: boolean;
  defaultCefr?: string;
  onClose: () => void;
  onCreated: (deck: PracticeStageDetail) => void;
}

export function AiQuestGeneratorModal({
  open,
  defaultCefr = "A2",
  onClose,
  onCreated,
}: AiQuestGeneratorModalProps) {
  const { t } = useTranslation();
  const [topic, setTopic] = useState("");
  const [cefrLevel, setCefrLevel] = useState(
    CEFR_OPTIONS.includes(defaultCefr as (typeof CEFR_OPTIONS)[number])
      ? defaultCefr
      : "A2",
  );
  const [category, setCategory] = useState<string>("DailyLife");
  const [sentenceCount, setSentenceCount] = useState(6);

  const generateMutation = useMutation({
    mutationFn: () =>
      dictationPracticeApi.generateAiQuest({
        topic: topic.trim(),
        cefrLevel,
        category,
        sentenceCount,
      }),
    onSuccess: (deck) => {
      toast.success(t("dictation.aiModal.successToast", { title: deck.title }));
      setTopic("");
      onCreated(deck);
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, t("dictation.aiModal.errorToast")));
    },
  });

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!topic.trim() || generateMutation.isPending) return;
    generateMutation.mutate();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("dictation.aiModal.title")}
      description={t("dictation.aiModal.description")}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <label className="text-xs font-extrabold text-slate-700 block">
            {t("dictation.aiModal.topicLabel")}
          </label>
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            maxLength={120}
            required
            placeholder={t("dictation.aiModal.topicPlaceholder")}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:bg-white focus:outline-none"
          />
          <div className="flex flex-wrap gap-1.5 pt-1">
            {SUGGESTED_TOPICS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setTopic(preset)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:border-brand-300 hover:text-brand-700 cursor-pointer"
              >
                + {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-extrabold text-slate-700 block">
              {t("dictation.aiModal.cefrLabel")}
            </label>
            <div className="grid grid-cols-4 gap-1">
              {CEFR_OPTIONS.map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setCefrLevel(level)}
                  className={`rounded-xl border py-2 text-xs font-black cursor-pointer ${
                    cefrLevel === level
                      ? "border-brand-600 bg-brand-600 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {level}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-extrabold text-slate-700 block">
              {t("dictation.aiModal.categoryLabel")}
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 focus:border-brand-500 focus:outline-none"
            >
              {CATEGORY_OPTIONS.map((cat) => (
                <option key={cat} value={cat}>
                  {t(`dictation.categories.${cat}`)}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-extrabold text-slate-700 block">
              {t("dictation.aiModal.countLabel", { count: sentenceCount })}
            </label>
            <input
              type="range"
              min={4}
              max={10}
              value={sentenceCount}
              onChange={(e) => setSentenceCount(Number(e.target.value))}
              className="w-full accent-brand-600 mt-2"
            />
          </div>
        </div>

        <div className="rounded-2xl border border-violet-100 bg-violet-50/70 p-3.5 text-xs font-medium text-violet-900 flex items-start gap-2.5">
          <Sparkles size={16} className="text-violet-600 shrink-0 mt-0.5" />
          <span>{t("dictation.aiModal.geminiTip")}</span>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button
            variant="ghost"
            onClick={onClose}
            disabled={generateMutation.isPending}
          >
            {t("common.cancel", { defaultValue: "Cancel" })}
          </Button>
          <Button
            type="submit"
            icon={Wand2}
            isLoading={generateMutation.isPending}
            disabled={!topic.trim()}
          >
            {t("dictation.aiModal.generateButton")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
