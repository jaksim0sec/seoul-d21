# SEOUL D21

서울을 배경으로 하는 1인칭 공포·생존 게임.

## 익선동 플레이

[GitHub Pages](https://jaksim0sec.github.io/seoul-d21/)

Pages 설정에서 **Deploy from a branch → main → / (root)** 를 선택한다. 별도 빌드나 패키지 설치가 필요하지 않다.

로컬에서는 저장소 루트에서 `python -m http.server 8080` 실행 후 `http://localhost:8080/` 접속. WebGL 2 지원 브라우저가 필요하다.

하루24 익선북점 앞에서 시작한다. WASD 이동, Shift 달리기, Space 점프, E 상호작용, Q 놓기, V 시점 전환. 모바일 터치 입력도 지원한다.

## 코드 및 자산

- `index.html`, `web/style.css` — 웹 진입점과 UI
- `web/start.js` — 게임 초기화 및 캐릭터 모듈 연결
- `web/motion/` — v15 캐릭터, 이동, 자세, 손잡기, 입력 모듈
- `web/world/` — Retail v5 도시 렌더링, 충돌, 상호작용 연결
- `web/assets.js` — HTTP 자산 로더
- `web/vendor/` — Babylon.js, glTF 로더, Havok 런타임
- `assets/game/world/` — 익선동 월드 메타데이터, 엔티티, 재질 정의
- `assets/game/*.bin` — 분할 압축 월드, 재질 이미지, 조명, GLB, WASM

웹 진입점은 모든 파일을 상대 경로로 요청한다. 외부 CDN은 사용하지 않는다. 첫 접속에는 약 100MB의 자산 다운로드가 필요하다.

## 게임 기획

- [게임 기획](docs/game-design.md)
- [개발 방향](docs/development.md)
- [통합 인수인계](docs/handoff.md)
- [에셋 관리](assets/README.md)
