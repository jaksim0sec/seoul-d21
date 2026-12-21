export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CharacterSystem = void 0;
const core_1 = require("@babylonjs/core");
const BehaviorController_1 = require("./behavior/BehaviorController");
const ViewCameras_1 = require("./camera/ViewCameras");
const Intent_1 = require("./input/Intent");
const CharacterMotor_1 = require("./motor/CharacterMotor");
const PoseSolver_1 = require("./pose/PoseSolver");
const HumanRig_1 = require("./rig/HumanRig");
const Skeleton_1 = require("./rig/Skeleton");
const ik_1 = require("./rig/ik");
class CharacterSystem {
    prevPose = new Skeleton_1.Pose();
    curPose = new Skeleton_1.Pose();
    drawPose = new Skeleton_1.Pose();
    prevRoot = new core_1.Vector3();
    curRoot = new core_1.Vector3();
    prevYaw = 0;
    curYaw = 0;
    snap = true;
    scene;
    root;
    rig;
    motor;
    input = new Intent_1.InputState();
    behavior;
    solver;
    cameras;
    off;
    offPose;
    poseReady = false;
    intent = (0, Intent_1.emptyIntent)();
    constructor(scene, root, rig, motor, world) {
        this.scene = scene;
        this.root = root;
        this.rig = rig;
        this.motor = motor;
        this.behavior = new BehaviorController_1.BehaviorController(motor, world, rig.skeleton.m.pelvisHeight, 'player');
        this.solver = new PoseSolver_1.PoseSolver(rig.skeleton, world.query);
        this.cameras = new ViewCameras_1.ViewCameras(scene, rig, world.query);
        this.off = world.onBeforeStep(dt => this.behavior.step(dt, this.input.consume(this.intent)));
        this.offPose = world.onAfterStep(dt => { this.solver.firstPerson = this.behavior.firstPerson; this.solver.update(dt, this.motor, this.behavior.view); this.pushState(); this.poseReady = true; });
    }
    static async create(scene, world, modelUrl, spawn) {
        const root = new core_1.TransformNode('player-root', scene);
        root.position.copyFrom(spawn);
        root.rotationQuaternion = core_1.Quaternion.Identity();
        const rig = await HumanRig_1.HumanRig.load(scene, modelUrl, root);
        const motor = new CharacterMotor_1.CharacterMotor(scene, world, spawn);
        return new CharacterSystem(scene, root, rig, motor, world);
    }
    /** 물리 스텝 결과를 보간 버퍼에 밀어 넣는다(이전 ← 현재 ← 새 값). */
    pushState() {
        this.prevPose.copyFrom(this.curPose);
        this.curPose.copyFrom(this.solver.pose);
        this.prevRoot.copyFrom(this.curRoot);
        this.curRoot.copyFrom(this.motor.visualFoot);
        const vh0 = this.behavior.view.vehicle;
        if (vh0?.snap) {
            vh0.snap = false;
            this.snap = true;
        }
        this.prevYaw = this.curYaw;
        this.curYaw = this.motor.yaw;
        if (this.snap) {
            this.prevPose.copyFrom(this.curPose);
            this.prevRoot.copyFrom(this.curRoot);
            this.prevYaw = this.curYaw;
            this.snap = false;
        }
    }
    /** 3인칭 카메라 자동 회전(렌더 프레임 단위라 고주사율에서도 매끈). */
    autoCam = true;
    recenterT = 0;
    autoCamera(dt) {
        const v = this.behavior.view, m = this.motor, inp = this.input;
        const wrap = ik_1.wrapAngle;
        if (inp.recenterReq) {
            inp.recenterReq = false;
            this.recenterT = 0.45;
        }
        if (this.recenterT > 0) {
            // R / 휠 클릭 / R3: 캐릭터 등 뒤로 빠르게 정렬
            this.recenterT -= dt;
            const k = 1 - Math.exp(-dt * 12);
            v.lookYaw = v.vehicle ? wrap(v.lookYaw * (1 - k)) : wrap(v.lookYaw + wrap(m.yaw - v.lookYaw) * k);
            if (!this.behavior.firstPerson)
                v.lookPitch += (0.2 - v.lookPitch) * k;
            return;
        }
        if (v.vehicle) {
            // 운전 중: 시선 상대각을 잠시 뒤 정면(차 뒤)으로 되돌림
            const idleV = (performance.now() - inp.lastLook) / 1000;
            if (v.vehicle.phase === 'drive' && idleV > 1.5 && this.autoCam) {
                const k = 1 - Math.exp(-dt * 2.2 * Math.min(1, (idleV - 1.0) / 0.5));
                v.lookYaw = wrap(v.lookYaw * (1 - k));
                v.lookPitch += ((this.behavior.firstPerson ? 0.05 : 0.22) - v.lookPitch) * k * 0.6;
            }
            return;
        }
        if (!this.autoCam || this.behavior.firstPerson || (v.interaction && v.interaction.spec.kind !== 'carry'))
            return;
        // 손으로 돌린 뒤 1.5초는 절대 건드리지 않음
        const idle = (performance.now() - inp.lastLook) / 1000;
        if (idle < 1.5)
            return;
        const w = Math.min(1, (idle - 1.5) / 0.8);
        const ease = w * w * (3 - 2 * w);
        if (v.traverse) {
            // 넘기·오르기: 진행 방향이 화면 앞쪽 범위일 때만 살짝 따라감
            const d = v.traverse.plan.dir, ty = Math.atan2(d.x, d.z), df = wrap(ty - v.lookYaw);
            if (Math.abs(df) < 2.0)
                v.lookYaw = wrap(v.lookYaw + df * (1 - Math.exp(-dt * 1.6)) * ease);
            return;
        }
        if (m.support !== 'grounded')
            return;
        // 카메라 기준 입력이 '앞쪽'일 때만(대각·옆·뒤 입력이면 돌지 않음 → 빙글빙글 도는 현상 없음).
        // 벽을 타고 미끄러지는 등 몸이 입력과 다른 쪽으로 갈 때 카메라가 그 길을 따라 돈다.
        const ix = this.intent.moveX, iy = this.intent.moveY;
        if (Math.hypot(ix, iy) < 0.3 || Math.abs(Math.atan2(ix, iy)) > 0.45)
            return;
        const hv = Math.hypot(m.velocity.x, m.velocity.z);
        if (hv < 1.0)
            return;
        const diff = wrap(Math.atan2(m.velocity.x, m.velocity.z) - v.lookYaw);
        if (Math.abs(diff) > 1.6)
            return;
        const rate = Math.max(-0.9, Math.min(0.9, diff * 1.2)) * Math.min(1, hv / 3) * ease;
        v.lookYaw = wrap(v.lookYaw + rate * dt);
        // 달리는 중 시선이 너무 위·아래면 보기 좋은 범위로 천천히
        if (hv > 2.5) {
            const lo = 0.02, hi = 0.42, tgt = Math.max(lo, Math.min(hi, v.lookPitch));
            v.lookPitch += (tgt - v.lookPitch) * (1 - Math.exp(-dt * 0.8)) * ease;
        }
    }
    /** @param alpha 직전 물리 스텝과 현재 스텝 사이 보간 위치(0..1). */
    render(dt, alpha = 1) {
        // 시점 입력 부드럽게 흘려보내기(렌더 프레임 단위)
        this.input.flushLook(dt);
        if (!this.poseReady) {
            this.solver.update(dt, this.motor, this.behavior.view);
            this.snap = true;
            this.pushState();
            this.poseReady = true;
        }
        const a = Math.max(0, Math.min(1, alpha));
        core_1.Vector3.LerpToRef(this.prevRoot, this.curRoot, a, this.root.position);
        const yaw = this.prevYaw + (0, ik_1.wrapAngle)(this.curYaw - this.prevYaw) * a;
        this.root.rotationQuaternion.copyFrom(core_1.Quaternion.RotationAxis(core_1.Vector3.UpReadOnly, yaw));
        // 차 안: 몸 루트를 (보간된) 차체 운전석 자세에 붙인다 — 차가 기울면 같이 기울고, 고주사율에서도 차와 따로 떨리지 않음
        const vhr = this.behavior.view.vehicle;
        const seatedPhase = vhr && (vhr.phase === 'sit' || vhr.phase === 'close' || vhr.phase === 'drive' || vhr.phase === 'exitOpen' || vhr.phase === 'unsit');
        if (seatedPhase) {
            const vp = vhr.veh.visual;
            vhr.seatRoot.rotateByQuaternionToRef(vp.rotationQuaternion, this.root.position).addInPlace(vp.position);
            this.root.rotationQuaternion.copyFrom(vp.rotationQuaternion);
        }
        for (const j of Skeleton_1.JOINTS)
            core_1.Quaternion.SlerpToRef(this.prevPose.q[j], this.curPose.q[j], a, this.drawPose.q[j]);
        core_1.Vector3.LerpToRef(this.prevPose.pelvisPos, this.curPose.pelvisPos, a, this.drawPose.pelvisPos);
        this.rig.apply(this.drawPose);
        this.root.computeWorldMatrix(true);
        // 들고 있는 물체도 몸과 같은 보간 위치에 그린다(물리 스텝 위치 그대로면 고주사율 화면에서 몸과 따로 떨림)
        const it = this.behavior.view.interaction;
        if (it && it.spec.kind === 'carry' && it.holdOff && it.phase !== 'reach') {
            const q = core_1.Quaternion.RotationAxis(core_1.Vector3.UpReadOnly, yaw);
            const node = it.spec.node;
            node.position.copyFrom(this.root.position).addInPlace(it.holdOff.rotateByQuaternionToRef(q, new core_1.Vector3()));
            if (!node.rotationQuaternion)
                node.rotationQuaternion = new core_1.Quaternion();
            q.multiplyToRef(it.holdRotOff, node.rotationQuaternion);
            node.computeWorldMatrix(true);
        }
        // 마우스 시점은 물리 스텝에서만 소비된다 → 렌더 프레임마다 아직 소비 안 된 입력까지 더해 카메라를 그린다(고주사율 화면 끊김 제거)
        this.input.viewIsFirst = this.behavior.firstPerson;
        this.autoCamera(dt);
        if (seatedPhase)
            this.cameras.updateVehicle(dt, vhr, this.behavior.firstPerson, this.behavior.view, this.input.look.yaw, this.input.look.pitch);
        else
            this.cameras.update(dt, this.motor, this.behavior.view, this.behavior.firstPerson, this.root.position, yaw, this.input.look.yaw, this.input.look.pitch);
        {
            // 지침: 화면 효과 + 숨쉬는 시점 흔들림(1인칭 강하게, 3인칭 약하게)
            const v = this.behavior.view, f = v.fatigue ?? 0;
            this.fxTime = (this.fxTime ?? 0) + dt;
            this.beat = ((this.beat ?? 0) + dt * (1.15 + 1.3 * f)) % 1;
            const pulse = Math.pow(Math.max(0, Math.sin(this.beat * Math.PI * 2)), 6);
            this.cameras.setFatigue(f * 0.85, this.fxTime, pulse);
            if (f > 0.01) {
                // 숨 쉬는 오르내림 + 아주 느린 기울어짐(좌우 흔들기·시선 튐 없음)
                const cam = this.cameras.camera, fp = this.behavior.firstPerson ? 1 : 0.4;
                const br = Math.sin(v.breath ?? 0);
                cam.position.y += br * 0.01 * f * fp;
                cam.rotation.x += br * 0.004 * f * fp;
                cam.rotation.z += Math.sin(this.fxTime * 0.45) * 0.009 * f * f * fp;
            }
        }
    }
    reset(foot, yaw = 0) { this.poseReady = false; this.snap = true; this.motor.teleport(foot, yaw); this.behavior.reset(yaw); this.solver.reset(foot, yaw); this.cameras.reset(); this.input.clearKeys(); }
    dispose() { this.behavior.interaction.stop(); this.off(); this.offPose(); this.cameras.camera.dispose(); this.motor.controller.dispose(); this.root.dispose(); }
}
exports.CharacterSystem = CharacterSystem;


}
