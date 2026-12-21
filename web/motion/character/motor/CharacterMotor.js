export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CharacterMotor = void 0;
/**
 * 캐릭터 루트 이동(위치·속도·지지 상태)의 유일한 권한자.
 *
 * Babylon PhysicsCharacterController(Havok 형상 스윕 기반)를 그대로 쓴다.
 * 계단 오르기(maxStepHeight), 경사 제한(maxSlopeCosine), 지지면 속도는 컨트롤러가 처리하고,
 * 이 클래스는 다음만 추가한다:
 *  - 원하는 수평 속도 → 가속 제한 → 지지면 기준 속도 합성(회전 발판의 각속도 포함)
 *  - 내려가는 계단·턱에서 바닥 붙이기(snap down)
 *  - 스크립트 이동(Vault/Mantle 중 행동 계층이 경로를 지정)
 *
 * 환경 종류(계단/바위/발판)를 구분하지 않는다. 모든 판단은 컨트롤러 지지 결과와 WorldQuery 형상 질의로 한다.
 */
const core_1 = require("@babylonjs/core");
const config_1 = require("../config");
class CharacterMotor {
    world;
    controller;
    /** 발 위치(캡슐 바닥, 모델 원점과 동일). */
    footPosition = new core_1.Vector3();
    velocity = new core_1.Vector3();
    desiredRelativeVelocity = new core_1.Vector3();
    yaw = 0;
    support = 'grounded';
    groundNormal = new core_1.Vector3(0, 1, 0);
    groundBody = null;
    supportVelocity = new core_1.Vector3();
    supportYawRate = 0;
    /** 착지 순간 수직 속도(착지 충격 연출용). 매 스텝 갱신. */
    landingSpeed = 0;
    airTime = 0;
    /** 스크립트 이동 중이면 true: 컨트롤러 적분 없이 지정 위치로 이동. */
    scripted = false;
    half;
    up = new core_1.Vector3(0, 1, 0);
    down = new core_1.Vector3(0, -1, 0);
    surface;
    wasGrounded = true;
    jumpCooldown = 0;
    /** 턱 오르기 보조 남은 시간(s). 캡슐을 올린 직후 모서리를 넘을 때까지 지지 상태 유지. */
    stepAssist = 0;
    /** 표시용 수직 오프셋(m)·속도: 계단 오름/턱 붙이기로 캡슐이 순간이동한 높이를 2차 감쇠로 흡수(몸·카메라가 뚝 끊기지 않게) */
    visualDY = 0;
    visualVY = 0;
    /** 수평 표시 오프셋(트래버설 시작·끝의 위치·속도 불연속 흡수) */
    visualOX = 0;
    visualOZ = 0;
    visualVX = 0;
    visualVZ = 0;
    scriptStart = false;
    lastVy = 0;
    wasShortDrop = false;
    get visualFoot() { return new core_1.Vector3(this.footPosition.x + this.visualOX, this.footPosition.y + this.visualDY, this.footPosition.z + this.visualOZ); }
    /** 물리 위치·속도가 순간적으로 바뀐 만큼을 표시 오프셋·속도로 흡수(보이는 몸은 연속) */
    absorbJump(dPos, dVel, velFrac = 0.85) {
        const c = (x, a) => Math.max(-a, Math.min(a, x));
        this.visualOX = c(this.visualOX + dPos.x, 0.6);
        this.visualDY = c(this.visualDY + dPos.y, 0.6);
        this.visualOZ = c(this.visualOZ + dPos.z, 0.6);
        this.visualVX = c(this.visualVX + dVel.x * velFrac, 4);
        this.visualVY = c(this.visualVY + dVel.y * velFrac, 4);
        this.visualVZ = c(this.visualVZ + dVel.z * velFrac, 4);
    }
    stepFace = new core_1.Vector3();
    stepTopY = 0;
    stepDir = new core_1.Vector3(0, 0, 1);
    rel = new core_1.Vector3();
    tmp = new core_1.Vector3();
    constructor(scene, world, spawnFoot) {
        this.world = world;
        this.half = config_1.CharacterConfig.capsule.height / 2;
        const center = spawnFoot.add(new core_1.Vector3(0, this.half, 0));
        this.controller = new core_1.PhysicsCharacterController(center, { capsuleHeight: config_1.CharacterConfig.capsule.height, capsuleRadius: config_1.CharacterConfig.capsule.radius }, scene);
        const shape = this.controller.shape;
        shape.filterMembershipMask = world.characterFilter.membership;
        shape.filterCollideMask = world.characterFilter.collideWith;
        this.controller.maxSlopeCosine = Math.cos((config_1.CharacterConfig.move.maxSlopeDeg * Math.PI) / 180);
        // 컨트롤러 자체 계단 처리는 실측에서 동작하지 않음(18cm 계단에서 정지) → 0으로 끄고 tryStepUp이 단독 처리.
        this.controller.maxStepHeight = 0;
        this.controller.keepDistance = 0.04;
        this.controller.keepContactTolerance = 0.08;
        this.controller.characterStrength = 220;
        this.controller.characterMass = 70;
        this.footPosition.copyFrom(spawnFoot);
    }
    /** 고정 스텝 갱신. WorldLink.onBeforeStep 안에서 호출된다. */
    step(dt, cmd) {
        this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
        {
            // 임계감쇠 스프링(ω=13): 위치는 연속, 속도도 연속 → 계단에서 몸이 경사로처럼 부드럽게 오른다
            const w = 16, acc = -w * w * this.visualDY - 2 * w * this.visualVY;
            this.visualVY += acc * dt;
            this.visualDY += this.visualVY * dt;
            if (Math.abs(this.visualDY) < 1e-4 && Math.abs(this.visualVY) < 1e-3)
                this.visualDY = this.visualVY = 0;
            const wh = 12;
            this.visualVX += (-wh * wh * this.visualOX - 2 * wh * this.visualVX) * dt;
            this.visualVZ += (-wh * wh * this.visualOZ - 2 * wh * this.visualVZ) * dt;
            this.visualOX += this.visualVX * dt;
            this.visualOZ += this.visualVZ * dt;
        }
        if (this.scripted)
            return;
        const y0 = this.controller.getPosition().y;
        let snapped = false;
        const prevSupport = this.support;
        this.desiredRelativeVelocity.copyFrom(cmd.desiredVelocity);
        // 1) 지지 판정
        this.surface = this.controller.checkSupport(dt, this.down);
        const st = this.surface.supportedState;
        let grounded = st === core_1.CharacterSupportedState.SUPPORTED && this.jumpCooldown <= 0;
        const sliding = st === core_1.CharacterSupportedState.SLIDING;
        // 2) 바닥 강체 확인(발판 속도·발 계획용)
        const center = this.controller.getPosition();
        const foot = this.tmp.copyFrom(center).addInPlaceFromFloats(0, -this.half, 0);
        let hit = null;
        if (grounded || sliding || this.wasGrounded) {
            hit = this.world.query.sphereCast(foot.add(new core_1.Vector3(0, 0.35, 0)), foot.add(new core_1.Vector3(0, -config_1.CharacterConfig.move.snapDownDistance, 0)), config_1.CharacterConfig.capsule.radius * 0.6);
        }
        // 3) 내려가는 턱 붙이기
        if (!grounded && this.wasGrounded && !sliding && this.jumpCooldown <= 0 && cmd.jump <= 0 && hit && this.stepAssist <= 0) {
            const drop = foot.y - hit.point.y;
            // 이미 바닥에 붙어 있는데(트래버설 종료 직후 등) 컨트롤러가 접촉을 못 잡는 경우: 공중 판정으로 튀지 않게 지지로 처리
            if (drop > -0.03 && drop <= 0.02 && hit.normal.y >= this.controller.maxSlopeCosine)
                grounded = true;
            else if (drop > 0.02 && drop < config_1.CharacterConfig.move.snapDownDistance && hit.normal.y >= this.controller.maxSlopeCosine) {
                center.y -= drop - 0.01;
                this.controller.setPosition(center);
                snapped = true;
                this.surface = this.controller.checkSupport(dt, this.down);
                grounded = this.surface.supportedState === core_1.CharacterSupportedState.SUPPORTED;
            }
        }
        // 3b) 올라가는 턱(계단·연석)
        let assisted = false;
        if (this.stepAssist > 0) {
            this.stepAssist -= dt;
            // 모서리 접촉으로 잠깐 지지 판정이 나도, 캡슐 중심이 턱 면을 넘기 전에는 보조 유지(아니면 snap-down이 아래층으로 끌어내림)
            const passed = core_1.Vector3.Dot(center.subtract(this.stepFace), this.stepDir) > 0.03;
            if (cmd.jump > 0)
                this.stepAssist = 0;
            else if (grounded && passed)
                this.stepAssist = 0;
            else {
                grounded = true;
                assisted = true;
                if (Math.hypot(this.velocity.x, this.velocity.z) < 0.05 && this.stepAssist < 0.5)
                    this.stepAssist = 0; // 막혔으면 다음 스텝부터 중력 복귀
            }
        }
        // 연속 계단: 보조 중이면 방금 올라선 윗면 기준으로 다음 턱을 이어서 검사
        const baseY = assisted ? this.stepTopY : hit ? hit.point.y : null;
        if (grounded && cmd.jump <= 0 && baseY !== null && this.tryStepUp(center, cmd.desiredVelocity, baseY)) {
            assisted = true;
        }
        this.groundBody = grounded && hit && !assisted ? hit.body : null;
        if (assisted) {
            this.groundNormal.set(0, 1, 0);
        }
        else if (grounded) {
            this.groundNormal.copyFrom(this.surface.averageSurfaceNormal);
            if (hit && hit.body && hit.motion !== 'static') {
                this.world.query.pointVelocity(hit.body, hit.point, this.supportVelocity);
                this.supportYawRate = this.angularYaw(hit.body);
            }
            else {
                this.supportVelocity.copyFrom(this.surface.averageSurfaceVelocity);
                this.supportYawRate = 0;
            }
        }
        else if (!sliding) {
            this.groundNormal.set(0, 1, 0);
            // 공중: 지지 속도는 이탈 순간 값 유지(관성)
        }
        // 4) yaw
        if (grounded)
            this.yaw += this.supportYawRate * dt;
        if (cmd.yawImmediate)
            this.yaw = cmd.desiredYaw;
        else {
            let d = cmd.desiredYaw - this.yaw;
            while (d > Math.PI)
                d -= 2 * Math.PI;
            while (d < -Math.PI)
                d += 2 * Math.PI;
            const maxD = config_1.CharacterConfig.move.turnRate * (cmd.turnScale ?? 1) * dt * (grounded ? 1 : 0.3);
            this.yaw += Math.max(-maxD, Math.min(maxD, d));
        }
        // 5) 속도
        const v = this.controller.getVelocity();
        const g = this.world.query.gravity;
        if (grounded) {
            this.rel.copyFrom(v).subtractInPlace(this.supportVelocity);
            this.rel.y = 0;
            const want = cmd.desiredVelocity.clone();
            const n = this.groundNormal;
            // 오르막은 경사에 비례해 조금 느리게(욕구 속도에 적용, 누적 감쇠 없음)
            const wl = Math.hypot(want.x, want.z);
            if (wl > 1e-4 && n.y > 0.2) {
                const climb = -(want.x * n.x + want.z * n.z) / (n.y * wl);
                if (climb > 0)
                    want.scaleInPlace(1 / (1 + 0.35 * climb));
            }
            const dv = want.subtract(this.rel);
            dv.y = 0;
            const decel = want.lengthSquared() < this.rel.lengthSquared();
            const a = (decel ? config_1.CharacterConfig.move.decel : cmd.accel) * dt;
            if (dv.length() > a)
                dv.normalize().scaleInPlace(a);
            this.rel.addInPlace(dv);
            // 경사면 투영: 수평 속도를 보존하고 수직 성분만 면에 맞춘다.
            // (기존 직교 투영은 매 스텝 cos² 만큼 깎여 30°에서 0.45 m/s, 45°에서 0.15 m/s로 수렴했음)
            if (n.y > 0.2)
                this.rel.y = -(this.rel.x * n.x + this.rel.z * n.z) / n.y;
            v.copyFrom(this.rel).addInPlace(this.supportVelocity);
            if (cmd.jump > 0 && this.jumpCooldown <= 0) {
                const vy0 = v.y;
                v.y = Math.max(v.y, 0) + cmd.jump;
                grounded = false;
                this.jumpCooldown = 0.25;
                // 도약: 몸이 다리로 밀어 올리듯 표시 속도는 서서히 따라붙음
                this.absorbJump(new core_1.Vector3(0, (vy0 - v.y) * dt * 0.85, 0), new core_1.Vector3(0, vy0 - v.y, 0));
            }
        }
        else {
            // 공중: 약한 공중 제어 + 중력
            const want = cmd.desiredVelocity.add(this.supportVelocity);
            const dvx = want.x - v.x;
            const dvz = want.z - v.z;
            const a = config_1.CharacterConfig.move.airControl * dt;
            const l = Math.hypot(dvx, dvz);
            if (l > 1e-5) {
                v.x += (dvx / l) * Math.min(a, l);
                v.z += (dvz / l) * Math.min(a, l);
            }
            v.addInPlace(g.scale(dt));
        }
        if (assisted)
            v.y = 0;
        this.controller.setVelocity(v);
        const prevVy = v.y;
        this.controller.integrate(dt, this.surface, assisted ? core_1.Vector3.Zero() : g);
        // 6) 결과 기록
        const nowGrounded = grounded || assisted || (this.surface.supportedState === core_1.CharacterSupportedState.SUPPORTED && this.jumpCooldown <= 0);
        this.landingSpeed = !this.wasGrounded && nowGrounded ? -prevVy : 0;
        // 착지: 떨어지던 속도를 표시 쪽이 이어받아 무릎으로 흡수하듯 살짝 내려앉았다 올라옴
        this.airTime = nowGrounded ? 0 : this.airTime + dt;
        this.support = nowGrounded ? 'grounded' : sliding ? 'sliding' : 'airborne';
        // 지면에 붙어 있는 동안의 수직 이동(계단 순간이동·모서리 타기·턱 붙이기)은 표시 오프셋으로 흡수 → 몸·카메라가 매끈하게 따라감
        // 짧은 낙하(계단 내려가기·턱에서 떨어짐, 0.3초 이내)도 표시 쪽은 스프링으로 따라가게 흡수
        const shortDrop = cmd.jump <= 0 && this.jumpCooldown <= 0 && !assisted && (nowGrounded || this.airTime <= 0.3) && (this.wasShortDrop || prevSupport !== 'airborne');
        if (snapped || shortDrop || ((grounded || assisted || sliding) && (nowGrounded || sliding) && prevSupport !== 'airborne' && cmd.jump <= 0))
            this.absorbVertical(this.controller.getPosition().y - y0);
        const longLanding = !shortDrop && !this.wasShortDrop;
        this.wasShortDrop = shortDrop && !nowGrounded;
        {
            // 착지 판정은 한 스텝 늦을 수 있어 '낙하 속도가 갑자기 멈춘 순간'으로 잡는다
            const vyNow = this.controller.getVelocity().y;
            if (longLanding && cmd.jump <= 0 && !assisted && this.lastVy < -1.0 && vyNow - this.lastVy > 1.0) {
                // 이번 스텝에 못 간 낙하 거리만큼 바로 내려 주고(한 프레임 정지 방지) 남은 속도는 스프링이 받는다
                const expect = this.lastVy * dt, moved = this.controller.getPosition().y - y0;
                this.absorbJump(new core_1.Vector3(0, Math.min(0, expect - moved) * 0.85, 0), new core_1.Vector3(0, this.lastVy - Math.max(0, vyNow), 0));
            }
            this.lastVy = vyNow;
        }
        this.wasGrounded = nowGrounded;
        this.syncFromController();
    }
    /**
     * 진행 방향 앞 턱을 형상 질의로 찾고, 오를 수 있으면 캡슐을 턱 높이만큼 올린다.
     * 환경 종류는 묻지 않는다: 낮은 수평 레이(벽면) → 위에서 아래 레이(윗면) → 머리·전방 공간.
     */
    tryStepUp(center, desired, groundY) {
        const q = this.world.query;
        const hx = desired.x, hz = desired.z, sp = Math.hypot(hx, hz);
        if (sp < 0.1)
            return false;
        const d = new core_1.Vector3(hx / sp, 0, hz / sp);
        const r = config_1.CharacterConfig.capsule.radius, maxH = config_1.CharacterConfig.move.maxStepHeight;
        const low0 = new core_1.Vector3(center.x, groundY + 0.03, center.z);
        const low = q.raycast(low0, low0.add(d.scale(r + 0.16)));
        if (!low || Math.abs(low.normal.y) > 0.35)
            return false;
        const p = low.point.add(d.scale(0.07));
        const top = q.raycast(new core_1.Vector3(p.x, groundY + maxH + 0.06, p.z), new core_1.Vector3(p.x, groundY + 0.02, p.z));
        if (!top || top.normal.y < this.controller.maxSlopeCosine || top.distance < 0.01)
            return false;
        const h = top.point.y - groundY;
        if (h < 0.035 || h > maxH)
            return false;
        // 캡슐 바닥을 윗면 + 컨트롤러 유지 간격(keepDistance) + 2.5cm에 맞춘다. 간격이 모자라면 모서리를 타고 기어오름.
        const lift = top.point.y + this.controller.keepDistance + 0.025 - (center.y - this.half);
        if (lift <= 0)
            return false;
        const head0 = center.add(new core_1.Vector3(0, this.half - r, 0));
        if (q.sphereCast(head0, head0.add(new core_1.Vector3(0, lift, 0)), r * 0.9))
            return false;
        const foot0 = center.add(new core_1.Vector3(0, -this.half + r + lift + 0.02, 0));
        if (q.sphereCast(foot0, foot0.add(d.scale(0.3)), r * 0.9))
            return false;
        center.y += lift;
        this.controller.setPosition(center);
        this.stepFace.copyFrom(low.point);
        this.stepTopY = top.point.y;
        this.stepDir.copyFrom(d);
        // 캡슐 중심이 턱 면을 지나 윗면에 닿을 때까지(거리/속도) 지지 유지
        const cur = Math.max(0.5, Math.hypot(this.velocity.x, this.velocity.z));
        this.stepAssist = Math.min(0.7, (low.distance + 0.07) / cur + 0.06);
        return true;
    }
    /** 캡슐이 dy만큼 순간이동했을 때 표시 위치는 그대로 두고 오프셋으로 흡수 */
    absorbVertical(dy) {
        this.visualDY = Math.max(-0.4, Math.min(0.4, this.visualDY - dy));
    }
    angularYaw(body) {
        // 지지 강체의 수직축 각속도: 두 점 속도 차로 추정(엔진 독립)
        const p0 = this.tmp.copyFrom(this.controller.getPosition());
        const a = this.world.query.pointVelocity(body, p0, new core_1.Vector3());
        const p1 = p0.add(new core_1.Vector3(1, 0, 0));
        const b = this.world.query.pointVelocity(body, p1, new core_1.Vector3());
        // ω_y × (1,0,0) = (0,0,-ω_y)
        return -(b.z - a.z);
    }
    syncFromController() {
        const c = this.controller.getPosition();
        this.footPosition.set(c.x, c.y - this.half, c.z);
        this.velocity.copyFrom(this.controller.getVelocity());
    }
    /** 스크립트 이동 시작/종료. 종료 시 exitVelocity로 운동 상태를 넘긴다. */
    beginScripted() {
        this.scripted = true;
        this.scriptStart = true;
    }
    endScripted(foot, exitVelocity, grounded) {
        this.scripted = false;
        this.absorbJump(this.footPosition.subtract(foot), this.velocity.subtract(exitVelocity));
        this.jumpCooldown = 0; // 트래버설 시작 전 점프의 쿨다운이 남아 착지 직후 공중 판정되던 문제
        this.airTime = 0;
        this.controller.setPosition(foot.add(new core_1.Vector3(0, this.half, 0)));
        this.controller.setVelocity(exitVelocity);
        this.wasGrounded = grounded;
        this.support = grounded ? 'grounded' : 'airborne';
        this.syncFromController();
        this.velocity.copyFrom(exitVelocity);
    }
    /** 스크립트 이동 중 위치 지정(충돌 해석 없음 — 경로는 행동 계층이 사전 검증). */
    setScriptedFoot(foot, velocity) {
        if (this.scriptStart) {
            this.scriptStart = false;
            this.absorbJump(this.footPosition.subtract(foot), this.velocity.subtract(velocity));
        }
        this.controller.setPosition(foot.add(new core_1.Vector3(0, this.half, 0)));
        this.controller.setVelocity(velocity);
        this.footPosition.copyFrom(foot);
        this.velocity.copyFrom(velocity);
    }
    /** 차 안: 표시용 발 위치만 갱신하고 충돌 캡슐은 멀리 치워 둔다(차체를 안에서 밀어 차가 못 움직이던 문제). */
    setDetachedFoot(foot, velocity) {
        this.controller.setPosition(new core_1.Vector3(foot.x, -200, foot.z));
        this.controller.setVelocity(core_1.Vector3.Zero());
        this.footPosition.copyFrom(foot);
        this.velocity.copyFrom(velocity);
    }
    teleport(foot, yaw) {
        this.controller.setPosition(foot.add(new core_1.Vector3(0, this.half, 0)));
        this.controller.setVelocity(core_1.Vector3.Zero());
        this.yaw = yaw;
        this.scripted = false;
        this.wasGrounded = false;
        this.support = 'airborne';
        this.groundBody = null;
        this.groundNormal.copyFrom(this.up);
        this.desiredRelativeVelocity.setAll(0);
        this.supportVelocity.setAll(0);
        this.supportYawRate = 0;
        this.jumpCooldown = this.airTime = this.landingSpeed = this.stepAssist = 0;
        this.visualDY = this.visualVY = 0;
        this.visualOX = this.visualOZ = this.visualVX = this.visualVZ = 0;
        this.syncFromController();
    }
    get capsuleCenter() {
        return this.controller.getPosition();
    }
}
exports.CharacterMotor = CharacterMotor;


}
