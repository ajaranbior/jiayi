import { isHan, wordsOf, type Chapter, type Story } from "./story.ts";

export type Level = "known" | "learning";
export type Words = Record<string, Level>;

/**
 * known      studied
 * learning   met in Hanly or Anki, not solid yet
 * guessable  never studied as a word, but every character in it is known
 * new        has at least one unknown character
 */
export type Status = Level | "guessable" | "new";

export const KNOWN_FROM = 0.5;
export const LEARNING_FROM = 0.2;

export function parseHanly(json: Record<string, unknown>): Words {
  const words: Words = {};
  for (const [key, value] of Object.entries(json)) {
    // Items without a "_reverse" twin are components (氵, 亻), not words.
    if (key.endsWith("_reverse") || !(`${key}_reverse` in json)) continue;
    const progress = (value as { progressPercent?: unknown } | null)?.progressPercent;
    if (typeof progress !== "number") continue;
    if (progress >= KNOWN_FROM) words[key] = "known";
    else if (progress >= LEARNING_FROM) words[key] = "learning";
  }
  return words;
}

/** Skritter's TSV has no progress, so every exported word counts as known. */
export function parseSkritter(tsv: string): Words {
  const words: Words = {};
  for (const line of tsv.split(/\r?\n/)) {
    const word = line.split("\t")[0]!.trim();
    if (/^\p{Script=Han}+$/u.test(word)) words[word] = "known";
  }
  return words;
}

/** Accepts the combined file from `npm run sync`, or a raw Hanly export. */
export function parseWordFile(text: string): Words {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("That file isn't valid JSON.");
  }
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("That file isn't a word list.");
  let words: Words;
  if ("jiayi" in json && "words" in json) {
    words = {};
    for (const [word, level] of Object.entries(json.words as object)) {
      if (level === "known" || level === "learning") words[word] = level;
    }
  } else words = parseHanly(json as Record<string, unknown>);
  if (!Object.keys(words).length) throw new Error("No studied words found. Use known.json or Hanly's learning progress export.");
  return words;
}

export function merge(...lists: Words[]): Words {
  const out: Words = {};
  for (const list of lists)
    for (const [word, level] of Object.entries(list)) if (out[word] !== "known") out[word] = level;
  return out;
}

/** `marks` are the reader's own corrections and always win. */
export function makeClassifier(words: Words, marks: Record<string, boolean> = {}) {
  const chars = new Set<string>();
  const isKnown = (w: string) => marks[w] ?? words[w] === "known";
  for (const w of new Set([...Object.keys(words), ...Object.keys(marks)]))
    if (isKnown(w)) for (const c of w) chars.add(c);
  return (word: string): Status => {
    if (word in marks) return marks[word] ? "known" : "new";
    if (words[word]) return words[word];
    return [...word].filter(isHan).every((c) => chars.has(c)) ? "guessable" : "new";
  };
}

export interface Fit {
  total: number;
  /** Share of running words that are not new, 0 to 1. Names are left out. */
  readable: number;
  byStatus: Record<Status, string[]>;
}

export function measure(part: Story | Chapter, classify: (word: string) => Status): Fit {
  const sets: Record<Status, Set<string>> = { known: new Set(), learning: new Set(), guessable: new Set(), new: new Set() };
  let total = 0;
  let fresh = 0;
  for (const token of wordsOf(part)) {
    if (token.isName) continue;
    const status = classify(token.text);
    sets[status].add(token.text);
    total++;
    if (status === "new") fresh++;
  }
  return {
    total,
    readable: total ? 1 - fresh / total : 1,
    byStatus: { known: [...sets.known], learning: [...sets.learning], guessable: [...sets.guessable], new: [...sets.new] },
  };
}
