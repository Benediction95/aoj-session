# AOJ Music Production

세션 연주자들이 구인 의뢰를 주고받는 홈페이지입니다.

- `index.html` — 사이트 화면 (세션콜 게시판, 회원, 쿼터뷰 도트 미니룸, 채팅)
- `guide.html` — 가이드 만들기 창 (Super Fast Guide Amen)
- `live.html` — Live Session (운영자만): 프로젝트마다 음원과 미디 트랙을 놓고 노트 편집, 자르기, 미디 녹음. 서버는 `db/live.sql` 과 `supabase/functions/aoj-live`, 악기 소리 출처는 `assets/live-bank/NOTICE.txt`
- `studio.html` — AOJ Studio: 반주 불러오기 → 인공지능 반주 분리 → 빠르기·첫 박 찾기 → 악기·웹캠 동시 녹음과 구간 다시 녹음 → 박자 자동 보정 → 소리 다듬기 → 자막 → 가로·세로 영상 만들기

지금은 체험판이라 가입 정보와 글이 각자 기기에만 저장됩니다.
