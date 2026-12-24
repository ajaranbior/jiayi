import "./style.css";
import glossaryJson from "../content/glossary.json";
import { makeClassifier, measure, parseWordFile, type Status, type Words } from "./known.ts";
import { parseStory, type Gloss, type Story, type Token } from "./story.ts";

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
let pinyin = load<Pinyin>("pinyin", "new");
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

function openWord(token: Token, story: Story) {
  const gloss = story.names[token.text] ?? glossary[token.text];
  const status = makeClassifier(words, marks)(token.text);
  const mark = (known: boolean) => {
    marks = { ...marks, [token.text]: known };
    save("marks", marks);
    closeDialog();
    const top = scrollY;
    render();
    scrollTo(0, top);
  };
  openDialog(token.text,
    zh(token.text),
    h("p", {}, h("strong", {}, token.pinyin ?? gloss?.pinyin ?? "")),
    h("p", {}, gloss?.meaning ?? ""),
    h("p", { class: "soft" }, token.isName ? "Name" : LABEL[status]),
    h("div", { class: "tools" },
      !token.isName && (status === "known"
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
      h("button", { onclick: () => openWords() }, "My words")),
    ...(hasWords() ? [] : [h("section", { class: "notice" },
      h("p", {}, "Load the words you know, and each story will show you which ones are new."),
      h("button", { class: "primary", onclick: () => openWords() }, "Load my words"))]),
    h("ul", { class: "stories" }, ...rows.map(({ story, fit }) =>
      h("li", {}, h("a", { href: `#/${story.id}` },
        zh(story.title),
        h("div", {}, story.english, h("span", { class: "soft" }, ` · ${story.world}`)),
        h("p", { class: "soft" }, story.summary),
        h("div", { class: "fit" }, hasWords()
          ? `${Math.round(fit.readable * 100)}% readable, ${fit.byStatus.new.length} new words`
          : `${fit.total} words`))))),
  );
}

function reader(story: Story) {
  document.title = `${story.title} · Jiayi`;
  const classify = makeClassifier(words, marks);
  const fit = measure(story, classify);
  const personal = hasWords();
  const tokens: Token[] = [];

  const word = (token: Token): Node | string => {
    if (!token.isWord) return token.text;
    const status = personal && !token.isName ? classify(token.text) : "known";
    const gloss = story.names[token.text] ?? glossary[token.text];
    const showPinyin = pinyin === "all" || (pinyin === "new" && (status === "new" || status === "learning"));
    const index = tokens.push(token) - 1;
    return h("span", { class: `w ${status}`, role: "button", tabindex: 0, "data-i": index },
      showPinyin ? h("ruby", {}, token.text, h("rt", {}, token.pinyin ?? gloss?.pinyin ?? "")) : token.text);
  };
  const open = (target: EventTarget | null) => {
    const el = (target as Element | null)?.closest<HTMLElement>("[data-i]");
    if (el) openWord(tokens[Number(el.dataset.i)]!, story);
    return Boolean(el);
  };
  const select = h("select", { onchange: () => {
    pinyin = select.value as Pinyin;
    save("pinyin", pinyin);
    const top = scrollY;
    render();
    scrollTo(0, top);
  } }, ...([["none", "Off"], ["new", "New words"], ["all", "All words"]] as const).map(([v, label]) => h("option", { value: v }, label)));
  select.value = pinyin;

  const freshList = [...fit.byStatus.new, ...fit.byStatus.learning];
  app.append(
    h("header", { class: "bar" },
      h("button", { class: "plain", onclick: () => (location.hash = "") }, "← Stories"),
      h("button", { onclick: () => openWords() }, "My words")),
    h("h1", { lang: "zh-CN" }, story.title),
    h("p", { class: "soft" }, `${story.english} · ${story.world}`),
    h("div", { class: "tools" },
      h("label", { class: "seg" }, "Pinyin", select),
      h("button", { onclick: () => speechSynthesis.speaking
        ? speechSynthesis.cancel()
        : speak(story.paragraphs.map((p) => p.map((t) => t.text).join("")).join("\n")) }, "Listen / stop")),
    personal
      ? h("div", { class: "key" }, h("span", { class: "new" }, "New"), h("span", { class: "learning" }, "Learning"), h("span", { class: "guessable" }, "New, known characters"))
      : h("p", { class: "soft" }, "Tap any word for its meaning. Load your words to see which are new."),
    h("div", { class: "spread" }, h("article", {
      class: pinyin === "none" ? "text" : "text ruby", lang: "zh-CN",
      onclick: (e: Event) => open(e.target),
      onkeydown: (e: KeyboardEvent) => { if ((e.key === "Enter" || e.key === " ") && open(e.target)) e.preventDefault(); },
    }, ...story.paragraphs.map((p) => h("p", {}, ...p.map(word)))),
    personal && freshList.length > 0 && h("aside", {},
      h("h2", {}, "Words to learn from this story"),
      h("ul", { class: "list" }, ...freshList.map((text) =>
        h("li", {}, h("button", { onclick: () => openWord({ text, isWord: true, isName: false }, story) },
          zh(text), h("span", {}, h("strong", {}, glossary[text]?.pinyin ?? ""), ` ${glossary[text]?.meaning ?? ""}`))))),
    )),
  );
}

function render() {
  app.replaceChildren();
  const story = stories.find((s) => `#/${s.id}` === location.hash);
  if (story) reader(story);
  else library();
}
addEventListener("hashchange", () => {
  speechSynthesis.cancel();
  closeDialog();
  render();
  scrollTo(0, 0);
});
render();
