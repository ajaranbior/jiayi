// How well does each story fit known.json? Usage: npm run fit
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { makeClassifier, measure, parseWordFile } from "../src/known.ts";
import { wordsOf } from "../src/story.ts";
import { loadStories, root } from "./files.ts";

const file = join(root, "known.json");
if (!existsSync(file)) {
  console.error("No known.json yet. Run: npm run sync");
  process.exit(1);
}
const classify = makeClassifier(parseWordFile(readFileSync(file, "utf8")));
for (const story of loadStories()) {
  const { total, readable, byStatus } = measure(story, classify);
  const times = (word: string) => wordsOf(story).filter((t) => t.text === word).length;
  console.log(`\n${story.title} (${story.id}): ${total} words, ${(readable * 100).toFixed(1)}% readable`);
  console.log(`  new:       ${byStatus.new.map((w) => `${w}×${times(w)}`).join(" ")}\n  learning:  ${byStatus.learning.join(" ")}\n  guessable: ${byStatus.guessable.join(" ")}`);
}
