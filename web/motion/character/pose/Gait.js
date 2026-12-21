export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Gait = exports.FootState = void 0;
exports.yawOf = yawOf;
/**
 * Contact-driven locomotion. A step is a persistent transaction: release,
 * swing to a probed landing, contact, load. Time does not create contacts.
 * WorldLink remains the sole source of terrain/support information.
 */
const core_1 = require("@babylonjs/core");
const config_1 = require("../config");
const ik_1 = require("../rig/ik");
const sides = ['L', 'R'];
const opposite = (s) => s === 'L' ? 'R' : 'L';
class FootState {
    planted = true;
    ground = new core_1.Vector3();
    normal = new core_1.Vector3(0, 1, 0);
    yaw = 0;
    pitch = 0;
    pos = new core_1.Vector3();
    lift = 0;
    anchor = null;
    anchorLocal = new core_1.Vector3();
    anchorNormal = new core_1.Vector3(0, 1, 0);
    anchorYaw = 0;
    swingT = 0;
    from = new core_1.Vector3();
    fromNormal = new core_1.Vector3(0, 1, 0);
    fromYaw = 0;
    fromPitch = 0;
    to = new core_1.Vector3();
    toNormal = new core_1.Vector3(0, 1, 0);
    toYaw = 0;
    toBody = null;
    toMotion = 'static';
    toLocal = new core_1.Vector3();
    toLocalNormal = new core_1.Vector3(0, 1, 0);
    toLocalYaw = 0;
    hasGround = false;
    duration = 0.32;
    braking = false;
    contactAge = 0;
    elapsed = 0;
    /** Sole pivot: negative = heel, positive = toe (meters from ankle). */
    pivot = 0;
    /** 스윙 진행 배속(긴급 지지 교대 시 > 1). */
    rush = 1;
}
exports.FootState = FootState;
class Gait {
    q;
    hipHalfWidth;
    feet = { L: new FootState(), R: new FootState() };
    phase = 0;
    freq = 0;
    duty = config_1.CharacterConfig.gait.walkDuty;
    speed = 0;
    runBlend = 0;
    landed = [];
    /** Fraction of contact load assigned to left foot. Not a physics force. */
    leftLoad = 0.5;
    next = 'L';
    sinceStep = 0;
    lastYaw = 0;
    yawRate = 0;
    /** 진단용: 긴급 회수 스텝 누적 횟수 */
    urgentCount = 0;
    wasMoving = false;
    constructor(q, hipHalfWidth) {
        this.q = q;
        this.hipHalfWidth = hipHalfWidth;
    }
    idealPos(root, yaw, s) {
        const w = (s === 'L' ? 1 : -1) * Math.max(config_1.CharacterConfig.gait.stanceWidth, this.hipHalfWidth);
        return new core_1.Vector3(root.x + Math.cos(yaw) * w, root.y, root.z - Math.sin(yaw) * w);
    }
    /** @param seed 착지 직후처럼 현재 발 위치가 있으면 그 자리에서 접지 시작(발 순간이동 방지). */
    reset(root, yaw, ignore, seed = null) {
        for (const s of sides) {
            const f = this.feet[s];
            let ideal = this.idealPos(root, yaw, s);
            const sd = seed?.[s];
            if (sd && Math.hypot(sd.x - root.x, sd.z - root.z) < 0.55)
                ideal = new core_1.Vector3(sd.x, root.y, sd.z);
            const hit = this.probe(ideal, root.y, ignore);
            f.hasGround = !!hit;
            f.planted = !!hit;
            f.ground.copyFrom(hit?.point ?? ideal);
            f.normal.copyFrom(hit?.normal ?? core_1.Vector3.UpReadOnly);
            f.pos.copyFrom(f.ground);
            f.yaw = yaw;
            f.pitch = f.pivot = f.lift = 0;
            f.anchor = hit && hit.motion !== 'static' ? hit.body : null;
            f.swingT = f.elapsed = 0;
            f.contactAge = 1;
            f.toBody = null;
            this.anchorFoot(f);
        }
        this.next = 'L';
        this.sinceStep = 1;
        this.lastYaw = yaw;
        this.yawRate = 0;
        this.phase = this.freq = this.speed = this.runBlend = 0;
        this.duty = config_1.CharacterConfig.gait.walkDuty;
        this.leftLoad = 0.5;
        this.wasMoving = false;
        this.landed.length = 0;
    }
    update(i) {
        const dt = i.dt, G = config_1.CharacterConfig.gait;
        this.landed.length = 0;
        this.speed = Math.hypot(i.relVel.x, i.relVel.z);
        const v = this.speed;
        this.yawRate = (0, ik_1.clamp)((0, ik_1.wrapAngle)(i.yaw - this.lastYaw) / Math.max(dt, 1e-4), -4, 4);
        this.lastYaw = i.yaw;
        this.runBlend = (0, ik_1.smoothstep)((v - 2.15) / 1.65);
        this.duty = (0, ik_1.lerp)(G.walkDuty, G.runDuty, this.runBlend);
        if (!i.grounded) {
            for (const s of sides) {
                this.feet[s].planted = false;
                this.feet[s].hasGround = false;
            }
            this.freq = 0;
            return;
        }
        this.sinceStep += dt;
        const moving = v > 0.14;
        const interval = (0, ik_1.lerp)((0, ik_1.clamp)((G.cycleBase + G.cyclePerSpeed * v) / (2 * Math.max(v, 0.01)), 0.30, 0.52), .245, this.runBlend);
        // A faster gait may have two feet in flight; walking never releases the last contact.
        const running = v > 2.5;
        this.freq = moving ? 1 / (interval * 2) : 0;
        for (const s of sides) {
            const f = this.feet[s];
            if (f.planted) {
                if (f.anchor)
                    this.followAnchor(f);
                f.contactAge += dt;
                const landRoll = 1 - (0, ik_1.smoothstep)(f.contactAge / 0.105);
                f.pitch = f.fromPitch * landRoll;
                // Toe rocker only after the opposite foot has accepted contact.
                const other = this.feet[opposite(s)];
                if (v > .3 && other.planted && other.contactAge < .14 && f.contactAge > .17) {
                    f.pitch = Math.max(f.pitch, .20 * (0, ik_1.smoothstep)(other.contactAge / .065) * Math.min(1, v / 1.45));
                }
                f.pivot = f.pitch < 0 ? -1 : f.pitch > 0 ? 1 : 0;
                f.pos.copyFrom(f.ground);
                continue;
            }
            if (!f.hasGround) {
                // No invented contact on a ledge. Retry a nearby real support while airborne visually.
                const hit = this.probe(this.idealPos(i.root, i.yaw, s), i.root.y, i.ignore);
                if (hit) {
                    this.begin(s, i, 0.24, i.yaw, hit);
                }
                else {
                    f.pos.copyFrom(this.idealPos(i.root, i.yaw, s));
                    f.pos.y += 0.06;
                }
                continue;
            }
            // A stop command changes the future support problem. Replan once from
            // the current airborne foot, without moving the already planted foot.
            if (!f.braking && i.desiredVel && i.desiredVel.length() < .12 && v > .35) {
                const stop = i.root.add(i.relVel.scale(v / (2 * config_1.CharacterConfig.move.decel)));
                const ideal = this.idealPos(stop, i.yaw, s);
                const hit = this.probe(ideal, i.root.y, i.ignore);
                if (hit && core_1.Vector3.Distance(hit.point, f.to) > .18) {
                    const remaining = Math.max(.12, f.duration - f.elapsed);
                    this.begin(s, i, remaining, i.yaw, hit);
                }
                f.braking = true;
            }
            f.elapsed += dt * f.rush;
            f.swingT = (0, ik_1.clamp)(f.elapsed / f.duration, 0, 1);
            const t = f.swingT;
            if (f.toBody && f.toMotion !== 'static') {
                const fr = this.q.bodyFrame(f.toBody);
                f.toLocal.rotateByQuaternionToRef(fr.rotation, f.to).addInPlace(fr.position);
                f.toLocalNormal.rotateByQuaternionToRef(fr.rotation, f.toNormal);
                f.toYaw = f.toLocalYaw + yawOf(fr.rotation);
            }
            const h = (0, ik_1.smoothstep)(t), up = f.to.y - f.from.y;
            const vertical = up > 0.03 ? (0, ik_1.smoothstep)(t * 1.65) : up < -.03 ? (0, ik_1.smoothstep)((t - .25) / .75) : h;
            f.pos.set((0, ik_1.lerp)(f.from.x, f.to.x, h), (0, ik_1.lerp)(f.from.y, f.to.y, vertical), (0, ik_1.lerp)(f.from.z, f.to.z, h));
            f.lift = Math.sin(Math.PI * t) * ((0, ik_1.lerp)(0.065, 0.16, this.runBlend) + Math.max(0, up) * 0.32);
            f.pos.y += f.lift;
            f.yaw = f.fromYaw + (0, ik_1.wrapAngle)(f.toYaw - f.fromYaw) * h;
            core_1.Vector3.LerpToRef(f.fromNormal, f.toNormal, h, f.normal).normalize();
            // Toe-off, neutral flight, then heel-first approach.
            const heel = -0.17 * Math.min(1, v / 0.7);
            f.pitch = (0, ik_1.lerp)(f.fromPitch, 0, (0, ik_1.smoothstep)(t / .30)) + 0.12 * Math.min(1, v / 1.4) * Math.sin(Math.PI * (0, ik_1.clamp)(t / .30, 0, 1)) + heel * (0, ik_1.smoothstep)((t - .62) / .38);
            f.pivot = 0;
            if (t >= 1) {
                const hit = this.probe(f.to, i.root.y, i.ignore);
                if (!hit || Math.abs(hit.point.y - f.to.y) > .15) {
                    f.hasGround = false;
                    continue;
                }
                f.ground.copyFrom(hit.point);
                f.pos.copyFrom(f.ground);
                f.normal.copyFrom(hit.normal);
                f.yaw = f.toYaw;
                f.planted = true;
                f.hasGround = true;
                f.lift = 0;
                f.contactAge = 0;
                f.fromPitch = f.pitch;
                f.pivot = f.pitch < 0 ? -1 : 0;
                f.anchor = hit.motion !== 'static' ? hit.body : null;
                this.anchorFoot(f);
                this.landed.push(s);
            }
        }
        // Release only after a real opposite contact; preserve a short double-support transfer.
        const both = this.feet.L.planted && this.feet.R.planted;
        const canRelease = (s) => this.feet[s].planted && (running || (this.feet[opposite(s)].planted && this.feet[opposite(s)].contactAge >= 0.065));
        const error = (s) => {
            const f = this.feet[s], ideal = this.idealPos(i.root, i.yaw, s);
            return Math.hypot(f.ground.x - ideal.x, f.ground.z - ideal.z) +
                Math.abs((0, ik_1.wrapAngle)(f.yaw - i.yaw)) * 0.25 + Math.abs(f.ground.y - i.root.y) * 0.2;
        };
        // 발 거리 한계(leash): 디딘 발이 이상 위치에서 이만큼 넘게 밀리면 순서·타이밍과 무관하게 즉시 회수.
        // (없으면 회전·급가속 중 발이 1m 넘게 뒤처지고, IK가 골반을 끝없이 내려 엉덩이가 땅에 닿음)
        // 정상 보행에서 디딘 발은 엉덩이 밑에서 약 0.3m까지 밀린다. 그 이상은 다리가 닿지 않는 영역 → 0.40m(달리기 0.55m)에서 회수.
        const leash = moving ? 0.55 + 0.2 * this.runBlend : 0.40;
        // 밀린 정도: 진행 방향으로 앞에 딛은 성분은 빼고(몸이 다가옴), 남은 벡터를 몸(엉덩이) 기준 좌우·앞뒤로 나눠
        // 좌우는 다리 도달 범위를 빨리 벗어나므로 가중. (속도 기준 좌우로 재면 옆걸음·회전 중 놓침)
        const lag = (sd) => {
            const f = this.feet[sd];
            if (!f.planted)
                return 0;
            const ideal = this.idealPos(i.root, i.yaw, sd);
            let dx = f.ground.x - ideal.x, dz = f.ground.z - ideal.z;
            if (moving) {
                const ux = i.relVel.x / v, uz = i.relVel.z / v, along = dx * ux + dz * uz;
                if (along > 0) {
                    dx -= ux * along;
                    dz -= uz * along;
                }
            }
            const c = Math.cos(i.yaw), sn = Math.sin(i.yaw);
            const side = dx * c - dz * sn, fwd = dx * sn + dz * c;
            return Math.hypot(fwd, side * 1.6);
        };
        // 직접 신호: 지난 프레임 발목 IK가 디딘 발 목표에 4cm 넘게 못 닿으면(다리 도달 범위 밖) 회수
        const unreach = (sd) => this.feet[sd].planted && this.feet[sd].contactAge > 0.05 && (i.reachErr?.[sd] ?? 0) > 0.04;
        const urgentL = lag('L') > leash || unreach('L'), urgentR = lag('R') > leash || unreach('R');
        let s = this.next;
        if (!moving && both)
            s = error('L') >= error('R') ? 'L' : 'R';
        if (urgentL || urgentR)
            s = urgentL && urgentR ? (lag('L') >= lag('R') ? 'L' : 'R') : urgentL ? 'L' : 'R';
        const urgent = s === 'L' ? urgentL : urgentR;
        if (urgent)
            this.urgentCount++;
        if (urgent) {
            // 반대 발이 공중이면 착지를 앞당겨 지지 교대를 빨리 만든다.
            const o = this.feet[opposite(s)];
            // 남은 스윙을 약 0.1초 안에 끝내도록 진행 속도만 올린다(진행률을 건너뛰면 발이 순간이동함).
            if (!o.planted && o.hasGround) {
                const D = Math.hypot(o.to.x - o.from.x, o.to.z - o.from.z), base = D / Math.max(o.duration, 1e-3);
                const maxRush = Math.max(1, 5.5 / Math.max(base, 0.1)); // 발 속도 상한 5.5 m/s
                o.rush = Math.max(o.rush, Math.min(maxRush, Math.max(1, (o.duration - o.elapsed) / 0.1)));
            }
        }
        if (moving && !this.wasMoving && both) {
            // Start with the foot trailing the requested movement.
            const score = (side) => core_1.Vector3.Dot(this.feet[side].ground.subtract(i.root), i.relVel);
            s = score('L') <= score('R') ? 'L' : 'R';
        }
        const turn = Math.abs((0, ik_1.wrapAngle)(this.feet[s].yaw - i.yaw)) > 0.24;
        const behind = error(s);
        const due = urgent || (moving ? (this.sinceStep >= interval || (!this.wasMoving && both) || behind > 0.43 && both) :
            both && (behind > 0.095 || turn));
        if (due && (canRelease(s) || (urgent && this.feet[s].planted && this.feet[opposite(s)].planted))) {
            const starting = moving && !this.wasMoving && both;
            const duration = moving ? (starting ? .25 : interval * (0, ik_1.lerp)(.79, 1.22, this.runBlend)) : urgent ? .22 : .28;
            // 긴급 회수 스텝은 앞으로 멀리 내딛지 않는다(몸 밑으로 회수가 목적)
            const lead = moving ? duration + interval * (0, ik_1.lerp)(.40, .50, this.runBlend) : 0;
            // 회전 중이면 착지 시점의 몸 방향을 예측(기존 0.15초 고정 → 빠른 회전에서 발이 몸 방향과 어긋남)
            const yaw = i.yaw + (0, ik_1.clamp)(this.yawRate * Math.min(duration + 0.1, 0.45), -1.2, 1.2);
            const target = this.idealPos(i.root, yaw, s);
            const desired = i.desiredVel ?? i.relVel;
            // Integrate acceleration/deceleration over the prediction horizon rather
            // than extrapolating the first tiny velocity sample of a start.
            const delta = desired.subtract(i.relVel);
            const ramp = Math.min(lead, delta.length() / (desired.length() < v ? config_1.CharacterConfig.move.decel : config_1.CharacterConfig.move.accel));
            const advance = desired.scale(lead).subtractInPlace(delta.scale(ramp * .5));
            // 곡선 이동: 직선 연장 대신 회전 궤적의 현(chord)으로 → 빠르게 돌며 걸을 때 발이 바깥으로 찢어지지 않게
            const arc = (0, ik_1.clamp)(this.yawRate * lead, -1.5, 1.5);
            if (Math.abs(arc) > 1e-3) {
                const h = arc / 2, k = Math.sin(h) / h, c = Math.cos(h), sn = Math.sin(h);
                const ax = advance.x, az = advance.z;
                advance.x = (ax * c + az * sn) * k;
                advance.z = (-ax * sn + az * c) * k;
            }
            if (!moving)
                advance.setAll(0);
            // The capsule may accelerate independently; never ask for an impossible stride.
            const maxAdvance = Math.max(v, desired.length()) * duration + 0.52;
            if (advance.length() > maxAdvance)
                advance.normalize().scaleInPlace(maxAdvance);
            target.addInPlace(advance).addInPlace(i.supportVel.scale(duration));
            const hit = this.probe(target, i.root.y, i.ignore) ?? this.probe(this.idealPos(i.root, yaw, s), i.root.y, i.ignore);
            if (hit) {
                // 스윙 시간 하한 = 이동 거리 / 5.5 m/s (사람 발 최대 속도 수준). 순간이동처럼 보이는 초고속 스윙 금지.
                const from = this.feet[s].planted ? this.feet[s].ground : this.feet[s].pos;
                const dist = Math.hypot(hit.point.x - from.x, hit.point.z - from.z);
                this.begin(s, i, Math.max(duration, dist / 5.5), yaw, hit);
                this.next = opposite(s);
                this.sinceStep = starting ? Math.max(0, interval - duration - .065) : 0;
            }
        }
        this.wasMoving = moving;
        const l = this.feet.L, r = this.feet.R;
        let load = 0.5;
        if (l.planted && !r.planted)
            load = 1;
        else if (r.planted && !l.planted)
            load = 0;
        else if (l.planted && r.planted && moving) {
            // Incoming leg accepts load progressively during actual double support.
            const newest = l.contactAge < r.contactAge ? 'L' : 'R';
            const transfer = (0, ik_1.smoothstep)(this.feet[newest].contactAge / .13);
            load = newest === 'L' ? transfer : 1 - transfer;
        }
        this.leftLoad = (0, ik_1.lerp)(this.leftLoad, load, 1 - Math.exp(-dt * 18));
        const swing = !l.planted ? l : !r.planted ? r : null;
        this.phase = swing ? ((swing === l ? 0 : .5) + swing.swingT * .5) % 1 : (this.next === 'L' ? 0 : .5);
    }
    begin(s, i, duration, yaw, hit) {
        const f = this.feet[s];
        f.from.copyFrom(f.planted ? f.ground : f.pos);
        f.fromNormal.copyFrom(f.normal);
        f.fromYaw = f.yaw;
        f.fromPitch = f.pitch;
        f.to.copyFrom(hit.point);
        f.toNormal.copyFrom(hit.normal);
        f.toYaw = yaw;
        f.toBody = hit.body;
        f.toMotion = hit.motion;
        f.hasGround = true;
        if (hit.body && hit.motion !== 'static') {
            const fr = this.q.bodyFrame(hit.body), inv = core_1.Quaternion.Inverse(fr.rotation);
            f.to.subtractToRef(fr.position, f.toLocal).rotateByQuaternionToRef(inv, f.toLocal);
            f.toNormal.rotateByQuaternionToRef(inv, f.toLocalNormal);
            f.toLocalYaw = yaw - yawOf(fr.rotation);
        }
        f.planted = false;
        f.anchor = null;
        f.braking = false;
        f.rush = 1;
        f.elapsed = f.swingT = 0;
        f.duration = duration;
        f.pivot = 0;
        f.pitch = f.fromPitch;
        f.pos.copyFrom(f.from);
        f.contactAge = 0;
    }
    probe(p, rootY, ignore) {
        const hit = this.q.raycast(new core_1.Vector3(p.x, rootY + config_1.CharacterConfig.gait.maxProbeUp, p.z), new core_1.Vector3(p.x, rootY - config_1.CharacterConfig.gait.maxProbeDown, p.z), { ignore, dynamic: true });
        return hit && hit.normal.y > .55 && !hit.surface.tags.includes('noStand') ? hit : null;
    }
    anchorFoot(f) {
        if (!f.anchor)
            return;
        const fr = this.q.bodyFrame(f.anchor), inv = core_1.Quaternion.Inverse(fr.rotation);
        f.ground.subtractToRef(fr.position, f.anchorLocal).rotateByQuaternionToRef(inv, f.anchorLocal);
        f.normal.rotateByQuaternionToRef(inv, f.anchorNormal);
        f.anchorYaw = f.yaw - yawOf(fr.rotation);
    }
    followAnchor(f) {
        const fr = this.q.bodyFrame(f.anchor);
        f.anchorLocal.rotateByQuaternionToRef(fr.rotation, f.ground).addInPlace(fr.position);
        f.anchorNormal.rotateByQuaternionToRef(fr.rotation, f.normal);
        f.yaw = f.anchorYaw + yawOf(fr.rotation);
    }
}
exports.Gait = Gait;
function yawOf(q) {
    const fwd = new core_1.Vector3(0, 0, 1).rotateByQuaternionToRef(q, new core_1.Vector3());
    return Math.atan2(fwd.x, fwd.z);
}


}
