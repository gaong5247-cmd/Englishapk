# EnglishAPK

Rust + Tauri 2 + SQLite Android study app for Korean learners.

## Vocabulary
- Official 2022 curriculum extraction (3,000 families, explicit variants), strict group-count validation.
- Grade-specific bundled vocabulary; no sample-only APK. All six grades must be mastered before extended vocabulary study.
- Complete English Wiktionary and Korean Wiktionary English entries, installed automatically from the matching GitHub release; no manual dictionary import required.
- Source definitions, frequency-based study queue, spaced recall, automatic marking, wrong-answer notebook.
- [Dictionary methodology and licensing](docs/DICTIONARY.md).

## Other learning modules
The existing grammar, reading, exam and optional AI modules remain; built-in exam/question banks are still small examples, not full official exam sets. AI uses official Sign in with ChatGPT and account-authorized plan usage; no API key is requested. The full vocabulary data and APK are generated in Actions; the source repository does not contain the multi-GB raw dataset. Full Korean gloss coverage is not guaranteed.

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

## ChatGPT account connection
Use Home → Continue with ChatGPT. The native app opens the system browser for OAuth approval and retrieves the available model catalog. Inference uses the official Responses API with ChatGPT plan consent, `store:false`, and `stream:true`. No ChatGPT cookies, session extraction, API keys, or existing conversation access. Access depends on account eligibility and OpenAI limits. The app stores OAuth credentials in app-private native storage, never frontend localStorage, and uses the same registered account to renew access. Sign-out attempts server revocation and clears local tokens. Android auto-backup is disabled by the build workflow. See https://developers.openai.com/siwc/token-sharing-open-source and https://chatgpt.com/settings/usage. End-to-end Android login requires testing with an eligible user account; the app is not an official OpenAI product.

### 0.1.1 network recovery
ChatGPT connection diagnostics probe the public OpenID discovery and models endpoints using the same Rust HTTPS stack without sending credentials. The app distinguishes DNS, TLS, permission, timeout, connection and HTTP errors. HTTP/2 support is enabled; TLS certificate checks remain mandatory. CI verifies INTERNET and ACCESS_NETWORK_STATE in the final Android APK. An HTTP 401 on the anonymous models probe is expected and is not a successful account login. If the phone still fails, report only the displayed diagnostic (never share OAuth codes or tokens).

## 0.1.2 vocabulary sessions
Choose 5, 10 or 20 cards and 1, 2, 3 or 5 minutes of study. Flip cards, mark familiar words, then begin the test when time expires (or add 30 seconds). Mix or select four-choice/typed answers; the direction alternates across scheduled successful reviews. A choice falls back to typing if four distinct options cannot be assembled. Exact sourced typed meanings are graded locally; unmatched paraphrases are flagged for review. Submitted answers persist; results reveal answers at the end. Immediate wrong-answer retests are practice-only and do not inflate scheduled mastery. Full dictionary and school gate are unchanged.

## 0.1.3 dictionary study quality
The reported `to` card displayed a Wiktionary source reference as a definition. Study quality preprocessing now excludes reference metadata from normal definitions and grading, preserves raw source rows, supplies a small explicitly labeled set of editorial core-word definitions, and chooses short level-appropriate examples (or omits them when unavailable). The complete headword inventory and existing spelling forms remain. The new pack has a separate release tag; existing installed older full packs need a fresh download, but word-based study progress is not deleted. The CI regression test covers the reported card and preserves unrelated meanings.

## 0.1.4 foreground sign-in recovery
The browser loopback confirmation is not a completed login. On Android, the browser can leave the app in the background while mobile data/battery restrictions block DNS. Sign-in now checks official OpenAI discovery in the foreground, opens the browser, retains the validated callback code only in native memory, and waits for an explicit Finish sign-in action after the user returns. Before token exchange it checks discovery again using the same HTTPS client. An issued registration ID is persisted before exchange and reused after a failed attempt; state/nonce/PKCE and ID-token verification remain mandatory. A preflight failure or known DNS connect failure can be retried before the three-minute local expiry; ambiguous POST outcomes require a fresh authorization. No custom DNS provider, hard-coded server IP or disabled TLS verification is used. Actual device/5G login still needs confirmation.
