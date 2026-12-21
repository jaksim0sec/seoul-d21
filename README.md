# SEOUL D21

서울을 배경으로 하는 극사실주의 1인칭 공포·생존 게임.

평범한 주말 오후, 자취하는 직장인이 잠에서 깨어난다. 휴대전화에는 6시간 전 발송된 원인 불명의 감염 사태와 인근 지역 봉쇄 경보가 남아 있다. 목표는 21일 동안 살아남는 것.

## 프로젝트 방향

- 화사한 서울의 일상적 풍경과 재난의 대비.
- 게임적 유도보다 일관된 세계의 인과관계와 자유로운 상호작용.
- 1인칭 중심, 동일 인체를 활용하는 3인칭 시점 지원.
- 기존 서울 맵과 인체 모델을 재활용하는 단일 게임 프로젝트.

## 문서와 자산

- [게임 기획](docs/game-design.md)
- [개발 방향](docs/development.md)
- [에셋 관리](assets/README.md)

## 익선동 플레이 빌드

Python 3에서 저장소 루트의 `python build.py`를 실행하고 생성된 `SEOUL-D21-city-v15.html`을 WebGL 2 지원 브라우저에서 연다. Windows에서는 `py build.py`도 가능하다.

하루24 익선북점 앞에서 시작한다. WASD 이동, Shift 달리기, Space 점프, E 상호작용, Q 놓기, V 시점 전환.

World Retail v5의 익선동 맵과 Motion v15의 캐릭터를 결합했다. 연결 코드는 `src/3-city-link.0.in`, 캐릭터 코드는 `src/7-motion.0.in`에 있다. 빌드 시 src의 조각을 이름 순서로 합치고 assets/game/manifest.json에 기록된 순서대로 자산을 삽입한다. 결과물의 SHA-256을 원본과 대조한다.
