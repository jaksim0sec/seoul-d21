# 익선동 데모 자산

game/world/에는 Retail v5의 월드 정의 JSON과 엔티티 목록 및 패턴 재질 정보가 있다.

game/manifest.json에는 바이너리 자산 조각의 순서가 기록되어 있다. 웹 로더가 ikseon과 patterns를 각각 결합해 gzip 해제한다. light는 512×512 RGBA 조명 데이터, human은 Motion v15의 GLB 모델, havok은 같은 버전의 물리 엔진 WASM이다. 자산 조각의 최대 크기는 3,000,000바이트이며 원본 바이트를 유지한다.

월드 좌표는 미터 단위 우수계다. 모든 파일은 같은 웹 사이트에서 상대 경로로 제공된다.
