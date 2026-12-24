# 加一 Jiayi

*Jiā yī* means "plus one", as in n+1. A reader for short Chinese stories that highlights exactly the words **you** don't know yet.

- New words are highlighted. Words you are still learning, and new words made of characters you know, are marked differently.
- Names have a solid underline until you mark them as known.
- Tap a word for pinyin and meaning, or to mark it known or unknown.
- Stories are sorted by how well they fit your vocabulary.
- Your word list stays in your browser. It is not part of this repository or the site.

- Select a sentence, or tap a word and choose *Translate the whole sentence*, to see it in English.

## Your words

1. Export *learning progress* from Hanly, and optionally your vocabulary from Skritter (TSV), into this folder.
2. Open Anki with AnkiConnect installed.
3. `npm run sync` writes `known.json` (gitignored). Set `ANKI_DECKS="Deck A,Deck B"` to use other decks.
4. On the site, open **My words** and load `known.json`. A raw Hanly export works too.

In Claude Code, `/refresh-words` walks through this.

## Writing a story

Add `content/stories/<id>.txt`: a header, then one paragraph per line with **spaces between words**. Under each paragraph, a line starting with `>` holds its translation, with ` | ` between sentences; the tests fail if the counts differ. Longer stories are split with `# 中文 | English` chapter headings; aim for about 2,000 words that keep reusing the same few new ones. List names as `name: 哈利|Hālì|Harry`. For a reading that differs from the glossary, write `着|zháo`.

```
npm run fit        # how well each story fits known.json
npm run glossary   # rebuild pinyin and meanings; fix bad ones in content/overrides.json
npm test
npm run dev
```

Pushing to `main` tests, builds and deploys to GitHub Pages.

## Credits

Most definitions come from [complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary) (MIT), which draws on [CC-CEDICT](https://cc-cedict.org) (CC BY-SA 4.0).

The stories are unofficial, non-commercial fan fiction in original wording. Harry Potter, Narnia and My Little Pony belong to their respective owners, who are not affiliated with this project.
