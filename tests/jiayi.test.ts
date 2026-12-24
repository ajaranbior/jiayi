import { expect, test } from "vitest";
import glossaryJson from "../content/glossary.json";
import { loadStories } from "../scripts/files.ts";
import { makeClassifier, measure, merge, parseHanly, parseSkritter, parseWordFile } from "../src/known.ts";
import { parseStory, type Gloss } from "../src/story.ts";

const item = (progressPercent: number) => ({ progressPercent, learningStatus: "learningInProgress" });

test("Hanly: components are skipped and progress is graded", () => {
  expect(parseHanly({ 氵: item(0.9), 水: item(0.7), 水_reverse: item(0), 雪: item(0.3), 雪_reverse: item(0), 泉: item(0.1), 泉_reverse: item(0) }))
    .toEqual({ 水: "known", 雪: "learning" });
});

test("word files: both formats load, anything else is refused", () => {
  expect(parseWordFile('{"jiayi":1,"words":{"水":"known","火":"nonsense"}}')).toEqual({ 水: "known" });
  expect(parseWordFile(JSON.stringify({ 水: item(0.7), 水_reverse: item(0) }))).toEqual({ 水: "known" });
  for (const bad of ["nope", "[]", "null", "{}"]) expect(() => parseWordFile(bad)).toThrow();
});

test("Skritter: takes the first column", () => {
  expect(parseSkritter("床\t床\tchuang2\tbed\r\n老师\t老师\tlao3shi1\tteacher\n\n")).toEqual({ 床: "known", 老师: "known" });
});

test("merge keeps the stronger level", () => {
  expect(merge({ 雪: "learning", 水: "known" }, { 雪: "known", 水: "learning" })).toEqual({ 雪: "known", 水: "known" });
});

test("classification, including the reader's own marks", () => {
  const classify = makeClassifier({ 大: "known", 雨: "known", 雪: "learning", 茶: "known" }, { 猫: true, 茶: false });
  expect(["大", "雪", "大雨", "大猫", "茶", "大茶", "狗"].map(classify))
    .toEqual(["known", "learning", "guessable", "guessable", "new", "new", "new"]);
});

test("fit ignores names and punctuation", () => {
  const story = parseStory("x", "---\ntitle: 一\nenglish: a\nworld: b\nsummary: c\nname: 哈利|Hālì|Harry\n---\n哈利 喝 茶 。\n");
  const fit = measure(story, makeClassifier({ 喝: "known" }));
  expect(fit.total).toBe(2);
  expect(fit.readable).toBe(0.5);
  expect(fit.byStatus.new).toEqual(["茶"]);
});

const glossary: Record<string, Gloss> = glossaryJson;
test.each(loadStories().map((s) => [s.id, s] as const))("%s: every word has pinyin and a meaning", (_, story) => {
  const missing = story.paragraphs.flat().filter((t) => t.isWord && !t.isName && !(glossary[t.text]?.pinyin && glossary[t.text]?.meaning));
  expect(missing.map((t) => t.text)).toEqual([]);
});
