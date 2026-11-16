import { useCallback, useRef } from "react";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { normalizeApiError } from "@/shared/api/apiError";
import { pondApi } from "./pondApi";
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
    queryFn: pondApi.getMine,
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

  // Responses can arrive out of order (a slow claim after a quick purchase). Each request
  // gets a number when it starts; an older reply never overwrites a newer one, it only
  // asks the server for the current state.
  const requestSeq = useRef(0);
  const appliedSeq = useRef(0);
  const applyLive = useCallback(
    (next: PondState, seq = ++requestSeq.current) => {
      if (seq < appliedSeq.current) {
        void queryClient.invalidateQueries({ queryKey: POND_KEY });
        return;
      }
      appliedSeq.current = seq;
      queryClient.setQueryData(POND_KEY, next);
      queryClient.setQueryData<VocabOverview>(VOCAB_KEY, (old) =>
        old && next.dolphin
          ? { ...old, hasDolphin: true, coinBalance: next.dolphin.coinBalance }
          : old,
      );
      void queryClient.invalidateQueries({ queryKey: VOCAB_KEY });
      void queryClient.invalidateQueries({ queryKey: BOARD_KEY });
      void queryClient.invalidateQueries({ queryKey: LEDGER_KEY });
    },
    [queryClient],
  );
  const run = useCallback(
    async (action: () => Promise<PondState>) => {
      const seq = ++requestSeq.current;
      try {
        const next = await action();
        applyLive(next, seq);
        return next;
      } catch (error) {
        throw toActionError(error);
      }
    },
    [applyLive],
  );
  const adopt = useCallback(
    async (species: string, name: string) => {
      await run(() => pondApi.adopt(species, name));
    },
    [run],
  );
  // A purchase can complete a set and a breakthrough can reach a milestone: collect those
  // bonuses right away instead of waiting for the next pond visit.
  const collectBonuses = useCallback(() => {
    const seq = ++requestSeq.current;
    pondApi.claim().then(
      (result) => {
        if (result.totalAdded > 0) applyLive(result.state, seq);
      },
      () => undefined,
    );
  }, [applyLive]);
  const claim = useCallback(async () => {
    const seq = ++requestSeq.current;
    try {
      const result = await pondApi.claim();
      applyLive(result.state, seq);
      return result.totalAdded;
    } catch (error) {
      throw toActionError(error);
    }
  }, [applyLive]);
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
      await run(() => pondApi.buy(itemKey, quantity));
      collectBonuses();
    },
    [run, collectBonuses],
  );
  const feed = useCallback(
    (itemKey: string) => run(() => pondApi.feed(itemKey)),
    [run],
  );
  const digest = useCallback(() => run(() => pondApi.digest()), [run]);
  const equip = useCallback(
    async (slot: WearSlot, itemKey: string | null) => {
      await run(() => pondApi.equip(slot, itemKey));
    },
    [run],
  );
  const upgrade = useCallback(
    async (requestId: string, expectedLevel: number) => {
      const seq = ++requestSeq.current;
      try {
        const result = await pondApi.upgrade(requestId, expectedLevel);
        applyLive(result.state, seq);
        collectBonuses();
        return result.outcome;
      } catch (error) {
        throw toActionError(error);
      }
    },
    [applyLive, collectBonuses],
  );
  return {
    mode,
    retry: () => void pond.refetch(),
    state: pond.data ?? null,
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
