# Offline reading study

Open **Чтение → Тексты с вопросами** at `/jlpt/n5/reading-study`. The reader
uses the same loopback server and WebView as the rest of the Android app. All
study data ships with the APK. No external dictionary, model or network service
is used at runtime.

## Content and progress

The ten original texts, grammar hints, English explanations and question order
come from the material reviewed at `dffa8f8`. The reader retains its passage IDs,
one-based original question IDs, route, font sizes and `n5.reading-study.v1`
localStorage format. The table of contents links to individual passages by ID.
A passage counts as complete when every question has an answer. A second
attempt replaces the selected answer. Retry clears only that passage's answers.

The other 38 texts are kanji adaptations of the complete comprehension texts in
`data/mock-exam.json`. Their 76 questions and Russian explanations are joined by
passage ID at server startup. The 24 grammar texts with blanks are excluded.
No reader state enters the timed exam, course, word training or Tadoku stores.

In `data/reading-study.json`, each token is either literal text or an exact
glossary key. Glossary entries contain the surface reading, English meaning and
optionally a dictionary form. This preserves contextual readings such as
入れます (はいれます) for permission to enter the park. Editing a question or
changing the order of choices requires reviewing the saved answer indices.

## Vocabulary evidence

Study priorities apply to the 1,092 bundled dictionary records. IDs, membership,
default ordering, stored user words and existing practice decks stay intact.
Evidence is indexed by spelling. Homographs can share evidence across senses.

| Priority | Entries | Rule in order of precedence |
| --- | ---: | --- |
| N5 Core | 286 | Matched a lemma in at least one bundled listening recording |
| N5 Extended | 618 | Matched the lesson index or came from a bundled N5 vocabulary source |
| N4+ | 30 | Selected further-study terms, including estimates from the earlier reader |
| Unclassified | 158 | Insufficient evidence |

Selecting Core sorts by the number of recordings with a match. The reader uses
a solid underline for Core and a dotted underline for other tappable words.
Reading-only expressions can also be unclassified. These priorities are teaching
estimates. Neither the exam labels nor the speech and OCR results are certified.

The six recordings yielded 267 distinct matched spellings. The 2010–11 and 2017
sets share some questions, and the 2012 audio does not match its PDF. Counts
measure coverage across files, including instructions and examples. They do
not measure independent exam frequency. The 2012 set remains excluded from
listening assessment. Each value under `audio` in `data/vocabulary-evidence.json`
is the start second of the first matching transcription segment, for spot checks.

| Recording label | Distinct matches |
| --- | ---: |
| 2010–11 | 142 |
| 2012 | 145 |
| 2013 | 146 |
| 2017 | 143 |
| 2018 | 161 |
| 2021–12 | 168 |

The vocabulary index of *Minna no Nihongo Shokyu I*, second edition, supplied
529 matched spellings across lessons 1–25, including 185 also found in audio.
The lesson numbers are OCR candidates. Scanning errors, inflections, compounds,
kana variants and ambiguous readings can produce missed or incorrect matches.

## Updating the evidence

Run the authoring workflow outside the APK. Keep private scans, audio transcripts
and OCR output outside the checkout. Only the derived evidence file ships.

1. Decode each bundled `data/materials/jlpt/*/audio/listening.opus` with FFmpeg to
   mono 16 kHz float32. The initial pass used faster-whisper 1.2.1 with the
   multilingual tiny model on CPU (int8), Japanese, beam size 1, temperature 0,
   VAD on and previous-text conditioning off. Write one UTF-8 file per set,
   such as `n5-2013.txt`, with one line per segment, integer start second,
   a space and the Japanese transcription.
2. The 326-page scanned edition has the index on PDF pages 253–268. Render each
   with Poppler at 2400 pixels on its long side. Crop two 715 by 2200 columns
   starting at (100,100) and (800,100), threshold at 65%, then OCR with Tesseract
   Japanese fast data and page segmentation mode 6. Save each column as UTF-8
   text in a second directory. The importer accepts rows ending in lesson 1–25.
3. Install Fugashi and unidic-lite in the authoring environment. Generate a
   candidate file, compare its counts, and review the affected terms before
   replacing the bundled file.

```sh
python scripts/analyze_vocabulary.py /path/to/transcripts /path/to/index > /tmp/candidate.json
diff -u data/vocabulary-evidence.json /tmp/candidate.json
```

## Verification

```sh
python -m unittest discover
npm run test:forms
npm run test:ui
(cd android && ./gradlew assembleDebug)
python scripts/check_android_bundle.py android/app/build/generated/n5-assets
```

For a device upgrade check, use the same signing key as the installed build.
In airplane mode, open both passage types, look up a word, change text size,
toggle furigana, answer a question and restart. Check the saved selection and
existing vocabulary, course and exam history. Keep the APK private as described
in the Android README.
