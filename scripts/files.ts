import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseStory } from "../src/story.ts";

export const root = join(import.meta.dirname, "..");
const dir = join(root, "content/stories");
export const loadStories = () =>
  readdirSync(dir).filter((f) => f.endsWith(".txt")).sort()
    .map((f) => parseStory(f.slice(0, -4), readFileSync(join(dir, f), "utf8")));
