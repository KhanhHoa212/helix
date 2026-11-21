import type { PondEquipment, PondState, WearSlot } from "./pondTypes";

/**
 * Pond actions shown before the server confirms them. The server stays the source of truth:
 * each confirmed snapshot replaces the cache and the actions still in flight are applied on
 * top of it again, so a rejected action disappears on its own.
 */
export type PondIntent =
  | { kind: "buy"; itemKey: string; quantity: number }
  | { kind: "equip"; slot: WearSlot; itemKey: string | null };

const STACKED = new Set(["food", "material"]);

function wear(
  equipment: PondEquipment,
  slot: WearSlot,
  itemKey: string | null,
): PondEquipment {
  if (slot === "decor") {
    if (itemKey === null) return { ...equipment, decor: [] };
    const decor = equipment.decor.includes(itemKey)
      ? equipment.decor.filter((key) => key !== itemKey)
      : [...equipment.decor, itemKey];
    return { ...equipment, decor };
  }
  // The server puts the default skin and background back when they are removed.
  if (slot === "skin") return { ...equipment, skin: itemKey ?? "ocean" };
  if (slot === "background")
    return { ...equipment, background: itemKey ?? "lagoon" };
  return { ...equipment, [slot]: itemKey };
}

/** The state the student should see once the action succeeds; unchanged when it cannot. */
export function applyIntent(state: PondState, intent: PondIntent): PondState {
  const dolphin = state.dolphin;
  if (!dolphin) return state;
  if (intent.kind === "equip") {
    if (intent.itemKey !== null) {
      const item = state.items.find((i) => i.key === intent.itemKey);
      if (!item || !item.owned || item.locked) return state;
    }
    return {
      ...state,
      dolphin: {
        ...dolphin,
        equipment: wear(dolphin.equipment, intent.slot, intent.itemKey),
      },
    };
  }
  const index = state.items.findIndex((i) => i.key === intent.itemKey);
  const item = state.items[index];
  if (!item || item.locked || intent.quantity < 1) return state;
  const cost = item.price * intent.quantity;
  const stacked = STACKED.has(item.category);
  if (cost > dolphin.coinBalance || (!stacked && item.owned)) return state;
  const items = state.items.slice();
  items[index] = stacked
    ? { ...item, quantity: (item.quantity ?? 0) + intent.quantity }
    : { ...item, owned: true, quantity: Math.max(1, item.quantity ?? 0) };
  return {
    ...state,
    items,
    dolphin: { ...dolphin, coinBalance: dolphin.coinBalance - cost },
  };
}

export function applyIntents(
  state: PondState,
  intents: readonly PondIntent[],
): PondState {
  return intents.reduce(applyIntent, state);
}
