# AOJ Recorder

AOJ Studio, 레코딩 룸과 이어서 쓰는 녹음 프로그램이에요. 윈도우에서는 오디오 인터페이스의 ASIO 드라이버로, 맥에서는 Core Audio로 바로 녹음해요.

- 윈도우: [AOJ-Recorder.exe](https://github.com/Benediction95/aoj-session/releases/latest/download/AOJ-Recorder.exe)
- 맥 (macOS 12 이상, 애플 칩과 인텔): [AOJ-Recorder-Mac.dmg](https://github.com/Benediction95/aoj-session/releases/latest/download/AOJ-Recorder-Mac.dmg)
- `recorder/` 폴더를 고쳐서 올리면 깃허브가 윈도우와 맥에서 자동으로 만들고 시험한 뒤, 둘 다 통과하고 `main`이면 받기 파일을 바꿔요.
- 맥 앱은 애플 개발자 인증 없이 서명해서, 처음 열 때 시스템 설정에서 "그래도 열기"를 눌러야 해요.
- 새 판을 낼 때는 `Cargo.toml`의 `version`을 올려요.
- 소리 장치 없이 시험: `AOJ_FAKE=1 cargo run`

## 라이선스

이 폴더(`recorder/`)는 GPL-3.0-only 이에요. 전문: https://www.gnu.org/licenses/gpl-3.0.txt

ASIO is a trademark and software of Steinberg Media Technologies GmbH. 이 프로그램은 ASIO SDK를 GPLv3 조건으로 사용해요.
