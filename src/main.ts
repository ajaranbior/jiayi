import "./style.css";
import glossaryJson from "../content/glossary.json";
import { makeClassifier, measure, parseWordFile, type Status, type Words } from "./known.ts";
import { parseStory, textOf, type Gloss, type Sentence, type Story, type Token } from "./story.ts";

const files = import.meta.glob<string>("../content/stories/*.txt", { query: "?raw", import: "default", eager: true });
const stories = Object.entries(files).map(([path, raw]) => parseStory(path.split("/").pop()!.slice(0, -4), raw));
const glossary: Record<string, Gloss> = glossaryJson;

type Pinyin = "none" | "new" | "all";
const LABEL: Record<Status, string> = {
  known: "You know this word",
  learning: "You're still learning this word",
  guessable: "New word, but you know its characters",
  new: "New word",
};

function load<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(`jiayi.${key}`) ?? "null") as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}
const save = (key: string, value: unknown) => localStorage.setItem(`jiayi.${key}`, JSON.stringify(value));

let words = load<Words>("words", {});
let marks = load<Record<string, boolean>>("marks", {});
/** Names the reader has learned. Kept apart from marks: knowing 哈利 doesn't mean knowing 利. */
const knownNames = new Set(load<string[]>("names", []));
/** Last chapter opened in each story, counted from 0. */
const places = load<Record<string, number>>("places", {});
let pinyin = load<Pinyin>("pinyin", "new");
type Hanzi = "plain" | "song";
let hanzi = load<Hanzi>("hanzi", "plain");
document.documentElement.dataset.hanzi = hanzi;
type Theme = "light" | "dark";
let theme = load<Theme | null>("theme", null);
const systemDark = matchMedia("(prefers-color-scheme: dark)");
const isDark = () => (theme ?? (systemDark.matches ? "dark" : "light")) === "dark";
const hasWords = () => Object.keys(words).length + Object.keys(marks).length > 0;

const app = document.querySelector<HTMLElement>("#app")!;

type Child = Node | string | false | undefined;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: Child[]) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value as EventListener);
    else el.setAttribute(key, String(value));
  }
  el.append(...children.filter((c): c is Node | string => c !== false && c !== undefined));
  return el;
}
const zh = (text: string, cls = "zh") => h("span", { class: cls, lang: "zh-CN" }, text);

function speak(text: string) {
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "zh-CN";
  utterance.rate = 0.8;
  speechSynthesis.speak(utterance);
}

function themeButton() {
  return h("button", { onclick: () => {
    theme = isDark() ? "light" : "dark";
    save("theme", theme);
    document.documentElement.dataset.theme = theme;
    renderInPlace();
  } }, isDark() ? "Light mode" : "Dark mode");
}

const translation = (sentences: Sentence[]) => [
  h("p", { class: "sentence", lang: "zh-CN" }, sentences.map((s) => textOf(s.tokens)).join("")),
  h("p", {}, sentences.map((s) => s.english).join(" ")),
];

function openDialog(label: string, ...children: Child[]) {
  document.querySelector("dialog")?.remove();
  const dialog = h("dialog", { "aria-label": label }, ...children);
  dialog.addEventListener("click", (e) => e.target === dialog && dialog.close());
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
const closeDialog = () => document.querySelector("dialog")?.close();

function openWords(message = "") {
  const known = Object.values(words).filter((l) => l === "known").length;
  const marked = Object.keys(marks).length;
  const input = h("input", {
    type: "file", accept: ".json,application/json",
    onchange: async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        words = parseWordFile(await file.text());
        save("words", words);
        render();
        openWords("Loaded.");
      } catch (error) {
        openWords((error as Error).message);
      }
    },
  });
  openDialog("My words",
    h("h1", {}, "My words"),
    h("p", { role: "status" }, message),
    h("p", {}, known ? `${known} known words from your file` : "No word file loaded yet", marked ? `, ${marked} marked by you here.` : "."),
    h("p", { class: "soft" }, "Load known.json, or the learning progress export from Hanly. It stays in this browser and is never uploaded."),
    h("div", { class: "tools" },
      h("label", { class: "file primary" }, "Load word file", input),
      h("button", { onclick: closeDialog }, "Close")),
  );
}

function openWord(token: Token, story: Story, sentence?: Sentence) {
  const gloss = story.names[token.text] ?? glossary[token.text];
  const status = makeClassifier(words, marks)(token.text);
  const mark = (known: boolean) => {
    marks = { ...marks, [token.text]: known };
    save("marks", marks);
    closeDialog();
    renderInPlace();
  };
  const markName = () => {
    if (!knownNames.delete(token.text)) knownNames.add(token.text);
    save("names", [...knownNames]);
    closeDialog();
    renderInPlace();
  };
  const translated = h("div", { class: "translated" });
  if (sentence) {
    const show = h("button", { class: "plain link", onclick: () => translated.replaceChildren(...translation([sentence])) }, "Translate the whole sentence");
    translated.append(show);
  }
  openDialog(token.text,
    zh(token.text),
    h("p", {}, h("strong", {}, token.pinyin ?? gloss?.pinyin ?? "")),
    h("p", {}, gloss?.meaning ?? ""),
    h("p", { class: "soft" }, token.isName ? "Name" : LABEL[status]),
    sentence && translated,
    h("div", { class: "tools" },
      token.isName
        ? h("button", { class: "primary", onclick: markName }, knownNames.has(token.text) ? "Underline this name" : "I know this name")
        : (status === "known"
        ? h("button", { onclick: () => mark(false) }, "I don't know this")
        : h("button", { class: "primary", onclick: () => mark(true) }, "I know this")),
      h("button", { onclick: () => speak(token.text) }, "Listen"),
      h("button", { onclick: closeDialog }, "Close")),
  );
}

function library() {
  document.title = "加一 Jiayi";
  const classify = makeClassifier(words, marks);
  const rows = stories.map((story) => ({ story, fit: measure(story, classify) }));
  if (hasWords()) rows.sort((a, b) => b.fit.readable - a.fit.readable);
  app.append(
    h("header", { class: "bar" },
      h("div", { class: "brand" }, zh("加一", ""), h("small", {}, "Jiayi")),
      h("div", { class: "actions" }, themeButton(), h("button", { onclick: () => openWords() }, "My words"))),
    ...(hasWords() ? [] : [h("section", { class: "notice" },
      h("p", {}, "Load the words you know, and each story will show you which ones are new."),
      h("button", { class: "primary", onclick: () => openWords() }, "Load my words"))]),
    h("ul", { class: "stories" }, ...rows.map(({ story, fit }) =>
      h("li", {}, h("a", { href: `#/${story.id}/${(places[story.id] ?? 0) + 1}` },
        zh(story.title),
        h("div", {}, story.english, h("span", { class: "soft" }, ` · ${story.world}`)),
        h("p", { class: "soft" }, story.summary),
        story.chapters.length > 1 && h("div", {}, `${story.chapters.length} chapters`, places[story.id] ? `, you're on ${places[story.id]! + 1}` : ""),
        h("div", { class: "fit" }, hasWords()
          ? `${Math.round(fit.readable * 100)}% readable, ${fit.byStatus.new.length} new ${fit.byStatus.new.length === 1 ? "word" : "words"}, ${fit.total} in total`
          : `${fit.total} words`))))),
  );
}

function reader(story: Story, at: number) {
  const chapter = story.chapters[at]!;
  const many = story.chapters.length > 1;
  places[story.id] = at;
  save("places", places);
  const go = (to: number) => (location.hash = `#/${story.id}/${to + 1}`);
  document.title = `${story.title} · Jiayi`;
  const classify = makeClassifier(words, marks);
  const fit = measure(chapter, classify);
  const personal = hasWords();
  const tokens: { token: Token; sentence: Sentence }[] = [];
  const sentences: Sentence[] = [];

  const word = (token: Token, sentence: Sentence): Node | string => {
    if (!token.isWord) return token.text;
    const status = token.isName ? (knownNames.has(token.text) ? "known" : "name") : personal ? classify(token.text) : "known";
    const gloss = story.names[token.text] ?? glossary[token.text];
    const showPinyin = pinyin === "all" || (pinyin === "new" && (status === "new" || status === "learning"));
    const index = tokens.push({ token, sentence }) - 1;
    return h("span", { class: `w ${status}`, role: "button", tabindex: 0, "data-i": index },
      showPinyin ? h("ruby", {}, token.text, h("rt", {}, token.pinyin ?? gloss?.pinyin ?? "")) : token.text);
  };
  const open = (target: EventTarget | null) => {
    if (!getSelection()?.isCollapsed) return false; // the reader is selecting, not tapping
    const el = (target as Element | null)?.closest<HTMLElement>("[data-i]");
    if (el) {
      const { token, sentence } = tokens[Number(el.dataset.i)]!;
      openWord(token, story, sentence);
    }
    return Boolean(el);
  };
  const select = h("select", { onchange: () => {
    pinyin = select.value as Pinyin;
    save("pinyin", pinyin);
    renderInPlace();
  } }, ...([["none", "Off"], ["new", "New words"], ["all", "All words"]] as const).map(([v, label]) => h("option", { value: v }, label)));
  select.value = pinyin;

  const hanziSelect = h("select", { onchange: () => {
    hanzi = hanziSelect.value as Hanzi;
    save("hanzi", hanzi);
    document.documentElement.dataset.hanzi = hanzi;
  } }, h("option", { value: "plain" }, "Standard"), h("option", { value: "song" }, "Book (Songti)"));
  hanziSelect.value = hanzi;
  const chapterSelect = h("select", { "aria-label": "Chapter", onchange: () => go(Number(chapterSelect.value)) },
    ...story.chapters.map((c, i) => h("option", { value: i }, `${i + 1}. ${c.title} · ${c.english}`)));
  chapterSelect.value = String(at);

  const freshList = [...fit.byStatus.new, ...fit.byStatus.learning];
  app.append(
    h("header", { class: "bar" },
      h("button", { class: "plain", onclick: () => (location.hash = "") }, "← Stories"),
      h("div", { class: "actions" }, themeButton(), h("button", { onclick: () => openWords() }, "My words"))),
    h("h1", { lang: "zh-CN" }, story.title),
    h("p", { class: "soft" }, `${story.english} · ${story.world}`),
    ...(many ? [chapterSelect] : []),
    h("div", { class: "tools" },
      h("label", { class: "seg" }, "Pinyin", select),
      h("label", { class: "seg" }, "Hanzi", hanziSelect),
      h("button", { onclick: () => speechSynthesis.speaking
        ? speechSynthesis.cancel()
        : speak(chapter.paragraphs.map((p) => p.map((s) => textOf(s.tokens)).join("")).join("\n")) }, "Listen / stop")),
    personal
      ? h("div", { class: "key" }, h("span", { class: "new" }, "New"), h("span", { class: "learning" }, "Learning"), h("span", { class: "guessable" }, "New, known characters"), h("span", { class: "name" }, "Name"))
      : h("section", { class: "notice" },
          h("p", {}, "Nothing is highlighted yet, because this browser doesn't have your word list."),
          h("button", { class: "primary", onclick: () => openWords() }, "Load my words")),
    h("p", { class: "soft" }, `${personal ? "" : "Names are underlined. "}Tap a word for its meaning. Select a sentence for its translation.`),
    h("div", { class: "spread" }, h("article", {
      class: pinyin === "none" ? "text" : "text ruby", lang: "zh-CN",
      onclick: (e: Event) => open(e.target),
      onkeydown: (e: KeyboardEvent) => { if ((e.key === "Enter" || e.key === " ") && open(e.target)) e.preventDefault(); },
    }, ...chapter.paragraphs.map((p) => h("p", {}, ...p.map((s) =>
      h("span", { "data-s": sentences.push(s) - 1 }, ...s.tokens.map((t) => word(t, s))))))),
    personal && freshList.length > 0 && h("aside", {},
      h("h2", {}, many ? "Words to learn in this chapter" : "Words to learn from this story"),
      h("ul", { class: "list" }, ...freshList.map((text) =>
        h("li", {}, h("button", { onclick: () => openWord({ text, isWord: true, isName: false }, story) },
          zh(text), h("span", {}, h("strong", {}, glossary[text]?.pinyin ?? ""), ` ${glossary[text]?.meaning ?? ""}`))))),
    )),
  );

  if (many) app.append(h("nav", { class: "bar chapters", "aria-label": "Chapters" },
    at > 0 ? h("button", { onclick: () => go(at - 1) }, "Previous chapter") : h("span"),
    at < story.chapters.length - 1 && h("button", { class: "primary", onclick: () => go(at + 1) }, "Next chapter")));

  selected = () => {
    const selection = getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return [];
    const range = selection.getRangeAt(0);
    return [...app.querySelectorAll<HTMLElement>("[data-s]")]
      .filter((el) => {
        // Touching only a sentence's edge doesn't count as selecting it.
        const inside = document.createRange();
        inside.selectNodeContents(el);
        return range.compareBoundaryPoints(Range.END_TO_START, inside) < 0 && range.compareBoundaryPoints(Range.START_TO_END, inside) > 0;
      })
      .map((el) => sentences[Number(el.dataset.s)]!);
  };
}

/** The sentences touched by the current text selection; set by the reader. */
let selected: () => Sentence[] = () => [];
const panel = h("div", { class: "panel", role: "status", hidden: "" });
document.body.append(panel);
document.addEventListener("selectionchange", () => {
  if (document.querySelector("dialog")) return;
  const sentences = selected();
  panel.hidden = !sentences.length;
  if (!sentences.length) return;
  panel.replaceChildren(...translation(sentences));
  // Stay out of the way of the text being selected.
  const box = getSelection()!.getRangeAt(0).getBoundingClientRect();
  panel.classList.toggle("top", (box.top + box.bottom) / 2 > innerHeight / 2);
});

function renderInPlace() {
  const top = scrollY;
  render();
  scrollTo(0, top);
}

function render() {
  selected = () => [];
  panel.hidden = true;
  app.replaceChildren();
  const [, id, number] = location.hash.split("/");
  const story = stories.find((s) => s.id === id);
  if (story) reader(story, Math.min(Math.max(Number(number) || 1, 1), story.chapters.length) - 1);
  else library();
}
systemDark.addEventListener("change", renderInPlace);
addEventListener("hashchange", () => {
  speechSynthesis.cancel();
  closeDialog();
  render();
  scrollTo(0, 0);
});
render();
