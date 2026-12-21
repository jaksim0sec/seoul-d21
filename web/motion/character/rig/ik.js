export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.basisToQuat = basisToQuat;
exports.rotX = rotX;
exports.yawQuat = yawQuat;
exports.eulerZXY = eulerZXY;
exports.solveTwoBone = solveTwoBone;
exports.setEndRotation = setEndRotation;
exports.clamp = clamp;
exports.lerp = lerp;
exports.smoothstep = smoothstep;
exports.wrapAngle = wrapAngle;
exports.damp = damp;
exports.springStep = springStep;
/**
 * IK 및 회전 보조. 모두 모델 공간에서 동작한다.
 */
const core_1 = require("@babylonjs/core");
const V = () => new core_1.Vector3();
const t0 = V(), t1 = V(), t2 = V(), t3 = V(), t4 = V(), t5 = V();
const q0 = new core_1.Quaternion(), q1 = new core_1.Quaternion();
const AXIS_Z = new core_1.Vector3(0, 0, 1);
/** 세 축(로컬 X,Y,Z가 향할 방향)으로 회전 생성. y, z는 정규화·직교화된다. */
function basisToQuat(yAxis, zHint, out) {
    const y = t0.copyFrom(yAxis).normalize();
    const z = t1.copyFrom(zHint);
    z.subtractInPlace(y.scale(core_1.Vector3.Dot(z, y)));
    if (z.lengthSquared() < 1e-8) {
        // zHint가 y와 평행 → 임의 수직축
        z.copyFrom(Math.abs(y.y) < 0.9 ? core_1.Vector3.UpReadOnly : core_1.Vector3.RightReadOnly);
        z.subtractInPlace(y.scale(core_1.Vector3.Dot(z, y)));
    }
    z.normalize();
    const x = core_1.Vector3.CrossToRef(y, z, t2);
    return core_1.Quaternion.RotationQuaternionFromAxisToRef(x, y, z, out);
}
/** 로컬 X축 회전 쿼터니언. */
function rotX(a, out) {
    return core_1.Quaternion.RotationAxisToRef(core_1.Vector3.RightReadOnly, a, out);
}
function yawQuat(yaw, out) {
    return core_1.Quaternion.RotationAxisToRef(core_1.Vector3.UpReadOnly, yaw, out);
}
/** Z(roll)·X(pitch)·Y(yaw) 순 오일러 → 쿼터니언(마네킹 원본 관절 순서 ZXY와 동일). */
function eulerZXY(x, y, z, out) {
    // R = Rz * Rx * Ry (로컬 Y 먼저 적용)
    const qz = core_1.Quaternion.RotationAxisToRef(AXIS_Z, z, q0);
    const qx = core_1.Quaternion.RotationAxisToRef(core_1.Vector3.RightReadOnly, x, q1);
    qz.multiplyToRef(qx, out);
    const qy = core_1.Quaternion.RotationAxisToRef(core_1.Vector3.UpReadOnly, y, q0);
    out.multiplyToRef(qy, out);
    return out;
}
/**
 * 2관절 IK.
 * upper(넓적다리/위팔) 로컬 -Y가 중간 관절을 향하게, lower(정강이/아래팔)가 목표를 향하게 회전.
 * @param bendHint  굽힘 평면 기준 방향. upper 로컬 +Z가 향할 방향.
 * @param midSide   중간 관절이 bendHint 쪽으로 튀어나오면 +1(무릎), 반대면 -1(팔꿈치).
 */
function solveTwoBone(sk, pose, g, upper, lower, target, bendHint, midSide, lenA, lenB, out) {
    sk.fkChain(pose, g, upper);
    const S = g.pos[upper];
    const toT = target.subtractToRef(S, t3);
    let d = toT.length();
    const maxR = (lenA + lenB) * 0.9995;
    // 무릎·팔꿈치 최대 굽힘 ≈ 150°(안쪽 각 30°): 완전히 접히는 해 금지
    const minR = Math.sqrt(lenA * lenA + lenB * lenB - 2 * lenA * lenB * Math.cos(30 * Math.PI / 180));
    out.reached = d <= maxR;
    d = Math.min(Math.max(d, minR), maxR);
    const dir = toT.lengthSquared() > 1e-10 ? toT.normalize() : toT.set(0, -1, 0);
    // 굽힘 평면의 수직 성분
    const h = t4.copyFrom(bendHint);
    h.subtractInPlace(dir.scale(core_1.Vector3.Dot(h, dir)));
    if (h.lengthSquared() < 1e-8) {
        h.set(Math.abs(dir.z) < 0.9 ? 0 : 1, 0, Math.abs(dir.z) < 0.9 ? 1 : 0);
        h.subtractInPlace(dir.scale(core_1.Vector3.Dot(h, dir)));
    }
    h.normalize();
    const cosA = (lenA * lenA + d * d - lenB * lenB) / (2 * lenA * d);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const K = out.mid.copyFrom(S).addInPlace(dir.scale(lenA * cosA)).addInPlace(h.scale(lenA * sinA * midSide));
    // upper: -Y → K, +Z → bendHint 쪽
    const yAx = t5.copyFrom(S).subtractInPlace(K);
    basisToQuat(yAx, bendHint, q1);
    sk.setGlobalRot(pose, g, upper, q1);
    // lower: 로컬 X 힌지
    const reach = S.add(dir.scale(d));
    const dl = reach.subtractInPlace(K);
    const inv = core_1.Quaternion.Inverse(g.rot[upper]);
    dl.rotateByQuaternionToRef(inv, dl);
    const th = Math.atan2(-dl.z, -dl.y);
    rotX(th, pose.q[lower]);
    sk.fkChain(pose, g, lower);
    return out;
}
/** 손/발 같은 말단 관절의 모델 공간 회전을 지정(부모 갱신 후). */
function setEndRotation(sk, pose, g, j, globalRot) {
    sk.fkChain(pose, g, j);
    sk.setGlobalRot(pose, g, j, globalRot);
}
function clamp(x, a, b) {
    return x < a ? a : x > b ? b : x;
}
function lerp(a, b, t) {
    return a + (b - a) * t;
}
function smoothstep(t) {
    t = clamp(t, 0, 1);
    return t * t * (3 - 2 * t);
}
function wrapAngle(a) {
    while (a > Math.PI)
        a -= 2 * Math.PI;
    while (a < -Math.PI)
        a += 2 * Math.PI;
    return a;
}
/** 지수 감쇠 보간 계수. halfLife 동안 절반 수렴. */
function damp(halfLife, dt) {
    return 1 - Math.pow(0.5, dt / Math.max(halfLife, 1e-4));
}
/** 임계감쇠 스프링(스칼라). state = [x, v]. */
function springStep(state, target, halfLife, dt) {
    const y = (4 * Math.LN2) / Math.max(halfLife, 1e-4) / 2;
    const j0 = state.x - target;
    const j1 = state.v + j0 * y;
    const e = Math.exp(-y * dt);
    state.x = e * (j0 + j1 * dt) + target;
    state.v = e * (state.v - j1 * y * dt);
}


}
