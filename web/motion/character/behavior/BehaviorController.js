export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BehaviorController = void 0;
const core_1 = require("@babylonjs/core");
const config_1 = require("../config");
const ik_1 = require("../rig/ik");
const TraversalSensor_1 = require("../sense/TraversalSensor");
const InteractionController_1 = require("./InteractionController");
const traversalPath_1 = require("./traversalPath");
const hand = () => ({ weight: 0, pos: new core_1.Vector3(), normal: new core_1.Vector3(0, 1, 0), fingers: new core_1.Vector3(0, -1, 0) });
/** 방향 벡터 구면 보간(반대 방향이어도 0벡터를 지나지 않음) */
function slerpDir(a, b, u) {
    const A = a.normalizeToNew(), Bv = b.normalizeToNew();
    const d = Math.max(-1, Math.min(1, core_1.Vector3.Dot(A, Bv)));
    let axis = core_1.Vector3.Cross(A, Bv);
    if (axis.lengthSquared() < 1e-6) {
        axis = core_1.Vector3.Cross(A, Math.abs(A.y) < 0.9 ? core_1.Vector3.Up() : core_1.Vector3.Right());
        if (d > 0)
            return A;
    }
    axis.normalize();
    return A.rotateByQuaternionToRef(core_1.Quaternion.RotationAxis(axis, Math.acos(d) * u), new core_1.Vector3());
}
class BehaviorController {
    motor;
    pelvisHeight;
    view = { mode: 'locomotion', modeSerial: 0, traverse: null, interaction: null, hands: { L: hand(), R: hand() }, lookYaw: 0, lookPitch: 0, moveAmount: 0, running: false, pushing: false, lookTarget: null, lookTargetWeight: 0 };
    interaction;
    sensor;
    firstPerson = true;
    frame = (0, traversalPath_1.newTraversalFrame)();
    elapsed = 0;
    cooldown = 0;
    /** 장애물에서 멀 때 누른 점프를 잠깐 보관(가까워지면 그때 넘기/오르기 시작). */
    jumpBuffer = 0;
    /** E로 쓰는 월드 대상(차 문·엘리베이터 버튼 등). 월드 쪽이 채운다. */
    usables = [];
    pickUsable(tap = null) {
        const m = this.motor, v = this.view;
        const eye = m.footPosition.add(new core_1.Vector3(0, 1.5, 0));
        const look = new core_1.Vector3(Math.sin(v.lookYaw), 0, Math.cos(v.lookYaw));
        let best = null, bestScore = Infinity;
        const self = { behavior: this, motor: m };
        for (const u of this.usables) {
            if (u.can && !u.can(self))
                continue;
            const p = u.pos();
            const d = new core_1.Vector3(p.x - m.footPosition.x, 0, p.z - m.footPosition.z);
            const dist = d.length();
            if (dist > u.radius + (tap ? 0.5 : 0) || Math.abs(p.y - eye.y) > 2.6)
                continue;
            if (tap) {
                // 화면 터치: 누른 물체 자체이거나 누른 지점에서 가까운 것만
                const near = core_1.Vector3.Distance(p, tap.point);
                if (!(u.body && u.body === tap.body) && near > 0.7)
                    continue;
                if (near < bestScore) { bestScore = near; best = u; }
                continue;
            }
            const cos = dist > 0.3 ? core_1.Vector3.Dot(d.scale(1 / dist), look) : 1;
            if (cos < 0.2)
                continue;
            const score = dist * (1.6 - cos);
            if (score < bestScore) {
                bestScore = score;
                best = u;
            }
        }
        return best;
    }
    enterVehicle(veh, side = 'L') {
        const v = this.view;
        if (v.vehicle)
            return;
        this.interaction.stop();
        const s = veh.spec, sg = side === 'L' ? 1 : -1;
        const seatPelvis = veh.g(sg * s.seat.x, s.seat.hipY, s.seat.z);
        v.vehicle = {
            veh, side, sg, phase: 'approach', t: 0, sit: 0, legLift: 0, bodyYaw: -sg * Math.PI / 2, pelvisRel: new core_1.Vector3(), snap: false, exitReq: false, msg: '', msgT: 0,
            seatRoot: seatPelvis.subtract(new core_1.Vector3(0, 0.45, 0)), standLocal: veh.g(sg * (s.box[0] / 2 + 0.62), 0, s.door.hinge - s.door.len - 0.12),
            P0: new core_1.Vector3(), handL: hand(), handR: hand(), headYaw: 0, headPitch: 0,
        };
    }
    /** 차량 탑승·운전·하차 상태기계(물리 스텝마다). 차 로컬 좌표 기준으로 자세·손 목표를 만든다. */
    vehicleStep(dt, i) {
        const v = this.view, m = this.motor, vh = v.vehicle, veh = vh.veh, s = veh.spec;
        const wrap = ik_1.wrapAngle;
        const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
        const carYaw = veh.yaw;
        const sg = vh.sg ?? 1, side = vh.side ?? 'L';
        const faceDir = veh.dirWorld(new core_1.Vector3(-sg, 0, 0));
        const faceYaw = Math.atan2(faceDir.x, faceDir.z);
        const DOOR = 1.2;
        const pbF = (s.door.belt - s.door.y0) / (s.door.y1 - s.door.y0);
        const handleOut = () => veh.doorPoint(s.door.len - 0.16, pbF * 0.72, 0.09, side);
        const handleIn = () => veh.doorPoint(s.door.len * 0.55, pbF * 0.82, -0.09, side);
        const setDoor = (a) => { if (side === 'L') veh.doorAngle = a; else veh.doorAngleR = a; };
        // 바깥에서 문 여는 손 / 안에서 닫는 손(조수석은 좌우 반대)
        const OUT = side === 'L' ? 'L' : 'R', IN = side === 'L' ? 'L' : 'R';
        const hOut = () => (OUT === 'L' ? vh.handL : vh.handR), hIn = () => (IN === 'L' ? vh.handL : vh.handR);
        // 문을 다루지 않는 손(먼저 핸들·무릎으로 가고, 내릴 때 마지막에 떼는 손)
        const hFree = () => (IN === 'L' ? vh.handR : vh.handL);
        const lap = (w) => {
            for (const [h, x] of [[vh.handL, 0.13], [vh.handR, -0.13]])
                setHand(h, w, new core_1.Vector3(x, 0.6, 0.3), new core_1.Vector3(0, 1, 0), new core_1.Vector3(0, -0.25, 1).normalize());
        };
        const restHands = (w) => { if (side === 'L') wheelHands(w); else lap(w); };
        const groundAt = (p) => { const h = this.sensor.q.raycast(p.add(new core_1.Vector3(0, 1.2, 0)), p.add(new core_1.Vector3(0, -2.5, 0)), { ignore: [veh.body] }); return h ? h.point : p; };
        const standWorld = () => groundAt(veh.toWorld(vh.standLocal));
        const setHand = (h, w, posLocalRel, normalL, fingersL) => { h.weight = w; h.pos.copyFrom(posLocalRel); h.normal.copyFrom(normalL); h.fingers.copyFrom(fingersL); };
        const wheelHands = (w) => {
            const n = new core_1.Vector3(0, Math.sin(s.wheel.tilt), Math.cos(s.wheel.tilt)).scale(-1);
            // 손가락은 림을 감싸 휠 평면 위쪽·안쪽으로(손등 = 운전자 쪽). 앞으로 뻗으면 손등 방향과 겹쳐 손목이 비틀린다.
            const up = new core_1.Vector3(0, Math.cos(s.wheel.tilt), -Math.sin(s.wheel.tilt));
            setHand(vh.handL, w, veh.gripLocal('L').subtract(vh.seatRoot), n, up.add(new core_1.Vector3(-0.35, 0, 0)).normalize());
            setHand(vh.handR, w, veh.gripLocal('R').subtract(vh.seatRoot), n, up.add(new core_1.Vector3(0.35, 0, 0)).normalize());
        };
        const seatWorld = () => veh.toWorld(vh.seatRoot);
        const carVel = veh.body.getLinearVelocity();
        const Ts = this.vehSitTime(veh);
        // 스태미나는 앉아 있으면 회복
        this.staminaRest += dt;
        if (this.staminaRest > 0.9)
            this.stamina = Math.min(1, this.stamina + 0.12 * dt);
        this.tickFatigue(dt);
        vh.t += dt;
        vh.msgT = Math.max(0, vh.msgT - dt);
        v.moveAmount = 0;
        v.running = false;
        const walkTo = (target, faceYawWant) => {
            const d = target.subtract(m.footPosition);
            d.y = 0;
            const dist = d.length();
            const vel = dist > 1e-3 ? d.scale(Math.min(config_1.CharacterConfig.move.walkSpeed, dist * 3.2) / dist) : core_1.Vector3.Zero();
            v.moveAmount = Math.min(1, vel.length() / config_1.CharacterConfig.move.walkSpeed);
            const yaw = dist > 0.45 ? Math.atan2(d.x, d.z) : faceYawWant;
            m.step(dt, { desiredVelocity: vel, jump: 0, desiredYaw: yaw, yawImmediate: false, turnScale: 1.2, accel: config_1.CharacterConfig.move.accel });
            return dist;
        };
        const seated = (u) => {
            // u: 0 = 문 앞에 섬, 1 = 앉음 — 경로·자세 모두 u의 연속 함수
            const P2 = new core_1.Vector3(0, 0.45, 0), P0 = vh.P0;
            const P1 = new core_1.Vector3(P0.x * 0.45, Math.max(P0.y, P2.y) + 0.1 + 0.2 * Math.max(0, P2.y - P0.y), P0.z * 0.3);
            const e = ease(u), a = 1 - e;
            vh.pelvisRel.set(a * a * P0.x + 2 * a * e * P1.x + e * e * P2.x, a * a * P0.y + 2 * a * e * P1.y + e * e * P2.y, a * a * P0.z + 2 * a * e * P1.z + e * e * P2.z);
            vh.bodyYaw = -sg * Math.PI / 2 * (1 - ease((u - 0.12) / 0.72));
            vh.sit = ease((u - 0.08) / 0.75);
            vh.legLift = Math.sin(Math.PI * Math.max(0, Math.min(1, u / 0.75))) * Math.max(0.25, Math.min(1, (P2.y - P0.y) / 0.55));
            const root = seatWorld();
            m.setDetachedFoot(root, carVel);
            m.yaw = carYaw;
        };
        switch (vh.phase) {
            case 'approach': {
                if (veh.speed > 1.5 || vh.t > 6) {
                    v.vehicle = null;
                    return;
                }
                const st = standWorld();
                const dist = walkTo(st, faceYaw);
                for (const h of Object.values(v.hands))
                    h.weight = 0;
                if (dist < 0.14 || (vh.t > 4 && dist < 0.6)) {
                    vh.phase = 'open';
                    vh.t = 0;
                }
                return;
            }
            case 'open': {
                walkTo(standWorld(), faceYaw);
                v.moveAmount = 0;
                const T = 0.8;
                setDoor(DOOR * ease((vh.t - 0.22) / 0.5));
                const hp = veh.toWorld(handleOut());
                const H = v.hands[OUT];
                H.weight = ease(vh.t / 0.22) * (1 - ease((vh.t - 0.68) / 0.12));
                H.pos.copyFrom(hp);
                H.normal.copyFrom(veh.dirWorld(new core_1.Vector3(sg, 0, 0)));
                H.fingers.copyFrom(new core_1.Vector3(0, -1, 0));
                v.hands[OUT === 'L' ? 'R' : 'L'].weight = 0;
                if (vh.t >= T) {
                    // 앉기 시작: 루트를 운전석 기준으로 옮기고 시선을 차 기준 상대값으로
                    const pelvisW = m.footPosition.add(new core_1.Vector3(0, this.pelvisHeight, 0));
                    vh.P0.copyFrom(veh.toLocal(pelvisW).subtract(vh.seatRoot));
                    m.beginScripted();
                    m.visualDY = m.visualVY = 0;
                    m.visualOX = m.visualOZ = m.visualVX = m.visualVZ = 0;
                    m.scriptStart = false;
                    // 앉으면 시선은 차 정면(상대각 0)에서 시작
                    v.lookYaw = 0;
                    v.lookPitch = this.firstPerson ? 0.08 : 0.22;
                    vh.snap = true;
                    vh.phase = 'sit';
                    vh.t = 0;
                    v.hands.R.weight = v.hands.L.weight = 0;
                    seated(0);
                    setHand(hOut(), 0, handleOut().subtract(vh.seatRoot), new core_1.Vector3(sg, 0, 0), new core_1.Vector3(0, -1, 0));
                }
                return;
            }
            case 'sit': {
                const u = Math.min(1, vh.t / Ts);
                seated(u);
                setHand(hOut(), (1 - ease(u / 0.22)), handleOut().subtract(vh.seatRoot), new core_1.Vector3(sg, 0, 0), new core_1.Vector3(0, -1, 0));
                hFree().weight = 0;
                if (u > 0.6) {
                    restHands(0);
                    hFree().weight = ease((u - 0.6) / 0.4);
                    hIn().weight = 0;
                }
                if (u >= 1) {
                    vh.phase = 'close';
                    vh.t = 0;
                }
                return;
            }
            case 'close': {
                seated(1);
                const T = 0.65;
                setDoor(DOOR * (1 - ease((vh.t - 0.18) / 0.4)));
                restHands(1);
                setHand(hIn(), ease(vh.t / 0.18) * (1 - ease((vh.t - 0.56) / 0.09)), handleIn().subtract(vh.seatRoot), new core_1.Vector3(-sg, 0, 0), new core_1.Vector3(0, -0.25, 1).normalize());
                if (vh.t >= T) {
                    setDoor(0);
                    vh.phase = 'drive';
                    vh.t = 0;
                    veh.driven = side === 'L';
                    veh.showGauge = true;
                }
                return;
            }
            case 'drive': {
                seated(1);
                restHands(1);
                hIn().weight = ease(vh.t / 0.25);
                // 차 안에서 옆자리로 옮겨 앉기(Q / G, 패드 B)
                if (i.secondary) {
                    if (veh.speed > 1.2) {
                        vh.msg = '차가 거의 멈춰야 옆자리로 옮길 수 있음';
                        vh.msgT = 1.6;
                    }
                    else {
                        const to = side === 'L' ? 'R' : 'L', tsg = to === 'L' ? 1 : -1;
                        vh.shiftTo = veh.g(tsg * s.seat.x, s.seat.hipY, s.seat.z).subtract(new core_1.Vector3(0, 0.45, 0));
                        vh.toSide = to;
                        vh.phase = 'shift';
                        vh.t = 0;
                        veh.driven = false;
                        veh.showGauge = false;
                        veh.ctl.throttle = veh.ctl.brake = veh.ctl.steer = 0;
                        veh.ctl.handbrake = 1;
                        return;
                    }
                }
                if (side === 'R') {
                    // 조수석: 운전 불가(차는 주차 상태 유지), 둘러보기만
                    veh.ctl.throttle = veh.ctl.brake = veh.ctl.steer = 0;
                    veh.ctl.handbrake = 1;
                    veh.driven = false;
                    if (i.interactDown && veh.speed < 0.9) {
                        const st = standWorld();
                        if (!this.sensor.standRoom(st, { ignore: [veh.body] })) {
                            vh.msg = '문 앞이 막혀서 내릴 수 없음';
                            vh.msgT = 2;
                        }
                        else {
                            vh.phase = 'exitOpen';
                            vh.t = 0;
                        }
                    }
                    const yr = Math.max(-2.0, Math.min(2.0, v.lookYaw));
                    v.lookYaw = this.firstPerson ? yr : v.lookYaw;
                    vh.headYaw = this.firstPerson ? yr * 0.75 : 0;
                    vh.headPitch = this.firstPerson ? v.lookPitch * 0.6 : 0;
                    return;
                }
                // 조작: W 가속, S 브레이크(서 있으면 후진), A/D 조향, Space 사이드브레이크, E 하차
                const ctl = veh.ctl, fwd = veh.fwdSpeed;
                let y = i.moveY;
                if (Math.abs(i.padAccel ?? 0) > 0.05)
                    y = i.padAccel;
                ctl.throttle = 0;
                ctl.brake = 0;
                if (y > 0.02) {
                    if (fwd < -0.6)
                        ctl.brake = y;
                    else
                        ctl.throttle = y;
                }
                else if (y < -0.02) {
                    if (fwd > 0.6)
                        ctl.brake = -y;
                    else
                        ctl.throttle = y;
                }
                ctl.steer = -i.moveX;
                ctl.handbrake = i.jumpHeld ? 1 : 0;
                if (i.interactDown)
                    vh.exitReq = true;
                if (vh.exitReq) {
                    ctl.throttle = 0;
                    ctl.brake = 1;
                    if (veh.speed < 0.9) {
                        const st = standWorld();
                        if (!this.sensor.standRoom(st, { ignore: [veh.body] })) {
                            vh.exitReq = false;
                            vh.msg = '문 앞이 막혀서 내릴 수 없음';
                            vh.msgT = 2;
                        }
                        else {
                            vh.phase = 'exitOpen';
                            vh.t = 0;
                            veh.driven = false;
                            ctl.throttle = ctl.brake = 0;
                            ctl.handbrake = 1;
                        }
                    }
                }
                // 1인칭: 고개가 시선을 따라감
                const yr = Math.max(-2.0, Math.min(2.0, v.lookYaw));
                v.lookYaw = this.firstPerson ? yr : v.lookYaw;
                vh.headYaw = this.firstPerson ? yr * 0.75 : 0;
                vh.headPitch = this.firstPerson ? v.lookPitch * 0.6 : 0;
                return;
            }
            case 'shift': {
                // 엉덩이를 살짝 들어 콘솔·가운데 자리를 넘어 옆 좌석으로 미끄러진다. 도착 쪽 손으로 좌석을 짚고 원래 쪽 손으로 민다.
                const T = 1.15, u = Math.min(1, vh.t / T), e = ease(u), bump = Math.sin(Math.PI * u);
                const d = vh.shiftTo.subtract(vh.seatRoot), dir = Math.sign(d.x) || 1;
                // 지붕이 낮으면 엉덩이는 조금만 들고 상체를 숙여 머리를 낮춘다
                const headRoom = (s.roofY ?? 2) - s.seat.hipY;
                vh.pelvisRel.set(d.x * e, 0.45 + Math.min(0.1, Math.max(0.04, headRoom - 0.92)) * bump + d.y * e, d.z * e + 0.04 * bump);
                vh.duck = bump;
                vh.sit = 1 - 0.28 * bump;
                vh.legLift = 0.5 * bump;
                vh.bodyYaw = dir * 0.22 * bump;
                vh.headYaw *= 0.9;
                vh.headPitch *= 0.9;
                m.setDetachedFoot(seatWorld(), carVel);
                m.yaw = carYaw;
                veh.ctl.throttle = veh.ctl.brake = veh.ctl.steer = 0;
                veh.ctl.handbrake = 1;
                const hw = ease(u / 0.2) * (1 - ease((u - 0.7) / 0.24));
                const lead = dir > 0 ? vh.handL : vh.handR, trail = dir > 0 ? vh.handR : vh.handL;
                setHand(lead, hw, new core_1.Vector3(d.x * 0.8, 0.43, 0.1), new core_1.Vector3(0, 1, 0), new core_1.Vector3(dir * 0.3, 0, 1).normalize());
                setHand(trail, hw, new core_1.Vector3(-dir * 0.2 + d.x * 0.15, 0.43, 0.05), new core_1.Vector3(0, 1, 0), new core_1.Vector3(-dir * 0.2, 0, 1).normalize());
                if (u >= 1) {
                    const to = vh.toSide, tsg = to === 'L' ? 1 : -1;
                    vh.seatRoot.copyFrom(vh.shiftTo);
                    vh.side = to;
                    vh.sg = tsg;
                    vh.standLocal = veh.g(tsg * (s.box[0] / 2 + 0.62), 0, s.door.hinge - s.door.len - 0.12);
                    vh.pelvisRel.set(0, 0.45, 0);
                    vh.bodyYaw = 0;
                    vh.sit = 1;
                    vh.legLift = 0;
                    vh.duck = 0;
                    m.setDetachedFoot(seatWorld(), carVel);
                    vh.handL.weight = vh.handR.weight = 0;
                    vh.phase = 'drive';
                    vh.t = 0;
                    veh.driven = to === 'L';
                    veh.showGauge = to === 'L';
                    if (to === 'L')
                        veh.ctl.handbrake = 0;
                }
                return;
            }
            case 'exitOpen': {
                seated(1);
                const T = 0.6;
                setDoor(DOOR * ease((vh.t - 0.2) / 0.38));
                veh.showGauge = false;
                restHands(1);
                hFree().weight = 1 - ease((vh.t - 0.4) / 0.2);
                {
                    // 문 여는 손은 핸들(무릎)에서 떼지 않은 채 안쪽 손잡이로 옮겨 간다(가중 0→1 재진입으로 팔이 휘청이지 않게)
                    const H = hIn(), u = ease(vh.t / 0.24);
                    const from = H.pos.clone(), fn = H.normal.clone(), ff = H.fingers.clone();
                    const to = handleIn().subtract(vh.seatRoot), lift = new core_1.Vector3(0, 0.08 * Math.sin(Math.PI * u), 0);
                    setHand(H, 1 - ease((vh.t - 0.5) / 0.1), core_1.Vector3.Lerp(from, to, u).addInPlace(lift), slerpDir(fn, new core_1.Vector3(-sg, 0, 0), u), slerpDir(ff, new core_1.Vector3(0, -0.25, 1).normalize(), u));
                }
                vh.headYaw *= 0.9;
                if (vh.t >= T) {
                    const st = standWorld();
                    vh.P0.copyFrom(veh.toLocal(st.add(new core_1.Vector3(0, this.pelvisHeight, 0))).subtract(vh.seatRoot));
                    vh.phase = 'unsit';
                    vh.t = 0;
                    vh.handR.weight = vh.handL.weight = 0;
                }
                return;
            }
            case 'unsit': {
                const u = 1 - Math.min(1, vh.t / Ts);
                seated(u);
                vh.handL.weight = 0;
                vh.handR.weight = 0;
                if (u > 0.55) {
                    restHands(0);
                    vh.handR.weight = vh.handL.weight = 0;
                }
                if (u <= 0) {
                    const st = standWorld();
                    m.endScripted(st, core_1.Vector3.Zero(), true);
                    m.visualDY = m.visualVY = m.visualOX = m.visualOZ = m.visualVX = m.visualVZ = 0;
                    m.yaw = faceYaw;
                    v.lookYaw = wrap(v.lookYaw + carYaw);
                    vh.snap = true;
                    vh.phase = 'exitClose';
                    vh.t = 0;
                }
                return;
            }
            case 'exitClose': {
                walkTo(standWorld(), faceYaw);
                v.moveAmount = 0;
                const T = 0.8;
                setDoor(DOOR * (1 - ease((vh.t - 0.2) / 0.45)));
                const H = v.hands[OUT];
                H.weight = ease(vh.t / 0.2) * (1 - ease((vh.t - 0.66) / 0.14));
                H.pos.copyFrom(veh.toWorld(handleOut()));
                H.normal.copyFrom(veh.dirWorld(new core_1.Vector3(sg, 0, 0)));
                H.fingers.copyFrom(new core_1.Vector3(0, -1, 0));
                v.hands[OUT === 'L' ? 'R' : 'L'].weight = 0;
                if (vh.t >= T) {
                    setDoor(0);
                    H.weight = 0;
                    v.vehicle = null;
                    this.cooldown = 0.3;
                }
                return;
            }
        }
    }
    vehSitTime(veh) { return veh.type === 'truck' ? 1.3 : veh.type === 'bongo' ? 1.05 : 0.95; }
    /** 스태미나(0..1). 화면 게이지 없이 현기증·호흡으로만 드러낸다. */
    stamina = 1;
    winded = false;
    staminaRest = 0;
    breathPhase = 0;
    spendStamina(x) {
        if (x <= 0)
            return;
        this.stamina = Math.max(0, this.stamina - x);
        this.staminaRest = 0;
        if (this.stamina <= 0.001)
            this.winded = true;
    }
    /** 피로 표현용 값(물리 스텝마다): 오를 땐 빠르게, 회복 땐 천천히 가라앉음 + 호흡 위상 */
    tickFatigue(dt) {
        const v = this.view, S = this.stamina;
        // 45% 아래부터 서서히, 바닥에서 최대
        let raw = Math.max(0, Math.min(1, (0.45 - S) / 0.45));
        raw = raw * raw * (3 - 2 * raw);
        if (this.winded)
            raw = Math.max(raw, 0.75);
        const f = v.fatigue ?? 0;
        v.fatigue = f + (raw - f) * (1 - Math.exp(-dt * (raw > f ? 1.4 : 0.28)));
        this.breathPhase = (this.breathPhase + dt * 2 * Math.PI * (0.28 + 0.95 * v.fatigue)) % (2 * Math.PI * 1000);
        v.breath = this.breathPhase;
        v.stamina = S;
        v.winded = this.winded;
    }
    constructor(motor, world, pelvisHeight, actor) {
        this.motor = motor;
        this.pelvisHeight = pelvisHeight;
        this.sensor = new TraversalSensor_1.TraversalSensor(world.query);
        this.interaction = new InteractionController_1.InteractionController(world, actor);
    }
    mode(m) { if (this.view.mode !== m) {
        this.view.mode = m;
        this.view.modeSerial++;
    } }
    reset(yaw) {
        this.interaction.stop();
        const v = this.view;
        this.stamina = 1;
        this.winded = false;
        this.staminaRest = 0;
        v.fatigue = 0;
        if (v.vehicle) {
            const veh = v.vehicle.veh;
            veh.driven = false;
            veh.doorAngle = veh.doorAngleR = 0;
            veh.showGauge = false;
            veh.ctl.throttle = veh.ctl.brake = veh.ctl.steer = 0;
            veh.ctl.handbrake = 1;
        }
        v.vehicle = null;
        v.usable = null;
        v.traverse = null;
        v.interaction = null;
        v.lookYaw = yaw;
        v.lookPitch = 0;
        v.moveAmount = 0;
        v.running = false;
        v.pushing = false;
        v.hands.L.weight = v.hands.R.weight = 0;
        this.elapsed = this.cooldown = this.jumpBuffer = 0;
        this.mode('locomotion');
    }
    step(dt, i) {
        const m = this.motor, v = this.view;
        v.lookYaw = (0, ik_1.wrapAngle)(v.lookYaw + i.lookYaw);
        {
            const C = config_1.CharacterConfig.camera, fp = this.firstPerson || !!v.vehicle;
            v.lookPitch = (0, ik_1.clamp)(v.lookPitch + i.lookPitch, fp ? C.pitchMin : C.tpPitchMin, fp ? C.pitchMax : C.tpPitchMax);
        }
        if (i.toggleView)
            this.firstPerson = !this.firstPerson;
        this.cooldown = Math.max(0, this.cooldown - dt);
        if (v.vehicle) {
            this.mode('vehicle');
            this.vehicleStep(dt, i);
            return;
        }
        if (v.traverse) {
            this.staminaRest = 0;
            this.tickFatigue(dt);
            const t = v.traverse;
            this.sensor.refresh(t.plan);
            m.yaw = Math.atan2(t.plan.dir.x, t.plan.dir.z);
            this.elapsed += dt;
            t.t = Math.min(1, this.elapsed / t.duration);
            const prev = m.footPosition.clone();
            const f = (0, traversalPath_1.traversalFrame)(t.plan, t.t, this.pelvisHeight, this.frame);
            const vel = f.root.subtract(prev).scale(1 / dt);
            m.setScriptedFoot(f.root, vel);
            if (t.t >= 1) {
                const exit = t.plan.kind === 'vault' ? t.plan.dir.scale(Math.max(config_1.CharacterConfig.move.walkSpeed, Math.min(config_1.CharacterConfig.move.runSpeed, t.entrySpeed ?? 0))) : core_1.Vector3.Zero();
                m.endScripted(t.plan.land, exit, true);
                v.traverse = null;
                this.cooldown = 0.35;
                this.mode('locomotion');
            }
            return;
        }
        {
            const tapped = i.tapPoint && !v.interaction ? this.pickUsable({ point: i.tapPoint, body: i.tapBody }) : null;
            const u = tapped ?? ((!this.interaction.focus && !v.interaction && !i.tapPoint) ? this.pickUsable() : null);
            if (!i.tapPoint)
                v.usable = u ? u.label() : null;
            if (u && i.interactDown) {
                u.use({ behavior: this, motor: m });
                i = { ...i, interactDown: false, interactHeld: false };
                if (v.vehicle)
                    return;
            }
        }
        this.interaction.step(dt, i, m, v);
        v.pushing = !!this.interaction.pushing;
        const forward = new core_1.Vector3(Math.sin(v.lookYaw), 0, Math.cos(v.lookYaw)), right = new core_1.Vector3(-Math.cos(v.lookYaw), 0, Math.sin(v.lookYaw));
        // 옆·뒤 감속은 1인칭(몸이 정면 유지)에서만. 3인칭은 몸이 이동 방향을 향하므로 모든 방향 동일 속도.
        const bwd = this.firstPerson ? config_1.CharacterConfig.move.backwardScale : 1, str = this.firstPerson ? config_1.CharacterConfig.move.strafeScale : 1;
        const move = forward.scale(i.moveY * (i.moveY < 0 ? bwd : 1)).addInPlace(right.scale(i.moveX * str));
        v.moveAmount = Math.min(1, Math.hypot(i.moveX, i.moveY));
        // 달리기: 방향 무관(3인칭은 몸이 이동 방향을 향함, 1인칭 뒷걸음·옆걸음은 이동 벡터 배율로 자연히 느림)
        if (this.winded && this.stamina >= config_1.CharacterConfig.stamina.windedRecover)
            this.winded = false;
        v.running = i.run && v.moveAmount > 0.1 && !v.pushing && !this.interaction.carrying && !this.winded;
        // 숨이 차면 뛰어도 점점 느려지고, 완전히 지치면 걷는 것도 약간 무거워짐
        const legs = Math.min(1, this.stamina / 0.3);
        let speed = v.running ? config_1.CharacterConfig.move.runSpeed * (0.78 + 0.22 * legs) : config_1.CharacterConfig.move.walkSpeed * (this.winded ? 0.88 : 1);
        if (this.interaction.carrying)
            speed *= config_1.CharacterConfig.move.carryHeavyScale;
        let target = move.scale(speed), yaw = this.firstPerson ? v.lookYaw : v.moveAmount > 0.08 ? Math.atan2(move.x, move.z) : m.yaw;
        if (v.pushing) {
            yaw = this.interaction.yaw;
            target = new core_1.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).scale(i.moveY * config_1.CharacterConfig.move.pushSpeed);
        }
        const articulated = v.interaction?.spec.kind === 'hinge' || v.interaction?.spec.kind === 'slide';
        if (articulated && i.interactHeld)
            target = core_1.Vector3.Zero();
        // 문·서랍 조작 중: 플레이어가 직접 움직이지 않으면 몸이 손잡이 기준 위치로 다가서고 손잡이를 향한다
        const follow = this.interaction.follow;
        if ((articulated || v.interaction?.spec.kind === 'carry') && follow && (v.moveAmount < 0.1 || i.interactHeld)) {
            target = follow.vel;
            yaw = follow.yaw;
        }
        this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
        let suppressJump = false;
        const wantJump = i.jump || this.jumpBuffer > 0;
        if (m.support === 'grounded' && !v.interaction && this.cooldown === 0 && (wantJump || (v.running && i.moveY > 0.5))) {
            const dir = v.moveAmount > 0.1 ? move.normalize() : forward;
            const plan = this.sensor.probe(m.footPosition, dir);
            // 멀리서(감지 거리 밖) 장애물을 향해 점프를 누르면 제자리 점프 대신 입력을 보관하고 계속 접근
            if (!plan && i.jump && v.moveAmount > 0.1 && this.sensor.probe(m.footPosition, dir, [], 1.3)) {
                this.jumpBuffer = 1.4;
                suppressJump = true;
            }
            if (plan) {
                const dist = core_1.Vector3.Distance(new core_1.Vector3(plan.edge.x, 0, plan.edge.z), new core_1.Vector3(m.footPosition.x, 0, m.footPosition.z));
                // 모서리에 충분히 붙었을 때만 시작(멀리서 시작하면 공중을 미끄러져 날아감). 멀면 점프 입력을 보관하고 계속 접근.
                const near = dist < (plan.kind === 'vault' ? 0.8 : 0.66) || v.moveAmount < 0.1;
                if (near && (wantJump || plan.kind === 'vault'))
                    return this.startTraverse(dt, i, plan, false);
                if (wantJump && !near) {
                    if (i.jump)
                        this.jumpBuffer = 1.2; // 벽 앞까지 걸어가는 동안 입력 보관(짧으면 오르기가 씹힘)
                    suppressJump = true;
                }
            }
        }
        // 공중 잡기: 점프·낙하 중 진행 방향 앞에 손 닿는 모서리가 있으면 잡고 올라선다
        if (m.support !== 'grounded' && !v.interaction && this.cooldown === 0 && m.airTime > 0.06) {
            const hv = new core_1.Vector3(m.velocity.x, 0, m.velocity.z);
            const dir = v.moveAmount > 0.1 ? move.normalize() : hv.length() > 0.4 ? hv.normalize() : forward;
            const toward = v.moveAmount > 0.1 || core_1.Vector3.Dot(hv, dir) > 0.3 || hv.length() < 0.5;
            const plan = toward ? this.sensor.probeAir(m.footPosition, dir) : null;
            if (plan)
                return this.startTraverse(dt, i, plan, true);
        }
        const jc0 = m.jumpCooldown;
        m.step(dt, { desiredVelocity: target, jump: i.jump && !v.interaction && !suppressJump ? config_1.CharacterConfig.move.jumpSpeed : 0, desiredYaw: yaw, yawImmediate: v.pushing, turnScale: this.firstPerson ? 1.6 : 1, accel: v.running ? config_1.CharacterConfig.move.runAccel : config_1.CharacterConfig.move.accel });
        {
            const SC = config_1.CharacterConfig.stamina, hv = Math.hypot(m.velocity.x, m.velocity.z);
            let drained = false;
            if (m.jumpCooldown > jc0 + 0.1) {
                this.spendStamina(SC.jumpCost);
                drained = true;
            }
            if (v.running && hv > 2.2) {
                this.spendStamina(SC.runDrain * dt);
                drained = true;
            }
            if (this.interaction.carrying && hv > 0.4) {
                this.spendStamina(SC.carryDrain * dt);
                drained = true;
            }
            if (!drained) {
                this.staminaRest += dt;
                if (this.staminaRest > SC.regenDelay && m.support === 'grounded')
                    this.stamina = Math.min(1, this.stamina + (hv < 0.3 ? SC.regenIdle : hv < 2 ? SC.regenWalk : 0.04) * dt);
            }
            this.tickFatigue(dt);
        }
        this.mode(m.support === 'grounded' ? 'locomotion' : 'airborne');
    }
}
BehaviorController.prototype.startTraverse = function (dt, i, plan, air) {
    const m = this.motor, v = this.view;
    m.yaw = Math.atan2(plan.dir.x, plan.dir.z);
    const entrySpeed = Math.hypot(m.velocity.x, m.velocity.z);
    m.beginScripted();
    this.elapsed = 0;
    this.jumpBuffer = 0;
    const duration = (0, traversalPath_1.traversalDuration)(plan, entrySpeed) + (air ? 0.12 : 0);
    plan.duration = duration;
    plan.air = air;
    {
        const SC = config_1.CharacterConfig.stamina;
        this.spendStamina(plan.kind === 'vault' && plan.height <= 1.15 ? SC.vaultCost : SC.mantleCost + 0.03 * plan.height + (air ? SC.airGrabExtra : 0));
    }
    plan.entryVel = plan.dir.scale(Math.min(entrySpeed, 5));
    if (air)
        plan.entryVel.y = Math.max(-4, Math.min(3, m.velocity.y)) * 0.6; // 낙하/상승 속도를 이어받아 매끈하게 잡힘
    plan.exitVel = plan.kind === 'vault' ? plan.dir.scale(Math.max(config_1.CharacterConfig.move.walkSpeed, Math.min(config_1.CharacterConfig.move.runSpeed, entrySpeed))) : core_1.Vector3.Zero();
    v.traverse = { plan, t: 0, entrySpeed, duration };
    this.mode('traverse');
    // 시작 스텝에서도 경로를 한 칸 진행(멈춤 프레임 방지)
    return this.step(dt, { ...i, lookYaw: 0, lookPitch: 0, toggleView: false, jump: false });
};
exports.BehaviorController = BehaviorController;


}
