import { catalogApprovalStatus } from "../review/catalogReviewModel";
import type {
  CatalogBankType,
  CatalogEntryDto,
  CatalogOriginKind,
  CatalogQuestionVersionDto,
  CatalogReviewStatus,
  CatalogSkillCode,
  CefrBand,
} from "../types/catalog";

export const CATALOG_BATCH_SIZE = 20;
export const CATALOG_FORMATS = [
  "all",
  "question",
  "reading",
  "listening",
] as const;
export const CATALOG_SORTS = ["recent", "relevance", "code"] as const;
export const CATALOG_REVIEW_STATES: CatalogReviewStatus[] = [
  "Draft",
  "Approved",
];
export type CatalogFormat = (typeof CATALOG_FORMATS)[number];
export type CatalogSort = (typeof CATALOG_SORTS)[number];

/** Change content shape without leaving an operational view (drafts/archive). */
export function catalogFormatFilterPatch(
  scope: CatalogSearchScope,
  format: CatalogFormat,
): Record<string, string | null> {
  const patch: Record<string, string | null> = { format };
  if (format === "reading" || format === "listening") {
    const skill = format === "reading" ? "Reading" : "Listening";
    if (scope.skillCode !== skill) Object.assign(patch, { skill, group: null });
  } else if (
    format === "question" &&
    (scope.skillCode === "Reading" || scope.skillCode === "Listening")
  )
    Object.assign(patch, { skill: null, group: null });
  return patch;
}
/** An older router commit must not erase a newer filter already staged by the user. */
export function reconcileCatalogDirectoryParams(
  latest: URLSearchParams,
  pending: readonly string[],
  committed: URLSearchParams,
  previousCommitted: string,
  externalNavigation = false,
) {
  const query = committed.toString();
  if (externalNavigation) return { latest: committed, pending: [] as string[] };
  const acknowledged = pending.lastIndexOf(query);
  if (acknowledged >= 0) {
    const remaining = pending.slice(acknowledged + 1);
    return {
      latest: remaining.length ? latest : committed,
      pending: remaining,
    };
  }
  if (pending.length && query === previousCommitted)
    return { latest, pending: [...pending] };
  return { latest: committed, pending: [] as string[] };
}

export interface CatalogSearchScope {
  viewMode?: string;
  skillCode?: CatalogSkillCode | null;
  groupKey?: string | null;
  cefr?: CefrBand | "All";
}
export interface CatalogDirectoryFilters extends CatalogSearchScope {
  viewMode?:
    | "all"
    | "needsReview"
    | "uncategorized"
    | "skill"
    | "group"
    | "archived";
  bankType: CatalogBankType;
  search: string;
  cefr: CefrBand | "All";
  reviewStatus: CatalogReviewStatus | "All";
  originKind: CatalogOriginKind | "All";
  format: CatalogFormat;
  sort: CatalogSort;
}
export type CatalogMatchField =
  | "code"
  | "title"
  | "question"
  | "source"
  | "passage"
  | "transcript"
  | "option"
  | "objective"
  | "topic"
  | "explanation";
export interface CatalogSearchMatch {
  matched: boolean;
  score: number;
  field: CatalogMatchField;
  excerpt: string;
  questionId?: number;
  questionNumber?: number;
}
export interface CatalogDirectorySnapshot {
  scopeKey: string;
  visibleCount: number;
  scrollY: number;
  anchorId: string | null;
  anchorOffset: number;
  highlightId: string | null;
  selectedIds: string[];
}

export const normalizeCatalogSearch = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[\u0111\u0110]/g, "d")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
export function catalogEntryRecord(entry: CatalogEntryDto) {
  return entry.entryKind === "question" ? entry.item : entry.set;
}
export function catalogEntryCode(entry: CatalogEntryDto) {
  return entry.entryKind === "question"
    ? questionCode(entry.item)
    : `SET-${String(entry.set.questionSetId).padStart(5, "0")}`;
}
export const questionCode = (question: CatalogQuestionVersionDto) =>
  `Q-${String(question.questionId).padStart(5, "0")}`;
export function catalogQuestionMatchesScope(
  q: CatalogQuestionVersionDto,
  scope: CatalogSearchScope,
) {
  return (
    (!scope.cefr || scope.cefr === "All" || q.targetCefr === scope.cefr) &&
    (scope.viewMode !== "group" ||
      !scope.groupKey ||
      q.groupKey === scope.groupKey) &&
    (!scope.skillCode ||
      !["skill", "group"].includes(scope.viewMode ?? "") ||
      q.skillCode === scope.skillCode)
  );
}
type SearchField = { field: CatalogMatchField; text: string; weight: number };
const questionFields = (q: CatalogQuestionVersionDto): SearchField[] => [
  {
    field: "code",
    text: `${questionCode(q)} q-${q.questionId} q${q.questionId} #${q.questionId} v${q.versionNumber}`,
    weight: 0,
  },
  { field: "question", text: q.prompt, weight: 2 },
  { field: "source", text: q.sourceDocumentName ?? "", weight: 3 },
  {
    field: "objective",
    text: `${q.primaryObjectiveCode ?? ""} ${q.primaryObjectiveName ?? ""} ${q.groupName}`,
    weight: 5,
  },
  { field: "topic", text: q.topicNames.join(" "), weight: 5 },
  ...q.options.map((o) => ({
    field: "option" as const,
    text: o.content,
    weight: 7,
  })),
  {
    field: "explanation",
    text: `${q.explanation.rationale} ${q.explanation.evidenceQuote ?? ""} ${q.explanation.commonMistakeNote ?? ""}`,
    weight: 8,
  },
];
function excerpt(text: string, tokens: string[]) {
  const normalized = normalizeCatalogSearch(text);
  const position =
    tokens
      .map((token) => normalized.indexOf(token))
      .find((index) => index >= 0) ?? 0;
  const start = Math.max(0, position - 45);
  return `${start ? "…" : ""}${text.slice(start, start + 170).trim()}${start + 170 < text.length ? "…" : ""}`;
}
function matchFields(
  fields: SearchField[],
  tokens: string[],
  child?: { id: number; number: number },
): CatalogSearchMatch | null {
  const normalized = fields.map((f) => ({
    ...f,
    normalized: normalizeCatalogSearch(f.text),
  }));
  const haystack = normalized.map((f) => f.normalized).join(" ");
  if (!tokens.every((token) => haystack.includes(token))) return null;
  const candidates = normalized
    .filter((f) => tokens.some((token) => f.normalized.includes(token)))
    .sort((a, b) => a.weight - b.weight);
  const best =
    candidates.find((f) =>
      tokens.every((token) => f.normalized.includes(token)),
    ) ?? candidates[0];
  return {
    matched: true,
    score: best.weight,
    field: best.field,
    excerpt: excerpt(best.text, tokens),
    questionId: child?.id,
    questionNumber: child?.number,
  };
}
export function searchCatalogEntry(
  entry: CatalogEntryDto,
  query: string,
  scope: CatalogSearchScope = {},
): CatalogSearchMatch {
  const tokens = normalizeCatalogSearch(query).split(" ").filter(Boolean);
  const noMatch: CatalogSearchMatch = {
    matched: false,
    score: Infinity,
    field: "title",
    excerpt: "",
  };
  if (!tokens.length) return { ...noMatch, matched: true, score: 0 };
  if (entry.entryKind === "question")
    return matchFields(questionFields(entry.item), tokens) ?? noMatch;
  const set = entry.set;
  const shared: SearchField[] = [
    {
      field: "code",
      text: `${catalogEntryCode(entry)} set-${set.questionSetId} set${set.questionSetId} #${set.questionSetId} v${set.versionNumber}`,
      weight: 0,
    },
    { field: "title", text: `${set.title} ${set.stimulus.title}`, weight: 1 },
    { field: "source", text: set.sourceDocumentName ?? "", weight: 3 },
    { field: "passage", text: set.stimulus.text ?? "", weight: 6 },
    { field: "transcript", text: set.stimulus.transcript ?? "", weight: 6 },
    { field: "topic", text: set.topicNames.join(" "), weight: 5 },
  ];
  const sharedMatch = matchFields(shared, tokens);
  const childMatches = set.questions.flatMap((q, i) => {
    if (!catalogQuestionMatchesScope(q, scope)) return [];
    const match = matchFields([...shared, ...questionFields(q)], tokens, {
      id: q.id,
      number: i + 1,
    });
    return match ? [match] : [];
  });
  const bestChild = childMatches.sort((a, b) => a.score - b.score)[0];
  if (sharedMatch && (!bestChild || sharedMatch.score <= bestChild.score))
    return sharedMatch;
  return bestChild ?? noMatch;
}
export function sortCatalogEntries(
  entries: CatalogEntryDto[],
  query: string,
  sort: CatalogSort = "recent",
  scope: CatalogSearchScope = {},
) {
  const ranked = entries.map((entry) => ({
    entry,
    match: searchCatalogEntry(entry, query, scope),
  }));
  return ranked
    .sort((a, b) => {
      if (sort === "relevance" && normalizeCatalogSearch(query)) {
        const score = a.match.score - b.match.score;
        if (score) return score;
      }
      if (sort === "code") {
        const code = catalogEntryCode(a.entry).localeCompare(
          catalogEntryCode(b.entry),
          "en",
          { numeric: true },
        );
        if (code) return code;
      }
      const ar = catalogEntryRecord(a.entry),
        br = catalogEntryRecord(b.entry);
      return (
        (Date.parse(br.updatedAt) || 0) - (Date.parse(ar.updatedAt) || 0) ||
        br.id - ar.id ||
        a.entry.id.localeCompare(b.entry.id)
      );
    })
    .map((row) => row.entry);
}
export function uniqueCatalogEntries(entries: CatalogEntryDto[]) {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    if (seen.has(entry.id)) return false;
    seen.add(entry.id);
    return true;
  });
}
export function catalogScopeKey(filters: CatalogDirectoryFilters) {
  return JSON.stringify([
    filters.bankType,
    filters.viewMode ?? "all",
    filters.skillCode ?? "",
    filters.groupKey ?? "",
    normalizeCatalogSearch(filters.search),
    filters.cefr ?? "All",
    filters.reviewStatus,
    filters.originKind,
    filters.format,
    filters.sort,
  ]);
}
export function readDirectoryFilters(
  params: URLSearchParams,
): Pick<
  CatalogDirectoryFilters,
  "search" | "cefr" | "reviewStatus" | "originKind" | "format" | "sort"
> {
  const cefr = params.get("cefr"),
    status = params.get("status"),
    origin = params.get("origin"),
    format = params.get("format"),
    sort = params.get("sort");
  const search = params.get("q") ?? "";
  return {
    search,
    cefr: (["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"] as string[]).includes(
      cefr ?? "",
    )
      ? (cefr as CefrBand)
      : "All",
    reviewStatus:
      params.get("view") === "archived" || status === "Retired"
        ? "All"
        : [
              "Draft",
              "InReview",
              "NeedsChanges",
              "LegacyUnreviewed",
              "Approved",
            ].includes(status ?? "")
          ? (catalogApprovalStatus(status as CatalogReviewStatus) ?? "All")
          : "All",
    originKind: ["Manual", "AI", "Import", "LegacyReconstructed"].includes(
      origin ?? "",
    )
      ? (origin as CatalogOriginKind)
      : "All",
    format: CATALOG_FORMATS.includes(format as CatalogFormat)
      ? (format as CatalogFormat)
      : "all",
    sort: CATALOG_SORTS.includes(sort as CatalogSort)
      ? (sort as CatalogSort)
      : search.trim()
        ? "relevance"
        : "recent",
  };
}
export function readCatalogSnapshot(
  state: unknown,
  scopeKey: string,
): CatalogDirectorySnapshot | null {
  if (!state || typeof state !== "object" || !("catalogView" in state))
    return null;
  const value = state.catalogView;
  if (
    !value ||
    typeof value !== "object" ||
    !("scopeKey" in value) ||
    value.scopeKey !== scopeKey
  )
    return null;
  const v = value as Partial<CatalogDirectorySnapshot>;
  return {
    scopeKey,
    visibleCount:
      Number.isSafeInteger(v.visibleCount) && v.visibleCount! > 0
        ? v.visibleCount!
        : CATALOG_BATCH_SIZE,
    scrollY: Number.isFinite(v.scrollY) && v.scrollY! >= 0 ? v.scrollY! : 0,
    anchorId: typeof v.anchorId === "string" ? v.anchorId : null,
    anchorOffset: Number.isFinite(v.anchorOffset) ? v.anchorOffset! : 60,
    highlightId: typeof v.highlightId === "string" ? v.highlightId : null,
    selectedIds: Array.isArray(v.selectedIds)
      ? [
          ...new Set(
            v.selectedIds.filter((id): id is string => typeof id === "string"),
          ),
        ]
      : [],
  };
}
export function initialCatalogLimit(
  entries: CatalogEntryDto[],
  snapshot: CatalogDirectorySnapshot | null,
) {
  const anchorIndex = snapshot?.anchorId
    ? entries.findIndex((e) => e.id === snapshot.anchorId)
    : -1;
  return Math.max(
    CATALOG_BATCH_SIZE,
    snapshot?.visibleCount ?? 0,
    Math.ceil((anchorIndex + 1) / CATALOG_BATCH_SIZE) * CATALOG_BATCH_SIZE,
  );
}
export function filterQuestionNavigation<
  T extends { number: number; prompt: string; issueCount: number },
>(questions: T[], query: string, incompleteOnly: boolean) {
  const normalized = normalizeCatalogSearch(query);
  const index = /^#?\d+$/.test(normalized)
    ? Number(normalized.replace("#", ""))
    : null;
  const tokens = normalized.split(" ").filter(Boolean);
  return questions.filter(
    (q) =>
      (!incompleteOnly || q.issueCount > 0) &&
      (index != null
        ? q.number === index
        : tokens.every((token) =>
            normalizeCatalogSearch(q.prompt).includes(token),
          )),
  );
}
