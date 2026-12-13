# Offline reading study

Open **Моё обучение → Чтение → Reading study (N5)** or `/jlpt/n5/reading-study`.
The Android APK already includes the `static` and `data` trees and starts a local
HTTP server at `127.0.0.1:8095`; no internet service, new permissions, or database
migration is required. A rebuilt APK is needed to install this feature.

- Ten original short passages with authored readings, contextual English glosses,
  English translations, and two comprehension questions each.
- Reuses the 38 complete comprehension passages and their existing questions.
  The 24 text-grammar passages with blanks remain in their existing exercise modes.
  Existing question explanations remain in Russian; the new explanations are English.
- The dictionary combines the bundled vocabulary, authored references, selected
  inflections, and a small curated N5+ supplement. JLPT labels are estimates;
  the repository vocabulary has no per-word JLPT metadata. For existing words
  the N5 source collection is a proxy. Unknown words are explicitly distinguished
  from above-N5 words. Legacy segmentation is conservative and may leave whole
  unrecognized chunks; use the dictionary search with the base form or kana.
- Reading state is saved in `localStorage` at `n5.reading-study.v1`. It records
  last passage, text size, furigana preference, visited passages and question answers.
  Completion means all questions answered, not necessarily all correct. Translation
  is hidden again when changing passages or reopening the reader. No other storage
  keys are read or written. The original exam bank is not modified.
- Furigana is controlled by the reader only. Existing page-wide annotation is
  suppressed inside the reader, and ambiguous dictionary readings are not guessed.

## Verification

Run from the repository root:

```sh
npm run test:reading
npm run test:forms
python -m unittest
npm run test:ui
```

On a rebuilt Android APK, turn on airplane mode, navigate to Reading study,
open an original and a reused passage, tap vocabulary (including 交差点), toggle
furigana, set the largest text size, show/hide translation, answer questions,
restart the app, and verify progress persists. Open the formal mock and ensure
word assistance is still unavailable in an active timed exam. Verify existing
vocabulary, exam, and preparation data survive installation over the prior APK.

The patch was prepared against main `c5d086f4f7e0d14784f9beaea727e3494bb44074`.
The isolated tests can run without media. The real-bank test requires the actual
JSON data; Android instrumentation and full repository regression tests require a
complete checkout and Android build environment.
