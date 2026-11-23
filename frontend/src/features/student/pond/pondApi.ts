import client from "@/shared/api/client";
import type {
  PondClaimResult,
  PondLeaderboard,
  PondLedgerPage,
  PondLoginResult,
  PondState,
  PondUpgradeResult,
  WearSlot,
} from "./pondTypes";

const base = "/student/pond";

export const pondApi = {
  getMine: async (signal?: AbortSignal): Promise<PondState> =>
    (await client.get<PondState>(base, { signal })).data,
  checkIn: async (signal?: AbortSignal): Promise<PondLoginResult> =>
    (
      await client.post<PondLoginResult>(`${base}/check-in`, undefined, {
        signal,
      })
    ).data,
  adopt: async (species: string, name: string): Promise<PondState> =>
    (await client.post<PondState>(`${base}/adopt`, { species, name })).data,
  change: async (
    requestId: string,
    species: string,
    name: string,
    expectedUpdatedAt: string,
  ): Promise<PondState> =>
    (
      await client.post<PondState>(`${base}/change`, {
        requestId,
        species,
        name,
        expectedUpdatedAt,
      })
    ).data,
  claim: async (): Promise<PondClaimResult> =>
    (await client.post<PondClaimResult>(`${base}/claim`)).data,
  buy: async (itemKey: string, quantity = 1): Promise<PondState> =>
    (await client.post<PondState>(`${base}/buy`, { itemKey, quantity })).data,
  feed: async (itemKey: string): Promise<PondState> =>
    (await client.post<PondState>(`${base}/feed`, { itemKey })).data,
  ledger: async (page: number, pageSize: number): Promise<PondLedgerPage> =>
    (
      await client.get<PondLedgerPage>(`${base}/ledger`, {
        params: { page, pageSize },
      })
    ).data,
  digest: async (): Promise<PondState> =>
    (await client.post<PondState>(`${base}/digest`)).data,
  upgrade: async (
    requestId: string,
    expectedLevel: number,
  ): Promise<PondUpgradeResult> =>
    (
      await client.post<PondUpgradeResult>(`${base}/upgrade`, {
        requestId,
        expectedLevel,
      })
    ).data,
  equip: async (
    category: WearSlot,
    itemKey: string | null,
  ): Promise<PondState> =>
    (await client.put<PondState>(`${base}/equip`, { category, itemKey })).data,
  leaderboard: async (take = 20): Promise<PondLeaderboard> =>
    (
      await client.get<PondLeaderboard>(`${base}/leaderboard`, {
        params: { take },
      })
    ).data,
};
