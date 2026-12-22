export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.InteractionController = void 0;
const core_1 = require("@babylonjs/core");
const config_1 = require("../config");
const ik_1 = require("../rig/ik");
const UP = new core_1.Vector3(0, 1, 0);
/** 들 물체의 로컬 반치수(m). 메시 경계 상자 기준. */
function carryExtents(node) { if(node.cityHalfSize)return new core_1.Vector3(...node.cityHalfSize);
    const bi = node.getBoundingInfo?.();
    if (!bi)
        return new core_1.Vector3(0.15, 0.15, 0.15);
    const e = bi.boundingBox.extendSize, sc = node.scaling ?? core_1.Vector3.One();
    return new core_1.Vector3(Math.abs(e.x * sc.x), Math.abs(e.y * sc.y), Math.abs(e.z * sc.z));
}
class InteractionController {
    world;
    actor;
    current = null;
    focus = null;
    elapsed = 0;
    held = 0;
    toggleTarget = null;
    pushYaw = 0;
    carryMass = 0;
    /** 손이 잡기 전에 들어온 열기/닫기 요청(잡는 순간 실행) */
    pendingToggle = false;
    toggleFrom = 0;
    driveVel = 0;
    /** 문·서랍 조작 중 몸이 따라갈 목표(행동 계층이 사용). null이면 일반 이동. */
    follow = null;
    constructor(world, actor) {
        this.world = world;
        this.actor = actor;
    }
    get pushing() { return this.current?.spec.kind === 'push'; }
    get yaw() { return this.pushYaw; }
    get carrying() { return this.current?.spec.kind === 'carry'; }
    stop() { this.current?.session.end(); this.current = null; this.focus = null; this.toggleTarget = null; this.pendingToggle = false; this.driveVel = 0; this.follow = null; this.elapsed = this.held = 0; }
    inReach(spec, motor) {
        spec.node.computeWorldMatrix(true);
        const shoulder = motor.footPosition.add(UP.scale(1.35));
        return spec.grips.some(grip => core_1.Vector3.Distance(shoulder, core_1.Vector3.TransformCoordinates(new core_1.Vector3(...grip.position), spec.node.getWorldMatrix())) <= config_1.CharacterConfig.interact.reach);
    }
    step(dt, i, motor, view) {
        const yaw = view.lookYaw, pitch = view.lookPitch;
        const eye = motor.footPosition.add(UP.scale(1.65));
        // 화면을 직접 누른 경우 시선 대신 누른 지점을 겨냥한다
        const f = i.tapPoint ? i.tapPoint.subtract(eye).normalize() : new core_1.Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
        const hit = this.world.query.raycast(eye, eye.add(f.scale(config_1.CharacterConfig.interact.focusDistance)));
        this.focus = hit?.body ? this.world.interactions.byBody(hit.body) ?? null : null;
        if (!this.focus) {
            // 조준 보조: 시선과 가장 가까운 '손잡이'를 고른다(물체 원점은 문이면 바닥 경첩이라 쓸 수 없음). 벽 뒤의 객체는 제외.
            let best = i.tapPoint ? 0.9 : i.touch ? 0.72 : 0.84;
            for (const s of this.world.interactions.near(eye.add(f.scale(1.0)), 1.3)) {
                const m = s.node.computeWorldMatrix(true);
                for (const g of s.grips) {
                    const p = core_1.Vector3.TransformCoordinates(new core_1.Vector3(...g.position), m), d = p.subtract(eye), dist = d.length();
                    const dot = core_1.Vector3.Dot(d.scale(1 / dist), f);
                    if (dot < best)
                        continue;
                    const r = this.world.query.raycast(eye, p);
                    if (r && r.body !== s.body && r.distance < dist - 0.12)
                        continue;
                    best = dot;
                    this.focus = s;
                }
            }
        }
        // 눌러도 안 잡히는 것은 안내하지 않는다: 표시 조건 = 실행 조건
        if (this.focus && !this.inReach(this.focus, motor))
            this.focus = null;
        if (!this.current && i.interactDown && this.focus && motor.support === 'grounded' && this.inReach(this.focus, motor)) {
            const spec = this.focus;
            if (spec.kind !== 'carry' || this.world.query.bodyMass(spec.body) <= config_1.CharacterConfig.interact.carryMaxMass) {
                this.carryMass = this.world.query.bodyMass(spec.body);
                if ((spec.hinge||spec.slide)&&spec.grips.length===2){
 const matrix=spec.node.computeWorldMatrix(true);
 const distance=g=>core_1.Vector3.DistanceSquared(eye,core_1.Vector3.TransformCoordinates(new core_1.Vector3(...g.position),matrix));
 if(distance(spec.grips[1])<distance(spec.grips[0]))spec.grips.reverse();
 }
 const session = this.world.interactions.begin(spec, this.actor);
                if (session) {
                    this.current = { spec, session, phase: 'reach', t: 0, crouch: 0 };
                    this.elapsed = 0;
                    this.held = 0;
                    this.toggleTarget = null;
                    this.pendingToggle = false;
                    this.driveVel = 0;
                    this.followDist = undefined;
                    this.pushYaw = motor.yaw;
                }
            }
        }
        else if (this.current && i.interactDown) {
            if (this.current.spec.kind === 'carry') {
                if (this.current.phase === 'hold') {
                    this.current.phase = 'place';
                    this.elapsed = 0;
                }
            }
            else if (this.current.spec.kind === 'push') {
                this.current.phase = 'release';
                this.elapsed = 0;
            }
            else {
                this.held = 0;
            }
        }
        const v = this.current;
        for (const h of Object.values(view.hands))
            h.weight = 0;
        view.lookTargetWeight = 0;
        this.follow = null;
        if (!v) {
            view.interaction = null;
            return;
        }
        if (!v.session.active) {
            this.stop();
            view.interaction = null;
            return;
        }
        const kind = v.spec.kind;
        const articulated = kind === 'hinge' || kind === 'slide';
        // 문·서랍 손 뻗기는 몸이 서는 위치에 가까워질수록 진행(멀면 천천히 들어 올리기만)
        const approach = (articulated || kind === 'carry') && v.phase === 'reach' && this.followDist !== undefined ? (this.followDist < 0.2 ? 1 : this.followDist < 0.45 ? 0.55 : 0.3) : 1;
        this.elapsed += dt * approach;
        if (i.interactHeld)
            this.held += dt;
        // 손 뻗기·놓기 시간: 문·서랍은 몸이 다가서며 천천히(0.38 s / 0.35 s), 들기·밀기는 기존
        const reachT = articulated || kind === 'carry' ? 0.38 : 0.22, releaseT = articulated || kind === 'carry' ? 0.32 : 0.18;
        if (v.phase === 'reach' && this.elapsed >= reachT) {
            v.phase = 'hold';
            this.elapsed = 0;
        }
        v.t = Math.min(1, this.elapsed / (v.phase === 'release' ? releaseT : reachT));
        if (kind === 'carry') {
            // 들기: 다가서기·손 뻗기(상자 그대로) → 들어 올리기(0.45 s, 살짝 들었다 몸 쪽으로) → 들고 다니기 → 내려놓기(받침면에 놓은 뒤 손 뗌)
            const yq = core_1.Quaternion.RotationAxis(UP, motor.yaw);
            const ext = carryExtents(v.spec.node);
            const two = v.spec.carry?.twoHanded ?? (this.carryMass >= config_1.CharacterConfig.interact.twoHandMass);
            v.two = two;
            if (!v.rest) {
                v.spec.node.computeWorldMatrix(true);
                v.rest = { pos: v.spec.node.getAbsolutePosition().clone(), rot: core_1.Quaternion.FromRotationMatrix(v.spec.node.getWorldMatrix().getRotationMatrix()) };
            }
            // 들고 다니는 자세(루트·몸 방향 기준): 양손 = 배·가슴 앞에 붙여 안기, 한 손 = 오른손에 쥐고 허벅지 옆
            const holdLocal = two ? new core_1.Vector3(0, 1.04, 0.14 + ext.z) : new core_1.Vector3(-0.2, 0.83 - ext.y, 0.06);
            const holdW = motor.footPosition.add(holdLocal.rotateByQuaternionToRef(yq, new core_1.Vector3()));
            const ease = (x) => x * x * (3 - 2 * x);
            if (v.phase === 'hold' && !v.lifted) {
                v.phase = 'lift';
                this.elapsed = 0;
            }
            if (v.phase === 'reach') {
                v.holdPos = v.rest.pos.clone();
                v.holdRot = v.rest.rot.clone();
            }
            else if (v.phase === 'lift') {
                const u = ease(Math.min(1, this.elapsed / 0.45));
                v.holdPos = core_1.Vector3.Lerp(v.rest.pos, holdW, u).addInPlace(UP.scale(Math.sin(Math.PI * u) * 0.08));
                v.holdRot = core_1.Quaternion.Slerp(v.rest.rot, yq, u);
                if (u >= 1) {
                    v.phase = 'hold';
                    v.lifted = true;
                    this.elapsed = 0;
                }
            }
            else if (v.phase === 'hold') {
                v.holdPos = holdW;
                v.holdRot = yq;
            }
            else if (v.phase === 'place') {
                if (!v.placeFrom) {
                    v.placeFrom = { pos: v.holdPos.clone(), rot: v.holdRot.clone() };
                    const fw = new core_1.Vector3(Math.sin(motor.yaw), 0, Math.cos(motor.yaw));
                    // 양손: 무릎보다 앞(팔이 허벅지를 누르지 않게), 한 손: 몸 오른쪽 앞(팔이 몸통을 가로지르지 않게)
                    const rt = new core_1.Vector3(-fw.z, 0, fw.x);
                    const at = motor.footPosition.add(fw.scale(0.3 + ext.z)).addInPlace(rt.scale(two ? 0 : 0.17));
                    const hit = this.world.query.raycast(new core_1.Vector3(at.x, motor.footPosition.y + 1.3, at.z), new core_1.Vector3(at.x, motor.footPosition.y - 0.5, at.z), { ignore: [v.spec.body] });
                    const sy = hit && hit.normal.y > 0.6 ? hit.point.y : motor.footPosition.y - 0.06;
                    v.placeTo = new core_1.Vector3(at.x, sy + ext.y + 0.005, at.z);
                }
                const u = ease(Math.min(1, this.elapsed / 0.5));
                v.holdPos = core_1.Vector3.Lerp(v.placeFrom.pos, v.placeTo, u);
                v.holdRot = v.placeFrom.rot;
                if (u >= 1) {
                    v.phase = 'release';
                    this.elapsed = 0;
                    v.t = 0;
                }
            }
            v.session.holdAt(v.holdPos, v.holdRot);
            // 렌더 보간용: 현재 들기 위치를 루트·몸 방향 기준으로 저장
            const inv = core_1.Quaternion.RotationAxis(UP, -motor.yaw);
            v.holdOff = v.holdPos.subtract(motor.footPosition).rotateByQuaternionToRef(inv, new core_1.Vector3());
            v.holdRotOff = inv.multiply(v.holdRot);
            v.holdYaw = motor.yaw;
            // 다가서기(손 뻗는 동안): 상자 앞 (0.30 + 반깊이) 지점
            if (v.phase === 'reach') {
                const to = v.rest.pos.subtract(motor.footPosition);
                to.y = 0;
                const dl = to.length();
                if (dl > 1e-3) {
                    const dir = to.scale(1 / dl);
                    const stand = v.rest.pos.subtract(dir.scale(0.30 + Math.max(ext.z, ext.x) * 0.9));
                    const d = stand.subtract(motor.footPosition);
                    d.y = 0;
                    const dist = d.length();
                    this.followDist = dist;
                    this.follow = { vel: dist > 0.03 ? d.scale(Math.min(1.1, dist * 4.5) / dist) : core_1.Vector3.Zero(), yaw: Math.atan2(dir.x, dir.z) };
                }
            }
            if (i.secondary) {
                this.stop();
                view.interaction = null;
                return;
            }
        }
        else if (kind === 'push') {
            const dir = new core_1.Vector3(Math.sin(this.pushYaw), 0, Math.cos(this.pushYaw));
            v.session.push(dir.scale(v.phase === 'hold' ? i.moveY * config_1.CharacterConfig.move.pushSpeed : 0));
        }
        else {
            const art = v.spec.hinge ?? v.spec.slide;
            const speed = kind === 'hinge' ? config_1.CharacterConfig.interact.toggleSpeedHinge : config_1.CharacterConfig.interact.toggleSpeedSlide;
            if (i.interactHeld && this.held > 0.18 && v.phase === 'hold') {
                this.toggleTarget = null;
                this.pendingToggle = false;
                this.driveVel = 0;
                v.session.driveValue(i.moveY * (kind === 'hinge' ? config_1.CharacterConfig.interact.driveSpeedHinge : config_1.CharacterConfig.interact.driveSpeedSlide));
            }
            if (i.interactUp) {
                if (this.held <= 0.18)
                    this.pendingToggle = true; // 실행은 손이 손잡이를 잡은 뒤
                else {
                    v.session.driveValue(0);
                    v.phase = 'release';
                    this.elapsed = 0;
                }
            }
            // 손이 잡고 한 박자 뒤에 문이 움직이기 시작
            if (this.pendingToggle && v.phase === 'hold' && this.elapsed >= 0.08) {
                const state = v.session.state();
                const open = art.openValue ?? art.max;
                this.toggleTarget = Math.abs(state.value - open) < Math.abs(state.value - art.min) ? art.min : open;
                this.toggleFrom = state.value;
                this.driveVel = 0;
                this.pendingToggle = false;
            }
            if (this.toggleTarget !== null) {
                // 가속 → 등속 → 감속(등속 구동보다 사람이 미는 느낌)
                const cur = v.session.state().value, rem = this.toggleTarget - cur;
                const a = kind === 'hinge' ? 5.0 : 2.4;
                const want = Math.min(speed, Math.sqrt(2 * a * Math.abs(rem)) + 0.05);
                this.driveVel = Math.sign(rem) * Math.min(want, Math.abs(this.driveVel) + a * dt);
                v.session.driveValue(this.driveVel);
                const total = Math.abs(this.toggleTarget - this.toggleFrom) || 1;
                // 문은 남은 35%에서 손을 놓고 관성으로 끝까지(서랍은 끝까지 잡고 있음)
                if (v.phase === 'hold' && kind === 'hinge' && Math.abs(rem) / total < 0.5) {
                    v.phase = 'release';
                    this.elapsed = 0;
                }
                if (Math.abs(rem) < 0.004) {
                    v.session.driveValue(0);
                    this.toggleTarget = null;
                    this.driveVel = 0;
                    if (v.phase === 'hold') {
                        v.phase = 'release';
                        this.elapsed = 0;
                    }
                }
            }
        }
        let grips = v.spec.grips;
        if (kind === 'carry') {
            const e = carryExtents(v.spec.node);
            // 양손: 옆면 가운데(손바닥 안쪽), 한 손: 윗면 가운데(손바닥 아래)
            grips = v.two
                ? [{ position: [e.x, (e.y > 0.15 ? e.y * 0.4 : Math.max(-0.02, Math.min(0.02, 0.085 - e.y))), 0], normal: [1, 0, 0], fingers: [0, -0.25, 1], hand: 'left' }, { position: [-e.x, (e.y > 0.15 ? e.y * 0.4 : Math.max(-0.02, Math.min(0.02, 0.085 - e.y))), 0], normal: [-1, 0, 0], fingers: [0, -0.25, 1], hand: 'right' }]
                : [{ position: [0, e.y, 0], normal: [0, 1, 0], fingers: [0, 0, 1], hand: 'right' }];
            v.gripsNow = grips;
        }
        const two = kind === 'push' || (kind === 'carry' && v.two);
        const solo = v.hingeHand ?? 'R';
        for (const s of ['L', 'R']) {
            if (!two && !grips.some(g => g.hand) && s !== solo) {
                view.hands[s].weight = 0;
                continue;
            }
            if (s === 'L' && !two && grips.some(g => g.hand) && !grips.some(g => g.hand === 'left'))
                continue;
            let idx = grips.findIndex(g => g.hand === (s === 'L' ? 'left' : 'right'));
            if (idx < 0)
                idx = !two ? 0 : Math.min(s === 'L' ? 1 : 0, grips.length - 1);
            if (idx < 0)
                continue;
            const h = view.hands[s];
            if (articulated && v.phase === 'release') {
                // 놓는 순간 손 위치에 고정(멀어지는 문을 팔이 쫓아가 쭉 펴지지 않게) — 가중이 줄며 몸 쪽으로 내려옴
                if (!v.releasePos) {
                    v.releasePos = new core_1.Vector3();
                    v.releaseNormal = new core_1.Vector3();
                    v.session.gripWorld(idx, v.releasePos, v.releaseNormal);
                    v.releasePos.addInPlace(v.releaseNormal.scale(0.045));
                }
                // 관성으로 계속 도는 문이 놓은 손 쪽으로 오면 손이 문 면 바깥으로 비켜난다(문짝 관통 금지)
                const gpN = new core_1.Vector3(), gnN = new core_1.Vector3();
                v.session.gripWorld(idx, gpN, gnN);
                const clear = 0.06 + 0.1 * (v.t ?? 0), dd = core_1.Vector3.Dot(v.releasePos.subtract(gpN), gnN);
                if (dd < clear)
                    v.releasePos.addInPlace(gnN.scale(clear - dd));
                h.pos.copyFrom(v.releasePos);
                h.normal.copyFrom(v.releaseNormal);
            }
            else if (kind === 'carry') {
                const gs = grips[idx], M = v.spec.node.getWorldMatrix();
                if (v.phase === 'release' && v.releasePos) {
                    h.pos.copyFrom(v.releasePos);
                }
                else {
                    core_1.Vector3.TransformCoordinatesFromFloatsToRef(gs.position[0], gs.position[1], gs.position[2], M, h.pos);
                    // 손 뻗기: 위에서 내려와 잡는다(받침 모서리를 손이 아래로 지나가지 않게)
                    if (v.phase === 'reach')
                        h.pos.y += 0.14 * (1 - Math.min(1, (v.t ?? 0) * 1.25));
                    if (v.phase === 'release' && !v.releasePos)
                        v.releasePos = h.pos.clone();
                }
                core_1.Vector3.TransformNormalFromFloatsToRef(gs.normal[0], gs.normal[1], gs.normal[2], M, h.normal);
                h.normal.normalize();
            }
            else {
                v.session.gripWorld(idx, h.pos, h.normal);
                // 손목은 손잡이에서 손바닥 두께만큼 바깥(문짝·서랍 면에 손등·손가락이 박히지 않게)
                if (articulated)
                    h.pos.addInPlace(h.normal.scale(0.045));
            }
            h.fingers.copyFrom(UP.scale(-1));
            const spec = grips[idx];
            if (spec.fingers) {
                core_1.Vector3.TransformNormalToRef(new core_1.Vector3(...spec.fingers), v.spec.node.getWorldMatrix(), h.fingers).normalize();
            }
            const ss = (x) => x * x * x * (x * (x * 6 - 15) + 10);
            h.weight = v.phase === 'reach' ? ss(v.t) : v.phase === 'release' ? 1 - ss(v.t) : 1;
        }
        // 문·서랍: 오른손이 편한 위치(손잡이 앞 0.40 m, 몸 왼쪽으로 0.15 m)로 다가서고 손잡이를 향함. 문이 돌면 따라감.
        if (articulated && v.phase !== 'release') {
            const gp = new core_1.Vector3(), gn = new core_1.Vector3();
            v.session.gripWorld(0, gp, gn);
            const nh = new core_1.Vector3(gn.x, 0, gn.z);
            if (nh.lengthSquared() > 1e-4) {
                nh.normalize();
                const face = nh.scale(-1), left = new core_1.Vector3(face.z, 0, -face.x);
                // 팔 길이(어깨→손목 ≈ 0.53 m) 안에 손잡이가 오도록: 앞 0.40 m, 왼쪽 0.15 m
                let stand = gp.add(nh.scale(0.40)).addInPlace(left.scale(0.15));
                if (kind === 'hinge' && v.spec.hinge.pivot) {
                    // 여닫이: 몸을 문짝이 쓸고 지나가는 원(경첩~문 끝) 바깥, 손잡이보다 경첩에서 먼 쪽에 세운다
                    // → 문이 몸 쪽으로 열려도 머리·몸통을 통과하지 않음. 손잡이는 경첩 쪽 손으로 잡는다.
                    const pv = v.spec.hinge.pivot, away = new core_1.Vector3(gp.x - pv[0], 0, gp.z - pv[2]);
                    const nd = new core_1.Vector3(nh.x, 0, nh.z);
                    away.subtractInPlace(nd.scale(core_1.Vector3.Dot(away, nd)));
                    if (away.lengthSquared() > 1e-4) {
                        away.normalize();
                        stand = gp.add(nh.scale(0.43)).addInPlace(away.scale(0.42));
                        v.faceYaw = Math.atan2(face.x, face.z);
                        if (!v.hingeHand)
                            v.hingeHand = core_1.Vector3.Dot(away, left) > 0 ? 'R' : 'L';
                    }
                }
                const d = stand.subtract(motor.footPosition);
                d.y = 0;
                const dist = d.length();
                this.followDist = dist;
                const vmax = kind === 'hinge' && v.phase !== 'reach' ? 3.0 : 1.1, vk = kind === 'hinge' && v.phase !== 'reach' ? 7 : 4.5;
                const vel = dist > 0.03 ? d.scale(Math.min(vmax, dist * vk) / dist) : core_1.Vector3.Zero();
                const toGrip = gp.subtract(motor.footPosition);
                const gy = Math.atan2(toGrip.x, toGrip.z);
                this.follow = { vel, yaw: v.faceYaw !== undefined ? v.faceYaw + Math.atan2(Math.sin(gy - v.faceYaw), Math.cos(gy - v.faceYaw)) * 0.35 : gy };
            }
            view.lookTarget = gp;
            view.lookTargetWeight = v.phase === 'reach' ? Math.min(1, v.t * 1.6) : 0.8;
        }
        else if (articulated) {
            view.lookTargetWeight = 1 - (v.t ?? 1);
        }
        const dist = core_1.Vector3.Distance(v.spec.node.getAbsolutePosition(), motor.footPosition.add(UP.scale(1)));
        // 손잡이가 낮으면 무릎을 굽힌다(허리 높이 ~1.0 m 아래부터)
        v.crouch = Math.max(0, Math.min(1, (1.0 - v.spec.node.getAbsolutePosition().y + motor.footPosition.y) * 1.2));
        if ((v.phase === 'release' && v.t >= 1 && this.toggleTarget === null) || (kind !== 'carry' && dist > 2.0)) {
            if (kind === 'carry')
                v.session.holdAt(v.holdPos, v.holdRot);
            this.stop();
            for (const h of Object.values(view.hands))
                h.weight = 0;
        }
        view.interaction = this.current;
    }
}
exports.InteractionController = InteractionController;


}
