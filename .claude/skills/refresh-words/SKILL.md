---
name: refresh-words
description: Refresh the reader's known Chinese words from Hanly, Skritter and Anki, then report what changed and how well each story fits. Use when the user says they have learned more words, exported Hanly or Skritter again, or wants to refresh or sync their knowledge.
---

# Refresh known words

`known.json` and the app exports are personal and gitignored. This repo is public: never commit them or paste the word list into a tracked file.

1. **Hanly.** Check the date in the newest `learning_progress_export_*.json` in the project root. If it is not from today, ask the user whether to continue with it or export a new one from the Hanly app and AirDrop it here. The script uses the newest file; leave old ones alone.
2. **Skritter.** Same check for `skritter-export-*.tsv`. It has no progress scores, so every word in it counts as known.
3. **Anki.** It must be open with AnkiConnect (port 8765). The script only reads. If it cannot connect, ask the user to open Anki; it leaves `known.json` untouched on failure.
4. Copy the current `known.json` to the scratchpad, if there is one, then run `npm run sync`.
5. Compare the two files: how many words became known, with a few examples. If the known count fell, say so and find out why before going on.
6. Run `npm run fit` and report the readable share of each story. Under about 90% is hard going; over 98% teaches little.
7. Tell the user to load the new `known.json` in the site under **My words** on each device (AirDrop it to the iPhone). The site cannot see the file by itself. Their "I know this" marks are kept.
