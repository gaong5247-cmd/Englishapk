# EnglishAPK

Rust + Tauri 2 + SQLite Android study app for Korean learners.

## Vocabulary
- Official 2022 curriculum extraction (3,000 families, explicit variants), strict group-count validation.
- Grade-specific bundled vocabulary; no sample-only APK. All six grades must be mastered before extended vocabulary study.
- Complete English Wiktionary and Korean Wiktionary English entries, installed automatically from the matching GitHub release; no manual dictionary import required.
- Source definitions, frequency-based study queue, spaced recall, automatic marking, wrong-answer notebook.
- [Dictionary methodology and licensing](docs/DICTIONARY.md).

## Other learning modules
The existing grammar, reading, exam and optional AI modules remain; built-in exam/question banks are still small examples, not full official exam sets. AI requires a separately configured key/model. The full vocabulary data and APK are generated in Actions; the source repository does not contain the multi-GB raw dataset. Full Korean gloss coverage is not guaranteed.

## Build
Use [Actions](https://github.com/gaong5247-cmd/Englishapk/actions) and [Releases](https://github.com/gaong5247-cmd/Englishapk/releases).
For a local build, the real school data must be generated first (there is no sample fallback):

    python -m pip install pymupdf==1.26.4 wordfreq==3.1.1
    python tools/build_lexicon.py --tag dict-local
    npm install
    npm run check
    npm run tauri -- icon assets/icon.svg
    rustup target add aarch64-linux-android
    npm run tauri -- android init
    npm run tauri -- android build --debug --apk --target aarch64

A local build needs its matching dictionary release assets published for the automatic download to work. Android SDK/NDK and JDK 17 required.
