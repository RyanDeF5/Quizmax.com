# Quizmax

Quizmax is a personal study app written in JavaScript and React. The home feed, flashcard editor, set detail, and Learn question and feedback layouts follow the supplied screenshots. The starter library includes a 38-card Greek pronouns set, Spanish vocabulary, and mechanics.

## Run locally

Use Node.js 22 or later.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:4173. Set `PORT` to choose a different port. The local server listens on loopback. Cards, media, drafts, progress, and materials are stored in IndexedDB. The server also keeps a copy under `~/.quizmax`. Set `QUIZMAX_DATA_DIR` to use another directory. Local and hosted copies have separate libraries.

Run `npm run build` to build the browser app and the hosted Worker. After a build, `dist/Quizmax.html` can be opened directly for standalone study, including flashcards, Learn, Test, games and note-based study materials. Browser file-storage policies vary. Export an individual set from its Share menu or back up the entire library from the profile menu. Restoring a library merges records and keeps the newest changes. The local server provides the most complete experience.

## Study workflows

- Create sets, import delimited terms, edit both sides, upload images, attach recordings, label diagrams, and customize distractors. Drafts save as you type.
- Flip, star, listen, shuffle, browse full screen, or sort flashcards. Spaced repetition schedules cards for review. Learn adapts from recognition to written recall and revisits missed terms.
- Customize, time, score, and print tests. Question types include written, multiple choice, matching, and true/false.
- Turn notes or supported files into study guides, practice tests, flashcards, and narrated podcasts. Record or upload a lecture and save its transcript. The local macOS server uses PDFKit to read PDF text. DOCX text extraction runs in the browser.
- Search the library, assign sets to folders, review activity, play Match, Blocks and Charms, and run a scored study room. A private hosted room requires site access. Standalone rooms support same-device turns.
- The solutions library includes original example exercises. Quizlet’s commercial catalog, accounts, ratings, public community data, and proprietary learning algorithms are independent of this project.

## Optional model and transcription services

The app can run without an API key. Local extraction builds cards from definitions and fill-in-the-blank sentences. The podcast fallback narrates a question-and-answer script, and Ask Quizmax searches your own material. A supported browser with an installed Prompt API model can perform generation on device.

For model-generated study material, concept grading, and tutoring, configure a server-side OpenAI-compatible chat completions endpoint using `QUIZMAX_MODEL_URL` and `QUIZMAX_MODEL`. Alternatively, set `OPENAI_API_KEY` in the server environment. Model-backed generation sends the material submitted for that action to the configured provider. The browser bundle contains no API credentials.

Cloud transcription and PDF reading use `OPENAI_API_KEY`. `QUIZMAX_TRANSCRIPTION_MODEL` and `QUIZMAX_PDF_MODEL` override their defaults. Browser speech playback, live captions, and microphone permission depend on the browser. The local application works without a domain registration.

## Verification

```sh
npm run build
npm test
```

The tests cover route rendering, study logic, generation integration with a test provider, and authenticated storage behavior with a test bucket. Device media permissions, actual model responses, and hosted storage require their respective runtime services.

## Feature references

- [Quizlet subscription features](https://help.quizlet.com/hc/en-ca/articles/360041181691-Subscribing-to-Quizlet)
- [Learn and its options](https://help.quizlet.com/hc/en-us/articles/360030986971-Studying-with-Learn)
- [Progress tracking](https://help.quizlet.com/hc/en-us/articles/360048803491-Using-Progress-for-targeted-studying)
- [Study guides](https://help.quizlet.com/hc/en-us/articles/18312306436365-Studying-with-Study-Guides)
- [Expert Solutions](https://help.quizlet.com/hc/en-us/articles/5649137275789-Studying-with-Quizlet-Expert-Solutions)

