import { useEffect, useId, useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "@/shared/i18n";
import { Button } from "@/components/ui";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { toast } from "@/shared/utils/toast";
import { BookOpen, Check, Shuffle, Sparkles, X } from "lucide-react";
import { dictationPracticeApi } from "../api/dictationPracticeApi";
import type { PracticeStageDetail } from "../types";

interface CustomGrammarDeckModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (deck: PracticeStageDetail) => void;
}

const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;

const COMMON_STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "that",
  "this",
  "with",
  "have",
  "has",
  "had",
  "been",
  "from",
  "they",
  "them",
  "their",
  "were",
  "what",
  "when",
  "where",
  "which",
  "will",
  "would",
  "could",
  "should",
  "there",
  "about",
  "these",
  "those",
]);

interface ParsedLine {
  englishText: string;
  vietnameseMeaning: string;
  focusWords: string[];
}

export function CustomGrammarDeckModal({
  open,
  onClose,
  onCreated,
}: CustomGrammarDeckModalProps) {
  const { t } = useTranslation();
  const titleId = useId();

  const [title, setTitle] = useState("");
  const [cefrLevel, setCefrLevel] = useState<string>("B1");
  const [rawText, setRawText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const fillQuickSample = () => {
    if (!title.trim()) {
      setTitle("Daily Communication & Grammar Essentials");
    }
    setCefrLevel("A2");
    setRawText(
      [
        "I usually walk to school with my friends. | Tôi thường đi bộ đến trường cùng bạn bè.",
        "She reads two English books every month. | Cô ấy đọc hai quyển sách tiếng Anh mỗi tháng.",
        "If it rains tomorrow, we will study inside. | Nếu ngày mai trời mưa, chúng tôi sẽ học trong nhà.",
        "They visited the museum last Sunday morning. | Họ đã tham quan bảo tàng vào sáng Chủ nhật tuần trước.",
      ].join("\n"),
    );
    setErrorMsg(null);
  };

  // Live parser for lines entered by the user
  const parsedData = useMemo(() => {
    const lines = rawText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    const result: ParsedLine[] = [];
    const allUniqueWords = new Set<string>();

    for (const line of lines) {
      let en = line;
      let vi = "";

      if (line.includes("|")) {
        const parts = line.split("|");
        en = parts[0]?.trim() ?? "";
        vi = parts.slice(1).join("|").trim();
      } else if (line.includes("\t")) {
        const parts = line.split("\t");
        en = parts[0]?.trim() ?? "";
        vi = parts.slice(1).join(" ").trim();
      }

      if (!en) continue;

      // Tokenize and extract target content words
      const words = en
        .split(/\s+/)
        .map((w) => w.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, "").toLowerCase())
        .filter((w) => w.length >= 3 && !COMMON_STOP_WORDS.has(w));

      const selectedWords = Array.from(new Set(words)).slice(0, 5);
      selectedWords.forEach((w) => allUniqueWords.add(w));

      result.push({
        englishText: en,
        vietnameseMeaning: vi || en,
        focusWords: selectedWords.length > 0 ? selectedWords : [en],
      });
    }

    return {
      items: result,
      uniqueWords: Array.from(allUniqueWords),
    };
  }, [rawText]);

  const createMutation = useMutation({
    mutationFn: () => {
      const fallbackTag = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      const finalTitle =
        title.trim() || `${t("dictation.customModal.title")} (${fallbackTag})`;

      return dictationPracticeApi.createCustomDeck({
        title: finalTitle,
        cefrLevel,
        items: parsedData.items.slice(0, 100).map((line) => ({
          englishText: line.englishText,
          vietnameseMeaning: line.vietnameseMeaning,
          focusWords: line.focusWords.map((w) => ({
            word: w,
            meaningVi: line.vietnameseMeaning,
          })),
        })),
      });
    },
    onSuccess: (deck) => {
      toast.success(t("dictation.aiModal.successToast", { title: deck.title }));
      setTitle("");
      setRawText("");
      setErrorMsg(null);
      onCreated(deck);
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, t("dictation.aiModal.errorToast"));
      setErrorMsg(msg);
      toast.error(msg);
    },
  });

  if (!open) return null;

  const handleCreate = () => {
    if (parsedData.items.length === 0 || createMutation.isPending) {
      if (parsedData.items.length === 0) {
        setErrorMsg(t("dictation.customModal.emptyAlert"));
      }
      return;
    }
    createMutation.mutate();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-[75] flex items-center justify-center p-4"
    >
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm transition-opacity"
        onClick={createMutation.isPending ? undefined : onClose}
        aria-hidden="true"
      />

      <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-600 shadow-xs">
              <BookOpen size={20} className="text-white" />
            </div>
            <div>
              <h2 id={titleId} className="text-lg font-bold text-slate-900 m-0">
                {t("dictation.customModal.title")}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 m-0">
                {t("dictation.customModal.description")}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={createMutation.isPending}
            className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer disabled:opacity-50"
            aria-label={t("dictation.customModal.cancelBtn")}
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <div className="space-y-4 pt-4">
          {/* Deck Title & CEFR row */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-xs font-bold text-slate-700">
                {t("dictation.customModal.deckTitleLabel")}
              </label>
              <input
                type="text"
                value={title}
                maxLength={200}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder={t("dictation.customModal.deckTitlePlaceholder")}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">
                {t("dictation.customModal.cefrLabel")}
              </label>
              <select
                value={cefrLevel}
                onChange={(e) => setCefrLevel(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 focus:border-brand-500 focus:bg-white focus:outline-none"
              >
                {CEFR_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Textarea for Grammar Sentences / Vocab */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-700">
                {t("dictation.customModal.contentLabel")}
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={fillQuickSample}
                  className="cursor-pointer rounded-lg border border-brand-200 bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700 hover:bg-brand-100 transition-colors"
                >
                  {t("dictation.customModal.quickSampleBtn")}
                </button>
                <span className="text-[11px] font-bold text-brand-700">
                  {t("dictation.customModal.parsedCount", {
                    sentences: parsedData.items.length,
                    words: parsedData.uniqueWords.length,
                  })}
                </span>
              </div>
            </div>

            <textarea
              rows={7}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setErrorMsg(null);
              }}
              placeholder={t("dictation.customModal.contentPlaceholder")}
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:bg-white focus:outline-none"
            />
            <p className="text-[11px] text-slate-500 m-0">
              {t("dictation.customModal.formatHint")}
            </p>
          </div>

          {/* Preview of Extracted Target Words */}
          {parsedData.uniqueWords.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {t("dictation.customModal.previewLabel")}
              </span>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {parsedData.uniqueWords.map((w) => (
                  <span
                    key={w}
                    className="inline-flex items-center gap-1 rounded-lg bg-brand-50 border border-brand-200 px-2 py-0.5 text-[11px] font-semibold text-brand-700"
                  >
                    <Check size={10} className="text-emerald-600" />
                    {w}
                  </span>
                ))}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 pt-4 mt-4">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
            <Shuffle size={12} className="text-amber-600" />
            {t("dictation.shooter.shuffleSupportedBadge")}
          </span>

          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              onClick={onClose}
              disabled={createMutation.isPending}
              className="text-xs font-bold text-slate-600 hover:text-slate-900"
            >
              {t("dictation.customModal.cancelBtn")}
            </Button>

            <Button
              icon={Sparkles}
              onClick={handleCreate}
              isLoading={createMutation.isPending}
              disabled={
                parsedData.items.length === 0 || createMutation.isPending
              }
              className="text-xs font-bold shadow-xs cursor-pointer"
            >
              {t("dictation.customModal.createAndPlayBtn")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
