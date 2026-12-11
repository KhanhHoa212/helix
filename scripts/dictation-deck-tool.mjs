import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

export const DEFAULT_CURATED_PATH = path.join(
  REPO_ROOT,
  "backend",
  "src",
  "Helix.Infrastructure",
  "Resources",
  "DictationPractice",
  "CuratedDictationDecks.json",
);

export const DEFAULT_PERSONAL_PATH = path.join(
  REPO_ROOT,
  "backend",
  "src",
  "Helix.Infrastructure",
  "Resources",
  "DictationPractice",
  "PersonalStarterDecks.json",
);

const VALID_CEFR = new Set(["A1", "A2", "B1", "B2", "C1", "C2"]);
const MOJIBAKE_RE = /(?:Ã|Â|á»|Ä|Æ|â€|ï¿½|\uFFFD)/;
const PLAYABLE_WORD_RE = /^[a-z0-9]{2,}$/i;

export function normalizeCefr(cefr) {
  const upper = String(cefr ?? "")
    .trim()
    .toUpperCase();
  return VALID_CEFR.has(upper) ? upper : null;
}

export function gradeBandForCefr(cefr) {
  const upper = normalizeCefr(cefr) ?? "A2";
  if (upper === "A1") return "Cap 1 (Primary)";
  if (upper === "A2") return "Cap 2 (Secondary)";
  return "Cap 3 (HighSchool)";
}

export function normalizeEnglishKey(text) {
  return String(text ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function normalizePlayableToken(word) {
  return String(word ?? "")
    .trim()
    .toLowerCase()
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/gi, "")
    .replace(/'/g, "");
}

/**
 * Validates curated dictation decks against DictationPracticeSeedData and 3-mode arena contracts.
 * Returns hard schema errors (`errors`) and content-quality findings (`warnings`, e.g. duplicate sentences).
 */
export function inspectCuratedDecks(decks) {
  const errors = [];
  const warnings = [];
  if (!Array.isArray(decks)) {
    return { errors: ["Root JSON value must be an array of decks."], warnings };
  }

  const seenDeckIds = new Set();
  const seenSlugs = new Set();
  const seenItemIds = new Set();

  decks.forEach((deck, deckIdx) => {
    const label = deck?.slug || `deck[${deckIdx}]`;
    if (!Number.isInteger(deck?.id) || deck.id <= 0) {
      errors.push(`${label}: invalid deck id (${deck?.id}).`);
    } else if (seenDeckIds.has(deck.id)) {
      errors.push(`${label}: duplicate deck id (${deck.id}).`);
    } else {
      seenDeckIds.add(deck.id);
    }

    const slug = String(deck?.slug ?? "").trim();
    if (!slug || slug.length > 120) {
      errors.push(`${label}: slug must be 1..120 characters.`);
    } else if (seenSlugs.has(slug.toLowerCase())) {
      errors.push(`${label}: duplicate deck slug (${slug}).`);
    } else {
      seenSlugs.add(slug.toLowerCase());
    }

    if (!normalizeCefr(deck?.cefrLevel)) {
      errors.push(`${label}: invalid cefrLevel (${deck?.cefrLevel}).`);
    }

    for (const [field, maxLen] of [
      ["title", 200],
      ["description", 600],
      ["category", 60],
      ["topicTag", 80],
    ]) {
      const value = String(deck?.[field] ?? "").trim();
      if (!value || value.length > maxLen) {
        errors.push(`${label}: ${field} must be 1..${maxLen} characters.`);
      } else if (MOJIBAKE_RE.test(value)) {
        errors.push(`${label}: mojibake detected in ${field}.`);
      }
    }

    if (!Array.isArray(deck?.items) || deck.items.length === 0) {
      errors.push(`${label}: items must be a non-empty array.`);
      return;
    }

    const seenTexts = new Set();
    const playableFocusPool = new Set();

    deck.items.forEach((item, itemIdx) => {
      const itemLabel = `${label}#${item?.orderIndex ?? itemIdx + 1}`;
      if (item?.id !== undefined && item?.id !== null) {
        if (!Number.isInteger(item.id) || item.id <= 0) {
          errors.push(`${itemLabel}: invalid item id (${item.id}).`);
        } else if (seenItemIds.has(item.id)) {
          errors.push(`${itemLabel}: duplicate item id (${item.id}).`);
        } else {
          seenItemIds.add(item.id);
        }
      }

      const en = String(item?.englishText ?? "").trim();
      const vi = String(item?.vietnameseMeaning ?? "").trim();
      if (!en || en.length > 600) {
        errors.push(`${itemLabel}: englishText must be 1..600 characters.`);
      } else {
        const key = normalizeEnglishKey(en);
        if (seenTexts.has(key)) {
          warnings.push(`${itemLabel}: duplicate englishText "${en}".`);
        } else {
          seenTexts.add(key);
        }
      }

      if (!vi || vi.length > 600) {
        errors.push(`${itemLabel}: vietnameseMeaning must be 1..600 characters.`);
      } else if (MOJIBAKE_RE.test(vi)) {
        errors.push(`${itemLabel}: mojibake detected in vietnameseMeaning.`);
      }

      const rank = item?.difficultyRank;
      if (rank !== undefined && (!Number.isInteger(rank) || rank < 1 || rank > 5)) {
        errors.push(`${itemLabel}: difficultyRank must be 1..5 (got ${rank}).`);
      } else if (rank > 3) {
        warnings.push(`${itemLabel}: difficultyRank ${rank} will be clamped to 3 by DictationPracticeSeedData.`);
      }

      if (!Array.isArray(item?.focusWords) || item.focusWords.length === 0) {
        errors.push(`${itemLabel}: focusWords must contain at least 1 entry.`);
        return;
      }

      for (const fw of item.focusWords) {
        const word = String(fw?.word ?? "").trim();
        const meaningVi = String(fw?.meaningVi ?? "").trim();
        if (!word || word.length > 80) {
          errors.push(`${itemLabel}: focusWord.word must be 1..80 characters.`);
        }
        if (meaningVi.length > 200 || MOJIBAKE_RE.test(meaningVi)) {
          errors.push(`${itemLabel}: invalid focusWord.meaningVi.`);
        }
        const token = normalizePlayableToken(word);
        if (PLAYABLE_WORD_RE.test(token)) {
          playableFocusPool.add(token);
        }
      }
    });

    if (playableFocusPool.size < 4) {
      errors.push(
        `${label}: needs at least 4 distinct playable focusWords for Meteor 4-choice mode (found ${playableFocusPool.size}).`,
      );
    }
  });

  return { errors, warnings };
}

export function validateCuratedDecks(decks, options = {}) {
  const { errors, warnings } = inspectCuratedDecks(decks);
  return options.includeWarnings ? [...errors, ...warnings] : errors;
}

/**
 * Validates personal starter deck packs (PersonalStarterDecks.json).
 */
export function validatePersonalPacks(packs) {
  const errors = [];
  if (!Array.isArray(packs)) {
    return ["Personal starter packs JSON must be an array."];
  }

  const seenOwnerSlugs = new Set();
  packs.forEach((pack, idx) => {
    const label = pack?.slug || `personal[${idx}]`;
    const email = String(pack?.studentEmail ?? "")
      .trim()
      .toLowerCase();
    if (!email || !email.includes("@")) {
      errors.push(`${label}: valid studentEmail is required.`);
    }

    const slug = String(pack?.slug ?? "").trim();
    if (!slug || slug.length > 120) {
      errors.push(`${label}: slug must be 1..120 characters.`);
    } else if (email) {
      const composite = `${email}::${slug.toLowerCase()}`;
      if (seenOwnerSlugs.has(composite)) {
        errors.push(`${label}: duplicate personal slug for ${email}.`);
      } else {
        seenOwnerSlugs.add(composite);
      }
    }

    if (!normalizeCefr(pack?.cefrLevel)) {
      errors.push(`${label}: invalid cefrLevel (${pack?.cefrLevel}).`);
    }

    const title = String(pack?.title ?? "").trim();
    if (!title || title.length > 200) {
      errors.push(`${label}: title must be 1..200 characters.`);
    }

    if (!Array.isArray(pack?.items) || pack.items.length === 0 || pack.items.length > 100) {
      errors.push(`${label}: personal deck must have 1..100 items.`);
      return;
    }

    const seenTexts = new Set();
    pack.items.forEach((item, itemIdx) => {
      const en = String(item?.englishText ?? "").trim();
      const vi = String(item?.vietnameseMeaning ?? "").trim();
      if (!en || en.length > 600) {
        errors.push(`${label}#${itemIdx + 1}: invalid englishText.`);
      } else if (seenTexts.has(normalizeEnglishKey(en))) {
        errors.push(`${label}#${itemIdx + 1}: duplicate englishText "${en}".`);
      } else {
        seenTexts.add(normalizeEnglishKey(en));
      }
      if (!vi || vi.length > 600) {
        errors.push(`${label}#${itemIdx + 1}: invalid vietnameseMeaning.`);
      }
      if (!Array.isArray(item?.focusWords) || item.focusWords.length === 0) {
        errors.push(`${label}#${itemIdx + 1}: focusWords cannot be empty.`);
      }
    });
  });

  return errors;
}

function nextItemIdStart(decks) {
  let maxId = 0;
  for (const deck of decks) {
    for (const item of deck.items ?? []) {
      if (Number.isInteger(item.id) && item.id > maxId) {
        maxId = item.id;
      }
    }
  }
  return maxId + 1;
}

/**
 * Appends deduplicated sentence items into an existing curated deck.
 */
export function appendItemsToDeck(decks, targetSlug, incomingItems) {
  const deck = decks.find(
    (d) => String(d.slug).toLowerCase() === String(targetSlug).trim().toLowerCase(),
  );
  if (!deck) {
    throw new Error(`Deck with slug "${targetSlug}" was not found.`);
  }
  if (!Array.isArray(incomingItems) || incomingItems.length === 0) {
    throw new Error("Incoming pack must be a non-empty JSON array of items.");
  }

  const existingTexts = new Set(
    deck.items.map((item) => normalizeEnglishKey(item.englishText)),
  );
  let nextId = nextItemIdStart(decks);
  let nextOrder =
    deck.items.reduce(
      (max, item) => Math.max(max, Number(item.orderIndex) || 0),
      0,
    ) + 1;

  let added = 0;
  let skipped = 0;

  for (const raw of incomingItems) {
    const englishText = String(raw?.englishText ?? "").trim();
    const key = normalizeEnglishKey(englishText);
    if (!englishText || existingTexts.has(key)) {
      skipped += 1;
      continue;
    }

    existingTexts.add(key);
    deck.items.push({
      id: Number.isInteger(raw?.id) && raw.id > 0 ? raw.id : nextId++,
      orderIndex: nextOrder++,
      englishText,
      vietnameseMeaning: String(raw?.vietnameseMeaning ?? "").trim(),
      ...(raw?.ipaTranscription
        ? { ipaTranscription: String(raw.ipaTranscription).trim() }
        : {}),
      ...(raw?.grammarNote ? { grammarNote: String(raw.grammarNote).trim() } : {}),
      defaultVoiceName: String(raw?.defaultVoiceName ?? "en-US-JennyNeural").trim(),
      difficultyRank: Number.isInteger(raw?.difficultyRank)
        ? Math.min(3, Math.max(1, raw.difficultyRank))
        : 1,
      focusWords: Array.isArray(raw?.focusWords) ? raw.focusWords : [],
    });
    added += 1;
  }

  return { decks, added, skipped, totalItems: deck.items.length };
}

/**
 * Adds a new curated deck (or array of decks) with sequential IDs and validates uniqueness.
 */
export function addCuratedDecks(decks, incomingDecks) {
  const toAdd = Array.isArray(incomingDecks) ? incomingDecks : [incomingDecks];
  if (toAdd.length === 0) {
    throw new Error("No decks provided.");
  }

  let nextDeckId =
    decks.reduce((max, d) => Math.max(max, Number(d.id) || 0), 0) + 1;
  let nextItemId = nextItemIdStart(decks);
  const existingSlugs = new Set(
    decks.map((d) => String(d.slug ?? "").trim().toLowerCase()),
  );

  let addedDecks = 0;
  for (const rawDeck of toAdd) {
    const slug = String(rawDeck?.slug ?? "").trim();
    if (!slug) {
      throw new Error("New deck must include a non-empty slug.");
    }
    if (existingSlugs.has(slug.toLowerCase())) {
      throw new Error(`Deck slug "${slug}" already exists.`);
    }
    existingSlugs.add(slug.toLowerCase());

    const items = (rawDeck.items ?? []).map((raw, idx) => ({
      id: nextItemId++,
      orderIndex: idx + 1,
      englishText: String(raw?.englishText ?? "").trim(),
      vietnameseMeaning: String(raw?.vietnameseMeaning ?? "").trim(),
      ...(raw?.ipaTranscription
        ? { ipaTranscription: String(raw.ipaTranscription).trim() }
        : {}),
      ...(raw?.grammarNote ? { grammarNote: String(raw.grammarNote).trim() } : {}),
      defaultVoiceName: String(raw?.defaultVoiceName ?? "en-US-JennyNeural").trim(),
      difficultyRank: Number.isInteger(raw?.difficultyRank)
        ? Math.min(3, Math.max(1, raw.difficultyRank))
        : 1,
      focusWords: Array.isArray(raw?.focusWords) ? raw.focusWords : [],
    }));

    decks.push({
      id: nextDeckId++,
      slug,
      title: String(rawDeck.title ?? "").trim(),
      ...(rawDeck.titleVi ? { titleVi: String(rawDeck.titleVi).trim() } : {}),
      description: String(rawDeck.description ?? "").trim(),
      ...(rawDeck.icon ? { icon: String(rawDeck.icon).trim() } : {}),
      category: String(rawDeck.category ?? "DailyLife").trim(),
      cefrLevel: normalizeCefr(rawDeck.cefrLevel) ?? "A2",
      topicTag: String(rawDeck.topicTag ?? rawDeck.category ?? "General").trim(),
      estimatedMinutes: Math.max(1, Number(rawDeck.estimatedMinutes) || 15),
      items,
    });
    addedDecks += 1;
  }

  return { decks, addedDecks };
}

/**
 * Adds or updates a personal user starter deck entry in PersonalStarterDecks.json.
 */
export function upsertPersonalPack(packs, studentEmail, packInput) {
  const email = String(studentEmail ?? "")
    .trim()
    .toLowerCase();
  const slug = String(packInput?.slug ?? "").trim();
  if (!email || !slug) {
    throw new Error("Both studentEmail and slug are required.");
  }

  const nextPack = {
    studentEmail: email,
    slug,
    title: String(packInput?.title ?? "").trim(),
    description: String(
      packInput?.description ??
        `Personal practice deck (${(packInput?.items ?? []).length} items).`,
    ).trim(),
    cefrLevel: normalizeCefr(packInput?.cefrLevel) ?? "A2",
    topicTag: String(packInput?.topicTag ?? "Custom").trim(),
    items: (packInput?.items ?? []).map((item, idx) => ({
      orderIndex: idx + 1,
      englishText: String(item?.englishText ?? "").trim(),
      vietnameseMeaning: String(item?.vietnameseMeaning ?? "").trim(),
      ...(item?.ipaTranscription
        ? { ipaTranscription: String(item.ipaTranscription).trim() }
        : {}),
      ...(item?.grammarNote
        ? { grammarNote: String(item.grammarNote).trim() }
        : {}),
      defaultVoiceName: String(
        item?.defaultVoiceName ?? "en-US-JennyNeural",
      ).trim(),
      difficultyRank: Number.isInteger(item?.difficultyRank)
        ? Math.min(3, Math.max(1, item.difficultyRank))
        : 1,
      focusWords: Array.isArray(item?.focusWords) ? item.focusWords : [],
    })),
  };

  const existingIdx = packs.findIndex(
    (p) =>
      String(p.studentEmail).toLowerCase() === email &&
      String(p.slug).toLowerCase() === slug.toLowerCase(),
  );

  if (existingIdx >= 0) {
    packs[existingIdx] = nextPack;
    return { packs, action: "updated" };
  }

  packs.push(nextPack);
  return { packs, action: "created" };
}

export function buildDeckStats(decks, personalPacks = []) {
  const byBand = {};
  let totalItems = 0;
  let totalFocusWords = 0;
  let itemsWithIpa = 0;

  const deckRows = decks.map((deck) => {
    const items = deck.items ?? [];
    const band = gradeBandForCefr(deck.cefrLevel);
    byBand[band] = (byBand[band] ?? 0) + items.length;
    totalItems += items.length;

    const focusSet = new Set();
    for (const item of items) {
      if (item.ipaTranscription) itemsWithIpa += 1;
      for (const fw of item.focusWords ?? []) {
        const token = normalizePlayableToken(fw.word);
        if (PLAYABLE_WORD_RE.test(token)) focusSet.add(token);
      }
    }
    totalFocusWords += focusSet.size;

    return {
      id: deck.id,
      slug: deck.slug,
      cefrLevel: deck.cefrLevel,
      gradeBand: band,
      category: deck.category,
      items: items.length,
      playableFocusWords: focusSet.size,
      title: deck.title,
    };
  });

  return {
    curatedDecks: decks.length,
    totalItems,
    totalPlayableFocusWords: totalFocusWords,
    ipaCoveragePct:
      totalItems > 0 ? Math.round((itemsWithIpa / totalItems) * 100) : 0,
    byBand,
    deckRows,
    personalDecks: personalPacks.length,
    personalItems: personalPacks.reduce(
      (sum, p) => sum + (p.items?.length ?? 0),
      0,
    ),
  };
}

function parseFlags(args) {
  const flags = {};
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = args[i + 1];
    if (next && !next.startsWith("--")) {
      flags[key] = next;
      i += 1;
    } else {
      flags[key] = true;
    }
  }
  return flags;
}

async function readJsonIfExists(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch (err) {
    if (err && err.code === "ENOENT") return fallback;
    throw err;
  }
}

async function main() {
  const [command = "stats", ...rest] = process.argv.slice(2);
  const flags = parseFlags(rest);
  const curatedPath = flags.curated || DEFAULT_CURATED_PATH;
  const personalPath = flags.personal || DEFAULT_PERSONAL_PATH;
  const dryRun = Boolean(flags["dry-run"]);

  const curatedDecks = await readJsonIfExists(curatedPath, []);
  const personalPacks = await readJsonIfExists(personalPath, []);

  if (command === "stats" || command === "audit-pack") {
    const stats = buildDeckStats(curatedDecks, personalPacks);
    console.log(
      `Curated Decks: ${stats.curatedDecks} | Total Items: ${stats.totalItems} | FocusWords: ${stats.totalPlayableFocusWords} | IPA: ${stats.ipaCoveragePct}%`,
    );
    console.log("By Grade Band:", stats.byBand);
    console.table(stats.deckRows);
    console.log(
      `Personal Starter Packs: ${stats.personalDecks} (${stats.personalItems} items)`,
    );
    if (command === "audit-pack") {
      const curatedReport = inspectCuratedDecks(curatedDecks);
      const personalErrors = personalPacks.length
        ? validatePersonalPacks(personalPacks)
        : [];
      const strict = Boolean(flags.strict);
      const hardErrors = [...curatedReport.errors, ...personalErrors];
      if (curatedReport.warnings.length > 0) {
        console.warn(
          `Content warnings (${curatedReport.warnings.length}):`,
        );
        curatedReport.warnings.slice(0, 15).forEach((w) => console.warn(` ! ${w}`));
      }
      if (hardErrors.length > 0 || (strict && curatedReport.warnings.length > 0)) {
        console.error(`Audit failed (${hardErrors.length} error(s), ${curatedReport.warnings.length} warning(s)).`);
        hardErrors.slice(0, 30).forEach((e) => console.error(` - ${e}`));
        process.exitCode = 1;
        return;
      }
      console.log("Schema check passed (use --strict to fail on legacy duplicate/rank warnings).");
    }
    return;
  }

  if (command === "validate") {
    const curatedReport = inspectCuratedDecks(curatedDecks);
    const personalErrors = personalPacks.length
      ? validatePersonalPacks(personalPacks)
      : [];
    const strict = Boolean(flags.strict);
    const hardErrors = [...curatedReport.errors, ...personalErrors];
    if (curatedReport.warnings.length > 0) {
      console.warn(`Quality warnings (${curatedReport.warnings.length}):`);
      curatedReport.warnings.slice(0, 10).forEach((w) => console.warn(` ! ${w}`));
    }
    if (hardErrors.length > 0 || (strict && curatedReport.warnings.length > 0)) {
      console.error(`Validation failed (${hardErrors.length} errors, ${curatedReport.warnings.length} warnings):`);
      hardErrors.slice(0, 40).forEach((e) => console.error(` - ${e}`));
      process.exitCode = 1;
      return;
    }
    console.log(
      `OK: ${curatedDecks.length} curated decks and ${personalPacks.length} personal packs passed schema validation.`,
    );
    return;
  }

  if (command === "append") {
    if (!flags.slug || !flags.file) {
      throw new Error("Usage: append --slug <deck-slug> --file <items.json> [--dry-run]");
    }
    const pack = JSON.parse(await fs.readFile(flags.file, "utf8"));
    const result = appendItemsToDeck(curatedDecks, flags.slug, pack);
    const errors = validateCuratedDecks(result.decks);
    if (errors.length > 0) {
      throw new Error(`Validation failed after append:\n${errors.slice(0, 10).join("\n")}`);
    }
    if (!dryRun) {
      await fs.writeFile(
        curatedPath,
        `${JSON.stringify(result.decks, null, 2)}\n`,
        "utf8",
      );
    }
    console.log(
      `${dryRun ? "[dry-run] " : ""}Appended ${result.added} items (skipped ${result.skipped} duplicates). Deck total: ${result.totalItems}.`,
    );
    return;
  }

  if (command === "add-deck") {
    if (!flags.file) {
      throw new Error("Usage: add-deck --file <deck.json> [--dry-run]");
    }
    const deckInput = JSON.parse(await fs.readFile(flags.file, "utf8"));
    const result = addCuratedDecks(curatedDecks, deckInput);
    const errors = validateCuratedDecks(result.decks);
    if (errors.length > 0) {
      throw new Error(`Validation failed after add-deck:\n${errors.slice(0, 10).join("\n")}`);
    }
    if (!dryRun) {
      await fs.writeFile(
        curatedPath,
        `${JSON.stringify(result.decks, null, 2)}\n`,
        "utf8",
      );
    }
    console.log(
      `${dryRun ? "[dry-run] " : ""}Added ${result.addedDecks} deck(s). Total curated decks: ${result.decks.length}.`,
    );
    return;
  }

  if (command === "add-personal") {
    if (!flags.student || !flags.file) {
      throw new Error(
        "Usage: add-personal --student <email> --file <pack.json> [--dry-run]",
      );
    }
    const packInput = JSON.parse(await fs.readFile(flags.file, "utf8"));
    const result = upsertPersonalPack(personalPacks, flags.student, packInput);
    const errors = validatePersonalPacks(result.packs);
    if (errors.length > 0) {
      throw new Error(`Personal pack validation failed:\n${errors.slice(0, 10).join("\n")}`);
    }
    if (!dryRun) {
      await fs.writeFile(
        personalPath,
        `${JSON.stringify(result.packs, null, 2)}\n`,
        "utf8",
      );
    }
    console.log(
      `${dryRun ? "[dry-run] " : ""}Personal pack ${result.action} for ${flags.student}. Total personal packs: ${result.packs.length}.`,
    );
    return;
  }

  throw new Error(
    `Unknown command "${command}". Expected: stats | validate | audit-pack | append | add-deck | add-personal`,
  );
}

const isDirectEntry =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectEntry) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
