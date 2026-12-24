// Combines the newest Hanly and Skritter exports in the project root with reviewed Anki cards into known.json.
// Read-only towards Anki. Usage: npm run sync   (ANKI_DECKS="HSK 1,Mandarin" to change decks)
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { merge, parseHanly, parseSkritter, type Words } from "../src/known.ts";
import { root } from "./files.ts";

const decks = (process.env.ANKI_DECKS ?? "HSK 1,Mandarin").split(",").map((d) => d.trim());
const KNOWN_INTERVAL_DAYS = 7;

interface Card { interval: number; type: number; fields: Record<string, { value: string }> }

async function anki<T>(action: string, params: object): Promise<T> {
  const res = await fetch("http://127.0.0.1:8765", {
    method: "POST", body: JSON.stringify({ action, version: 6, params }), signal: AbortSignal.timeout(30_000),
  });
  const { result, error } = (await res.json()) as { result: T; error: string | null };
  if (error) throw new Error(`AnkiConnect: ${error}`);
  return result;
}

const segmenter = new Intl.Segmenter("zh", { granularity: "word" });
function wordsIn(card: Card): string[] {
  const raw = (card.fields.Word ?? card.fields.Hanzi)?.value ?? "";
  const text = raw.replace(/<[^>]*>|&nbsp;/g, " ").trim();
  if (card.fields.Word) return text.match(/^\p{Script=Han}+/u)?.slice(0, 1) ?? [];
  if (/^\p{Script=Han}{1,4}$/u.test(text)) return [text];
  // The HSK deck also has whole sentences: a reviewed one vouches for its words.
  return [...segmenter.segment(text)].map((s) => s.segment).filter((s) => /^\p{Script=Han}+$/u.test(s));
}

async function fromAnki(): Promise<Words> {
  const query = decks.map((d) => `"deck:${d}"`).join(" OR ");
  const ids = await anki<number[]>("findCards", { query });
  const cards = await anki<Card[]>("cardsInfo", { cards: ids });
  const words: Words = {};
  for (const card of cards) {
    if (card.interval < 1 || card.type < 2) continue; // never graduated
    for (const word of wordsIn(card))
      if (words[word] !== "known") words[word] = card.interval >= KNOWN_INTERVAL_DAYS ? "known" : "learning";
  }
  return words;
}

// Both apps put the date in the file name, so the last one is the newest.
function newest(app: string, pattern: RegExp, parse: (text: string) => Words): Words {
  const file = readdirSync(root).filter((f) => pattern.test(f)).sort().at(-1);
  if (!file) console.warn(`No ${app} export found in the project root.`);
  return file ? parse(readFileSync(join(root, file), "utf8")) : {};
}
const hanly = newest("Hanly", /^learning_progress_export.*\.json$/, (t) => parseHanly(JSON.parse(t)));
const skritter = newest("Skritter", /^skritter-export.*\.tsv$/, parseSkritter);
let fromCards: Words = {};
try {
  fromCards = await fromAnki();
} catch (error) {
  console.error(`Could not read Anki, so known.json was left alone. Is Anki open?\n${error}`);
  process.exit(1);
}
const words = merge(hanly, skritter, fromCards);
writeFileSync(join(root, "known.json"), JSON.stringify({ jiayi: 1, words }));
const count = (w: Words) => `${Object.values(w).filter((l) => l === "known").length} known, ${Object.values(w).filter((l) => l === "learning").length} learning`;
console.log(`Hanly:    ${count(hanly)}\nSkritter: ${count(skritter)}\nAnki:     ${count(fromCards)}\nTotal:    ${count(words)} -> known.json`);
