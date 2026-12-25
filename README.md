# SEOUL D21

서울을 배경으로 하는 1인칭 공포·생존 게임.

## 현재 실행 구조

`index.html`에서 `web/start.js`를 불러온다. Babylon.js와 Havok은 `web/vendor/`에 포함되어 있다. 현재 루트의 `npm start`는 Python 정적 서버를 실행한다. Vite나 TypeScript 컴파일 단계는 없다.

캐릭터 동작은 `web/motion/`, 도시와의 연결은 `web/world/`에서 확인할 수 있다. 두 영역이 함께 바뀌면 익선동 플레이 화면에서 실제 입력과 월드 상태가 함께 변하는지 확인한다. 예를 들어 차량은 탑승부터 하차 후 이동까지 이어져야 한다.

## 익선동 플레이

[GitHub Pages](https://jaksim0sec.github.io/seoul-d21/)

Pages 설정에서 **Deploy from a branch → main → / (root)** 를 선택한다. 별도 빌드나 패키지 설치가 필요하지 않다.

로컬에서는 저장소 루트에서 `python -m http.server 8080` 실행 후 `http://localhost:8080/` 접속. WebGL 2 지원 브라우저가 필요하다.

하루24 익선북점 앞에서 시작한다. WASD 이동, Shift 달리기, Space 점프, E 상호작용, Q 놓기, V 시점 전환. 모바일 터치 입력도 지원한다. 구역 메뉴에서 돈화문로 차량, 상점 적재 발판, 대로변 공사 사무소로 이동할 수 있다. 차량은 E로 탑승/하차, Q로 좌석 전환. 공사 사무소에는 엘리베이터와 원본 v15 서랍, 운반 및 밀기 상자가 있다.

시내 문과 적재 발판은 캐릭터·월드 쪽에서 동일한 상태를 사용한다. 설정의 월드 동작 확인 버튼에서도 이전 월드의 문 전환, 발판 전환, 창고 상자 충격을 사용할 수 있다.

거리의 주차 차량은 모두 실제 차량이다. 평소에는 인스턴스로 그리고, 가까이 가면 문·운전석·물리를 갖춘 차량으로 바뀐다(`web/motion/city/ParkedCars.js`). 터치 기기에서는 문·상자·차 문을 화면에서 직접 누르거나 안내 문구를 눌러도 된다.

가려진 건물은 미리 구운 가시성 표로 그리지 않는다. **건물 배치나 `street.json`이 바뀌면 표를 다시 구워야 한다**(Python numpy·scipy, gcc 필요, 2코어 기준 약 10분).

```
python tools/bake/street.py   # 모형 차량 → 차량 자리, 가로 시설 충돌
python tools/bake/pvs.py      # 위치별 가시 물체 표
```

프레임률에 따라 화면 해상도, 상세 메시 거리와 접촉광 렌더링 비용을 자동 조절한다. 물리 충돌은 거리 기반 렌더링과 독립적으로 유지된다.

회귀 검증은 저장소 루트에서 Node.js 24 이상을 사용해 `node --max-old-space-size=6000 tests/city-smoke.mjs`로 실행한다. Babylon NullEngine 및 실제 Havok/GLB/월드 데이터를 사용하며, 화면 렌더링과 브라우저 입력 기기는 별도 검증 대상이다.

## 코드 및 자산

- `index.html`, `web/style.css` — 웹 진입점과 UI
- `web/start.js` — 게임 초기화 및 캐릭터 모듈 연결
- `web/motion/` — v15 캐릭터, 이동, 자세, 손잡기, 입력 모듈
- `web/world/` — Retail v5 도시 렌더링, 충돌, 상호작용 연결
- `web/assets.js` — HTTP 자산 로더
- `web/vendor/` — Babylon.js, glTF 로더, Havok 런타임
- `assets/game/world/` — 익선동 월드 메타데이터, 엔티티, 재질 정의
- `assets/game/` — 분할 압축 월드, 재질 이미지, 조명, GLB, WASM

웹 진입점은 모든 파일을 상대 경로로 요청한다. 외부 CDN은 사용하지 않는다. 첫 접속에는 약 100MB의 자산 다운로드가 필요하다.

## 게임 기획

- [게임 기획](docs/game-design.md)
- [개발 방향](docs/development.md)
- [통합 인수인계](docs/handoff.md)
- [에셋 관리](assets/README.md)

