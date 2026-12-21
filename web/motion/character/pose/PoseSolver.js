export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PoseSolver = void 0;
/**
 * 인체 포즈 계층 — 세른벨드(schoolyard V3) 방식.
 *
 *  1) 보행 모양은 위상(phase)이 정한다. 위상은 실제 이동 거리로 진행하고 보폭은 속도에 비례(0.9+0.55·v).
 *  2) 관절 각도 목표(도 단위)를 만들고, 관절별 임계감쇠 스프링 + 관절 한계로 따라간다 → 어떤 입력에도 튀지 않음.
 *  3) 지면 보정은 그 위에 "얹는" 것만 한다:
 *     - 몸 높이 보정은 [-0.16, +0.18] m 로 묶고 스프링으로 따라감(IK가 몸을 끌어내리지 못함)
 *     - 발목 IK는 수직 보정(관통 해소·딛는 발 접지)과, 딛는 동안 0.16 m 안에서만 월드 고정(넘으면 놓음)
 *  4) 물리 루트가 계단에서 한 번에 올라가도 표시 높이는 스무딩.
 * Vault/Mantle(트래버설)은 기존 경로 함수(traversalFrame)를 그대로 쓰고, 진입·종료는 출력 블렌드로 잇는다.
 */
const core_1 = require("@babylonjs/core");
const Skeleton_1 = require("../rig/Skeleton");
const ik_1 = require("../rig/ik");
const traversalPath_1 = require("../behavior/traversalPath");
const config_1 = require("../config");
const UP = new core_1.Vector3(0, 1, 0), FORWARD = new core_1.Vector3(0, 0, 1);
const D = Math.PI / 180;
const clamp01 = (x) => x < 0 ? 0 : x > 1 ? 1 : x;
const ease = (t) => t * t * (3 - 2 * t);
const TAU = Math.PI * 2;
/** 보폭(한 주기, m). 산책 약 1.7걸음/s, 달리기 약 2.6걸음/s. */
// 걸음 수(걸음/초): 실측 보행 범위 — 1.0 m/s ≈ 1.65, 1.45 m/s ≈ 1.92(분당 115), 달리기 4.3 m/s ≈ 2.95(분당 177)
const cadence = (v) => Math.max(1.4, Math.min(2.95, 1.05 + 0.6 * v));
/** 한 주기(두 걸음) 보폭(m) */
const strideLength = (v) => Math.max(0.6, 2 * v / cadence(v));
/** 고관절 스윙 진폭(도): 디딤 중간 발의 후방 속도(다리길이·진폭·각속도)가 몸 속도와 같도록 → 딛는 발 미끄러짐 최소 */
const hipAmplitude = (v, legLen, run) => Math.min(55, (1.05 + 0.17 * run) * v / (0.9 * legLen * Math.PI * cadence(v)) / D);
/** 딛는 구간 가중(무릎을 굽히는 스윙 반주기의 반대쪽 안쪽). */
const supportWeight = (phase, side) => clamp01((-Math.cos(phase + (side === 'R' ? Math.PI : 0)) - 0.12) / 0.5);
// 관절 채널 = D21 eulerZXY(x, y, z) 각도(도). 한계는 해부학 범위.
const LIMITS = {
    pelvis: [[-25, 25], [-25, 25], [-12, 12]],
    spine: [[-30, 50], [-40, 40], [-20, 20]],
    chest: [[-30, 40], [-40, 40], [-20, 20]],
    neck: [[-45, 50], [-50, 50], [-25, 25]],
    head: [[-45, 45], [-50, 50], [-25, 25]],
    upperArm_L: [[-170, 60], [-90, 90], [-20, 120]],
    upperArm_R: [[-170, 60], [-90, 90], [-120, 20]],
    forearm_L: [[-150, 0], [-80, 80], [-5, 5]],
    forearm_R: [[-150, 0], [-80, 80], [-5, 5]],
    hand_L: [[-60, 60], [-30, 30], [-30, 30]],
    hand_R: [[-60, 60], [-30, 30], [-30, 30]],
    thigh_L: [[-125, 30], [-35, 35], [-15, 45]],
    thigh_R: [[-125, 30], [-35, 35], [-45, 15]],
    shin_L: [[0, 150], [-5, 5], [-5, 5]],
    shin_R: [[0, 150], [-5, 5], [-5, 5]],
    foot_L: [[-35, 45], [-20, 20], [-20, 20]],
    foot_R: [[-35, 45], [-20, 20], [-20, 20]],
};
// 몸 높이 보정: 딛는 발 오차를 묶고(계단처럼 높이가 섞이면 작게) 나머지는 각 다리 IK가 처리.
function bodySupportCorrection(errors, stepped) {
    if (!errors.length)
        return 0;
    const hi = Math.max(...errors), lo = Math.min(...errors);
    const mixed = stepped || hi - lo > 0.12;
    const desired = mixed ? Math.max(-0.08, Math.min(0.06, (hi + lo) * 0.5)) : hi;
    return Math.max(-0.16, Math.min(0.18, desired));
}
// 들린 발목은 임계값을 넘을 때 한 번에 떨어뜨리지 않고 연속적으로 놓는다.
function groundFootCorrection(delta, stance, extra = 0) {
    if (delta >= 0)
        return Math.min(0.5, delta);
    // extra: 짧은 낙차를 화면상 부드럽게 흡수하는 동안(루트가 물리보다 높게 표시) 딛는 발이 바닥까지 내려가도록 허용 범위를 넓힌다
    if (stance <= 0 || delta <= -0.135 - extra)
        return 0;
    const t = clamp01((-delta - 0.045 - extra) / 0.09);
    return Math.max(-0.09 - extra, delta) * stance * (1 - t * t * (3 - 2 * t));
}
function groundIKWeight(vertical, horizontal) {
    const mag = Math.hypot(vertical, horizontal), full = vertical > 0 ? 0.012 : 0.035;
    return ease(clamp01((mag - 0.002) / (full - 0.002)));
}
/**
 * 트래버설 다리 키프레임(도): [t, 앞다리(L) 고관절 굽힘, 무릎, 뒷다리(R) 고관절, 무릎, 벌림].
 * 월드 점 IK 대신 각도로 — 스프링이 이어주므로 목표 전환·IK 한계·무릎 방향 전환에서 튀지 않는다.
 */
const MANTLE_LEGS = [
    [0.00, 12, 12, 10, 12, 4],
    [0.12, 40, 62, 8, 34, 6],
    [0.25, 52, 82, 22, 52, 9],
    [0.42, 96, 124, 58, 104, 13],
    [0.56, 102, 132, 98, 132, 12],
    [0.72, 72, 112, 100, 130, 8],
    [0.86, 38, 56, 44, 66, 5],
    [1.00, 8, 10, 8, 10, 4],
];
const VAULT_LEGS = [
    [0.00, 20, 22, 0, 24, 4],
    [0.16, 84, 112, 44, 96, 6],
    [0.40, 96, 124, 96, 128, 8],
    [0.62, 70, 92, 62, 104, 7],
    [0.82, 34, 28, 14, 42, 5],
    [1.00, 22, 20, -6, 26, 4],
];
function legKeys(table, t) {
    let i = 0;
    while (i < table.length - 2 && t > table[i + 1][0])
        i++;
    const a = table[i], b = table[i + 1];
    const u = Math.max(0, Math.min(1, (t - a[0]) / Math.max(1e-4, b[0] - a[0])));
    const w = u * u * (3 - 2 * u);
    return a.map((x, k) => x + (b[k] - x) * w);
}
function smoothstep01(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
class PoseSolver {
    sk;
    q;
    pose = new Skeleton_1.Pose();
    /** 트래버설 중 다리가 장애물에 들어간 깊이(m) — 다음 프레임 무릎 들어올림 보정에 사용 */
    travPen = { L: 0, R: 0 };
    travCorr = { L: { hip: 0, knee: 0 }, R: { hip: 0, knee: 0 } };
    global = new Skeleton_1.GlobalPose();
    /** 1인칭이면 달리기 전경을 줄인다(카메라 흔들림). CharacterSystem이 매 스텝 설정. */
    firstPerson = false;
    ang = {};
    vel = {};
    tgt = {};
    phase = 0;
    pivotPhase = 0;
    pivotW = 0;
    turnFlex = 0;
    turnRate = 0;
    hipTwist = 0;
    reachLean = 0;
    backpedal = false;
    phaseDir = 1;
    prevYaw = null;
    landing = 0;
    airT = 0;
    wasGrounded = true;
    stepLift = 0;
    prevRootY = null;
    /** 몸 높이 보정(m)과 속도 */
    body = { y: 0, v: 0 };
    /** 표시 루트 높이(물리 루트 계단 점프 스무딩) */
    vis = { y: NaN, rootY: NaN, grounded: true };
    anchors = { L: null, R: null };
    /** 발목 지면 보정량(월드, m) — 시간축 연속화. 판정(디딤·고정·IK 가중) 경계가 튀어도 화면은 매끄럽게. */
    corr = { L: new core_1.Vector3(), R: new core_1.Vector3() };
    /** 트래버설 진입·종료 블렌드 */
    blendFrom = new Skeleton_1.Pose();
    lastOut = new Skeleton_1.Pose();
    clock = 0;
    blendW = 0;
    wasTraverse = false;
    frame = (0, traversalPath_1.newTraversalFrame)();
    lastAnkle = { L: new core_1.Vector3(), R: new core_1.Vector3() };
    heldFoot = { L: new core_1.Vector3(), R: new core_1.Vector3() };
    hasAnkle = false;
    /** 진단용: 발목 IK 잔여 오차 */
    ikErr = { L: 0, R: 0 };
    /** 진단용: 마지막 지면 보정 결과 */
    diag = { body: 0, support: { L: 0, R: 0 }, phase: 0 };
    constructor(sk, query) {
        this.sk = sk;
        this.q = query;
        for (const j of Skeleton_1.JOINTS) {
            this.ang[j] = new Float32Array(3);
            this.vel[j] = new Float32Array(3);
            this.tgt[j] = new Float32Array(3);
        }
    }
    reset(root, yaw) {
        for (const j of Skeleton_1.JOINTS) {
            this.ang[j].fill(0);
            this.vel[j].fill(0);
            this.tgt[j].fill(0);
        }
        this.phase = this.pivotPhase = this.pivotW = this.turnFlex = this.turnRate = this.hipTwist = 0;
        this.backpedal = false;
        this.phaseDir = 1;
        this.prevYaw = null;
        this.landing = this.airT = this.stepLift = 0;
        this.wasGrounded = true;
        this.prevRootY = null;
        this.body.y = this.body.v = 0;
        this.vis.y = NaN;
        this.anchors.L = this.anchors.R = null;
        this.corr.L.setAll(0);
        this.corr.R.setAll(0);
        this.blendW = 0;
        this.wasTraverse = false;
        this.hasAnkle = false;
        this.pose.reset(this.sk.m.offset.pelvis);
    }
    put(j, x = 0, y = 0, z = 0) {
        const t = this.tgt[j];
        t[0] = x;
        t[1] = y;
        t[2] = z;
    }
    ground(x, z, aroundY, ignore) {
        const hit = this.q.raycast(new core_1.Vector3(x, aroundY + 0.55, z), new core_1.Vector3(x, aroundY - 0.75, z), { ignore, dynamic: true });
        return hit && hit.normal.y > 0.5 && !hit.surface.tags.includes('noStand') ? hit : null;
    }
    /** 자기 축(Y) 기준 스윙-트위스트 한계. 스윙은 (X축 성분/ax, Z축 성분/az) 타원 안으로, 비틀림은 ±tw. 연속. */
    static clampSwingTwist(q, ax, az, tw) {
        if (q.w < 0) q.scaleInPlace(-1);
        const tn = Math.hypot(q.y, q.w) || 1;
        let ta = 2 * Math.atan2(q.y / tn, q.w / tn);
        ta = Math.atan2(Math.sin(ta), Math.cos(ta));
        const T = new core_1.Quaternion(0, q.y / tn, 0, q.w / tn);
        const S = q.multiply(core_1.Quaternion.Inverse(T));
        if (S.w < 0) S.scaleInPlace(-1);
        const sn = Math.hypot(S.x, S.y, S.z);
        let vx = 0, vz = 0;
        if (sn > 1e-9) {
            const ang = 2 * Math.atan2(sn, S.w);
            vx = ang * S.x / sn; vz = ang * S.z / sn;
        }
        const k = Math.hypot(vx / ax, vz / az);
        if (k > 1) { vx /= k; vz /= k; }
        ta = Math.max(-tw, Math.min(tw, ta));
        const sa = Math.hypot(vx, vz);
        const S2 = sa > 1e-9 ? core_1.Quaternion.RotationAxis(new core_1.Vector3(vx / sa, 0, vz / sa), sa) : core_1.Quaternion.Identity();
        S2.multiplyToRef(core_1.Quaternion.RotationAxis(core_1.Vector3.UpReadOnly, ta), q);
        return q;
    }
    /** 오일러(ZXY) 분해 — 같은 회전의 두 표현 중 비틀림이 작은 쪽 */
    static decompZXY(q) {
        const X = new core_1.Vector3(1, 0, 0).rotateByQuaternionToRef(q, new core_1.Vector3()), Y = new core_1.Vector3(0, 1, 0).rotateByQuaternionToRef(q, new core_1.Vector3()), Z = new core_1.Vector3(0, 0, 1).rotateByQuaternionToRef(q, new core_1.Vector3());
        const x = Math.asin(Math.max(-1, Math.min(1, Y.z))), y = Math.atan2(-X.z, Z.z), z = Math.atan2(-Y.x, Y.y);
        const w = (a) => Math.atan2(Math.sin(a), Math.cos(a));
        const alt = [w(Math.PI - x), w(y + Math.PI), w(z + Math.PI)];
        return Math.abs(alt[1]) + Math.abs(alt[2]) < Math.abs(y) + Math.abs(z) ? alt : [x, y, z];
    }
    /**
     * 손 IK 공통: 목표(로컬)·가중치를 시간에 따라 부드럽게 따라가고(목표 전환·해제 때 튀지 않음),
     * 손목 비틀림은 아래팔로 넘기고 손목 꺾임은 해부학 한계 안으로 자른다.
     */
    hs = { L: null, R: null };
    handIK(s2, h, dt, rate = 22, wRate = 11) {
        const p = this.pose, sk = this.sk, m = sk.m, g = this.global;
        let st = this.hs[s2];
        const wt = Math.max(0, Math.min(1, h.weight));
        if (!st) st = this.hs[s2] = { w: 0, pos: h.pos.clone(), n: h.normal.clone(), f: h.fingers.clone() };
        const wk = 1 - Math.exp(-dt * wRate);
        if (st.w < 0.03 && wt > 0) {
            // 손이 쉬고 있다가 새로 잡을 때: 목표로 바로 두고 가중치만 올림
            st.pos.copyFrom(h.pos); st.n.copyFrom(h.normal); st.f.copyFrom(h.fingers);
        }
        else if (wt > 0) {
            const k = 1 - Math.exp(-dt * rate);
            core_1.Vector3.LerpToRef(st.pos, h.pos, k, st.pos);
            core_1.Vector3.LerpToRef(st.n, h.normal, k, st.n).normalize();
            core_1.Vector3.LerpToRef(st.f, h.fingers, k, st.f).normalize();
        }
        st.w += (wt - st.w) * wk;
        if (st.w <= 0.002) { st.w = 0; st.tx = undefined; return; }
        const a = `upperArm_${s2}`, b = `forearm_${s2}`, c = `hand_${s2}`;
        const saved = [p.q[a].clone(), p.q[b].clone(), p.q[c].clone()];
        (0, ik_1.solveTwoBone)(sk, p, g, a, b, st.pos, new core_1.Vector3(s2 === 'L' ? -0.25 : 0.25, -0.2, 1), -1, m.upperArm, m.forearm, { reached: false, mid: new core_1.Vector3() });
        const y = st.f.scale(-1).normalize();
        const x = st.n.scale(s2 === 'L' ? 1 : -1);
        const z = core_1.Vector3.Cross(x, y);
        if (z.lengthSquared() > 1e-6) {
            z.normalize();
            const G = (0, ik_1.basisToQuat)(y, z, new core_1.Quaternion());
            (0, ik_1.setEndRotation)(sk, p, g, c, G);
            const R = Math.PI / 180;
            // 손목 비틀림(자기 축 Y, 스윙-트위스트 분해 — 오일러 표현 전환으로 튀지 않음) 초과분은 아래팔(회내·회외)이 맡는다
            const twistY = (q) => { const a = 2 * Math.atan2(q.y, q.w); return Math.atan2(Math.sin(a), Math.cos(a)); };
            const tw = twistY(p.q[c]);
            let room = 0;
            if (Math.abs(tw) > 30 * R) {
                const fe = twistY(p.q[b]);
                room = Math.max(-80 * R - fe, Math.min(80 * R - fe, tw - Math.sign(tw) * 30 * R));
            }
            // 넘기는 양은 연속(초당 6 rad 한도): 목표가 반대편으로 넘어가도 아래팔이 한 프레임에 돌지 않게
            const prevT = st.tx ?? room;
            room = prevT + Math.max(-6 * dt, Math.min(6 * dt, room - prevT));
            st.tx = room;
            if (Math.abs(room) > 1e-4) {
                p.q[b].multiplyInPlace(core_1.Quaternion.RotationAxis(core_1.Vector3.UpReadOnly, room));
                (0, ik_1.setEndRotation)(sk, p, g, c, G);
            }
            // 손목 한계: 스윙(굽힘 ±70°·옆꺾임 ±35° 타원) + 비틀림 ±35° — 오일러 클램프는 표현이 뒤집히는 순간 손이 튀므로 쓰지 않는다
            PoseSolver.clampSwingTwist(p.q[c], 70 * R, 35 * R, 35 * R);
        }
        for (const [i, j] of [a, b, c].entries())
            core_1.Quaternion.SlerpToRef(saved[i], p.q[j], st.w, p.q[j]);
        sk.fk(p, g);
    }
    /** 차량 안(앉기·운전·내리기) 자세: 차 로컬(=운전석 루트 기준) 각도 + 손 IK. */
    wasVehicle = false;
    lastRoot = null;
    travGround = { L: 0, R: 0 };
    toeP = { L: 0, R: 0 };
    visLayer = false;
    lastYawOut = 0;
    /** 손 IK 상태(스무딩된 목표)를 기준틀 전환(서 있는 루트 ↔ 좌석 루트) 때 같은 월드 점으로 옮긴다 — 안 하면 손이 엉뚱한 곳에서 날아온다 */
    rebaseHands(oldRoot, oldYaw, newRoot, newYaw) {
        const qo = core_1.Quaternion.RotationAxis(UP, oldYaw), qn = core_1.Quaternion.RotationAxis(UP, -newYaw);
        for (const s2 of Skeleton_1.SIDES) {
            const st = this.hs[s2];
            if (!st)
                continue;
            const w = st.pos.rotateByQuaternionToRef(qo, new core_1.Vector3()).addInPlace(oldRoot);
            w.subtractInPlace(newRoot).rotateByQuaternionToRef(qn, st.pos);
            for (const v of [st.n, st.f])
                v.rotateByQuaternionToRef(qo, v).rotateByQuaternionToRef(qn, v);
        }
    }
    rebaseBlend(oldRoot, oldYaw, newRoot, newYaw) {
        const bf = this.blendFrom;
        const pw = bf.pelvisPos.rotateByQuaternionToRef(core_1.Quaternion.RotationAxis(UP, oldYaw), new core_1.Vector3()).addInPlace(oldRoot);
        pw.subtractInPlace(newRoot).rotateByQuaternionToRef(core_1.Quaternion.RotationAxis(UP, -newYaw), bf.pelvisPos);
        core_1.Quaternion.RotationAxis(UP, oldYaw - newYaw).multiplyToRef(bf.q.pelvis, bf.q.pelvis);
    }
    solveVehicle(dt, motor, view) {
        const vh = view.vehicle, p = this.pose, sk = this.sk, m = sk.m, g = this.global;
        const root = motor.visualFoot, yaw = motor.yaw;
        this.clock += dt;
        const yq = core_1.Quaternion.RotationAxis(UP, yaw);
        if (!this.wasVehicle && this.hasAnkle && this.lastRoot) {
            this.blendFrom.copyFrom(this.lastOut);
            this.rebaseBlend(this.lastRoot, this.lastYawOut, root, yaw);
            this.rebaseHands(this.lastRoot, this.lastYawOut, root, yaw);
            this.blendW = 1;
        }
        this.wasVehicle = true;
        const b = vh.sit, R = Math.PI / 180;
        const E = (j, x, y, z) => (0, ik_1.eulerZXY)(x * R, y * R, z * R, p.q[j]);
        for (const j of Skeleton_1.JOINTS)
            p.q[j].copyFromFloats(0, 0, 0, 1);
        const br = Math.sin(view.breath ?? 0) * (1 + 2 * (view.fatigue ?? 0));
        E('pelvis', -7 * b, vh.bodyYaw / R, 0);
        const dk = vh.duck ?? 0;
        E('spine', 3 * (1 - b) - 7 * b + 20 * dk, 0, 0);
        E('chest', 2 * b + br * 0.8 + 14 * dk, 0, 0);
        E('neck', -2 * b + 6 * dk, vh.headYaw / R * 0.4, 0);
        E('head', (vh.headPitch ?? 0) / R * 0.7, vh.headYaw / R * 0.6, 0);
        for (const s2 of Skeleton_1.SIDES) {
            const sg = Skeleton_1.sideSign(s2);
            const lift = vh.legLift * (s2 === (vh.side === 'R' ? 'R' : 'L') ? 1 : 0.65);
            E(`thigh_${s2}`, -(86 * b + 48 * lift), 0, sg * (3 + 7 * b));
            E(`shin_${s2}`, 4 + 88 * b + 72 * lift, 0, 0);
            E(`foot_${s2}`, -(12 * b) + 8 * lift, 0, 0);
            E(`upperArm_${s2}`, -(6 + 24 * b), 0, sg * 7);
            E(`forearm_${s2}`, -(14 + 38 * b), 0, 0);
        }
        p.pelvisPos.copyFrom(vh.pelvisRel);
        sk.fk(p, g);
        for (const s2 of Skeleton_1.SIDES) {
            const h = s2 === 'L' ? vh.handL : vh.handR;
            if (h)
                this.handIK(s2, h, dt, 26);
        }
        if (this.blendW > 0.001) {
            this.blendW *= 1 - (0, ik_1.damp)(0.07, dt);
            for (const j of Skeleton_1.JOINTS)
                core_1.Quaternion.SlerpToRef(p.q[j], this.blendFrom.q[j], this.blendW, p.q[j]);
            core_1.Vector3.LerpToRef(p.pelvisPos, this.blendFrom.pelvisPos, this.blendW, p.pelvisPos);
        }
        this.lastOut.copyFrom(p);
        sk.fk(p, g);
        for (const s2 of Skeleton_1.SIDES)
            g.pos[`foot_${s2}`].rotateByQuaternionToRef(yq, this.lastAnkle[s2]).addInPlace(root);
        this.hasAnkle = true;
        this.lastRoot = root.clone();
        this.lastYawOut = yaw;
        this.prevYaw = null;
        this.anchors.L = this.anchors.R = null;
        return p;
    }
    update(dt, motor, view) {
        const vphase = view.vehicle?.phase;
        if (vphase === 'sit' || vphase === 'close' || vphase === 'drive' || vphase === 'shift' || vphase === 'exitOpen' || vphase === 'unsit')
            return this.solveVehicle(dt, motor, view);
        const p = this.pose, sk = this.sk, m = sk.m, g = this.global;
        const root = motor.visualFoot, yaw = motor.yaw;
        const leavingVehicle = this.wasVehicle;
        this.wasVehicle = false;
        if (leavingVehicle && this.lastRoot)
            this.rebaseHands(this.lastRoot, this.lastYawOut, root, yaw);
        this.clock += dt;
        const yq = core_1.Quaternion.RotationAxis(UP, yaw), inv = core_1.Quaternion.RotationAxis(UP, -yaw);
        const localDir = (v) => v.rotateByQuaternionToRef(inv, new core_1.Vector3());
        const local = (v) => localDir(v.subtract(root));
        const toWorld = (v) => v.rotateByQuaternionToRef(yq, new core_1.Vector3()).addInPlace(root);
        const ignore = view.interaction?.spec.kind === 'carry' ? [view.interaction.spec.body] : [];
        const traverse = !!view.traverse;
        // 계단 모서리에서 잠깐 미끄러지는 상태·아주 짧은 체공은 자세상 '디딤'으로 본다(공중 자세로 튀지 않게)
        const grounded = (motor.support === 'grounded' || ((motor.support === 'sliding' || motor.airTime < 0.12) && motor.velocity.y > -2.5 && motor.jumpCooldown <= 0)) && !traverse;
        // ── 공통 상태 ──
        const rel = motor.velocity.subtract(motor.supportVelocity);
        rel.y = 0;
        const speed = grounded ? Math.hypot(rel.x, rel.z) : Math.hypot(rel.x, rel.z) * 0.6;
        const vLocal = localDir(rel);
        const runSpeed = config_1.CharacterConfig.move.runSpeed;
        const walking = clamp01(speed / 1.15);
        const run = clamp01((speed - 2.6) / Math.max(0.5, runSpeed - 2.6));
        const moving = walking * (1 - 0.05 * run);
        // 회전 속도(rad/s) — 지지면 회전은 제외
        let dyaw = this.prevYaw === null ? 0 : (0, ik_1.wrapAngle)(yaw - this.prevYaw);
        if (grounded)
            dyaw -= motor.supportYawRate * dt;
        this.prevYaw = yaw;
        const rawTurn = dyaw / Math.max(dt, 1e-3);
        this.turnRate += (rawTurn - this.turnRate) * (1 - Math.exp(-14 * dt));
        const turn = this.turnRate;
        this.turnFlex += (clamp01(Math.abs(turn) * 0.16) - this.turnFlex) * (1 - Math.exp(-12 * dt));
        // 이동 방향(몸 기준): 앞/옆 비율. 뒤로 걸으면 위상을 거꾸로 돌린다.
        // 옆·대각 이동: 골반을 이동 방향으로 최대 ~50° 틀고(상체는 반대로 돌려 정면 유지), 다리는 골반 기준으로 걷는다.
        let moveAng = speed > 0.12 ? Math.atan2(vLocal.x, vLocal.z) : 0; // 0 = 앞, +90° = 왼쪽
        // 뒷걸음 판정: 히스테리시스(115°에서 진입, 105°에서 해제) — 경계에서 켜졌다 꺼졌다 하지 않게
        if (!grounded || speed < 0.12)
            this.backpedal = false;
        else if (!this.backpedal && Math.abs(moveAng) > 2.0)
            this.backpedal = true;
        else if (this.backpedal && Math.abs(moveAng) < 1.83)
            this.backpedal = false;
        const backpedal = this.backpedal;
        if (backpedal)
            moveAng = moveAng - Math.sign(moveAng) * Math.PI;
        // 위상 진행 방향(+1 앞, -1 뒤)을 연속값으로 — 옆 스윙 항이 전환 순간 부호째 뒤집히지 않게
        this.phaseDir += ((backpedal ? -1 : 1) - this.phaseDir) * (1 - Math.exp(-dt * 10));
        // 3인칭은 몸이 이동 방향으로 돌아가므로 골반 비틀기 불필요(겹치면 회전 중 엉덩이가 이중으로 돎) → 1인칭에서만
        const twistTarget = grounded && this.firstPerson && !view.interaction ? Math.max(-0.85, Math.min(0.85, moveAng)) * clamp01((speed - 0.12) / 0.4) : 0;
        this.hipTwist += (twistTarget - this.hipTwist) * (1 - Math.exp(-8 * dt));
        const resid = moveAng - this.hipTwist;
        const fwdFrac = Math.cos(resid) * (backpedal ? -1 : 1);
        const sideFrac = Math.sin(resid) * (backpedal ? -1 : 1);
        const gait = speed * dt * TAU / strideLength(speed);
        const turnStep = Math.abs(dyaw) * 2.2;
        const phaseStep = backpedal && gait > turnStep ? -gait : Math.max(gait, turnStep);
        this.phase = ((this.phase + phaseStep) % TAU + TAU) % TAU;
        const phase = this.phase;
        const s = Math.sin(phase);
        // 착지·공중
        if (grounded && !this.wasGrounded && !this.wasTraverse)
            this.landing = 1;
        this.wasGrounded = grounded;
        this.landing = Math.max(0, this.landing - dt * 3.6);
        this.airT = grounded ? 0 : this.airT + dt;
        const descent = ease(clamp01((0.7 - motor.velocity.y) / 3.7));
        // 계단 오름(물리 루트가 위로 점프한 스텝) → 다리 들어올림 가산
        const rise = this.prevRootY === null ? 0 : motor.footPosition.y - this.prevRootY;
        this.prevRootY = motor.footPosition.y;
        this.stepLift = Math.max(this.stepLift * Math.exp(-dt * 10), grounded ? clamp01(Math.max(0, rise) * 2.5) : 0);
        const icrouch = view.interaction?.crouch ?? 0;
        const crouch = grounded ? 5 + 7 * moving + 11 * this.turnFlex + 12 * this.landing + 40 * icrouch : 0;
        const stepping = Math.max(moving, this.turnFlex * 0.38);
        // 제자리 회전: 45°마다 한 걸음
        const pivotTarget = grounded && !view.interaction ? clamp01((Math.abs(turn) - 0.12) / 1.2) * (1 - clamp01((speed - 0.12) / 0.43)) : 0;
        if (pivotTarget > 0.01 && this.pivotW < 0.01)
            this.pivotPhase = turn < 0 ? Math.PI : 0;
        this.pivotW += (pivotTarget - this.pivotW) * (1 - Math.exp(-dt * 16));
        if (this.pivotW < 0.005 || !grounded)
            this.pivotW = 0;
        if (pivotTarget > 0.005)
            this.pivotPhase = (this.pivotPhase + Math.abs(turn) * 4 * dt) % TAU;
        // ── 관절 각도 목표(도). 부호는 D21 규약: 다리·팔 앞으로 = -X, 무릎 굽힘 = +X, 팔꿈치 굽힘 = -X, 상체 앞숙임 = +X ──
        for (const j of Skeleton_1.JOINTS)
            this.tgt[j].fill(0);
        const tdeg = turn / D; // deg/s
        const turnDeg = Math.max(-1, Math.min(1, turn / 3)); // -1..1
        const tw = this.hipTwist / D;
        this.put('pelvis', 0, tw + Math.max(-8, Math.min(8, turn * 1.2)) - 4 * s * moving * Math.max(0, fwdFrac), 0);
        const carryBack = view.interaction?.spec.kind === 'carry' && view.interaction.two && (view.interaction.phase === 'hold' || view.interaction.phase === 'lift') ? 5 : 0;
        // 지침: 서 있으면 상체를 숙이고 크게 숨쉼(어깨·가슴이 오르내림), 걸을 땐 약간 숙임
        const fat = grounded && !traverse ? (view.fatigue ?? 0) : 0, brth = Math.sin(view.breath ?? 0);
        this.put('spine', (crouch - 28 * icrouch) * 0.78 + (this.firstPerson ? 4 : 14) * run - carryBack + fat * (14 * (1 - moving) + 5 * moving), -tw * 0.6 - Math.max(-9, Math.min(9, turn * 0.65)), 0);
        this.put('chest', crouch * 0.25 + Math.sin(this.clock * 1.7) * 0.8 - brth * 3.2 * fat + 6 * fat * (1 - moving), -tw * 0.4 + (10 + 4 * run) * s * moving * Math.max(0, fwdFrac) + Math.max(-13, Math.min(13, turn * 0.9)), 0);
        this.put('neck', -crouch * 0.16, 0, 0);
        this.put('head', -crouch * 0.12, -Math.max(-12, Math.min(12, turn * 0.75)), 0);
        for (const [side, o] of [['L', 0], ['R', Math.PI]]) {
            const sign = side === 'L' ? 1 : -1;
            const q = Math.sin(phase + o), push = Math.cos(phase + o);
            if (traverse) {
                const plan = view.traverse.plan;
                const k = legKeys(plan.kind === 'vault' ? VAULT_LEGS : MANTLE_LEGS, view.traverse.t);
                const lead = side === 'L';
                // 벽 관통 보정: 들어간 깊이만큼 그 다리 무릎을 더 들어 올림(연속값, 스프링으로 이어짐)
                const lift = 0;
                const hipT = (lead ? k[1] : k[3]) + lift, kneeT = (lead ? k[2] : k[4]) + lift * 1.1;
                this.put(`thigh_${side}`, -hipT, 0, sign * k[5]);
                this.put(`shin_${side}`, kneeT, 0, 0);
                this.put(`foot_${side}`, -Math.max(-30, Math.min(30, kneeT - hipT)) * 0.6, 0, 0);
                this.put(`upperArm_${side}`, -20, 0, sign * 8);
                this.put(`forearm_${side}`, -40, 0, 0);
                continue;
            }
            if (!grounded && !traverse) {
                // 이륙: 한쪽 무릎을 들고, 하강하며 그 다리를 뻗어 착지 준비. 뒷다리는 접힘.
                const lead = side === 'L';
                // 하강이 진행될수록 두 다리를 착지 준비 자세(살짝 굽힌 채 몸 밑)로 모은다 → 착지 순간 다리가 휘둘리지 않음
                this.put(`thigh_${side}`, -(lead ? 64 - 50 * descent : -7 + 2 * descent), 0, sign * 3);
                this.put(`shin_${side}`, lead ? 68 - 50 * descent : 24 - 4 * descent, 0, 0);
                this.put(`foot_${side}`, -(lead ? 5 - 9 * descent : 4 - 8 * descent), 0, 0);
                this.put(`upperArm_${side}`, -(22 + 7 * Math.min(this.airT, 1.5)), 0, sign * 8);
                this.put(`forearm_${side}`, -48, 0, 0);
                continue;
            }
            const lift = this.stepLift * Math.max(0, q);
            // 앞뒤 스윙은 진행 방향 앞 성분만큼, 옆 걸음은 고관절 벌림으로.
            const fwdAmp = Math.abs(fwdFrac);
            const amp = hipAmplitude(Math.max(speed, 0.4), m.thigh + m.shin, run);
            let hip = amp * stepping * q * fwdAmp + sign * 2 + crouch * 0.53;
            let knee = ((53 + 42 * run) * Math.max(push, 0) + 5) * stepping + crouch * 0.65;
            hip += lift * 16;
            knee += lift * 22;
            // 옆 성분: 고관절 벌림·모음으로 좌우 스윙(+Z = 발이 캐릭터 왼쪽으로). 모음(교차)은 작게 제한.
            let abd = sign * 4 + 24 * stepping * q * sideFrac * this.phaseDir;
            abd = sign > 0 ? Math.max(-6, abd) : Math.min(6, abd);
            abd *= sign; // 아래에서 sign을 다시 곱하므로 상쇄
            if (this.pivotW) {
                const pp = (this.pivotPhase + o) % TAU, swingLift = pp < Math.PI ? Math.sin(pp) : 0;
                const pw = this.pivotW;
                hip = hip * (1 - pw) + (8 + 22 * swingLift) * pw;
                knee = knee * (1 - pw) + (7 + 32 * swingLift) * pw;
                abd = abd * (1 - pw) + (4 + 5 * swingLift) * pw;
            }
            const ankle = Math.max(-35, Math.min(30, knee - hip)) * 0.65;
            this.put(`thigh_${side}`, -hip, 0, sign * abd);
            this.put(`shin_${side}`, knee, 0, 0);
            this.put(`foot_${side}`, -ankle, 0, 0); // 발목: 정강이 기울기의 65%를 상쇄(발바닥 거의 수평)
            // 팔 벌림: 같은 쪽 허벅지가 옆으로 나오는 만큼 팔도 비켜 준다(옆·대각 이동에서 손이 허벅지를 스치지 않게)
            this.put(`upperArm_${side}`, (23 + 22 * run) * moving * q * fwdAmp * (backpedal ? 0.5 : 1) - 6 * this.turnFlex, 0, sign * (6 + 3 * moving + 0.8 * Math.max(0, abd - 4)));
            this.put(`forearm_${side}`, -(10 + 8 * moving + 60 * run + 10 * moving * Math.max(0, -q) * (1 - run) + 5 * this.turnFlex), 0, 0);
        }
        // ── 임계감쇠 스프링 + 관절 한계 ──
        // 스프링 강성: 이동 중 다리는 강하게(위상 지연 ↓ → 디딤 판정과 실제 다리 동작 일치), 팔은 중간, 몸통은 부드럽게.
        const legK = traverse ? 30 : grounded ? 25 + 45 * stepping : 19, armK = grounded ? 25 + 15 * moving : 19, bodyK = grounded ? 25 : 19;
        for (const j of Skeleton_1.JOINTS) {
            const stiff = /^(thigh|shin|foot)/.test(j) ? legK : /^(upperArm|forearm)/.test(j) ? armK : bodyK, decay = Math.exp(-stiff * dt);
            const a = this.ang[j], v = this.vel[j], t = this.tgt[j], lim = LIMITS[j];
            for (let k = 0; k < 3; k++) {
                const lo = lim[k][0], hi = lim[k][1], target = Math.max(lo, Math.min(hi, t[k]));
                const err = a[k] - target, term = v[k] + stiff * err;
                v[k] = (v[k] - stiff * term * dt) * decay;
                a[k] = Math.max(lo, Math.min(hi, target + (err + term * dt) * decay));
                if ((a[k] === lo && v[k] < 0) || (a[k] === hi && v[k] > 0))
                    v[k] = 0;
            }
        }
        // ── 포즈 조립 ──
        p.reset(m.offset.pelvis);
        for (const j of Skeleton_1.JOINTS) {
            const a = this.ang[j];
            (0, ik_1.eulerZXY)(a[0] * D, a[1] * D, a[2] * D, p.q[j]);
        }
        // 시선(1·3인칭 공통): 척추→머리로 나눠 따라감
        // 뒤쪽(±180° 근처)을 보면 좌우 판정이 한 프레임에 뒤집히므로, 1.6 rad 너머는 정면으로 서서히 되돌린다(연속)
        const lookOff = (0, ik_1.wrapAngle)(view.lookYaw - yaw), lookFade = Math.max(0, Math.min(1, (Math.PI - Math.abs(lookOff)) / (Math.PI - 1.6)));
        let lookY = Math.max(-1.1, Math.min(1.1, lookOff)) * lookFade, lookP = view.lookPitch;
        // 상호작용 대상(손잡이 등)을 본다: 카메라 시선과 블렌드
        const lw = view.lookTargetWeight ?? 0;
        if (lw > 0.001 && view.lookTarget) {
            const lt = local(view.lookTarget), hz = Math.hypot(lt.x, lt.z);
            const ty = Math.max(-1.1, Math.min(1.1, Math.atan2(lt.x, lt.z))), tp = Math.max(-0.9, Math.min(0.9, Math.atan2(1.5 - lt.y, Math.max(0.1, hz))));
            lookY += (ty - lookY) * lw;
            lookP += (tp - lookP) * lw;
        }
        for (const [j, w] of [['spine', 0.15], ['chest', 0.25], ['neck', 0.3], ['head', 0.3]])
            p.q[j].multiplyInPlace(core_1.Quaternion.RotationYawPitchRoll(lookY * w, lookP * w, 0));
        // 골반 상하(보행 리듬) — 작게. 상호작용 웅크림은 골반을 내린다.
        // 걷기: 다리가 가장 벌어질 때(양발 지지) 골반이 가장 낮고 지나칠 때 가장 높음(역진자). 달리기: 디딤 중간이 가장 낮음.
        const c2 = Math.cos(phase * 2);
        const bob = grounded ? moving * ((1 - run) * 0.024 * (1 - c2) * 0.5 + run * 0.05 * (1 + c2) * 0.5) : 0;
        p.pelvisPos.y -= bob + icrouch * 0.55; // 낮은 물체: 허리보다 무릎으로 앉는다(바닥 물체 ≈ 깊은 스쿼트)
        this.crouchDrop = icrouch * 0.55;
        // 표시 높이: 물리 루트의 계단 점프를 스무딩(오프셋만, 공중에서는 감쇠)
        if (!Number.isFinite(this.vis.y) || traverse) {
            this.vis.y = root.y;
        }
        else if (grounded && this.vis.grounded) {
            const rate = 12 + Math.min(7.5, speed) * 2, maxD = Math.max(2.4, speed * 0.8 + 0.6) * dt;
            const d = (root.y - this.vis.y) * (1 - Math.exp(-dt * rate));
            this.vis.y += Math.max(-maxD, Math.min(maxD, d));
        }
        else {
            const off = this.vis.y - (Number.isFinite(this.vis.rootY) ? this.vis.rootY : root.y);
            this.vis.y = root.y + off * Math.exp(-dt * 12);
        }
        this.vis.rootY = root.y;
        this.vis.grounded = grounded;
        // 모터의 표시 오프셋(visualDY)이 이미 계단·낙차 단절을 흡수하므로 여기서는 추가 지연을 두지 않는다(이중 스무딩 = 딛는 발이 뜸)
        p.pelvisPos.y += Math.max(-0.45, Math.min(0.45, this.vis.y - root.y));
        // ── 트래버설(Vault/Mantle): 기존 경로 함수 그대로 ──
        let tf = null;
        if (traverse) {
            tf = (0, traversalPath_1.traversalFrame)(view.traverse.plan, view.traverse.t, m.pelvisHeight, this.frame);
            p.pelvisPos.copyFrom(local(tf.pelvis));
            (0, ik_1.eulerZXY)(tf.lean, 0, 0, p.q.spine);
            if (!this.wasTraverse && this.hasAnkle) {
                this.heldFoot.L.copyFrom(this.lastAnkle.L);
                this.heldFoot.R.copyFrom(this.lastAnkle.R);
            }
        }
        if (!grounded && !traverse) {
            // 지면 맞춤 몸높이 보정(골반 낮춤)은 발이 떨어지는 순간 끊지 않고 서서히 푼다(도약·발 헛디딤에서 골반 튐 방지)
            this.body.y *= Math.exp(-dt * 9);
            this.body.v = 0;
            p.pelvisPos.y += this.body.y;
        }
        sk.fk(p, g);
        if (!grounded) {
            this.corr.L.scaleInPlace(Math.exp(-dt * 20));
            this.corr.R.scaleInPlace(Math.exp(-dt * 20));
        }
        if (grounded) {
            // 다리 스프링 지연(임계감쇠 ≈ 2/k 초)만큼 디딤 판정 위상을 늦춘다
            const lag = (phaseStep / Math.max(dt, 1e-4)) * 2 / legK;
            this.dropExtra = Math.min(0.3, Math.max(0, motor.visualDY));
            this.groundFit(dt, p, g, root, yaw, yq, local, toWorld, speed, phase - lag, ignore);
        }
        else if (tf) {
            // 다리는 각도 키프레임(위) — 여기서는 장애물 관통 깊이만 재서 다음 프레임 보정에 쓴다
            const pl = view.traverse.plan, face = pl.edge.subtract(pl.dir.scale(0.05));
            for (const s2 of Skeleton_1.SIDES) {
                let pen = 0;
                for (const j of [`shin_${s2}`, `foot_${s2}`]) {
                    const w = toWorld(g.pos[j]);
                    const into = core_1.Vector3.Dot(w.subtract(face), pl.dir);
                    const below = pl.edge.y + 0.06 - w.y;
                    const depth = pl.kind === 'vault' ? Math.min(pl.depth + 0.1, into) : into;
                    if (into > 0 && below > 0)
                        pen = Math.max(pen, Math.min(into + 0.04, below, Math.max(0, depth) + 0.04));
                }
                this.travPen[s2] += (pen - this.travPen[s2]) * (pen > this.travPen[s2] ? 1.0 : 0.12);
            }
            // 같은 프레임 월드 공간 보정(연속): 엉덩이가 모서리 아래면 무릎이 벽면을 넘지 않게 허벅지를 펴고,
            // 위면 무릎·발목이 윗면 위로 오도록 더 접는다. 입력이 연속이라 결과도 연속 — 튐 없음.
            const ss = smoothstep01, top = pl.edge.y + 0.05, fade = 1 - smoothstep01((view.traverse.t - 0.86) / 0.14);
            let changed = false;
            for (const s2 of Skeleton_1.SIDES) {
                const th = `thigh_${s2}`, sh = `shin_${s2}`, ft = `foot_${s2}`;
                const hipW = toWorld(g.pos[th]), kneeW = toWorld(g.pos[sh]);
                const f = core_1.Vector3.Dot(kneeW.subtract(hipW), pl.dir), dn = hipW.y - kneeW.y;
                const phi = Math.atan2(f, dn);
                const kInto = core_1.Vector3.Dot(kneeW.subtract(face), pl.dir), kBelow = top - kneeW.y;
                let kPen = Math.min(kInto, kBelow);
                if (pl.kind === 'vault')
                    kPen = Math.min(kPen, pl.depth + 0.05 - kInto);
                const w = ss((kPen + 0.05) / 0.1);
                const up = ss((hipW.y - (pl.edge.y - 0.06)) / 0.14);
                const dist = core_1.Vector3.Dot(face.subtract(hipW), pl.dir) - 0.04;
                const phiWall = dist >= m.thigh ? Math.PI / 2 : dist <= 0 ? 0 : Math.asin(dist / m.thigh);
                const de = Math.max(0, phi - phiWall);
                const phiTop = Math.acos(Math.max(-1, Math.min(1, (hipW.y - (top + 0.03)) / m.thigh)));
                const df = Math.max(0, Math.min(1.2, phiTop - phi));
                const raw = fade * w * ((1 - up) * de - up * df);
                const cs = this.travCorr[s2];
                cs.hip += (raw - cs.hip) * (1 - Math.exp(-dt * (Math.abs(raw) > Math.abs(cs.hip) ? 45 : 16)));
                const delta = cs.hip;
                if (Math.abs(delta) > 1e-4) {
                    p.q[th].multiplyInPlace(core_1.Quaternion.RotationAxis(core_1.Vector3.Right(), delta));
                    changed = true;
                }
            }
            if (changed)
                sk.fk(p, g);
            changed = false;
            for (const s2 of Skeleton_1.SIDES) {
                const aw = toWorld(g.pos[`foot_${s2}`]);
                const aInto = core_1.Vector3.Dot(aw.subtract(face), pl.dir), aBelow = pl.edge.y + m.ankleHeight + 0.02 - aw.y;
                // 미리 접기(+6 cm)는 벽면 쪽(수평)만: 윗면에 제대로 선 발까지 접어 올리면 몸이 떠 보인다
                let pen = aBelow > 0 ? Math.min(aInto + 0.06, aBelow) : 0;
                if (pl.kind === 'vault')
                    pen = Math.min(pen, pl.depth + 0.05 - aInto);
                const rawA = fade * Math.min(1.5, Math.max(0, pen) * 6);
                const cs = this.travCorr[s2];
                cs.knee += (rawA - cs.knee) * (1 - Math.exp(-dt * (rawA > cs.knee ? 45 : 16)));
                const sq = p.q[`shin_${s2}`], kx = 2 * Math.atan2(sq.x, sq.w);
                const da = Math.min(cs.knee, Math.max(0, 2.6 - kx));
                if (da > 1e-4) {
                    p.q[`shin_${s2}`].multiplyInPlace(core_1.Quaternion.RotationAxis(core_1.Vector3.Right(), da));
                    changed = true;
                }
            }
            if (changed)
                sk.fk(p, g);
            // 착지 구간: 발목이 그 아래 바닥(장애물 윗면 포함)보다 낮으면 다리 IK로 바닥 위에 세운다
            for (const s2 of Skeleton_1.SIDES) {
                const aw = toWorld(g.pos[`foot_${s2}`]);
                const hit = this.ground(aw.x, aw.z, aw.y + 0.2, ignore);
                if (!hit || hit.point.y > pl.edge.y - 0.15)
                    continue;
                const need = hit.point.y + m.ankleHeight + 0.01 - aw.y;
                const cg = this.travGround[s2];
                const tgt = Math.max(0, need);
                this.travGround[s2] = tgt > cg ? Math.min(tgt, cg + 5 * dt) : cg + (tgt - cg) * (1 - Math.exp(-dt * 14));
                const lift = this.travGround[s2];
                if (lift < 1e-3)
                    continue;
                const goal = local(new core_1.Vector3(aw.x, aw.y + lift, aw.z));
                const footGlobal = g.rot[`foot_${s2}`].clone();
                const kneeFacing = new core_1.Vector3(0, 0, 1).rotateByQuaternionToRef(g.rot[`thigh_${s2}`], new core_1.Vector3());
                (0, ik_1.solveTwoBone)(sk, p, g, `thigh_${s2}`, `shin_${s2}`, goal, kneeFacing, 1, m.thigh, m.shin, { reached: false, mid: new core_1.Vector3() });
                sk.fkChain(p, g, `foot_${s2}`);
                (0, ik_1.setEndRotation)(sk, p, g, `foot_${s2}`, footGlobal);
            }
        }
        else {
            this.travGround.L = this.travGround.R = 0;
            this.travPen.L *= 0.8;
            this.travPen.R *= 0.8;
            for (const s2 of Skeleton_1.SIDES)
                this.travCorr[s2].hip = this.travCorr[s2].knee = 0;
        }
        // ── 손이 팔 길이 밖이면 그만큼 상체를 숙여 어깨를 가져간다(낮은 서랍·문고리) ──
        if (!tf) {
            let lean = 0;
            for (const s2 of Skeleton_1.SIDES) {
                const h = view.hands[s2];
                if (h.weight <= 0)
                    continue;
                const sh = toWorld(g.pos[`upperArm_${s2}`]);
                const excess = core_1.Vector3.Distance(sh, h.pos) - (m.upperArm + m.forearm) * 0.9;
                const below = Math.max(0, sh.y - h.pos.y - 0.25) * (1 - 0.7 * icrouch);
                lean = Math.max(lean, Math.min(0.85, Math.max(0, excess) * 1.8 + below * 0.25) * h.weight);
            }
            this.reachLean += (lean - this.reachLean) * (1 - Math.exp(-dt * 10));
            if (this.reachLean > 0.002) {
                p.q.spine.multiplyInPlace(core_1.Quaternion.RotationAxis(core_1.Vector3.Right(), this.reachLean * 0.6));
                p.q.chest.multiplyInPlace(core_1.Quaternion.RotationAxis(core_1.Vector3.Right(), this.reachLean * 0.4));
                // 빈 팔은 상체를 따라 뒤로 들리지 않고 아래로 늘어지게(숙인 만큼 어깨에서 앞으로)
                for (const s2 of Skeleton_1.SIDES) {
                    const free = 1 - view.hands[s2].weight;
                    if (free > 0)
                        p.q[`upperArm_${s2}`].multiplyInPlace(core_1.Quaternion.RotationAxis(core_1.Vector3.Right(), -this.reachLean * 0.95 * free));
                }
                sk.fk(p, g);
            }
        }
        // ── 손 IK(상호작용·트래버설) ──
        for (const s2 of Skeleton_1.SIDES) {
            let h = view.hands[s2];
            if (tf)
                h = { weight: tf.handWeight, pos: s2 === 'L' ? tf.handL : tf.handR, normal: UP, fingers: view.traverse.plan.dir };
            this.handIK(s2, { weight: h.weight, pos: local(h.pos), normal: localDir(h.normal), fingers: localDir(h.fingers) }, dt, tf ? 45 : (view.interaction && ['hinge', 'slide', 'carry'].includes(view.interaction.spec.kind) && view.interaction.phase !== 'reach') ? 60 : 22, tf ? 40 : 11);
        }
        // ── 트래버설 진입·종료: 출력 블렌드(모든 관절 + 골반) ──
        if (traverse !== this.wasTraverse && this.hasAnkle) {
            this.blendFrom.copyFrom(this.lastOut);
            this.blendW = 1;
        }
        if (leavingVehicle && this.hasAnkle && this.lastRoot) {
            this.blendFrom.copyFrom(this.lastOut);
            this.rebaseBlend(this.lastRoot, this.lastYawOut, root, yaw);
            this.blendW = 1;
        }
        this.wasTraverse = traverse;
        if (this.blendW > 0.001) {
            this.blendW *= 1 - (0, ik_1.damp)(0.06, dt);
            for (const j of Skeleton_1.JOINTS)
                core_1.Quaternion.SlerpToRef(p.q[j], this.blendFrom.q[j], this.blendW, p.q[j]);
            core_1.Vector3.LerpToRef(p.pelvisPos, this.blendFrom.pelvisPos, this.blendW, p.pelvisPos);
        }
        this.lastOut.copyFrom(p);
        sk.fk(p, g);
        for (const s2 of Skeleton_1.SIDES)
            g.pos[`foot_${s2}`].rotateByQuaternionToRef(yq, this.lastAnkle[s2]).addInPlace(root);
        this.hasAnkle = true;
        this.lastRoot = root.clone();
        this.lastYawOut = yaw;
        this.diag.phase = phase;
        return p;
    }
    /** 지면 보정: 몸 높이(묶음·스프링) → 다리별 수직 IK + 딛는 발 제한 고정. */
    groundFit(dt, p, g, root, yaw, yq, local, toWorld, speed, phase, ignore) {
        const sk = this.sk, m = sk.m;
        const blend = clamp01((speed - 0.15) / 0.5);
        const stance = { L: 1 - blend + blend * supportWeight(phase, 'L'), R: 1 - blend + blend * supportWeight(phase, 'R') };
        // 1) 몸 높이 보정
        const errors = [];
        let lo = Infinity, hi = -Infinity;
        const hits = {};
        for (const s of Skeleton_1.SIDES) {
            const aw = toWorld(g.pos[`foot_${s}`]);
            const hit = this.ground(aw.x, aw.z, root.y, ignore);
            hits[s] = hit;
            if (!hit || Math.abs(hit.point.y - root.y) > 0.5)
                continue;
            lo = Math.min(lo, hit.point.y);
            hi = Math.max(hi, hit.point.y);
            const w = stance[s];
            // 의도한 쭈그림(골반 하강)은 몸 높이 보정에서 제외 → 다리 IK가 무릎을 굽혀 발을 땅에 붙인다
            if (w > 0)
                errors.push((hit.point.y + m.ankleHeight - aw.y - (this.crouchDrop ?? 0)) * w);
        }
        const stepped = hi - lo > 0.08;
        const desired = bodySupportCorrection(errors, stepped);
        const rate = 19 + Math.min(7.5, speed) * 0.7, decay = Math.exp(-rate * dt);
        const e = this.body.y - desired, term = this.body.v + rate * e;
        const ny = desired + (e + term * dt) * decay;
        this.body.v = (this.body.v - rate * term * dt) * decay;
        const lim = Math.max(2.4, speed * 0.8 + 0.6);
        this.body.y += Math.max(-lim * dt, Math.min(lim * dt, ny - this.body.y));
        this.body.v = Math.max(-lim, Math.min(lim, this.body.v));
        p.pelvisPos.y += this.body.y;
        sk.fk(p, g);
        this.diag.body = this.body.y;
        // 2) 다리별 IK
        for (const s of Skeleton_1.SIDES) {
            this.ikErr[s] = 0;
            const aw = toWorld(g.pos[`foot_${s}`]);
            // 딛는 동안 월드 고정(0.16 m 안에서만, 0.32 m 까지 서서히 놓음)
            let x = aw.x, z = aw.z, anchorW = 0;
            const intent = supportWeight(phase, s), gb = clamp01((speed - 0.15) / 0.5);
            const hit0 = hits[s] ?? this.ground(aw.x, aw.z, root.y, ignore);
            if (intent > 0 && gb > 0 && hit0) {
                let st = this.anchors[s];
                if (!st && Math.abs(hit0.point.y + m.ankleHeight - aw.y) <= 0.10)
                    st = { x: aw.x, z: aw.z, y: hit0.point.y, age: 0 };
                if (st) {
                    const dist = Math.hypot(st.x - aw.x, st.z - aw.z);
                    st.age = Math.min(0.09, st.age + dt);
                    const acq = clamp01(st.age / 0.09);
                    anchorW = intent * gb * ease(acq) * (1 - clamp01((dist - 0.2) / 0.18));
                    if (dist >= 0.38)
                        st = null, anchorW = 0;
                    this.anchors[s] = st;
                    if (st) {
                        x = aw.x + (st.x - aw.x) * anchorW;
                        z = aw.z + (st.z - aw.z) * anchorW;
                    }
                }
            }
            else
                this.anchors[s] = null;
            const hit = this.ground(x, z, root.y, ignore);
            let target = core_1.Vector3.Zero();
            if (hit && Math.abs(hit.point.y - root.y) <= 0.5) {
                let delta = hit.point.y + m.ankleHeight - aw.y;
                // 발끝·뒤꿈치가 더 높은 바닥(계단 다음 단 등)에 박히지 않게: 그 아래 바닥까지 들어 올림
                const fq = g.rot[`foot_${s}`];
                for (const [lp, cap] of [[new core_1.Vector3(0, -m.ankleHeight * 0.6, m.footForward * 0.85), stance[s] > 0.5 ? 0.025 : 0.3], [new core_1.Vector3(0, -m.ankleHeight * 0.9, -m.footHeel * 0.8), stance[s] > 0.5 ? 0.025 : 0.3]]) {
                    const pw = toWorld(g.pos[`foot_${s}`].add(lp.rotateByQuaternionToRef(fq, new core_1.Vector3())));
                    const ht = this.ground(pw.x + (x - aw.x), pw.z + (z - aw.z), root.y, ignore);
                    if (ht && ht.point.y > hit.point.y + 0.02) {
                        const need = ht.point.y + 0.012 - pw.y;
                        if (need > delta)
                            delta = Math.min(Math.max(delta, need), delta + cap > need ? need : delta + cap);
                    }
                }
                target = new core_1.Vector3(x - aw.x, groundFootCorrection(delta, stance[s], this.dropExtra ?? 0), z - aw.z);
                // 관통은 즉시 해소(아래로 파고드는 프레임 금지), 그 외는 시간축 스무딩
                if (target.y > this.corr[s].y + 0.04)
                    this.corr[s].y = target.y - 0.04;
            }
            const kc = 1 - Math.exp(-dt * 40);
            this.corr[s].addInPlace(target.subtract(this.corr[s]).scaleInPlace(kc));
            const cx = this.corr[s];
            const vertical = cx.y;
            const w = groundIKWeight(vertical, Math.hypot(cx.x, cx.z));
            if (!w)
                continue;
            x = aw.x + cx.x;
            z = aw.z + cx.z;
            const goal = local(new core_1.Vector3(x, aw.y + vertical, z));
            const footGlobal = g.rot[`foot_${s}`].clone();
            // 굽힘 방향 = 저작된 허벅지의 무릎 방향(+Z). 모델 정면으로 고정하면 골반을 튼 옆걸음·회전에서 IK가 켜지는 순간 무릎이 수십 도 꺾임.
            const kneeFacing = new core_1.Vector3(0, 0, 1).rotateByQuaternionToRef(g.rot[`thigh_${s}`], new core_1.Vector3());
            const saved = [p.q[`thigh_${s}`].clone(), p.q[`shin_${s}`].clone()];
            const res = { reached: false, mid: new core_1.Vector3() };
            (0, ik_1.solveTwoBone)(sk, p, g, `thigh_${s}`, `shin_${s}`, goal, kneeFacing, 1, m.thigh, m.shin, res);
            core_1.Quaternion.SlerpToRef(saved[0], p.q[`thigh_${s}`], w, p.q[`thigh_${s}`]);
            core_1.Quaternion.SlerpToRef(saved[1], p.q[`shin_${s}`], w, p.q[`shin_${s}`]);
            // 발은 저작된 전역 방향 유지(딛는 발은 지면 기울기 쪽으로 조금)
            sk.fkChain(p, g, `foot_${s}`);
            let fr = footGlobal;
            if (stance[s] > 0.5 && hit) {
                const n = hit.normal.rotateByQuaternionToRef(core_1.Quaternion.RotationAxis(UP, -yaw), new core_1.Vector3());
                const align = core_1.Quaternion.FromUnitVectorsToRef(UP, n, new core_1.Quaternion());
                fr = core_1.Quaternion.Slerp(footGlobal, align.multiply(footGlobal), (stance[s] - 0.5) * 2 * w);
            }
            (0, ik_1.setEndRotation)(sk, p, g, `foot_${s}`, fr);
            // 발끝이 바닥에 박히면(쪼그려 앉기·급경사) 발목을 들어 발끝을 바닥 위로
            {
                const toeL = new core_1.Vector3(0, -m.ankleHeight * 0.6, m.footForward * 0.85);
                const toeAt = () => toWorld(g.pos[`foot_${s}`].add(toeL.rotateByQuaternionToRef(g.rot[`foot_${s}`], new core_1.Vector3())));
                const t0 = toeAt(), th = this.ground(t0.x, t0.z, t0.y + 0.15, ignore);
                const lack = th ? th.point.y + 0.036 - t0.y : 0;
                // 들어 올림은 즉시(관통 금지), 내려놓음은 부드럽게(발목 각속도 튐 방지)
                const want = lack > 0.002 ? Math.asin(Math.min(0.9, lack / (m.footForward * 0.85))) : 0;
                const tp = this.toeP[s];
                this.toeP[s] = want >= tp ? want : tp + (want - tp) * (1 - Math.exp(-dt * 14));
                if (this.toeP[s] > 0.002) {
                    const ang = this.toeP[s];
                    const q0 = p.q[`foot_${s}`].clone();
                    p.q[`foot_${s}`].multiplyInPlace(core_1.Quaternion.RotationAxis(core_1.Vector3.Right(), -ang));
                    sk.fkChain(p, g, `foot_${s}`);
                    let sgn = -1;
                    if (toeAt().y < t0.y) {
                        sgn = 1;
                        q0.multiplyToRef(core_1.Quaternion.RotationAxis(core_1.Vector3.Right(), ang), p.q[`foot_${s}`]);
                        sk.fkChain(p, g, `foot_${s}`);
                    }
                    // 발목 배굴 한계(-44°) 안으로
                    const fx = PoseSolver.decompZXY(p.q[`foot_${s}`])[0], lo = -44 * Math.PI / 180;
                    if (fx < lo) {
                        p.q[`foot_${s}`].multiplyInPlace(core_1.Quaternion.RotationAxis(core_1.Vector3.Right(), (lo - fx) * (sgn < 0 ? 1 : -1) * -1));
                        if (PoseSolver.decompZXY(p.q[`foot_${s}`])[0] < fx)
                            p.q[`foot_${s}`].multiplyInPlace(core_1.Quaternion.RotationAxis(core_1.Vector3.Right(), 2 * (lo - fx) * (sgn < 0 ? 1 : -1)));
                        sk.fkChain(p, g, `foot_${s}`);
                    }
                }
            }
            this.ikErr[s] = core_1.Vector3.Distance(g.pos[`foot_${s}`], goal);
        }
        this.diag.support = stance;
    }
}
exports.PoseSolver = PoseSolver;


}
