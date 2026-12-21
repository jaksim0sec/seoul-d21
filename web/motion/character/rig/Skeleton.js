export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Skeleton = exports.GlobalPose = exports.Pose = exports.sideSign = exports.SIDES = exports.PARENT = exports.JOINTS = void 0;
/**
 * 인체 골격 정의와 모델 공간 FK.
 *
 * 모델 공간 = 캐릭터 루트 노드 기준(원점 = 두 발 사이 바닥, +Y 위, +Z 정면, +X 캐릭터 왼쪽).
 * 바인드 포즈 = 모든 관절 로컬 회전 항등(차렷, 팔 아래로 곧게, 다리 곧게).
 * 팔·다리 뼈 방향 = 관절 로컬 -Y, 몸통·목·머리 = +Y, 발 앞쪽 = +Z.
 */
const core_1 = require("@babylonjs/core");
exports.JOINTS = [
    'pelvis',
    'spine',
    'chest',
    'neck',
    'head',
    'upperArm_L',
    'forearm_L',
    'hand_L',
    'upperArm_R',
    'forearm_R',
    'hand_R',
    'thigh_L',
    'shin_L',
    'foot_L',
    'thigh_R',
    'shin_R',
    'foot_R',
];
exports.PARENT = {
    pelvis: null,
    spine: 'pelvis',
    chest: 'spine',
    neck: 'chest',
    head: 'neck',
    upperArm_L: 'chest',
    forearm_L: 'upperArm_L',
    hand_L: 'forearm_L',
    upperArm_R: 'chest',
    forearm_R: 'upperArm_R',
    hand_R: 'forearm_R',
    thigh_L: 'pelvis',
    shin_L: 'thigh_L',
    foot_L: 'shin_L',
    thigh_R: 'pelvis',
    shin_R: 'thigh_R',
    foot_R: 'shin_R',
};
exports.SIDES = ['L', 'R'];
/** 캐릭터 왼쪽 = +X. */
const sideSign = (s) => (s === 'L' ? 1 : -1);
exports.sideSign = sideSign;
/** 관절별 로컬 회전 + 골반 위치(모델 공간). 포즈 계산의 유일한 출력 형식. */
class Pose {
    q = {};
    pelvisPos = new core_1.Vector3();
    constructor() {
        for (const j of exports.JOINTS)
            this.q[j] = core_1.Quaternion.Identity();
    }
    copyFrom(o) {
        for (const j of exports.JOINTS)
            this.q[j].copyFrom(o.q[j]);
        this.pelvisPos.copyFrom(o.pelvisPos);
        return this;
    }
    reset(bindPelvis) {
        for (const j of exports.JOINTS)
            this.q[j].set(0, 0, 0, 1);
        this.pelvisPos.copyFrom(bindPelvis);
        return this;
    }
}
exports.Pose = Pose;
/** FK 결과: 관절별 모델 공간 위치·회전. */
class GlobalPose {
    pos = {};
    rot = {};
    constructor() {
        for (const j of exports.JOINTS) {
            this.pos[j] = new core_1.Vector3();
            this.rot[j] = core_1.Quaternion.Identity();
        }
    }
}
exports.GlobalPose = GlobalPose;
class Skeleton {
    m;
    constructor(m) {
        this.m = m;
    }
    /** FK. 순서는 JOINTS 배열(부모가 항상 먼저). */
    fk(p, out) {
        for (const j of exports.JOINTS) {
            const par = exports.PARENT[j];
            if (!par) {
                out.pos[j].copyFrom(p.pelvisPos);
                out.rot[j].copyFrom(p.q[j]);
                continue;
            }
            const pr = out.rot[par];
            this.m.offset[j].rotateByQuaternionToRef(pr, out.pos[j]).addInPlace(out.pos[par]);
            pr.multiplyToRef(p.q[j], out.rot[j]);
        }
        return out;
    }
    /** 부분 FK: j와 그 조상만 갱신(나머지 out 값은 그대로). */
    fkChain(p, out, j) {
        const chain = [];
        for (let c = j; c; c = exports.PARENT[c])
            chain.unshift(c);
        for (const c of chain) {
            const par = exports.PARENT[c];
            if (!par) {
                out.pos[c].copyFrom(p.pelvisPos);
                out.rot[c].copyFrom(p.q[c]);
            }
            else {
                this.m.offset[c].rotateByQuaternionToRef(out.rot[par], out.pos[c]).addInPlace(out.pos[par]);
                out.rot[par].multiplyToRef(p.q[c], out.rot[c]);
            }
        }
    }
    /** 원하는 모델 공간 회전을 로컬 회전으로 변환해 기록. 부모 전역 회전이 out에 최신이어야 함. */
    setGlobalRot(p, g, j, globalRot) {
        const par = exports.PARENT[j];
        if (!par) {
            p.q[j].copyFrom(globalRot);
        }
        else {
            const inv = core_1.Quaternion.InverseToRef(g.rot[par], tmpQ);
            inv.multiplyToRef(globalRot, p.q[j]);
        }
        g.rot[j].copyFrom(globalRot);
    }
}
exports.Skeleton = Skeleton;
const tmpQ = new core_1.Quaternion();


}
