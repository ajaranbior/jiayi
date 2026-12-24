// Writes content/glossary.json: pinyin and a short meaning for every word used in the stories.
// content/overrides.json wins over the dictionary. Usage: npm run glossary
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Gloss } from "../src/story.ts";
import { loadStories, root } from "./files.ts";

const url = "https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.min.json";
const cache = join(root, ".cache/hsk.json");
if (!existsSync(cache)) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Dictionary download failed: ${res.status}`);
  mkdirSync(join(root, ".cache"), { recursive: true });
  writeFileSync(cache, await res.text());
}
interface Entry { s: string; f: { i: { y: string }; m: string[] }[] }
const dictionary = new Map((JSON.parse(readFileSync(cache, "utf8")) as Entry[]).map((e) => [e.s, e]));
const overrides = JSON.parse(readFileSync(join(root, "content/overrides.json"), "utf8")) as Record<string, [string, string]>;

const glossary: Record<string, Gloss> = {};
const missing = new Set<string>();
for (const story of loadStories())
  for (const { text, isWord, isName } of story.paragraphs.flat()) {
    if (!isWord || isName || glossary[text]) continue;
    const own = overrides[text];
    const forms = dictionary.get(text)?.f ?? [];
    // Capitalised readings are surnames.
    const form = forms.find((f) => f.i.y[0] === f.i.y[0]?.toLowerCase()) ?? forms[0];
    if (own) glossary[text] = { pinyin: own[0], meaning: own[1] };
    else if (form) glossary[text] = { pinyin: form.i.y.replaceAll(" ", ""), meaning: form.m.slice(0, 3).join("; ") };
    else missing.add(text);
  }
if (missing.size) {
  console.error(`Not in the dictionary, add to content/overrides.json: ${[...missing].join(" ")}`);
  process.exitCode = 1;
}
const sorted = Object.fromEntries(Object.entries(glossary).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync(join(root, "content/glossary.json"), JSON.stringify(sorted, null, 1) + "\n");
console.log(`${Object.keys(sorted).length} words`);
if (process.argv.includes("--print")) for (const [w, g] of Object.entries(sorted)) console.log(w, g.pinyin, "|", g.meaning);
