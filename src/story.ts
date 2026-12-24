// Stories are plain text, already split into words by spaces, so the app never has to guess
// word boundaries. See README "Writing a story".

export interface Token {
  text: string;
  isWord: boolean;
  isName: boolean;
  /** Reading that applies only here, written in the story as 得|děi */
  pinyin?: string;
}

export interface Sentence {
  tokens: Token[];
  english: string;
}

export interface Gloss {
  pinyin: string;
  meaning: string;
}

export interface Chapter {
  title: string;
  english: string;
  paragraphs: Sentence[][];
}

export interface Story {
  id: string;
  title: string;
  english: string;
  world: string;
  summary: string;
  names: Record<string, Gloss>;
  /** A story without chapter headings has one chapter with the story's own title. */
  chapters: Chapter[];
}

const HAN = /\p{Script=Han}/u;
export const isHan = (ch: string) => HAN.test(ch);

export const sentencesOf = (part: Story | Chapter): Sentence[] =>
  ("chapters" in part ? part.chapters : [part]).flatMap((c) => c.paragraphs.flat());
export const wordsOf = (part: Story | Chapter): Token[] =>
  sentencesOf(part).flatMap((s) => s.tokens).filter((t) => t.isWord);
export const textOf = (tokens: Token[]) => tokens.map((t) => t.text).join("");

/**
 * Splits after 。！？ and any closing quote. Speech followed by "she said" stays one sentence:
 * “你好！”她说。
 */
export function splitSentences(tokens: Token[]): Token[][] {
  const out: Token[][] = [];
  let current: Token[] = [];
  tokens.forEach((token, i) => {
    current.push(token);
    const next = tokens[i + 1]?.text;
    if (next !== undefined && "！？”’".includes(next)) return;
    const tail = /[。！？]([”’]*)$/.exec(textOf(current));
    if (tail && (!tail[1] || next === undefined || next === "“")) {
      out.push(current);
      current = [];
    }
  });
  if (current.length) out.push(current);
  return out;
}

export function parseStory(id: string, raw: string): Story {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(raw.replace(/\r\n/g, "\n"));
  if (!match) throw new Error(`${id}: missing the --- header`);
  const meta: Record<string, string> = {};
  const names: Record<string, Gloss> = {};
  for (const line of match[1]!.split("\n")) {
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    if (key === "name") {
      const [word, pinyin, meaning] = value.split("|").map((s) => s.trim());
      if (!word || !pinyin || !meaning) throw new Error(`${id}: bad name line "${line}"`);
      names[word] = { pinyin, meaning };
    } else meta[key] = value;
  }
  for (const key of ["title", "english", "world", "summary"]) {
    if (!meta[key]) throw new Error(`${id}: header needs "${key}"`);
  }
  const chapters: Chapter[] = [];
  for (const line of match[2]!.split("\n").map((l) => l.trim()).filter(Boolean)) {
    if (line.startsWith("#")) {
      const [title, english] = line.slice(1).split("|").map((s) => s.trim());
      if (!title || !english) throw new Error(`${id}: a chapter needs "# 中文 | English", got "${line}"`);
      chapters.push({ title, english, paragraphs: [] });
      continue;
    }
    if (!chapters.length) chapters.push({ title: meta.title!, english: meta.english!, paragraphs: [] });
    const { paragraphs } = chapters.at(-1)!;
    if (line.startsWith(">")) {
      const english = line.slice(1).split("|").map((s) => s.trim());
      const sentences = paragraphs.at(-1) ?? [];
      if (english.length !== sentences.length) {
        throw new Error(`${id}: ${sentences.length} sentences but ${english.length} translations at "${line}"`);
      }
      sentences.forEach((s, i) => (s.english = english[i]!));
      continue;
    }
    const tokens = line.split(/\s+/).map((part): Token => {
      const [text = "", pinyin] = part.split("|");
      return { text, isWord: [...text].some(isHan), isName: text in names, ...(pinyin ? { pinyin } : {}) };
    });
    paragraphs.push(splitSentences(tokens).map((t) => ({ tokens: t, english: "" })));
  }
  return {
    id, names, chapters,
    title: meta.title!, english: meta.english!, world: meta.world!, summary: meta.summary!,
  };
}
