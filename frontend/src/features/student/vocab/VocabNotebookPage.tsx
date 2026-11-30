import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Search, Volume2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { buttonClassName } from "@/components/ui";
import { ErrorState } from "@/components/common/AsyncStates";
import { DolphinLoader } from "@/components/common/DolphinMascot";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { speak } from "./speech";
import { VOCAB_KEY, vocabApi } from "./vocabApi";
import { VOCAB_CSS, VocabPhin } from "./VocabPhin";
import { VocabWalletProvider } from "./VocabWallet";

type Filter = "all" | "learning" | "remembered";

export default function VocabNotebookPage() {
  return (
    <VocabWalletProvider>
      <VocabNotebook />
    </VocabWalletProvider>
  );
}

function VocabNotebook() {
  const { t } = useTranslation("vocab");
  const notebook = useQuery({
    queryKey: [...VOCAB_KEY, "notebook"],
    queryFn: vocabApi.notebook,
  });
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");

  const words = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (notebook.data?.words ?? []).filter(
      (w) =>
        (filter === "all" || (filter === "remembered") === w.remembered) &&
        (!query ||
          w.word.toLowerCase().includes(query) ||
          w.vi.toLowerCase().includes(query)),
    );
  }, [notebook.data, filter, search]);

  if (notebook.isPending) return <DolphinLoader label={t("loading")} />;
  if (notebook.isError || !notebook.data)
    return (
      <ErrorState
        error={{ message: t("loadError") }}
        onRetry={() => void notebook.refetch()}
      />
    );
  const data = notebook.data;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-28 lg:pb-24">
      <style>{VOCAB_CSS}</style>
      <Link
        to="/student/vocab"
        className={buttonClassName({
          variant: "outline",
          size: "sm",
          className: "bg-white",
        })}
      >
        <ArrowLeft className="h-4 w-4" /> {t("backToMap")}
      </Link>
      <header className="rounded-[22px] border border-[var(--blue-100)] bg-white p-5 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] sm:p-6">
        <h1 className="text-2xl font-bold text-[var(--blue-950)]">
          {t("notebook.title")}
        </h1>
        <VocabPhin
          className="mt-3"
          size={80}
          mood={data.words.length === 0 ? "sleepy" : "happy"}
          text={
            data.words.length === 0
              ? t("phin.notebookEmpty")
              : t("phin.notebook", {
                  remembered: data.remembered,
                  learning: data.learning,
                })
          }
        />
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {(["all", "learning", "remembered"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={cn(
                "rounded-full px-4 py-1.5 text-sm font-bold transition",
                filter === f
                  ? "bg-brand-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200",
              )}
            >
              {t(`notebook.filters.${f}`)}
            </button>
          ))}
          <label className="relative ml-auto w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("notebook.search")}
              className="w-full rounded-full border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-sky-400"
            />
          </label>
        </div>
      </header>

      {words.length === 0 ? (
        <p className="rounded-[22px] border border-[var(--blue-100)] bg-white p-8 text-center text-slate-500 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]">
          {t("notebook.empty")}
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {words.map((w) => (
            <li
              key={w.key}
              className="vocab-rise flex flex-col gap-2 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-black text-brand-950">
                    {w.word}{" "}
                    <span className="text-xs font-semibold text-slate-400">
                      {w.type}
                    </span>
                  </p>
                  <p className="text-xs text-slate-400">{w.ipa}</p>
                </div>
                <button
                  type="button"
                  onClick={() => speak(w.word)}
                  className="rounded-full bg-sky-100 p-2 text-sky-600"
                  aria-label={t("listen")}
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>
              <p className="text-sm text-slate-700">{w.vi}</p>
              <div className="mt-auto flex items-center justify-between text-xs">
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 font-bold",
                    w.remembered
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-amber-100 text-amber-700",
                  )}
                >
                  {w.remembered ? t("remembered") : t("learning")}
                </span>
                <span className="text-slate-400">
                  {t("notebook.score", {
                    correct: w.correctCount,
                    wrong: w.wrongCount,
                  })}
                </span>
                <Link
                  to={`/student/vocab/${w.list}/${w.lesson}`}
                  className="font-bold text-sky-600 hover:underline"
                >
                  {t("notebook.open", { list: w.list, lesson: w.lesson })}
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
