import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";
import { classAssistantApi } from "../api/classAssistantApi";
import { classAssistantKeys } from "../api/classAssistantKeys";
import { useClassAssistantState } from "../state/ClassAssistantStateProvider";
import type {
  AssistantConversationStatus,
  AssistantLanguage,
  AssistantProgress,
  CourseLevel,
  ClassAssistantConversation,
  ClassAssistantDraftEdit,
  ClassAssistantMessage,
  ClassAssistantPayload,
  DraftChoice,
  DraftTarget,
} from "../types";

/** A message the user just sent, shown until the server has answered. */
export interface PendingMessage {
  text: string;
}

/** One streamed tool/activity step reported by the backend NDJSON stream. */
export interface AssistantProgressEntry {
  id: string;
  step: AssistantProgress["step"];
  tool?: string;
  done: boolean;
}

/** Replace a message with the same id, or add it at the end. */
function mergeMessages(
  messages: ClassAssistantMessage[],
  incoming: ClassAssistantMessage[],
): ClassAssistantMessage[] {
  const next = [...messages];
  for (const message of incoming) {
    const index = next.findIndex((item) => item.id === message.id);
    if (index >= 0) next[index] = message;
    else next.push(message);
  }
  return next;
}

/** What each choice button asks the server to change. No model call is involved. */
export function editForChoice(choice: DraftChoice): ClassAssistantDraftEdit {
  switch (choice.field) {
    case "course":
      return { courseId: Number(choice.value) };
    case "mentor":
      return { mentorId: Number(choice.value) };
    case "mentorLater":
      return { mentorDeferred: true };
    case "slot":
      return { applySlot: choice.value };
    case "applyDates": {
      const [startDate, endDate] = choice.value.split("|");
      return { startDate, endDate };
    }
    case "program":
      return { programId: Number(choice.value) };
    case "newProgram":
      return { createProgram: choice.value };
    case "newCourse":
      return { createCourse: choice.value };
    case "level":
      return { courseLevel: choice.value as CourseLevel };
    case "useExisting":
      return { useExisting: choice.value };
    case "continue":
      return { continueNext: true };
    case "finish":
      return { finish: true };
    case "browsePrograms":
      return { browsePrograms: true };
    case "backToStep":
      return { backToStep: choice.value as "course" | "class" };
  }
}

/** What is being asked after the newest message that carries a payload or a created item, if anything. */
export function findAwaiting(
  messages: ClassAssistantMessage[],
  status: AssistantConversationStatus | null,
): {
  awaiting: DraftTarget | null;
  latestPayload: ClassAssistantPayload | null;
} {
  if (status === "Completed") return { awaiting: null, latestPayload: null };
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.kind === "ClassCreated")
      return { awaiting: null, latestPayload: null };
    if (message.createdItem)
      return {
        awaiting: message.createdItem.kind === "Program" ? "Course" : "Class",
        latestPayload: null,
      };
    if (message.payload) {
      const awaiting = message.payload.awaiting;
      // While a yes/no question is open there is no draft card.
      return { awaiting, latestPayload: awaiting ? null : message.payload };
    }
  }
  return { awaiting: null, latestPayload: null };
}

/**
 * The message to send again after a failure or an interruption: the last message the coordinator typed, when it has
 * no successful answer yet. Read from the messages themselves, so it works after the page was reloaded.
 */
export function findRetryTarget(
  messages: ClassAssistantMessage[],
  status: AssistantConversationStatus | null,
): { message: ClassAssistantMessage; interrupted: boolean } | null {
  if (status !== "Drafting") return null;
  let typedIndex = -1;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role === "User" && message.kind === "Text") {
      typedIndex = index;
      break;
    }
  }
  if (typedIndex < 0) return null;
  const typed = messages[typedIndex];
  if (!typed.clientMessageId) return null;
  const replies = messages.slice(typedIndex + 1);
  // Anything after the typed message other than an answer or an error (a draft edit, say) makes a resend unsafe.
  if (
    replies.some(
      (reply) => reply.role !== "Assistant" || reply.kind !== "Error",
    )
  )
    return null;
  return { message: typed, interrupted: replies.length === 0 };
}

export function useClassAssistant(language: AssistantLanguage) {
  const queryClient = useQueryClient();
  const {
    conversationId,
    setConversationId,
    setView,
    open: dockOpen,
  } = useClassAssistantState();
  const [pending, setPending] = useState<PendingMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [liveSteps, setLiveSteps] = useState<AssistantProgressEntry[]>([]);
  const [stepsByMessageId, setStepsByMessageId] = useState<
    Record<number, AssistantProgressEntry[]>
  >({});
  // The means to cancel the running chat turn. Draft edits and confirms cannot be cancelled.
  const [stoppable, setStoppable] = useState(false);
  const abortController = useRef<AbortController | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [ratingIds, setRatingIds] = useState<number[]>([]);
  const pendingRatings = useRef(new Set<number>());
  const ratingSet = useMemo(() => new Set(ratingIds), [ratingIds]);
  const rating = ratingIds.length > 0;
  const [error, setError] = useState<ApiError | null>(null);
  const unsent = useRef<{
    target: number | null;
    text: string;
    id: string;
  } | null>(null);
  const navigation = useRef(0);
  const cancelOpen = useCallback(() => {
    navigation.current++;
  }, []);
  useEffect(() => cancelOpen, [cancelOpen]);
  const activeId = useRef<number | null>(conversationId);
  useEffect(() => {
    activeId.current = conversationId;
  }, [conversationId]);

  const startNew = useCallback(() => {
    cancelOpen();
    activeId.current = null;
    unsent.current = null;
    setConversationId(null);
    setPending(null);
    setLiveSteps([]);
    setError(null);
  }, [cancelOpen, setConversationId]);

  /**
   * A 404 on the open conversation means it was deleted elsewhere or expired: drop its cache and start a new one,
   * and only then show the error so the message is not cleared with the old conversation.
   */
  const fail = useCallback(
    (raw: unknown, targetId: number | null) => {
      const failure = normalizeApiError(raw);
      if (
        failure.status === 409 &&
        (failure.code === "ASSISTANT_CONVERSATION_CHANGED" ||
          failure.code === "ASSISTANT_CONVERSATION_COMPLETED" ||
          failure.code === "ASSISTANT_DUPLICATE_MESSAGE" ||
          failure.code === "ASSISTANT_DRAFT_INVALID" ||
          failure.code === "SESSION_SCHEDULE_OVERLAP") &&
        targetId !== null
      ) {
        if (
          failure.code === "ASSISTANT_DRAFT_INVALID" ||
          failure.code === "SESSION_SCHEDULE_OVERLAP"
        ) {
          queryClient.setQueryData<ClassAssistantConversation>(
            classAssistantKeys.conversation(targetId),
            (previous) => {
              if (!previous) return previous;
              const payload =
                previous.currentPayload ??
                findAwaiting(previous.messages, previous.status).latestPayload;
              return payload
                ? {
                    ...previous,
                    currentPayload: { ...payload, canConfirm: false },
                  }
                : previous;
            },
          );
        }
        // The open conversation moved on elsewhere: reload it so the next edit uses the new version.
        void queryClient.invalidateQueries({
          queryKey: classAssistantKeys.conversation(targetId),
        });
      }
      if (failure.status === 404 && targetId !== null) {
        queryClient.removeQueries({
          queryKey: classAssistantKeys.conversation(targetId),
        });
        void queryClient.invalidateQueries({
          queryKey: ["class-assistant", "conversations"],
        });
        if (activeId.current === targetId) startNew();
      }
      setError(failure);
    },
    [queryClient, startNew],
  );

  const conversationQuery = useQuery({
    queryKey: classAssistantKeys.conversation(conversationId ?? 0),
    queryFn: async ({ signal }) => {
      try {
        return await classAssistantApi.getConversation(
          conversationId as number,
          { signal, params: { language } },
        );
      } catch (raw) {
        // A 404 here means the conversation was deleted elsewhere or expired.
        fail(raw, conversationId);
        throw raw;
      }
    },
    retry: false,
    // The cache is the source of truth while the dock is in use: it is written after every turn, edit and vote.
    // Nothing is requested while the dock is closed.
    enabled: conversationId !== null && dockOpen,
    staleTime: Infinity,
  });
  const conversation =
    conversationId !== null ? conversationQuery.data : undefined;
  const messages = conversation?.messages ?? [];
  const status = conversation?.status ?? null;
  // The draft card is only open while the conversation is drafting and no yes/no question is waiting.
  const { awaiting, latestPayload: historicalPayload } = findAwaiting(
    messages,
    status,
  );
  const latestPayload = historicalPayload
    ? (conversation?.currentPayload ?? historicalPayload)
    : null;
  const confirmTarget: DraftTarget = latestPayload?.target ?? "Class";

  const writeConversation = useCallback(
    (
      id: number,
      patch: (
        previous: ClassAssistantConversation | undefined,
      ) => ClassAssistantConversation | undefined,
    ) =>
      queryClient.setQueryData<ClassAssistantConversation>(
        classAssistantKeys.conversation(id),
        patch,
      ),
    [queryClient],
  );

  /**
   * After a stop: reads the conversation again and tells whether the server kept the message. A conversation that had
   * no id yet cannot be read; sending the same text again reuses the same message id, so the server never doubles it.
   * The history list is refreshed in every case, so a conversation the server just created appears in it.
   */
  const keptAfterStop = useCallback(
    async (
      targetId: number | null,
      clientMessageId: string,
    ): Promise<boolean> => {
      if (targetId === null) {
        void queryClient.invalidateQueries({
          queryKey: ["class-assistant", "conversations"],
        });
        return false;
      }
      try {
        const fresh = await queryClient.fetchQuery({
          queryKey: classAssistantKeys.conversation(targetId),
          queryFn: ({ signal }) =>
            classAssistantApi.getConversation(targetId, {
              signal,
              params: { language },
            }),
          staleTime: 0,
        });
        void queryClient.invalidateQueries({
          queryKey: ["class-assistant", "conversations"],
        });
        return fresh.messages.some(
          (message) => message.clientMessageId === clientMessageId,
        );
      } catch {
        void queryClient.invalidateQueries({
          queryKey: ["class-assistant", "conversations"],
        });
        return false;
      }
    },
    [language, queryClient],
  );

  const transmit = useCallback(
    async (
      text: string,
      clientMessageId: string,
      showPending = true,
      replay = false,
    ): Promise<boolean> => {
      const targetId = activeId.current;
      const controller = new AbortController();
      abortController.current = controller;
      setError(null);
      setSending(true);
      setStoppable(true);
      setLiveSteps([]);
      const collectedSteps: AssistantProgressEntry[] = [];
      // A retried message is already in the list, so it is not drawn a second time.
      setPending(showPending ? { text } : null);
      try {
        const turn = await classAssistantApi.sendMessageStream(
          {
            conversationId: targetId,
            clientMessageId,
            text,
            language,
          },
          {
            signal: controller.signal,
            onProgress: (progress) => {
              // Mark previous active step completed when the next step arrives.
              for (const entry of collectedSteps) entry.done = true;
              const entry: AssistantProgressEntry = {
                id: `${collectedSteps.length}-${progress.step}-${progress.tool ?? ""}`,
                step: progress.step,
                tool: progress.tool,
                done: false,
              };
              // Avoid duplicate consecutive identical step labels (e.g. Thinking -> Thinking).
              const prev = collectedSteps[collectedSteps.length - 1];
              if (
                prev &&
                prev.step === entry.step &&
                prev.tool === entry.tool
              ) {
                prev.done = false;
              } else {
                collectedSteps.push(entry);
              }
              setLiveSteps(collectedSteps.map((item) => ({ ...item })));
            },
          },
        );
        const toolSteps = collectedSteps
          .filter((item) => item.step === "ToolStarted")
          .map((item) => ({ ...item, done: true }));
        if (toolSteps.length > 0 && turn.assistantMessage?.id) {
          setStepsByMessageId((prev) => ({
            ...prev,
            [turn.assistantMessage.id]: toolSteps,
          }));
        }
        writeConversation(turn.conversationId, (previous) => ({
          id: turn.conversationId,
          title: previous?.title ?? null,
          status: turn.status,
          currentPayload:
            previous?.status === "Completed"
              ? (turn.assistantMessage.payload ?? null)
              : (turn.assistantMessage.payload ?? previous?.currentPayload),
          createdClassId: previous?.createdClassId ?? null,
          createdClassRemoved: previous?.createdClassRemoved ?? false,
          createdProgramId: previous?.createdProgramId ?? null,
          createdCourseId: previous?.createdCourseId ?? null,
          createdProgramRemoved: previous?.createdProgramRemoved ?? false,
          createdCourseRemoved: previous?.createdCourseRemoved ?? false,
          messages: mergeMessages(previous?.messages ?? [], [
            turn.userMessage,
            turn.assistantMessage,
          ]),
          version: turn.version,
        }));
        if (toolSteps.some((step) => step.tool === "update_existing_record")) {
          void queryClient.invalidateQueries({ queryKey: ["classes"] });
          void queryClient.invalidateQueries({ queryKey: ["courses"] });
          void queryClient.invalidateQueries({ queryKey: ["programs"] });
          void queryClient.invalidateQueries({ queryKey: ["sessions"] });
        }
        if (targetId === null && activeId.current === null)
          setConversationId(turn.conversationId);
        void queryClient.invalidateQueries({
          queryKey: ["class-assistant", "stats"],
        });
        if (replay) {
          await queryClient.invalidateQueries({
            queryKey: classAssistantKeys.conversation(turn.conversationId),
            refetchType: "all",
          });
        }
        void queryClient.invalidateQueries({
          queryKey: ["class-assistant", "conversations"],
        });
        return true;
      } catch (raw) {
        // Stopped by the user: no error. If the server saved the message before the stop, it is in the list and the
        // "interrupted" bubble offers to send it again; if not, the composer gets the text back (false).
        if (controller.signal.aborted)
          return await keptAfterStop(targetId, clientMessageId);
        fail(raw, targetId);
        return false;
      } finally {
        if (abortController.current === controller)
          abortController.current = null;
        setStoppable(false);
        setPending(null);
        setLiveSteps([]);
        setSending(false);
      }
    },
    [
      fail,
      keptAfterStop,
      language,
      queryClient,
      setConversationId,
      writeConversation,
    ],
  );

  /** Cancels the running chat turn. Closing the dock does not call this. */
  const stop = useCallback(() => abortController.current?.abort(), []);

  const send = useCallback(
    // The id is made here, in the handler: crypto must not be touched while rendering.
    async (input: string) => {
      const text = input.trim();
      const target = activeId.current;
      const previous = unsent.current;
      const attempt =
        previous && previous.target === target && previous.text === text
          ? previous
          : { target, text, id: crypto.randomUUID() };
      unsent.current = attempt;
      const sent = await transmit(text, attempt.id, true, attempt === previous);
      if (sent && unsent.current === attempt) unsent.current = null;
      return sent;
    },
    [transmit],
  );

  const retry = useCallback(
    (message: ClassAssistantMessage) =>
      message.clientMessageId
        ? transmit(message.content, message.clientMessageId, false, true)
        : Promise.resolve(false),
    [transmit],
  );

  const editDraft = useCallback(
    async (edit: ClassAssistantDraftEdit): Promise<boolean> => {
      const targetId = activeId.current;
      const version =
        targetId !== null
          ? queryClient.getQueryData<ClassAssistantConversation>(
              classAssistantKeys.conversation(targetId),
            )?.version
          : undefined;
      if (targetId === null || !version) return false;
      setError(null);
      setSending(true);
      try {
        const updated = await classAssistantApi.updateDraft(targetId, {
          expectedVersion: version,
          language,
          edit,
        });
        writeConversation(targetId, (previous) =>
          previous
            ? {
                ...previous,
                version: updated.version,
                currentPayload: updated.editMessage
                  ? null
                  : previous.currentPayload,
                // "No" to the yes/no question ends the conversation.
                status: edit.finish ? "Completed" : previous.status,
                messages: mergeMessages(
                  previous.messages,
                  [updated.editMessage, updated.assistantMessage].filter(
                    (item): item is ClassAssistantMessage => item !== null,
                  ),
                ),
              }
            : undefined,
        );
        return true;
      } catch (raw) {
        fail(raw, targetId);
        return false;
      } finally {
        setSending(false);
      }
    },
    [fail, language, queryClient, writeConversation],
  );

  const applyChoice = useCallback(
    (choice: DraftChoice) => editDraft(editForChoice(choice)),
    [editDraft],
  );

  /** Creates what the open draft card describes (a program, a course or a class) and tells what was created. */
  const confirmDraft = useCallback(async (): Promise<{
    kind: DraftTarget;
    id: number;
  } | null> => {
    const targetId = activeId.current;
    const version =
      targetId !== null
        ? queryClient.getQueryData<ClassAssistantConversation>(
            classAssistantKeys.conversation(targetId),
          )?.version
        : undefined;
    if (targetId === null || !version) return null;
    setError(null);
    setConfirming(true);
    try {
      const input = { expectedVersion: version, language };
      let created: { kind: DraftTarget; id: number };
      if (confirmTarget === "Class") {
        const result = await classAssistantApi.confirmDraft(targetId, input);
        writeConversation(targetId, (previous) =>
          previous
            ? {
                ...previous,
                status: "Completed",
                title: result.className,
                currentPayload: null,
                createdClassId: result.classId,
                createdClassRemoved: false,
                createdProgramId:
                  result.createdProgramId ?? previous.createdProgramId,
                createdCourseId:
                  result.createdCourseId ?? previous.createdCourseId,
                createdProgramRemoved: result.createdProgramId
                  ? false
                  : previous.createdProgramRemoved,
                createdCourseRemoved: result.createdCourseId
                  ? false
                  : previous.createdCourseRemoved,
                version: result.version,
                messages: mergeMessages(previous.messages, [
                  result.systemMessage,
                ]),
              }
            : undefined,
        );
        created = { kind: "Class", id: result.classId };
      } else {
        const result =
          confirmTarget === "Program"
            ? await classAssistantApi.confirmProgram(targetId, input)
            : await classAssistantApi.confirmCourse(targetId, input);
        // The conversation goes on: it now waits for yes or no to the next step.
        writeConversation(targetId, (previous) =>
          previous
            ? {
                ...previous,
                title: result.name,
                currentPayload: null,
                version: result.version,
                createdProgramId:
                  confirmTarget === "Program"
                    ? result.createdId
                    : previous.createdProgramId,
                createdCourseId:
                  confirmTarget === "Course"
                    ? result.createdId
                    : previous.createdCourseId,
                messages: mergeMessages(previous.messages, [
                  result.systemMessage,
                ]),
              }
            : undefined,
        );
        created = { kind: confirmTarget, id: result.createdId };
      }
      void queryClient.invalidateQueries({
        queryKey: ["class-assistant", "conversations"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["class-assistant", "stats"],
      });
      void queryClient.invalidateQueries({ queryKey: ["classes"] });
      void queryClient.invalidateQueries({ queryKey: ["courses"] });
      void queryClient.invalidateQueries({ queryKey: ["programs"] });
      void queryClient.invalidateQueries({ queryKey: ["sessions"] });
      return created;
    } catch (raw) {
      fail(raw, targetId);
      return null;
    } finally {
      setConfirming(false);
    }
  }, [confirmTarget, fail, language, queryClient, writeConversation]);

  /** Vote on an answer; pressing the same button again clears the vote. */
  const rate = useCallback(
    async (
      message: ClassAssistantMessage,
      ratingValue: 1 | -1,
    ): Promise<boolean> => {
      const targetId = activeId.current;
      if (targetId === null || pendingRatings.current.has(message.id))
        return false;
      const previousFeedback = message.feedback;
      const nextRating: 1 | -1 | null =
        previousFeedback === ratingValue ? null : ratingValue;

      pendingRatings.current.add(message.id);
      setRatingIds((current) =>
        current.includes(message.id) ? current : [...current, message.id],
      );
      setError(null);

      // Optimistic update: the pill flips right away without locking the rest of the dock.
      writeConversation(targetId, (previous) =>
        previous
          ? {
              ...previous,
              messages: previous.messages.map((item) =>
                item.id === message.id
                  ? { ...item, feedback: nextRating }
                  : item,
              ),
            }
          : undefined,
      );

      try {
        const result = await classAssistantApi.setFeedback(
          message.id,
          nextRating,
        );
        void queryClient.invalidateQueries({
          queryKey: ["class-assistant", "stats"],
        });
        // A vote does not change the conversation version, so only the voted message is merged: the draft and the
        // version already in the cache stay valid and nothing is refetched.
        writeConversation(targetId, (previous) =>
          previous
            ? {
                ...previous,
                messages: mergeMessages(previous.messages, [result.message]),
              }
            : undefined,
        );
        return true;
      } catch (raw) {
        writeConversation(targetId, (previous) =>
          previous
            ? {
                ...previous,
                messages: previous.messages.map((item) =>
                  item.id === message.id
                    ? { ...item, feedback: previousFeedback }
                    : item,
                ),
              }
            : undefined,
        );
        fail(raw, targetId);
        return false;
      } finally {
        pendingRatings.current.delete(message.id);
        setRatingIds((current) =>
          current.filter((item) => item !== message.id),
        );
      }
    },
    [fail, queryClient, writeConversation],
  );

  const open = useCallback(
    async (id: number): Promise<boolean> => {
      const request = ++navigation.current;
      setError(null);
      try {
        // Always read the server's copy when a conversation is opened from the history.
        await queryClient.fetchQuery({
          queryKey: classAssistantKeys.conversation(id),
          queryFn: ({ signal }) =>
            classAssistantApi.getConversation(id, {
              signal,
              params: { language },
            }),
          staleTime: 0,
        });
        if (request !== navigation.current) return false;
        activeId.current = id;
        setPending(null);
        setConversationId(id);
        setView("chat");
        return true;
      } catch (raw) {
        if (request !== navigation.current) return false;
        fail(raw, null);
        queryClient.removeQueries({
          queryKey: classAssistantKeys.conversation(id),
        });
        void queryClient.invalidateQueries({
          queryKey: ["class-assistant", "conversations"],
        });
        return false;
      }
    },
    [fail, language, queryClient, setConversationId, setView],
  );

  return {
    conversationId,
    version: conversation?.version ?? null,
    status,
    createdClassId: conversation?.createdClassId ?? null,
    createdProgramId: conversation?.createdProgramId ?? null,
    createdCourseId: conversation?.createdCourseId ?? null,
    createdClassRemoved: conversation?.createdClassRemoved ?? false,
    createdProgramRemoved: conversation?.createdProgramRemoved ?? false,
    createdCourseRemoved: conversation?.createdCourseRemoved ?? false,
    messages,
    latestPayload,
    awaiting,
    pending,
    liveSteps,
    stepsByMessageId,
    stoppable,
    loading: conversationId !== null && dockOpen && conversationQuery.isPending,
    sending,
    confirming,
    rating,
    ratingIds: ratingSet,
    error,
    clearError: () => setError(null),
    retryTarget: findRetryTarget(messages, status),
    send,
    stop,
    retry,
    applyChoice,
    editDraft,
    confirmDraft,
    rate,
    startNew,
    cancelOpen,
    open,
  };
}
