# EnglishAPK vocabulary system

The app includes the 2022 Korean national curriculum basic vocabulary (3,000 families) and explicitly printed variants, automatically extracted from the official KICE document. Counts 800/1,200/1,000 must match or the build stops. Individual grade assignment is an EnglishAPK frequency-based recommendation, not an official grade-by-grade list. Family allocations: middle school grade 1 = 800 foundation + 200 shared, grade 2 = 250 shared, grade 3 = 250 shared, high school grade 1 = 500 shared, grade 2 = 500 advanced, grade 3 = 500 advanced. Explicit variants may increase card counts.

The complete dictionary pack is assembled from **all English-language records** in the raw English and Korean Wiktionary exports. No arbitrary top-N dictionary cutoff. All exact source headwords and distinct sourced glosses are retained. Missing glosses remain visible and are not marked mastered. This covers the chosen snapshots, not every word that ever existed. Korean definitions are preferred when ordinary definitions are available; otherwise English is displayed. Full Korean translation is not guaranteed.

School cards are bundled in the APK; the matching complete SQLite dictionary is downloaded via the app from release assets, with per-part SHA-256, whole-file hash, count and SQLite integrity verification. Download can resume after complete verified parts. All school cards must reach four spaced correct answers before full-dictionary study unlocks; dictionary lookup remains available. Full learning orders new headwords by wordfreq frequency, then alphabetically for unranked entries. Primary-meaning recognition and spelling alternate; all source definitions are browsable, not all individually tested in this version. Wrong answers are recorded and spaced review resets on errors.

## Sources and data licensing
- Ministry of Education / KICE curriculum: https://www.goe.go.kr/resource/old/BBSMSTR_000000030136/BBS_202307111028067791.pdf
- English Wiktionary / Kaikki: https://kaikki.org/dictionary/rawdata.html
- Korean Wiktionary / Kaikki: https://kaikki.org/kowiktionary/rawdata.html
- Wiktionary contributors: https://en.wiktionary.org/wiki/Wiktionary:Copyrights
- Korean Wiktionary contributors: https://ko.wiktionary.org/
- Wiktextract: https://github.com/tatuylonen/wiktextract
- wordfreq 3.1.1: https://github.com/rspeer/wordfreq (see upstream attribution and CC BY-SA 4.0 data license).

The generated dataset is distributed under the applicable upstream CC BY-SA / GFDL terms; source links and a manifest are provided. The original texts, not a proprietary commercial dictionary, are used. Dataset snapshots are identified by source hashes.

## Duplicate removal
Each exact headword appears once in the dictionary, and school cards have unique headwords across grades. School vocabulary is not introduced again in the extended study queue. Identical definitions (same headword, part of speech, gloss, and language) are collapsed into one definition; distinct meanings, spelling variants, case-sensitive headwords, and different languages remain. Merged source, example, and usage-tag details are retained in `definition_variants`. The original verified release remains available. The new manifest records the exact number of removed duplicates and verifies that no distinct headword or meaning was lost.

## Study quality v2
Raw source references and malformed glosses remain in the source `definitions` table and are indexed in `excluded_learning_definitions`; they are excluded from normal dictionary meaning display and automatic meaning grading. Valid source senses remain. The primary study card is selected from usable definitions, with Korean preferred and short examples selected or omitted. A small original editorial list for common function words (including `to`) is attributed to EnglishAPK. `study_quality` in the release manifest records excluded records, changed primary cards, editorial additions and counts. No headword is removed by this process. This is automated cleanup, not exhaustive human proofreading or complete Korean translation.
