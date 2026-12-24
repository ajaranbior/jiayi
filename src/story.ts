// Stories are plain text, already split into words by spaces, so the app never has to guess
// word boundaries. See README "Writing a story".

export interface Token {
  text: string;
  isWord: boolean;
  isName: boolean;
  /** Reading that applies only here, written in the story as 得|děi */
  pinyin?: string;
}

export interface Gloss {
  pinyin: string;
  meaning: string;
}

export interface Story {
  id: string;
  title: string;
  english: string;
  world: string;
  summary: string;
  names: Record<string, Gloss>;
  paragraphs: Token[][];
}

const HAN = /\p{Script=Han}/u;
export const isHan = (ch: string) => HAN.test(ch);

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
  const paragraphs = match[2]!
    .split("\n")
    .filter((line) => line.trim())
    .map((line) =>
      line.trim().split(/\s+/).map((part): Token => {
        const [text = "", pinyin] = part.split("|");
        return { text, isWord: [...text].some(isHan), isName: text in names, ...(pinyin ? { pinyin } : {}) };
      }),
    );
  return {
    id, names, paragraphs,
    title: meta.title!, english: meta.english!, world: meta.world!, summary: meta.summary!,
  };
}
