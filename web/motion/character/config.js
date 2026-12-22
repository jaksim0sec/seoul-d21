export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CharacterConfig = void 0;
/**
 * 인체 행동 튜닝 값. 단위: m, s, rad, m/s.
 * 체형(관절 길이)은 여기 두지 않는다 — HumanRig가 로드한 모델에서 직접 측정한다.
 */
exports.CharacterConfig = {
    capsule: { radius: 0.27, height: 1.72 },
    move: {
        walkSpeed: 1.45,
        runSpeed: 4.3,
        backwardScale: 0.7,
        strafeScale: 0.85,
        accel: 9,
        decel: 11,
        runAccel: 12,
        airControl: 2.0,
        turnRate: 7.5, // 3인칭 몸 회전 속도(rad/s, 각속도 상한)
        jumpSpeed: 3.6,
        maxSlopeDeg: 46,
        maxStepHeight: 0.42,
        snapDownDistance: 0.45,
        pushSpeed: 0.85,
        carryHeavyScale: 0.75,
    },
    gait: {
        /** 한 주기(왼발+오른발) 보폭(m) = base + perSpeed * v */
        cycleBase: 0.48,
        cyclePerSpeed: 0.52,
        cycleMax: 2.9,
        minFreq: 0.95, // 제자리 걸음 최소 주기 빈도(Hz)
        walkDuty: 0.62,
        runDuty: 0.36,
        liftWalk: 0.045,
        liftRun: 0.13,
        stepTolerance: 0.11, // 정지 시 발이 이상 위치에서 이만큼 벗어나면 재정렬 걸음
        yawTolerance: 0.45, // rad
        stanceWidth: 0.085, // 발 중심의 좌우 간격(반폭, 엉덩관절 간격과 별개)
        maxProbeUp: 0.7,
        maxProbeDown: 0.9,
    },
    traverse: {
        minHeight: 0.42, // 이보다 낮으면 계단처럼 걸어서 넘음
        vaultMax: 1.15, // 넘어 내려가는 장애물 최대 높이
        mantleMax: 1.55, // 올라서는 장애물 최대 높이(약 1.5 m)
        vaultMaxDepth: 0.9, // 장애물 두께가 이보다 두꺼우면 넘지 않고 올라섬
        probeDistance: 1.1, // 정면 탐지 거리
        minApproachDot: 0.55,
    },
    stamina: {
        runDrain: 0.1, // 전력질주 초당 소모(가득→0 약 10초)
        jumpCost: 0.035,
        vaultCost: 0.03,
        mantleCost: 0.05, // + 0.03 × 높이(m)
        airGrabExtra: 0.03,
        carryDrain: 0.018, // 물건 들고 움직일 때 초당
        regenDelay: 0.7, // 마지막 소모 후 회복 시작까지(s)
        regenIdle: 0.17, // 서 있을 때 초당 회복
        regenWalk: 0.1,
        windedRecover: 0.32, // 바닥난 뒤 이만큼 차야 다시 달릴 수 있음
    },
    interact: {
        reach: 1.9, // 잡기 시작 거리(어깨 기준). 팔 길이보다 멀면 몸이 다가가서 잡는다
        focusDistance: 2.2,
        carryMaxMass: 30,
        twoHandMass: 6,
        toggleSpeedHinge: 1.25,
        toggleSpeedSlide: 0.9,
        driveSpeedHinge: 1.4,
        driveSpeedSlide: 0.55,
    },
    camera: {
        fpEyeOffset: [0, 0.085, 0.085], // head 관절 로컬
        fpNear: 0.06,
        tpNear: 0.12,
        fov: 1.2,
        tpDistance: 2.9,
        tpShoulder: 0.35,
        tpHeight: 1.55,
        lookSensitivity: 0.0024,
        touchSensitivity: 0.0055,
        pitchMin: -1.35,
        pitchMax: 1.3,
        tpPitchMin: -0.85, // 3인칭: 너무 올려다보면 카메라가 땅에 박힘
        tpPitchMax: 1.25,
    },
};


}
