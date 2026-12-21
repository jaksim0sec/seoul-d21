export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.traversalDuration = traversalDuration;
exports.traversalFrame = traversalFrame;
exports.newTraversalFrame = newTraversalFrame;
/**
 * Vault/Mantle 시간 함수. 행동 계층(루트 이동)과 포즈 계층(팔다리)이 같은 함수를 써서 일치를 보장한다.
 * 모든 점은 계획(TraversalPlan)의 현재 월드 점(움직이는 강체면 refresh 후) 기준.
 */
const core_1 = require("@babylonjs/core");
const ik_1 = require("../rig/ik");
/** @param v0 v1 시작·끝 접선(위치/단위 t). 주면 진입·이탈 속도와 경로가 이어진다. */
function hermitePath(keys, t, out, v0 = null, v1 = null) {
    if (t <= keys[0][0])
        return out.copyFrom(keys[0][1]);
    const n = keys.length;
    if (t >= keys[n - 1][0])
        return out.copyFrom(keys[n - 1][1]);
    let i = 0;
    while (i < n - 2 && keys[i + 1][0] < t)
        i++;
    const [t0, p0] = keys[i];
    const [t1, p1] = keys[i + 1];
    const h = t1 - t0;
    const u = (t - t0) / h;
    const tan = (k) => {
        const a = keys[Math.max(k - 1, 0)];
        const b = keys[Math.min(k + 1, n - 1)];
        const dt = b[0] - a[0] || 1;
        return b[1].subtract(a[1]).scale(h / dt);
    };
    const m0 = i === 0 && v0 ? v0.scale(h) : tan(i);
    const m1 = i + 1 === n - 1 && v1 ? v1.scale(h) : tan(i + 1);
    const u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    out.set(0, 0, 0);
    out.addInPlace(p0.scale(h00)).addInPlace(m0.scale(h10)).addInPlace(p1.scale(h01)).addInPlace(m1.scale(h11));
    return out;
}
const UP = new core_1.Vector3(0, 1, 0);
function traversalDuration(plan, approachSpeed) {
    if (plan.kind === 'vault') {
        // 진입 속도를 유지하도록 경로 길이 기준. 걷다 넘기면 느리게, 뛰다 넘기면 빠르게.
        const len = Math.hypot(plan.land.x - plan.start.x, plan.land.z - plan.start.z) + plan.height * 0.6;
        if (plan.height > 1.15)
            return Math.max(0.85, 0.5 + 0.5 * plan.height); // 높은 얇은 벽 넘기(잡고 넘어감)
        return Math.max(0.46, Math.min(1.05, len / Math.max(2.0, approachSpeed * 0.95)));
    }
    return 0.8 + 0.42 * plan.height;
}
function traversalFrame(plan, t, pelvisH, out) {
    const a = plan.dir;
    const side = new core_1.Vector3(a.z, 0, -a.x); // 캐릭터 왼쪽
    const S = plan.start, E = plan.edge, L = plan.land, H = plan.height;
    const P = (v, up, fwd = 0, sd = 0) => v.add(UP.scale(up)).addInPlace(a.scale(fwd)).addInPlace(side.scale(sd));
    const flat = (v, y) => new core_1.Vector3(v.x, y, v.z);
    if (plan.kind === 'vault') {
        const pts = [P(S, pelvisH), P(flat(E, S.y), pelvisH - 0.06, -0.42), P(E, 0.5, plan.depth * 0.5), P(L, pelvisH * 0.8, -0.22), P(L, pelvisH)];
        // 키 시간 = 누적 거리 비율(등속) → 경로 중간 감속·가속 제거
        const cum = [0];
        for (let k = 1; k < pts.length; k++)
            cum.push(cum[k - 1] + core_1.Vector3.Distance(pts[k - 1], pts[k]));
        const keys = pts.map((p, k) => [cum[k] / cum[cum.length - 1], p]);
        // 진입·이탈 속도(m/s × 전체 시간)를 경로 접선으로 → 넘기 시작/끝 속도 단절 제거
        const T = plan.duration ?? 0.6;
        hermitePath(keys, t, out.pelvis, plan.entryVel ? plan.entryVel.scale(T) : null, plan.exitVel ? plan.exitVel.scale(T) : null);
        out.lean = 0.55 * Math.sin(Math.PI * (0, ik_1.smoothstep)(t / 0.85));
        out.handWeight = (0, ik_1.smoothstep)((t - 0.01) / 0.1) * (1 - (0, ik_1.smoothstep)((t - 0.55) / 0.17));
        out.handL.copyFrom(P(E, 0.036, 0.12, 0.2));
        out.handR.copyFrom(P(E, 0.036, 0.12, -0.2));
        // 다리: 0.2까지 보행 발, 이후 접어 옆으로 넘김, 0.75부터 착지
        out.footWeight = (0, ik_1.smoothstep)((t - 0.16) / 0.1);
        const tuck = P(out.pelvis, -0.3, 0.12);
        const land = (0, ik_1.smoothstep)((t - 0.68) / 0.3);
        core_1.Vector3.LerpToRef(P(tuck, 0, 0, 0.16), P(L, 0, 0.05, 0.11), land, out.footL);
        core_1.Vector3.LerpToRef(P(tuck, -0.05, -0.08, 0.02), P(L, 0, -0.1, -0.11), (0, ik_1.smoothstep)((t - 0.75) / 0.25), out.footR);
    }
    else {
        const hangY = Math.max(S.y + pelvisH, E.y - 0.55);
        const keys = [
            [0, P(S, pelvisH)],
            [0.25, P(flat(E, hangY), 0, -0.42)],
            [0.42, P(E, 0.24, -0.3)],
            [0.58, P(E, 0.46, 0.1)],
            [0.8, P(L, pelvisH * 0.75, -0.08)],
            [1, P(L, pelvisH)],
        ];
        hermitePath(keys, t, out.pelvis, plan.entryVel ? plan.entryVel.scale(plan.duration ?? 1) : null, core_1.Vector3.Zero());
        out.lean = 0.62 * Math.sin(Math.PI * (0, ik_1.smoothstep)(t / 0.95));
        out.handWeight = (0, ik_1.smoothstep)(t / 0.1) * (1 - (0, ik_1.smoothstep)((t - 0.76) / 0.14));
        // 어깨가 모서리 아래인 동안은 손목을 벽면 앞(모서리를 감싸 쥠)에 두고, 몸이 올라오면 손바닥을 윗면으로 민다.
        // 손목 높이 = 윗면 + 손 두께: 손가락·손바닥이 윗면에 박히지 않게.
        const over = (0, ik_1.smoothstep)((out.pelvis.y + 0.45 - E.y) / 0.35);
        const hf = (0, ik_1.lerp)(-0.085, 0.1, over);
        out.handL.copyFrom(P(E, 0.036, hf, 0.22));
        out.handR.copyFrom(P(E, 0.036, hf, -0.22));
        out.footWeight = (0, ik_1.smoothstep)((t - 0.12) / 0.12);
        const wallFoot = P(flat(E, S.y + Math.min(0.55, H * 0.4)), 0, -0.3, 0.1);
        const topFoot = P(E, 0, 0.2, 0.11);
        const hang = P(out.pelvis, -0.75, -0.05, -0.1);
        // 모서리를 직선으로 가로지르면 발이 장애물 안을 지난다: 먼저 들어 올린 뒤 넘긴다.
        const overEdge = (a0, b0, t0, t1) => {
            const up = (0, ik_1.smoothstep)((t - t0) / ((t1 - t0) * 0.55));
            const fw = (0, ik_1.smoothstep)((t - t0 - (t1 - t0) * 0.45) / ((t1 - t0) * 0.55));
            const r = core_1.Vector3.Lerp(a0, b0, fw);
            r.y = (0, ik_1.lerp)(a0.y, Math.max(b0.y, E.y) + 0.06, up) - 0.06 * fw * (b0.y >= E.y - 0.01 ? 1 : 0);
            return r;
        };
        const lead = t < 0.55
            ? overEdge(wallFoot, topFoot, 0.36, 0.55)
            : core_1.Vector3.Lerp(topFoot, P(L, 0, 0.02, 0.11), (0, ik_1.smoothstep)((t - 0.72) / 0.25));
        out.footL.copyFrom(lead);
        const trail = t < 0.7 ? hang : overEdge(hang, P(L, 0, -0.08, -0.11), 0.7, 0.98);
        out.footR.copyFrom(trail);
        // 윗면보다 낮은 발은 벽면 바깥(7cm)에 둔다: 골반을 따라 벽 안으로 끌려 들어가지 않게.
        const face = E.subtract(a.scale(0.04));
        for (const ft of [out.footL, out.footR]) {
            const into = core_1.Vector3.Dot(ft.subtract(face), a) + 0.07;
            if (ft.y < E.y + 0.02 && into > 0)
                ft.subtractInPlace(a.scale(into));
        }
    }
    out.root.copyFrom(out.pelvis).addInPlace(UP.scale(-pelvisH));
    return out;
}
function newTraversalFrame() {
    return {
        pelvis: new core_1.Vector3(),
        root: new core_1.Vector3(),
        lean: 0,
        handWeight: 0,
        handL: new core_1.Vector3(),
        handR: new core_1.Vector3(),
        footL: new core_1.Vector3(),
        footR: new core_1.Vector3(),
        footWeight: 0,
    };
}


}
