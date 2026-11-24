import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  type QueryClient,
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { normalizeApiError } from "@/shared/api/apiError";
import { pondApi } from "./pondApi";
import { applyIntents, type PondIntent } from "./pondOptimistic";
import { VOCAB_KEY } from "../vocab/vocabApi";
import type { VocabOverview } from "../vocab/vocabTypes";
import type {
  PondLeaderboard,
  PondState,
  PondUpgradeOutcome,
  WearSlot,
} from "./pondTypes";

export type PondMode = "loading" | "live" | "error";

/** Error codes the page explains in its own words. */
export type PondErrorCode =
  | "notEnoughCoins"
  | "owned"
  | "notOwned"
  | "alreadyAdopted"
  | "locked"
  | "changed"
  | "upgradeRequired"
  | "upgradeWeight"
  | "upgradeMaterials"
  | "materialFull"
  | "foodFull"
  | "digestUnavailable"
  | "invalidQuantity"
  | "sameSpecies"
  | "generic";

export class PondActionError extends Error {
  constructor(readonly reason: PondErrorCode) {
    super(reason);
  }
}

const CODE_MAP: Record<string, PondErrorCode> = {
  POND_NOT_ENOUGH_COINS: "notEnoughCoins",
  POND_ITEM_OWNED: "owned",
  POND_ITEM_NOT_OWNED: "notOwned",
  POND_ITEM_LOCKED: "locked",
  DOLPHIN_ALREADY_ADOPTED: "alreadyAdopted",
  DOLPHIN_POND_CHANGED: "changed",
  POND_UPGRADE_REQUIRED: "upgradeRequired",
  POND_DIGEST_UNAVAILABLE: "digestUnavailable",
  POND_UPGRADE_WEIGHT: "upgradeWeight",
  POND_UPGRADE_MATERIALS: "upgradeMaterials",
  POND_MATERIAL_FULL: "materialFull",
  POND_FOOD_FULL: "foodFull",
  POND_SAME_SPECIES: "sameSpecies",
};

function toActionError(error: unknown): PondActionError {
  if (error instanceof PondActionError) return error;
  const apiError = normalizeApiError(error);
  return new PondActionError(CODE_MAP[apiError.code] ?? "generic");
}

export interface PondController {
  mode: PondMode;
  retry: () => void;
  state: PondState | null;
  leaderboard: PondLeaderboard | null;
  leaderboardLoading: boolean;
  leaderboardError: boolean;
  retryLeaderboard: () => void;
  adopt: (species: string, name: string) => Promise<void>;
  change: (
    requestId: string,
    species: string,
    name: string,
    expectedUpdatedAt: string,
  ) => Promise<void>;
  claim: () => Promise<number>;
  buy: (itemKey: string, quantity?: number) => Promise<void>;
  feed: (itemKey: string) => Promise<PondState>;
  digest: () => Promise<PondState>;
  equip: (slot: WearSlot, itemKey: string | null) => Promise<void>;
  upgrade: (
    requestId: string,
    expectedLevel: number,
  ) => Promise<PondUpgradeOutcome>;
}

const POND_KEY = ["student-pond"] as const;
const BOARD_KEY = ["student-pond", "leaderboard"] as const;
const LEDGER_KEY = ["student-pond", "ledger"] as const;

// Serialize mutations for this signed-in query cache, including multiple usePond
// consumers. Each result is applied before the next command can read its inventory.
const mutations = new WeakMap<QueryClient, Promise<unknown>>();
function enqueue<T>(client: QueryClient, action: () => Promise<T>): Promise<T> {
  const query = client
    .getQueryCache()
    .find({ queryKey: POND_KEY, exact: true });
  const owner = client.getQueryData<PondState>(POND_KEY)?.dolphin;
  const guarded = () => {
    const current = client.getQueryData<PondState>(POND_KEY)?.dolphin;
    if (
      client.getQueryCache().find({ queryKey: POND_KEY, exact: true }) !==
        query ||
      current?.id !== owner?.id ||
      current?.species !== owner?.species
    )
      throw new PondActionError("changed");
    return action();
  };
  const result = (mutations.get(client) ?? Promise.resolve()).then(
    guarded,
    guarded,
  );
  mutations.set(
    client,
    result.catch(() => undefined),
  );
  return result;
}

// Actions the student already sees but the server has not confirmed yet, per query cache.
// The displayed state is the latest server snapshot with these applied on top, so a
// confirmed response or a rejection updates the view without any waiting state.
interface PendingIntent {
  id: number;
  intent: PondIntent;
}
interface IntentStore {
  pending: readonly PendingIntent[];
  listeners: Set<() => void>;
}
const intentStores = new WeakMap<QueryClient, IntentStore>();
let intentSequence = 0;
function intentStore(client: QueryClient): IntentStore {
  let store = intentStores.get(client);
  if (!store) {
    store = { pending: [], listeners: new Set() };
    intentStores.set(client, store);
  }
  return store;
}
function setPending(client: QueryClient, pending: readonly PendingIntent[]) {
  const store = intentStore(client);
  store.pending = pending;
  store.listeners.forEach((listener) => listener());
}

/** The server owns ordering and the viewer's rank; the page displays at most ten. */
export function usePondLeaderboard(enabled = true) {
  return useQuery({
    queryKey: BOARD_KEY,
    queryFn: () => pondApi.leaderboard(10),
    enabled,
    retry: false,
  });
}

/** All balances, inventory and growth come from the authenticated server account. */
export function usePond({
  loadLeaderboard = true,
  verifyOnMount = false,
} = {}): PondController {
  const queryClient = useQueryClient();
  const pond = useQuery({
    queryKey: POND_KEY,
    queryFn: ({ signal }) => pondApi.getMine(signal),
    retry: false,
    staleTime: 30_000,
    refetchOnMount: verifyOnMount ? "always" : true,
    refetchOnWindowFocus: verifyOnMount,
  });
  const mode: PondMode = pond.isPending
    ? "loading"
    : pond.isSuccess
      ? "live"
      : "error";
  const board = usePondLeaderboard(loadLeaderboard && mode === "live");
  const store = intentStore(queryClient);
  const pending = useSyncExternalStore(
    useCallback(
      (listener: () => void) => {
        store.listeners.add(listener);
        return () => store.listeners.delete(listener);
      },
      [store],
    ),
    () => store.pending,
    // Server-rendered previews have no queued purchases yet; the client snapshot takes over on hydration.
    () => store.pending,
  );
  const shown = useMemo(
    () =>
      pond.data && pending.length
        ? applyIntents(
            pond.data,
            pending.map((p) => p.intent),
          )
        : (pond.data ?? null),
    [pond.data, pending],
  );

  const applyLive = useCallback(
    async (next: PondState, confirmedIntent?: number) => {
      // Cancel an older GET (for example a window-focus refresh) before writing the
      // confirmed mutation snapshot. Axios receives its abort signal below.
      await queryClient.cancelQueries({ queryKey: POND_KEY, exact: true });
      const old = queryClient.getQueryData<PondState>(POND_KEY);
      // The snapshot now contains the confirmed action: stop applying it locally in the
      // same render, so it is never shown twice.
      if (confirmedIntent !== undefined)
        setPending(
          queryClient,
          intentStore(queryClient).pending.filter(
            (p) => p.id !== confirmedIntent,
          ),
        );
      queryClient.setQueryData(POND_KEY, next);
      queryClient.setQueryData<VocabOverview>(VOCAB_KEY, (previous) =>
        previous && next.dolphin
          ? {
              ...previous,
              hasDolphin: true,
              coinBalance: next.dolphin.coinBalance,
            }
          : previous,
      );
      // These pages refetch when visited. Feeding must not trigger several extra
      // SQL-backed requests, and its unchanged coin ledger needs no refresh at all.
      void queryClient.invalidateQueries({
        queryKey: BOARD_KEY,
        refetchType: "none",
      });
      if (
        JSON.stringify(old?.recentEntries) !==
        JSON.stringify(next.recentEntries)
      )
        void queryClient.invalidateQueries({ queryKey: LEDGER_KEY });
    },
    [queryClient],
  );
  const run = useCallback(
    (action: () => Promise<PondState>) =>
      enqueue(queryClient, async () => {
        try {
          const query = queryClient
            .getQueryCache()
            .find({ queryKey: POND_KEY, exact: true });
          const next = await action();
          if (
            queryClient
              .getQueryCache()
              .find({ queryKey: POND_KEY, exact: true }) !== query
          )
            throw new PondActionError("changed");
          await applyLive(next);
          return next;
        } catch (error) {
          throw toActionError(error);
        }
      }),
    [applyLive, queryClient],
  );
  // Shown at once, confirmed in the background in order. A rejection removes the action
  // from the view and is reported to the caller.
  const runOptimistic = useCallback(
    (intent: PondIntent, action: () => Promise<PondState>) => {
      const id = ++intentSequence;
      setPending(queryClient, [
        ...intentStore(queryClient).pending,
        { id, intent },
      ]);
      // An older GET must not land after this and hide the action.
      void queryClient.cancelQueries({ queryKey: POND_KEY, exact: true });
      return enqueue(queryClient, async () => {
        try {
          const query = queryClient
            .getQueryCache()
            .find({ queryKey: POND_KEY, exact: true });
          const next = await action();
          if (
            queryClient
              .getQueryCache()
              .find({ queryKey: POND_KEY, exact: true }) !== query
          )
            throw new PondActionError("changed");
          await applyLive(next, id);
          return next;
        } catch (error) {
          throw toActionError(error);
        } finally {
          const left = intentStore(queryClient).pending;
          if (left.some((p) => p.id === id))
            setPending(
              queryClient,
              left.filter((p) => p.id !== id),
            );
        }
      });
    },
    [applyLive, queryClient],
  );
  const adopt = useCallback(
    async (species: string, name: string) => {
      await run(() => pondApi.adopt(species, name));
    },
    [run],
  );
  const claim = useCallback(
    () =>
      enqueue(queryClient, async () => {
        try {
          const query = queryClient
            .getQueryCache()
            .find({ queryKey: POND_KEY, exact: true });
          const result = await pondApi.claim();
          if (
            queryClient
              .getQueryCache()
              .find({ queryKey: POND_KEY, exact: true }) !== query
          )
            throw new PondActionError("changed");
          await applyLive(result.state);
          return result.totalAdded;
        } catch (error) {
          throw toActionError(error);
        }
      }),
    [applyLive, queryClient],
  );
  // Only collection purchases and breakthroughs can unlock these bonuses.
  const collectBonuses = useCallback(() => {
    void claim().catch(() => undefined);
  }, [claim]);
  const change = useCallback(
    async (
      requestId: string,
      species: string,
      name: string,
      expectedUpdatedAt: string,
    ) => {
      await run(() =>
        pondApi.change(requestId, species, name, expectedUpdatedAt),
      );
    },
    [run],
  );
  const buy = useCallback(
    async (itemKey: string, quantity = 1) => {
      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 999)
        throw new PondActionError("invalidQuantity");
      await runOptimistic({ kind: "buy", itemKey, quantity }, () =>
        pondApi.buy(itemKey, quantity),
      );
      const item = queryClient
        .getQueryData<PondState>(POND_KEY)
        ?.items.find((i) => i.key === itemKey)?.category;
      if (item !== "food" && item !== "material") collectBonuses();
    },
    [runOptimistic, collectBonuses, queryClient],
  );
  const feed = useCallback(
    (itemKey: string) => run(() => pondApi.feed(itemKey)),
    [run],
  );
  const digest = useCallback(() => run(() => pondApi.digest()), [run]);
  const equip = useCallback(
    async (slot: WearSlot, itemKey: string | null) => {
      await runOptimistic({ kind: "equip", slot, itemKey }, () =>
        pondApi.equip(slot, itemKey),
      );
    },
    [runOptimistic],
  );
  const upgrade = useCallback(
    async (requestId: string, expectedLevel: number) => {
      return enqueue(queryClient, async () => {
        try {
          const query = queryClient
            .getQueryCache()
            .find({ queryKey: POND_KEY, exact: true });
          const result = await pondApi.upgrade(requestId, expectedLevel);
          if (
            queryClient
              .getQueryCache()
              .find({ queryKey: POND_KEY, exact: true }) !== query
          )
            throw new PondActionError("changed");
          await applyLive(result.state);
          collectBonuses();
          return result.outcome;
        } catch (error) {
          throw toActionError(error);
        }
      });
    },
    [applyLive, collectBonuses, queryClient],
  );
  return {
    mode,
    retry: () => void pond.refetch(),
    state: shown,
    leaderboard: board.data ?? null,
    leaderboardLoading: board.isPending,
    leaderboardError: board.isError,
    retryLeaderboard: () => void board.refetch(),
    adopt,
    change,
    claim,
    buy,
    feed,
    digest,
    equip,
    upgrade,
  };
}

/** The server paginates the authenticated student's coin history. */
export function usePondLedger(
  pond: PondController,
  page: number,
  pageSize: number,
) {
  const query = useQuery({
    queryKey: [...LEDGER_KEY, page, pageSize],
    queryFn: () => pondApi.ledger(page, pageSize),
    enabled: pond.mode === "live" && Boolean(pond.state?.dolphin),
    placeholderData: keepPreviousData,
    retry: false,
  });
  return {
    entries: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    loading: query.isPending,
    failed: query.isError,
  };
}
