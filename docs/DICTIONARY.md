# 전체 사전 설계

교육부 기본어휘 3,000개는 우선 학습 목록이지 전체 사전의 제한이 아니다.

## 데이터 출처
- https://kaikki.org/dictionary/rawdata.html — 영어판 Wiktionary 전체 추출
- https://kaikki.org/kowiktionary/rawdata.html — 한국어판 Wiktionary 전체 추출
- https://en-word.net/downloads — 향후 WordNet 관계 데이터 통합 후보 (현재 미통합)

Wiktionary contributors / Wiktextract / Kaikki, CC BY-SA 및 GFDL.
원본 및 라이선스: https://en.wiktionary.org/wiki/Wiktionary:Copyrights
추출 도구: https://github.com/tatuylonen/wiktextract

앱에서 JSONL 또는 JSONL.GZ를 선택한다. 각 줄을 순차 처리하고 lang_code=en인 영어 레코드의 모든 뜻을 가져온다. 명시적인 수량 제한은 없다. 사전 원본 전체를 APK에 넣지 않는다. 뜻이 없는 표제어도 저장하며, 뜻 누락 통계에 기록한다. 동일 표제어의 서로 다른 뜻/품사/판본을 개별 항목으로 저장한다. 동일 레코드를 재가져와도 중복 삽입하지 않는다. 서로 다른 판본의 정의는 의미가 자동 대응된다고 가정하지 않는다.

단어 숙달: 각 뜻을 단서로 철자 입력, 연속 정답 4회 및 간격 반복. 모든 뜻을 숙달해야 표제어를 숙달로 집계한다. 모르는 단어를 자동으로 완료하지 않는다. 현재는 영어/한국어 뜻이 실제 데이터에 있는 경우만 학습할 수 있다. 한국어 뜻이 없는 영어판 항목의 자동 번역은 미구현이다. 철자 입력 비교는 대소문자 무시이며 다의어·동의어가 가능한 뜻 단서의 한계가 있다.

데이터는 지속적으로 갱신되며 영어의 모든 단어를 완전하게 열거할 수는 없다. 가져오기 결과의 추가/기존/다른 언어/잘못된 줄/뜻 누락 통계를 확인할 것. 원본 스냅샷별 전체 개수의 독립 검증 및 공식 학년별 어휘 매핑은 아직 미완료.
