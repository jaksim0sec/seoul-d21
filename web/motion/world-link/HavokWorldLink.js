export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HavokWorldLink = exports.Group = void 0;
exports.gripWorld = gripWorld;
/**
 * WorldLink의 Babylon.js + Havok 구현.
 *
 * - 별도 물리 세계를 만들지 않는다. 월드(맵) 쪽이 이미 활성화한 scene 물리 엔진(HavokPlugin)을 감싼다.
 * - 월드는 자기 강체를 registerBody()로 알리고, 상호작용 객체를 registerInteractable()로 등록한다.
 * - 상호작용 객체의 상태(문 각도, 서랍 위치, 들린 물체 변환)는 이 파일의 물리 스텝 훅 안에서만 바뀐다.
 *
 * 실제 서울 월드가 별도 공통 계약(src/shared)을 확정하면, 그 계약 → WorldLink 변환은 이 파일만 고치면 된다.
 */
const core_1 = require("@babylonjs/core");
/** 충돌 그룹 비트. 실제 월드도 이 값을 쓴다(명세서 4장). */
exports.Group = {
    ENV: 1 << 0, // 정적·키네마틱 환경(지형, 건물, 계단, 가구, 발판, 문, 서랍)
    PROP: 1 << 1, // 동역학 소품(들거나 밀 수 있는 물체)
    CHARACTER: 1 << 2, // 인체 캡슐
    CARRIED: 1 << 3, // 손에 들린 물체(캐릭터와 충돌하지 않음)
    QUERY: 1 << 4, // 공간 질의용 가상 그룹
};
const ALL = 0xffffffff;
const DEFAULT_SURFACE = { material: 'default', tags: [] };
const tmpV = [new core_1.Vector3(), new core_1.Vector3(), new core_1.Vector3(), new core_1.Vector3()];
const tmpQ = new core_1.Quaternion();
const tmpM = new core_1.Matrix();
class HavokWorldLink {
    scene;
    query;
    interactions;
    characterFilter = { membership: exports.Group.CHARACTER, collideWith: exports.Group.ENV | exports.Group.PROP };
    plugin;
    surfaces = new WeakMap();
    specsByBody = new Map();
    specs = [];
    sessions = new Map();
    owners = new Map();
    closedFrames = new Map();
    values = new Map();
    articulatedTargets = new Map();
    pendingRestore = [];
    time = 0;
    constructor(scene) {
        this.scene = scene;
        const engine = scene.getPhysicsEngine();
        if (!engine)
            throw new Error('HavokWorldLink: scene에 물리 엔진이 없음. 월드 쪽에서 enablePhysics 먼저.');
        this.plugin = engine.getPhysicsPlugin();
        this.query = this.makeQuery();
        this.interactions = this.makeInteractions();
        // 상호작용 상태 갱신은 물리 스텝 직전(월드 권한)
        this.onBeforeStep((dt) => {
            this.time += dt;
            for (const s of this.sessions.values())
                s._step(dt);
            // 세션 없는 문·서랍은 현재 값 위치에 매 스텝 고정. ANIMATED 강체는 목표 지정을 멈추면 마지막 속도로 계속 돈다.
            for (const spec of this.specs)
                if ((spec.hinge || spec.slide) && !this.sessions.has(spec.id)){
                    let value=this.values.get(spec.id)??0;
                    const target=this.articulatedTargets.get(spec.id);
                    if(target){
                        const diff=target.value-value;
                        value+=Math.sign(diff)*Math.min(Math.abs(diff),target.speed*dt);
                        this.values.set(spec.id,value);
                        if(Math.abs(value-target.value)<1e-5)this.articulatedTargets.delete(spec.id);
                    }
                    this.applyArticulated(spec,value);
                }
            for (let i = this.pendingRestore.length - 1; i >= 0; i--) {
                const p = this.pendingRestore[i];
                if (this.time >= p.until) {
                    setGroup(p.body, exports.Group.PROP, ALL);
                    this.pendingRestore.splice(i, 1);
                }
            }
        });
    }
    // ───────── 월드 → 링크 등록 API ─────────
    /** 월드 강체 등록: 표면 정보와 충돌 그룹 설정. 등록하지 않은 강체도 질의에는 걸리지만 표면은 기본값. */
    registerBody(body, reg = {}) {
        const motion = body.getMotionType();
        const role = reg.role ?? (motion === core_1.PhysicsMotionType.DYNAMIC ? 'prop' : 'env');
        setGroup(body, role === 'prop' ? exports.Group.PROP : exports.Group.ENV, ALL);
        this.surfaces.set(body, { ...DEFAULT_SURFACE, ...reg.surface, tags: reg.surface?.tags ?? [] });
    }
    /** 상호작용 객체 등록. hinge/slide 객체는 ANIMATED 강체여야 하며, 등록 시점 변환이 값 0 기준이다. */
    registerInteractable(spec) {
        const body = spec.body;
        if (this.specs.some((s) => s.id === spec.id))
            throw new Error(`중복 상호작용 id: ${spec.id}`);
        if ((spec.kind === 'hinge' || spec.kind === 'slide') && body.getMotionType() !== core_1.PhysicsMotionType.ANIMATED)
            throw new Error(`${spec.id}: hinge/slide는 ANIMATED 강체 필요`);
        if ((spec.kind === 'carry' || spec.kind === 'push') && body.getMotionType() !== core_1.PhysicsMotionType.DYNAMIC)
            throw new Error(`${spec.id}: carry/push는 DYNAMIC 강체 필요`);
        this.specs.push(spec);
        this.specsByBody.set(body, spec);
        const n = spec.node;
        n.computeWorldMatrix(true);
        this.closedFrames.set(spec.id, {
            pos: n.position.clone(),
            rot: (n.rotationQuaternion ?? core_1.Quaternion.FromEulerVector(n.rotation)).clone(),
        });
        if (spec.kind === 'hinge' || spec.kind === 'slide') {
            body.disablePreStep = true;
            const init = (spec.hinge ?? spec.slide).initial ?? 0;
            this.values.set(spec.id, init);
            this.applyArticulated(spec, init);
        }
    }
    unregisterInteractable(id) {
        const i = this.specs.findIndex((s) => s.id === id);
        if (i < 0)
            return;
        this.sessions.get(id)?.end();
        this.articulatedTargets.delete(id);
        this.specsByBody.delete(this.specs[i].body);
        this.specs.splice(i, 1);
    }
    /** 외부에서 hinge/slide 값 읽기(저장·UI용). */
    setArticulatedTarget(id,value,speed=1){
        const spec=this.specs.find(s=>s.id===id), art=spec?.hinge??spec?.slide;
        if(!art || this.sessions.has(id))return false;
        this.articulatedTargets.set(id,{value:Math.max(art.min,Math.min(art.max,value)),speed:Math.max(.01,Math.abs(speed))});
        return true;
    }
    articulatedValue(id) {
        return this.values.get(id);
    }
    onBeforeStep(cb) {
        const o = this.scene.onBeforePhysicsObservable.add(() => cb(this.stepDt()));
        return () => this.scene.onBeforePhysicsObservable.remove(o);
    }
    onAfterStep(cb) {
        const o = this.scene.onAfterPhysicsObservable.add(() => cb(this.stepDt()));
        return () => this.scene.onAfterPhysicsObservable.remove(o);
    }
    stepDt() {
        const sub = this.scene.getPhysicsEngine().getSubTimeStep();
        return sub > 0 ? sub / 1000 : Math.min(Math.max(this.scene.deltaTime / 1000, 1 / 240), 0.1);
    }
    // ───────── 질의 ─────────
    makeQuery() {
        const plugin = this.plugin;
        const scene = this.scene;
        const self = this;
        const sphereShapes = new Map();
        const capsuleShapes = new Map();
        const inRes = new core_1.ShapeCastResult();
        const hitRes = new core_1.ShapeCastResult();
        const queryMask = (f) => exports.Group.ENV | (f?.dynamic === false ? 0 : exports.Group.PROP);
        function makeHit(point, normal, distance, body) {
            const motion = !body
                ? 'static'
                : body.getMotionType() === core_1.PhysicsMotionType.DYNAMIC
                    ? 'dynamic'
                    : body.getMotionType() === core_1.PhysicsMotionType.ANIMATED
                        ? 'animated'
                        : 'static';
            return {
                point: point.clone(),
                normal: normal.clone().normalize(),
                distance,
                body: body ?? null,
                motion,
                surface: (body && self.surfaces.get(body)) || DEFAULT_SURFACE,
            };
        }
        function ignored(b, f) {
            return !!(b && f?.ignore && f.ignore.includes(b));
        }
        function cast(shape, from, to, f) {
            shape.filterMembershipMask = exports.Group.QUERY;
            shape.filterCollideMask = queryMask(f);
            plugin.shapeCast({ shape, rotation: core_1.Quaternion.Identity(), startPosition: from, endPosition: to, shouldHitTriggers: false }, inRes, hitRes);
            if (!hitRes.hasHit)
                return null;
            const body = hitRes.body;
            if (ignored(body, f))
                return null; // 무시 대상은 충돌 그룹으로 거르는 것이 원칙. 남은 경우는 미검출 처리.
            const d = core_1.Vector3.Distance(from, to) * hitRes.hitFraction;
            return makeHit(hitRes.hitPoint, hitRes.hitNormal, d, body);
        }
        return {
            gravity: scene.getPhysicsEngine().gravity,
            raycast(from, to, f) {
                const result = new core_1.PhysicsRaycastResult();
                // 단일 결과로 가장 가까운 충돌을 얻는다. 무시 대상이면 그 뒤로 재질의한다.
                const dir = to.subtract(from);
                const total = dir.length();
                if (total < 1e-6)
                    return null;
                dir.scaleInPlace(1 / total);
                let start = from.clone();
                for (let i = 0; i < 32; i++) {
                    plugin.raycast(start, to, result, { membership: exports.Group.QUERY, collideWith: queryMask(f) });
                    if (!result.hasHit)
                        return null;
                    if (!ignored(result.body, f))
                        return makeHit(result.hitPointWorld, result.hitNormalWorld, core_1.Vector3.Distance(from, result.hitPointWorld), result.body);
                    start = result.hitPointWorld.add(dir.scale(0.015));
                    if (core_1.Vector3.Dot(start.subtract(from), dir) >= total)
                        break;
                }
                return null;
            },
            sphereCast(from, to, radius, f) {
                const k = Math.round(radius * 1000);
                let s = sphereShapes.get(k);
                if (!s)
                    sphereShapes.set(k, (s = new core_1.PhysicsShapeSphere(core_1.Vector3.Zero(), k / 1000, scene)));
                return cast(s, from, to, f);
            },
            capsuleCast(from, to, radius, height, f) {
                const key = `${Math.round(radius * 1000)}_${Math.round(height * 1000)}`;
                let s = capsuleShapes.get(key);
                if (!s) {
                    const h = Math.max(height / 2 - radius, 0.001);
                    s = new core_1.PhysicsShapeCapsule(new core_1.Vector3(0, -h, 0), new core_1.Vector3(0, h, 0), radius, scene);
                    capsuleShapes.set(key, s);
                }
                return cast(s, from, to, f);
            },
            pointVelocity(body, p, out) {
                const b = body;
                if (b.getMotionType() === core_1.PhysicsMotionType.STATIC)
                    return out.setAll(0);
                b.getLinearVelocityToRef(out);
                const w = tmpV[0];
                b.getAngularVelocityToRef(w);
                const c = b.getObjectCenterWorldToRef(tmpV[1]);
                const r = p.subtractToRef(c, tmpV[2]);
                out.addInPlace(core_1.Vector3.CrossToRef(w, r, tmpV[3]));
                return out;
            },
            bodyFrame(body) {
                const n = body.transformNode;
                n.computeWorldMatrix(true);
                const rot = new core_1.Quaternion();
                const pos = new core_1.Vector3();
                n.getWorldMatrix().decompose(undefined, rot, pos);
                return { position: pos, rotation: rot };
            },
            bodyMass(body) {
                const b = body;
                if (b.getMotionType() !== core_1.PhysicsMotionType.DYNAMIC)
                    return Infinity;
                return b.getMassProperties().mass ?? 1;
            },
        };
    }
    // ───────── 상호작용 ─────────
    applyArticulated(spec, value) {
        const closed = this.closedFrames.get(spec.id);
        const n = spec.node;
        const pos = tmpV[0];
        const rot = tmpQ;
        if (spec.hinge) {
            const h = spec.hinge;
            const axis = new core_1.Vector3(...h.axis).normalize();
            const pivot = new core_1.Vector3(...h.pivot);
            const R = core_1.Quaternion.RotationAxis(axis, value);
            closed.pos.subtractToRef(pivot, pos);
            pos.rotateByQuaternionToRef(R, pos).addInPlace(pivot);
            R.multiplyToRef(closed.rot, rot);
        }
        else if (spec.slide) {
            pos.copyFrom(closed.pos).addInPlace(new core_1.Vector3(...spec.slide.axis).normalize().scaleInPlace(value));
            rot.copyFrom(closed.rot);
        }
        // 부모 공간 → 월드
        const parent = n.parent;
        const wp = new core_1.Vector3();
        const wr = new core_1.Quaternion();
        if (parent) {
            parent.computeWorldMatrix(true);
            core_1.Matrix.ComposeToRef(core_1.Vector3.OneReadOnly, rot, pos, tmpM);
            tmpM.multiplyToRef(parent.getWorldMatrix(), tmpM);
            tmpM.decompose(undefined, wr, wp);
        }
        else {
            wp.copyFrom(pos);
            wr.copyFrom(rot);
        }
        spec.body.setTargetTransform(wp, wr);
    }
    makeInteractions() {
        const self = this;
        return {
            byBody(body) {
                return self.specsByBody.get(body);
            },
            near(point, radius) {
                const out = [];
                for (const s of self.specs) {
                    let best = Infinity;
                    const p = tmpV[0];
                    const nrm = tmpV[1];
                    s.node.computeWorldMatrix(true);
                    for (let i = 0; i < s.grips.length; i++) {
                        gripWorld(s, i, p, nrm);
                        best = Math.min(best, core_1.Vector3.Distance(p, point));
                    }
                    if (!s.grips.length)
                        best = core_1.Vector3.Distance(s.node.getAbsolutePosition(), point);
                    if (best <= radius)
                        out.push({ s, d: best });
                }
                return out.sort((a, b) => a.d - b.d).map((o) => o.s);
            },
            begin(spec, actorId) {
                const owner = self.owners.get(spec.id);
                if (owner && owner !== actorId)
                    return null;
                self.sessions.get(spec.id)?.end();
                self.articulatedTargets.delete(spec.id);
                const s = self.makeSession(spec, actorId);
                self.sessions.set(spec.id, s);
                self.owners.set(spec.id, actorId);
                return s;
            },
        };
    }
    makeSession(spec, _actor) {
        const self = this;
        const body = spec.body;
        const art = spec.hinge ?? spec.slide;
        let active = true;
        let vel = 0;
        let target = null;
        let targetSpeed = 1;
        let blocked = false;
        const holdPos = new core_1.Vector3();
        const holdRot = new core_1.Quaternion();
        let hasHold = false;
        const pushVel = new core_1.Vector3();
        let pushT = -1;
        if (spec.kind === 'carry') {
            body.setMotionType(core_1.PhysicsMotionType.ANIMATED);
            body.disablePreStep = true;
            setGroup(body, exports.Group.CARRIED, exports.Group.ENV | exports.Group.PROP);
            const i = this.pendingRestore.findIndex((p) => p.body === body);
            if (i >= 0)
                this.pendingRestore.splice(i, 1);
            spec.node.computeWorldMatrix(true);
            spec.node.getWorldMatrix().decompose(undefined, holdRot, holdPos);
        }
        const session = {
            spec,
            get active() {
                return active;
            },
            driveValue(v) {
                vel = v;
                target = null;
            },
            driveTo(value, speed) {
                target = value;
                targetSpeed = Math.abs(speed);
            },
            holdAt(p, r) {
                holdPos.copyFrom(p);
                holdRot.copyFrom(r);
                hasHold = true;
            },
            push(v) {
                pushVel.copyFrom(v);
                pushT = self.time;
            },
            gripWorld(i, op, on) {
                gripWorld(spec, i, op, on);
            },
            state() {
                return {
                    value: self.values.get(spec.id) ?? 0,
                    min: art?.min ?? 0,
                    max: art?.max ?? 0,
                    blocked,
                };
            },
            end(releaseVelocity) {
                if (!active)
                    return;
                active = false;
                if (spec.kind === 'carry') {
                    body.setMotionType(core_1.PhysicsMotionType.DYNAMIC);
                    body.disablePreStep = true;
                    body.setLinearVelocity(releaseVelocity ?? core_1.Vector3.Zero());
                    body.setAngularVelocity(core_1.Vector3.Zero());
                    // 손을 떠난 직후 캐릭터와 겹쳐 튕기지 않게 잠시 캐릭터와 비충돌 유지
                    setGroup(body, exports.Group.CARRIED, exports.Group.ENV | exports.Group.PROP);
                    self.pendingRestore.push({ body, until: self.time + 0.6 });
                }
                if (spec.kind === 'push') {
                    const v = body.getLinearVelocity();
                    body.setLinearVelocity(new core_1.Vector3(0, v.y, 0));
                }
                self.sessions.delete(spec.id);
                self.owners.delete(spec.id);
            },
            _step(dt) {
                if (!active)
                    return;
                if (art) {
                    let v = self.values.get(spec.id) ?? 0;
                    let nv = v;
                    if (target !== null) {
                        const d = target - v;
                        const step = targetSpeed * dt;
                        nv = Math.abs(d) <= step ? target : v + Math.sign(d) * step;
                    }
                    else
                        nv = v + vel * dt;
                    nv = Math.min(art.max, Math.max(art.min, nv));
                    blocked = nv === v && (vel !== 0 || (target !== null && target !== v));
                    v = nv;
                    self.values.set(spec.id, v);
                    self.applyArticulated(spec, v);
                }
                else if (spec.kind === 'carry' && hasHold) {
                    body.setTargetTransform(holdPos, holdRot);
                }
                else if (spec.kind === 'push') {
                    const cur = body.getLinearVelocity();
                    const fresh = self.time - pushT < 0.1;
                    const want = fresh ? pushVel : core_1.Vector3.ZeroReadOnly;
                    const k = Math.min(1, dt * 12);
                    const nvx = cur.x + (want.x - cur.x) * k;
                    const nvz = cur.z + (want.z - cur.z) * k;
                    blocked = fresh && pushVel.lengthSquared() > 0.01 && Math.hypot(cur.x, cur.z) < 0.05 * pushVel.length();
                    body.setLinearVelocity(new core_1.Vector3(nvx, cur.y, nvz));
                    const w = body.getAngularVelocity();
                    body.setAngularVelocity(new core_1.Vector3(w.x * 0.9, w.y * 0.8, w.z * 0.9));
                }
            },
        };
        return session;
    }
}
exports.HavokWorldLink = HavokWorldLink;
function setGroup(body, membership, collide) {
    const s = body.shape;
    if (!s)
        return;
    s.filterMembershipMask = membership;
    s.filterCollideMask = collide | (membership === exports.Group.CARRIED ? 0 : exports.Group.QUERY);
}
/** grip i의 월드 위치·법선. node의 현재 월드 행렬 기준. */
function gripWorld(spec, i, outPos, outNormal) {
    const g = spec.grips[i];
    const m = spec.node.getWorldMatrix();
    core_1.Vector3.TransformCoordinatesFromFloatsToRef(g.position[0], g.position[1], g.position[2], m, outPos);
    core_1.Vector3.TransformNormalFromFloatsToRef(g.normal[0], g.normal[1], g.normal[2], m, outNormal);
    outNormal.normalize();
}


}

