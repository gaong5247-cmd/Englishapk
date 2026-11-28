# EnglishAPK

한국 중1~고3 및 수능 영어 학습 앱. Rust + Tauri 2 + SQLite.

## 현재 초기 구현 (0.1.0)
- 한국어 모바일 UI, 학년 변경
- 수량 제한 없는 Wiktextract JSONL/GZIP 사전 순차 가져오기 및 검색
- 뜻별 철자 퀴즈, 반복 학습, 전체 표제어/뜻/숙달 통계
- 문법·독해 예제, 자동 채점, 오답 노트, 번역 오답 기록
- 시간제한 예제 시험 및 시험 결과 저장
- 사용자 입력 OpenAI API 키/모델을 통한 AI 객관식 문제 생성 (키는 메모리에만 유지)

[전체 사전 데이터 안내](docs/DICTIONARY.md)

현재 내장 단어 21개와 문법·독해 예제 17개는 초기 기능 검증용이다. 전체 사전은 직접 다운로드 후 가져와야 하며, 데이터 전체의 수록/학년 분류/한국어 번역/발음/수능 45문항과 듣기/실제 기출 및 학교 시험지/AI 서술형 채점은 아직 완성되지 않았다. AI 생성 문항은 실제 기출이 아니고 검수되지 않았다.

## Android 빌드

Tauri 2 Android 사전 요구사항(Node.js, Rust, JDK 17, Android SDK/NDK)을 먼저 설치한다.
https://v2.tauri.app/start/prerequisites/

```sh
npm install
npm run check
npm run tauri -- icon assets/icon.svg
rustup target add aarch64-linux-android
npm run tauri -- android init
npm run tauri -- android build --debug --apk --target aarch64
```

APK는 src-tauri/gen/android/app/build/outputs/apk 아래에서 확인한다.
현재 이 커밋은 실제 Android 장치에서 빌드/설치 검증되지 않았다.
