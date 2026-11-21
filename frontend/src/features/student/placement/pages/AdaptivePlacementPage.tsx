import { useEffect, useRef, useState } from "react";
import { Link, useBlocker, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, GraduationCap } from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { PlacementResultDetails } from "@/features/assessments/components/PlacementResultDetails";
import { AdaptivePlacementResult } from "@/features/assessments/components/AdaptivePlacementResult";
import { stripLeadingQuestionNumber } from "@/features/assessments/utils/questionPrompt";
import { PlacementRetakePanel } from "../components/PlacementRetakePanel";
import { placementRoutes } from "../paths";
import {
  adaptiveErrorKey,
  adaptivePlacementApi,
  adaptivePlacementKey,
  type AdaptiveState,
} from "@/features/assessments/api/adaptivePlacementApi";

type Answers = Record<number, string[]>;
type Intent = "save" | "next" | "finish" | "leave";
const selected = (state: AdaptiveState): Answers =>
  Object.fromEntries(
    state.block!.questions.map((q) => [q.itemId, q.selectedKeys]),
  );
const fingerprint = (value: Answers) =>
  JSON.stringify(
    Object.entries(value).sort(([a], [b]) => Number(a) - Number(b)),
  );

export default function AdaptivePlacementPage() {
  const { attemptId } = useParams();
  const id = Number(attemptId);
  const cache = useQueryClient();
  const { t } = useTranslation();
  const state = useQuery({
    queryKey: adaptivePlacementKey(id),
    enabled: Number.isSafeInteger(id) && id > 0,
    retry: 1,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const fresh = await adaptivePlacementApi.state(id);
      const previous = cache.getQueryData<AdaptiveState>(
        adaptivePlacementKey(id),
      );
      return previous && previous.revision > fresh.revision ? previous : fresh;
    },
  });
  const result = useQuery({
    queryKey: ["adaptive-placement", "result", id],
    queryFn: () => adaptivePlacementApi.result(id),
    // A cancelled test has no result to fetch.
    enabled:
      !!state.data &&
      state.data.status !== "Running" &&
      state.data.status !== "Cancelled",
    retry: 1,
  });
  // Whether, and when, a new test can be started: shown under the result, where a student asks that question.
  const availability = useQuery({
    queryKey: ["adaptive-placement", "availability"],
    queryFn: adaptivePlacementApi.availability,
    enabled: !!state.data && state.data.status !== "Running",
    staleTime: 30000,
  });
  // The test and its result share this route, so the page keeps the scroll position of the last question.
  // Start the result at the top.
  const finished = !!state.data && state.data.status !== "Running";
  useEffect(() => {
    if (finished) window.scrollTo({ top: 0 });
  }, [finished]);
  const back = (
    <Link
      to="/student/learning"
      className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 hover:text-sky-800 hover:underline"
    >
      <ArrowLeft size={16} />
      {t("assessments:adaptive.backToHub")}
    </Link>
  );
  if (!Number.isSafeInteger(id) || id <= 0)
    return (
      <div className="p-6">
        {back}
        <p role="alert" className="mt-4">
          {t("assessments:adaptive.errors.DEFAULT")}
        </p>
      </div>
    );
  if (!state.data)
    return (
      <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
        {back}
        {state.isError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4"
          >
            <p>
              {t(adaptiveErrorKey(state.error), {
                defaultValue: t("assessments:adaptive.errors.DEFAULT"),
              })}
            </p>
            <Button variant="outline" onClick={() => void state.refetch()}>
              {t("assessments:adaptive.retry")}
            </Button>
          </div>
        ) : (
          <p role="status">{t("assessments:adaptive.loading")}</p>
        )}
      </div>
    );
  if (state.data.status === "Running" && state.data.block)
    return (
      <RunningPlacement
        key={`${state.data.block.id}-${state.data.block.questions.map((q) => q.itemId).join("-")}`}
        state={state.data}
      />
    );
  if (state.data.status === "Cancelled")
    return (
      <div
        className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6"
        data-adaptive-cancelled={id}
      >
        {back}
        <section
          role="status"
          className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"
        >
          <h1 className="text-xl font-bold text-slate-900">
            {t("assessments:adaptive.cancelledTitle")}
          </h1>
          <p className="text-sm leading-6 text-slate-600">
            {t("assessments:adaptive.cancelledBody")}
          </p>
        </section>
      </div>
    );
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {back}
        <Link
          to={placementRoutes.proficiency}
          data-view-proficiency
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 hover:text-sky-800 hover:underline"
        >
          <GraduationCap size={16} />
          {t("assessments:adaptive.viewProficiency")}
        </Link>
      </div>
      {result.data ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          <AdaptivePlacementResult result={result.data} />
          {availability.data && (
            <section
              aria-label={t("assessments:adaptive.retakeTest")}
              className="mt-6 max-w-md"
              data-adaptive-retake
            >
              <PlacementRetakePanel
                availability={availability.data}
                holding={availability.data.levelHolding ?? false}
              />
            </section>
          )}
          <PlacementResultDetails attemptId={id} />
        </div>
      ) : (
        <div
          role={result.isError ? "alert" : "status"}
          className="rounded-xl bg-white p-5"
        >
          <p>
            {result.isError
              ? t(adaptiveErrorKey(result.error), {
                  defaultValue: t("assessments:adaptive.errors.DEFAULT"),
                })
              : t("assessments:adaptive.loading")}
          </p>
          {result.isError && (
            <Button variant="outline" onClick={() => void result.refetch()}>
              {t("assessments:adaptive.retry")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function RunningPlacement({ state }: { state: AdaptiveState }) {
  const { t } = useTranslation();
  const cache = useQueryClient();
  const navigate = useNavigate();
  const block = state.block!;
  const [answers, setAnswers] = useState<Answers>(() => selected(state));
  const answersRef = useRef(answers);
  const [saved, setSaved] = useState(() => fingerprint(answers));
  const dirty = fingerprint(answers) !== saved;
  const [confirm, setConfirm] = useState(false);
  const [quitOpen, setQuitOpen] = useState(false);
  const [autoFailed, setAutoFailed] = useState(false);
  const [clock] = useState(() => ({
    local: Date.now(),
    server: Date.parse(state.serverTime),
  }));
  const [now, setNow] = useState(() => Date.now());
  const remaining = Math.max(
    0,
    Date.parse(state.expiresAt) - (clock.server + now - clock.local),
  );
  const seconds = Math.ceil(remaining / 1000);
  const timer = `${Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const expiredOnce = useRef(false);
  const mutation = useMutation({
    scope: { id: `adaptive-placement-${state.attemptId}` },
    retry: 0,
    mutationFn: async (intent: Intent) => {
      const current = cache.getQueryData<AdaptiveState>(
        adaptivePlacementKey(state.attemptId),
      );
      if (!current?.block || current.block.id !== block.id)
        throw new Error("The current group changed.");
      const captured = Object.fromEntries(
        Object.entries(answersRef.current).map(([key, value]) => [
          key,
          [...value],
        ]),
      ) as Answers;
      const payload = Object.entries(captured).map(([key, value]) => ({
        itemId: Number(key),
        optionKeys: value,
      }));
      const next =
        intent === "next"
          ? await adaptivePlacementApi.next(
              state.attemptId,
              block.id,
              current.revision,
              payload,
            )
          : intent === "finish"
            ? await adaptivePlacementApi.finish(
                state.attemptId,
                current.revision,
                block.id,
                payload,
              )
            : await adaptivePlacementApi.save(
                state.attemptId,
                block.id,
                current.revision,
                payload,
              );
      return { next, saved: fingerprint(captured), intent };
    },
    onSuccess: ({ next, saved, intent }) => {
      cache.setQueryData<AdaptiveState>(
        adaptivePlacementKey(state.attemptId),
        (old) => (old && old.revision > next.revision ? old : next),
      );
      setSaved(saved);
      setAutoFailed(false);
      if (next.status !== "Running") {
        void cache.invalidateQueries({
          queryKey: ["adaptive-placement", "availability"],
        });
        void cache.invalidateQueries({ queryKey: ["placement-history"] });
      }
      if (intent === "leave") {
        if (blocker.state === "blocked") blocker.proceed();
        else navigate("/student/learning");
      }
    },
    onError: () => {
      if (expiredOnce.current) setAutoFailed(true);
    },
  });
  // Quitting ends the test with no result. The page then shows the cancelled state itself (the state the server reports
  // replaces this one), so there is no navigation to guard against.
  const quit = useMutation({
    retry: 0,
    mutationFn: () => adaptivePlacementApi.cancel(state.attemptId),
    onSuccess: (next) => {
      cache.setQueryData<AdaptiveState>(
        adaptivePlacementKey(state.attemptId),
        next,
      );
      setQuitOpen(false);
      void cache.invalidateQueries({
        queryKey: ["adaptive-placement", "availability"],
      });
      void cache.invalidateQueries({ queryKey: ["placement-history"] });
    },
  });
  const blocker = useBlocker(dirty || mutation.isPending);
  const { mutate, isPending } = mutation;
  // A result is only saved once the minimum number of questions is answered, so ending early is not offered before that.
  const canFinish = state.submittedItems >= state.policy.minimumItems;
  const changingGroup = isPending && mutation.variables !== "save";
  // Submitting the last allowed question ends the test, so there is no "next question" to choose.
  const isLastQuestion =
    state.perItem && state.submittedItems + 1 >= state.policy.maximumItems;
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!dirty && !isPending) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, isPending]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    // Per-item delivery (v2) grades and persists the answer the moment it's submitted via
    // "next"/"finish", so this debounce would only add a redundant ~3s save round-trip between
    // picking an option and being able to continue. Only legacy (v1) block-based attempts,
    // where submission happens once per block instead of per item, still need the autosave.
    if (state.perItem) return;
    if (!dirty || isPending || mutation.isError || remaining <= 0) return;
    saveTimer.current = setTimeout(() => mutate("save"), 700);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [
    dirty,
    isPending,
    mutation.isError,
    remaining,
    answers,
    mutate,
    state.perItem,
  ]);
  useEffect(() => {
    if (remaining > 0 || isPending || expiredOnce.current) return;
    expiredOnce.current = true;
    mutate("finish");
  }, [remaining, isPending, mutate]);
  function run(intent: Intent) {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    mutation.mutate(intent);
  }
  function choose(item: number, key: string, multiple: boolean) {
    if (mutation.isError) mutation.reset();
    const existing = answersRef.current[item] ?? [];
    const keys = multiple
      ? existing.includes(key)
        ? existing.filter((k) => k !== key)
        : [...existing, key]
      : [key];
    const next = { ...answersRef.current, [item]: keys };
    answersRef.current = next;
    setAnswers(next);
  }
  const allAnswered = block.questions.every(
    (q) => (answers[q.itemId] ?? []).length > 0,
  );
  // Choosing the next question is the slow step (several seconds on a remote database), so say what is happening instead
  // of only greying the page out. Per-item attempts no longer autosave, so "unsaved"/"saved" would be misleading there:
  // the answer is submitted by "Next question", which is what the status points the student to.
  const statusText = changingGroup
    ? isLastQuestion
      ? t("assessments:adaptive.finishing")
      : t("assessments:adaptive.choosingNext")
    : isPending
      ? t("assessments:adaptive.saving")
      : state.perItem
        ? !allAnswered
          ? t("assessments:adaptive.pickAnswer")
          : dirty
            ? t("assessments:adaptive.readyToSubmit")
            : t("assessments:adaptive.saved")
        : dirty
          ? t("assessments:adaptive.unsaved")
          : t("assessments:adaptive.saved");
  return (
    <main
      className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6"
      data-adaptive-block={block.id}
    >
      <header className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              {t("assessments:adaptive.title")}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {t(`assessments:adaptive.skills.${block.skillCode}`)} ·{" "}
              {state.perItem
                ? t("assessments:adaptive.currentQuestion", {
                    number: state.submittedItems + 1,
                  })
                : t("assessments:adaptive.group", { number: block.sequenceNo })}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-500">
              {t("assessments:adaptive.timeLeft")}
            </p>
            <strong
              className={`text-2xl tabular-nums ${seconds < 60 ? "text-red-700" : "text-slate-900"}`}
            >
              {timer}
            </strong>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap justify-between gap-2 text-sm text-slate-600">
          <span>
            {t("assessments:adaptive.progress", {
              done: formatNumber(state.submittedItems),
              max: formatNumber(state.policy.maximumItems),
            })}
          </span>
          <span
            role="status"
            className={changingGroup ? "font-semibold text-sky-800" : undefined}
          >
            {statusText}
          </span>
        </div>
      </header>
      <p className="px-1 text-sm leading-6 text-slate-600">
        {t("assessments:adaptive.duringTest")}
      </p>
      {mutation.isError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <p>
            {t(adaptiveErrorKey(mutation.error), {
              defaultValue: t("assessments:adaptive.errors.DEFAULT"),
            })}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={isPending}
              onClick={() =>
                run(autoFailed ? "finish" : (mutation.variables ?? "save"))
              }
            >
              {t("assessments:adaptive.retry")}
            </Button>
            <Button
              variant="outline"
              disabled={isPending}
              onClick={() =>
                void cache.invalidateQueries({
                  queryKey: adaptivePlacementKey(state.attemptId),
                })
              }
            >
              {t("assessments:adaptive.refresh")}
            </Button>
          </div>
        </div>
      )}
      {block.passage && (
        <section className="rounded-2xl border border-sky-100 bg-sky-50 p-5">
          <h2 className="font-semibold text-slate-900">
            {t("assessments:adaptive.passage")}
          </h2>
          <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7 text-slate-800">
            {block.passage}
          </p>
        </section>
      )}
      {block.hasAudio && (
        <GroupAudio state={state} disabled={remaining <= 0 || changingGroup} />
      )}
      <fieldset
        disabled={remaining <= 0 || changingGroup}
        aria-busy={changingGroup}
        className={`space-y-4 transition-opacity ${changingGroup ? "opacity-60" : ""}`}
      >
        <legend className="sr-only">
          {t("assessments:adaptive.questions")}
        </legend>
        {block.questions.map((question, index) => (
          <section
            key={question.itemId}
            className="rounded-2xl border border-slate-200 bg-white p-5"
          >
            <h2 className="break-words font-semibold leading-7 text-slate-900">
              {state.submittedItems + index + 1}.{" "}
              {stripLeadingQuestionNumber(question.prompt)}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {t(
                question.type === "MultipleChoice"
                  ? "assessments:adaptive.multipleChoice"
                  : "assessments:adaptive.singleChoice",
              )}
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {question.options.map((option) => (
                <label
                  key={option.optionKey}
                  className={`flex min-w-0 cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm leading-6 ${answers[question.itemId]?.includes(option.optionKey) ? "border-sky-400 bg-sky-50" : "border-slate-200 bg-white"}`}
                >
                  <input
                    type={
                      question.type === "MultipleChoice" ? "checkbox" : "radio"
                    }
                    name={`answer-${question.itemId}`}
                    checked={
                      answers[question.itemId]?.includes(option.optionKey) ??
                      false
                    }
                    onChange={() =>
                      choose(
                        question.itemId,
                        option.optionKey,
                        question.type === "MultipleChoice",
                      )
                    }
                    className="mt-1 shrink-0 accent-sky-600"
                  />
                  <span className="min-w-0 break-words">{option.content}</span>
                </label>
              ))}
            </div>
          </section>
        ))}
      </fieldset>
      <footer className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <Button
          variant="outline"
          disabled={isPending || quit.isPending}
          onClick={() => setQuitOpen(true)}
        >
          {t("assessments:adaptive.quit")}
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={isPending || remaining <= 0 || !canFinish}
            aria-describedby={canFinish ? undefined : "finish-locked"}
            onClick={() => setConfirm(true)}
          >
            {t("assessments:adaptive.finish")}
          </Button>
          <Button
            disabled={!allAnswered || isPending || remaining <= 0}
            isLoading={isPending}
            onClick={() => run("next")}
          >
            {changingGroup
              ? isLastQuestion
                ? t("assessments:adaptive.finishing")
                : t("assessments:adaptive.choosingNext")
              : isLastQuestion
                ? t("assessments:adaptive.submitLast")
                : t("assessments:adaptive.next")}
          </Button>
        </div>
        {!canFinish && (
          <p
            id="finish-locked"
            className="basis-full text-right text-xs text-slate-500"
          >
            {t("assessments:adaptive.finishLocked", {
              min: state.policy.minimumItems,
              done: state.submittedItems,
            })}
          </p>
        )}
      </footer>
      <Modal
        open={quitOpen}
        title={t("assessments:adaptive.quitTitle")}
        onClose={() => !quit.isPending && setQuitOpen(false)}
        size="sm"
        footer={
          <>
            <Button
              variant="outline"
              disabled={quit.isPending}
              onClick={() => setQuitOpen(false)}
            >
              {t("assessments:adaptive.keepWorking")}
            </Button>
            <Button isLoading={quit.isPending} onClick={() => quit.mutate()}>
              {t("assessments:adaptive.quitConfirm")}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-6 text-slate-600">
          {t("assessments:adaptive.quitHelp")}
        </p>
        {quit.isError && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {t(adaptiveErrorKey(quit.error), {
              defaultValue: t("assessments:adaptive.errors.DEFAULT"),
            })}
          </p>
        )}
      </Modal>
      <Modal
        open={confirm}
        title={t("assessments:adaptive.finishTitle")}
        onClose={() => !isPending && setConfirm(false)}
        size="sm"
        footer={
          <>
            <Button
              variant="outline"
              disabled={isPending}
              onClick={() => setConfirm(false)}
            >
              {t("assessments:adaptive.keepWorking")}
            </Button>
            <Button isLoading={isPending} onClick={() => run("finish")}>
              {t("assessments:adaptive.finish")}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-6 text-slate-600">
          {t("assessments:adaptive.finishHelp")}
        </p>
      </Modal>
      <Modal
        open={blocker.state === "blocked"}
        title={t("assessments:adaptive.leaveTitle")}
        onClose={() => blocker.state === "blocked" && blocker.reset()}
        size="sm"
        footer={
          <>
            <Button
              variant="outline"
              disabled={isPending}
              onClick={() => blocker.state === "blocked" && blocker.reset()}
            >
              {t("assessments:adaptive.keepWorking")}
            </Button>
            <Button
              isLoading={isPending}
              disabled={remaining <= 0}
              onClick={() => run("leave")}
            >
              {t("assessments:adaptive.saveAndLeave")}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-6 text-slate-600">
          {t("assessments:adaptive.leaveHelp")}
        </p>
      </Modal>
    </main>
  );
}

function GroupAudio({
  state,
  disabled,
}: {
  state: AdaptiveState;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const cache = useQueryClient();
  const block = state.block!;
  const [url, setUrl] = useState<string | null>(null);
  const pendingKey = useRef<string | null>(null);
  const request = useMutation({
    retry: 0,
    mutationFn: () => {
      pendingKey.current ??=
        !url && block.lastAudioRequestKey
          ? block.lastAudioRequestKey
          : crypto.randomUUID();
      return adaptivePlacementApi.audio(
        state.attemptId,
        block.id,
        pendingKey.current,
      );
    },
    onSuccess: (data) => {
      setUrl(data.url);
      cache.setQueryData<AdaptiveState>(
        adaptivePlacementKey(state.attemptId),
        (old) =>
          old?.block?.id === block.id
            ? {
                ...old,
                block: {
                  ...old.block,
                  audioGrantsUsed: Math.max(
                    old.block.audioGrantsUsed,
                    data.grantNumber,
                  ),
                  lastAudioRequestKey: pendingKey.current,
                },
              }
            : old,
      );
      pendingKey.current = null;
    },
  });
  const canRestore = !url && !!block.lastAudioRequestKey;
  return (
    <section className="rounded-2xl border border-sky-200 bg-sky-50 p-5">
      <h2 className="font-semibold text-slate-900">
        {t("assessments:adaptive.audio")}
      </h2>
      <p className="mt-1 text-sm leading-6 text-slate-600">
        {t("assessments:adaptive.audioHelp")}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          isLoading={request.isPending}
          disabled={
            disabled ||
            (!canRestore && block.audioGrantsUsed >= block.audioGrantsAllowed)
          }
          onClick={() => request.mutate()}
        >
          {t(
            canRestore
              ? "assessments:adaptive.restoreAudio"
              : "assessments:adaptive.openAudio",
          )}
        </Button>
        <span className="text-xs text-slate-600">
          {t("assessments:adaptive.audioCount", {
            used: block.audioGrantsUsed,
            total: block.audioGrantsAllowed,
          })}
        </span>
      </div>
      {url && (
        <audio
          controls
          src={url}
          preload="none"
          className="mt-4 w-full"
          aria-label={t("assessments:adaptive.audio")}
        />
      )}
      {request.isError && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {t(adaptiveErrorKey(request.error), {
            defaultValue: t("assessments:adaptive.errors.DEFAULT"),
          })}
        </p>
      )}
    </section>
  );
}
