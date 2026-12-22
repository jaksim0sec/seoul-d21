export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ViewCameras = exports.WORLD_LAYER = exports.HEAD_LAYER = void 0;
const core_1 = require("@babylonjs/core");
const config_1 = require("../config");
const ik_1 = require("../rig/ik");
exports.HEAD_LAYER = 0x10000000, exports.WORLD_LAYER = 0x0fffffff;
class ViewCameras {
    rig;
    q;
    camera;
    thirdDistance = config_1.CharacterConfig.camera.tpDistance;
    /** 1인칭 눈 위치(몸 yaw 기준 로컬, 루트 기준). 머리 관절의 고주파 흔들림을 걸러낸다. */
    fpEye = new core_1.Vector3();
    fpInit = false;
    constructor(scene, rig, q) {
        this.rig = rig;
        this.q = q;
        this.camera = new core_1.FreeCamera('player-view', core_1.Vector3.Zero(), scene);
        this.camera.minZ = config_1.CharacterConfig.camera.fpNear;
        this.camera.maxZ = 180;
        this.camera.fov = config_1.CharacterConfig.camera.fov;
        this.camera.inputs.clear();
        scene.activeCamera = this.camera;
        rig.setLayer('head', exports.HEAD_LAYER);
    }
    pivotS = new core_1.Vector3();
    pivotVy = 0;
    pivotInit = false;
    reset() { this.thirdDistance = config_1.CharacterConfig.camera.tpDistance; this.fpInit = false; this.pivotInit = false; this.setFatigue(0, 0, 0); this.inVeh = false; this.transW = 0; this.camera.upVector.set(0, 1, 0); }
    inVeh = false;
    vcamYaw = 0;
    vcamPos = new core_1.Vector3();
    vcamDist = 5;
    transW = 0;
    transPos = new core_1.Vector3();
    /** 운전 카메라: 3인칭 추적(차 뒤를 천천히 따라감, 시선 상대각은 궤도), 1인칭 운전석 시점(차와 함께 기울어짐). */
    updateVehicle(dt, vh, first, v, pendYaw, pendPitch) {
        const veh = vh.veh, s = veh.spec, vp = veh.visual.position, vq = veh.visual.rotationQuaternion;
        const fwd = new core_1.Vector3(0, 0, 1).rotateByQuaternionToRef(vq, new core_1.Vector3());
        const carYaw = Math.atan2(fwd.x, fwd.z);
        if (!this.inVeh) {
            this.inVeh = true;
            this.vcamYaw = carYaw;
            this.vcamPos.copyFrom(this.camera.position);
            this.vcamDist = s.cam.dist;
            this.vcamOff = null;
        }
        const base = config_1.CharacterConfig.camera.fov;
        if (first) {
            this.camera.layerMask = exports.WORLD_LAYER;
            this.camera.minZ = config_1.CharacterConfig.camera.fpNear;
            const h = this.rig.joints.head;
            h.computeWorldMatrix(true);
            const eye = core_1.Vector3.TransformCoordinates(new core_1.Vector3(...config_1.CharacterConfig.camera.fpEyeOffset), h.getWorldMatrix());
            const yr = (0, ik_1.clamp)(v.lookYaw + pendYaw, -2.0, 2.0), pr = (0, ik_1.clamp)(v.lookPitch + pendPitch, -1.0, 0.9);
            const dl = new core_1.Vector3(Math.sin(yr) * Math.cos(pr), -Math.sin(pr), Math.cos(yr) * Math.cos(pr));
            const dir = dl.rotateByQuaternionToRef(vq, new core_1.Vector3());
            this.vcamPos.copyFrom(eye);
            this.camera.position.copyFrom(eye);
            new core_1.Vector3(0, 1, 0).rotateByQuaternionToRef(vq, this.camera.upVector);
            this.camera.setTarget(eye.add(dir));
            this.camera.fov = base * 0.92;
            return;
        }
        this.camera.layerMask = exports.WORLD_LAYER | exports.HEAD_LAYER;
        this.camera.minZ = config_1.CharacterConfig.camera.tpNear;
        this.camera.upVector.set(0, 1, 0);
        if (this.bodyHidden) {
            this.bodyHidden = false;
            for (const mm of this.rig.meshes)
                mm.isVisible = true;
        }
        // 차 진행 방향으로 카메라가 천천히 돈다(후진 시 뒤집지 않음)
        const sp = veh.speed;
        const k = 1 - Math.exp(-dt * (1.2 + Math.min(3, sp * 0.25)));
        this.vcamYaw = (0, ik_1.wrapAngle)(this.vcamYaw + (0, ik_1.wrapAngle)(carYaw - this.vcamYaw) * k);
        const yaw = this.vcamYaw + v.lookYaw + pendYaw;
        const pitch = (0, ik_1.clamp)(v.lookPitch + pendPitch, -0.35, 1.15);
        const dir = new core_1.Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
        const target = vp.add(new core_1.Vector3(0, s.cam.h * 0.7, 0));
        const want = s.cam.dist + Math.min(2.2, sp * 0.06);
        const desired = target.subtract(dir.scale(want));
        const hit = this.q.sphereCast(target, desired, 0.25, { ignore: [veh.body] });
        const d = hit ? Math.max(1.0, hit.distance - 0.1) : want;
        this.vcamDist = d < this.vcamDist ? d : this.vcamDist + (d - this.vcamDist) * (1 - Math.exp(-dt * 3));
        const goalOff = dir.scale(-this.vcamDist);
        if (!this.vcamOff) this.vcamOff = this.vcamPos.subtract(target);
        // 차 기준 상대 오프셋만 부드럽게(속도에 따른 뒤처짐 없음)
        core_1.Vector3.LerpToRef(this.vcamOff, goalOff, 1 - Math.exp(-dt * 10), this.vcamOff);
        this.vcamPos.copyFrom(target).addInPlace(this.vcamOff);
        this.camera.position.copyFrom(this.vcamPos);
        this.camera.setTarget(target);
        this.camera.fov = base + Math.min(0.14, sp * 0.0045);
    }
    /** 지침 화면 효과: 게이지 대신 시야가 흐려지고(가장자리부터) 겹쳐 보이며 어두워지고 맥박처럼 조여 온다. */
    fatiguePP = null;
    fatigueOn = false;
    fatigueU = { amount: 0, time: 0, pulse: 0 };
    setFatigue(amount, time, pulse) {
        this.fatigueU.amount = amount;
        this.fatigueU.time = time;
        this.fatigueU.pulse = pulse;
        // 켜고 끄는 경계에 히스테리시스(경계에서 깜빡이지 않게)
        const want = this.fatigueOn ? amount > 0.008 : amount > 0.03;
        if (want && !this.fatiguePP) {
            try {
                core_1.Effect.ShadersStore['d21FatigueFragmentShader'] = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform float amount;
uniform float time;
uniform float pulse;
uniform float aspect;
void main(void){
  float a = clamp(amount, 0.0, 1.0);
  vec2 c = vUV - 0.5;
  float r = length(vec2(c.x * aspect, c.y));
  // 초점이 풀렸다 잡혔다(몇 초 주기) — 화면 전체가 흐려지고 가장자리는 더 흐림
  float focus = 0.65 + 0.35 * sin(time * 0.9) + 0.15 * pulse;
  float br = (0.0035 + 0.007 * smoothstep(0.15, 0.75, r)) * a * focus;
  vec3 col = texture2D(textureSampler, vUV).rgb * 0.16;
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float ang = fi * 2.39996 + time * 0.2;
    float rr = br * (0.45 + 0.55 * fract(fi * 0.618));
    col += texture2D(textureSampler, vUV + vec2(cos(ang) / aspect, sin(ang)) * rr).rgb * 0.07;
  }
  // 겹쳐 보임: 절반 넘게 지쳤을 때부터, 두 번째 상이 몇 초 주기로 천천히 벌어졌다 모임
  float g = smoothstep(0.45, 1.0, a);
  float sep = (0.35 + 0.65 * (0.5 + 0.5 * sin(time * 1.3))) * 0.013 * g;
  vec3 ghost = texture2D(textureSampler, vUV + vec2(sep, sep * 0.15)).rgb;
  col = mix(col, ghost, 0.36 * g);
  // 가장자리 살짝 어둡게 + 맥박에 맞춰 아주 약하게
  float vig = smoothstep(0.45, 1.0, r);
  col *= 1.0 - vig * (0.48 * a + 0.1 * pulse * a);
  // 채도 약간
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, vec3(l), 0.18 * a);
  gl_FragColor = vec4(col, 1.0);
}`;
                const pp = new core_1.PostProcess('d21Fatigue', 'd21Fatigue', ['amount', 'time', 'pulse', 'aspect'], null, 1.0, null, core_1.Texture.BILINEAR_SAMPLINGMODE, this.camera.getScene().getEngine());
                pp.onApply = (e) => {
                    const u = this.fatigueU, eng = this.camera.getScene().getEngine();
                    e.setFloat('amount', u.amount);
                    e.setFloat('time', u.time);
                    e.setFloat('pulse', u.pulse);
                    e.setFloat('aspect', eng.getRenderWidth() / Math.max(1, eng.getRenderHeight()));
                };
                this.fatiguePP = pp;
            }
            catch (err) {
                console.warn('fatigue post-process unavailable', err);
                this.fatiguePP = false;
            }
        }
        if (this.fatiguePP && want && !this.fatigueOn && !this.fatiguePP.isReady())
            return; // 셰이더 준비 전에 붙이면 한두 프레임 검은 화면
        if (this.fatiguePP && want !== this.fatigueOn) {
            if (want)
                this.camera.attachPostProcess(this.fatiguePP);
            else
                this.camera.detachPostProcess(this.fatiguePP);
            this.fatigueOn = want;
        }
    }
    update(dt, motor, v, first, rootPos = motor.footPosition, bodyYaw = motor.yaw, pendYaw = 0, pendPitch = 0) {
        if (this.inVeh) {
            // 차에서 내린 직후: 이전 카메라 위치에서 부드럽게 넘어옴
            this.inVeh = false;
            this.transPos.copyFrom(this.camera.position);
            this.transW = 1;
            this.camera.upVector.set(0, 1, 0);
            this.camera.fov = config_1.CharacterConfig.camera.fov;
        }
        this.updateBody(dt, motor, v, first, rootPos, bodyYaw, pendYaw, pendPitch);
        if (this.transW > 0.002) {
            const off = this.lastTarget.subtract(this.camera.position);
            core_1.Vector3.LerpToRef(this.camera.position, this.transPos, this.transW, this.camera.position);
            this.camera.setTarget(this.camera.position.add(off));
            this.transW *= Math.exp(-dt * 4.5);
        }
    }
    updateBody(dt, motor, v, first, rootPos, bodyYaw, pendYaw, pendPitch) {
        const yaw = v.lookYaw + pendYaw, pitch = (0, ik_1.clamp)(v.lookPitch + pendPitch, first ? config_1.CharacterConfig.camera.pitchMin : config_1.CharacterConfig.camera.tpPitchMin, first ? config_1.CharacterConfig.camera.pitchMax : config_1.CharacterConfig.camera.tpPitchMax);
        const dir = new core_1.Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
        const ignore = v.interaction?.spec.kind === 'carry' ? [v.interaction.spec.body] : [];
        if (first) {
            this.camera.layerMask = exports.WORLD_LAYER;
            this.camera.minZ = config_1.CharacterConfig.camera.fpNear;
            if (this.bodyHidden) {
                this.bodyHidden = false;
                for (const mm of this.rig.meshes)
                    mm.isVisible = true;
            }
            const h = this.rig.joints.head;
            h.computeWorldMatrix(true);
            const eye = core_1.Vector3.TransformCoordinates(new core_1.Vector3(...config_1.CharacterConfig.camera.fpEyeOffset), h.getWorldMatrix());
            const inv = core_1.Quaternion.RotationAxis(core_1.Vector3.UpReadOnly, -bodyYaw);
            const local = eye.subtract(rootPos).rotateByQuaternionToRef(inv, new core_1.Vector3());
            // 좌우 흔들림은 절반만, 상하·앞뒤는 짧은 반감기로 저역 통과(머리가 실제로 크게 움직이는 동작은 그대로 따라감)
            local.x *= 0.5;
            if (!this.fpInit) {
                this.fpEye.copyFrom(local);
                this.fpInit = true;
            }
            else {
                const k = (0, ik_1.damp)(0.05, dt), kx = (0, ik_1.damp)(0.08, dt);
                this.fpEye.x += (local.x - this.fpEye.x) * kx;
                this.fpEye.y += (local.y - this.fpEye.y) * k;
                this.fpEye.z += (local.z - this.fpEye.z) * k;
            }
            // 눈 위치 오프셋은 시선 yaw 기준으로 돌린다: 빠르게 돌릴 때 몸이 늦게 따라와도 카메라가 몸 주위를 휘돌지 않음
            const back = this.fpEye.rotateByQuaternionToRef(core_1.Quaternion.RotationAxis(core_1.Vector3.UpReadOnly, yaw), new core_1.Vector3());
            this.camera.position.copyFrom(rootPos).addInPlace(back);
            // 눈은 몸 축보다 앞에 있어 벽에 붙으면 근평면이 벽을 뚫는다 → 몸 축에서 눈까지 막힌 만큼 뒤로 물린다
            const axis = new core_1.Vector3(rootPos.x, this.camera.position.y, rootPos.z), wall = this.q.sphereCast(axis, this.camera.position, 0.13, { ignore });
            if (wall)
                core_1.Vector3.LerpToRef(axis, this.camera.position, Math.max(0, Math.min(1, (wall.distance - 0.005) / Math.max(1e-4, core_1.Vector3.Distance(axis, this.camera.position)))), this.camera.position);
            this.lastTarget = this.camera.position.add(dir);
            this.camera.setTarget(this.lastTarget);
        }
        else {
            this.camera.layerMask = exports.WORLD_LAYER | exports.HEAD_LAYER;
        this.camera.minZ = config_1.CharacterConfig.camera.tpNear;
            this.fpInit = false;
            const C = config_1.CharacterConfig.camera;
            // 피벗: 수평은 그대로, 수직은 임계감쇠로(점프·착지·계단에서 화면이 덜컹이지 않게)
            const raw = rootPos.add(new core_1.Vector3(0, C.tpHeight, 0));
            if (!this.pivotInit || core_1.Vector3.Distance(this.pivotS, raw) > 2.5) {
                this.pivotS.copyFrom(raw);
                this.pivotVy = 0;
                this.pivotInit = true;
            }
            else {
                const w = 6.5, e = this.pivotS.y - raw.y;
                this.pivotVy += (-w * w * e - 2 * w * this.pivotVy) * dt;
                this.pivotS.y += this.pivotVy * dt;
                this.pivotS.y = Math.max(raw.y - 0.35, Math.min(raw.y + 0.35, this.pivotS.y));
                this.pivotS.x = raw.x;
                this.pivotS.z = raw.z;
            }
            const pivot = this.pivotS.clone();
            // 올려다볼수록 카메라가 다가온다(땅을 파고들지 않게)
            const lookUp = Math.max(0, Math.min(1, (0.05 - pitch) / 0.8));
            const right = new core_1.Vector3(-Math.cos(yaw), 0, Math.sin(yaw));
            const shoulder = pivot.add(right.scale(C.tpShoulder * (1 - 0.5 * lookUp)));
            const desired = shoulder.subtract(dir.scale(C.tpDistance * (1 - 0.45 * lookUp)));
            const hit = this.q.sphereCast(pivot, desired, 0.2, { ignore });
            const full = core_1.Vector3.Distance(pivot, desired);
            const wanted = hit ? Math.max(0.3, hit.distance - 0.1) : full;
            // 벽에 걸리면 즉시 당기고, 벗어나면 천천히 물러남
            if (wanted < this.thirdDistance)
                this.thirdDistance = wanted;
            else
                this.thirdDistance += (wanted - this.thirdDistance) * (1 - Math.exp(-dt * 3.5));
            const camPos = core_1.Vector3.Lerp(pivot, desired, Math.min(1, this.thirdDistance / full));
            camPos.y = Math.max(camPos.y, rootPos.y + 0.35);
            this.camera.position.copyFrom(camPos);
            this.lastTarget = shoulder.add(dir.scale(5));
            this.camera.setTarget(this.lastTarget);
            // 벽에 밀려 카메라가 몸 안으로 들어오면 몸을 숨긴다(몸 안쪽 면이 화면을 덮던 문제)
            const hide = this.thirdDistance < 0.55;
            if (hide !== this.bodyHidden) {
                this.bodyHidden = hide;
                for (const mm of this.rig.meshes)
                    mm.isVisible = !hide;
            }
        }
    }
}
exports.ViewCameras = ViewCameras;


}
