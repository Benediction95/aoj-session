# AOJ Recorder

AOJ Studio와 이어서 쓰는 윈도우용 녹음 프로그램이에요. 오디오 인터페이스의 ASIO 드라이버로 바로 녹음해요.

- 받기: [AOJ-Recorder.exe](https://github.com/Benediction95/aoj-session/releases/latest/download/AOJ-Recorder.exe)
- `recorder/` 폴더를 고쳐서 올리면 깃허브가 윈도우에서 자동으로 만들고 시험한 뒤, `main`이면 받기 파일을 바꿔요.
- 새 판을 낼 때는 `Cargo.toml`의 `version`을 올려요.
- 소리 장치 없이 시험: `AOJ_FAKE=1 cargo run`

## 라이선스

이 폴더(`recorder/`)는 GPL-3.0-only 이에요. 전문: https://www.gnu.org/licenses/gpl-3.0.txt

ASIO is a trademark and software of Steinberg Media Technologies GmbH. 이 프로그램은 ASIO SDK를 GPLv3 조건으로 사용해요.
