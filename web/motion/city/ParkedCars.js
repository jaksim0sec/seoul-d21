export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ParkedCars = void 0;
/**
 * 거리의 모든 주차 차량. 평소에는 실제 차량과 같은 외형을 인스턴스로 그리고 정적 충돌만 두다가,
 * 플레이어(또는 운전 중인 차)가 가까워지면 물리·문·운전석을 갖춘 Vehicle 로 그 자리에서 바꿔 끼운다.
 * 바꿔 끼운 차는 멀어지면 멈춘 자세 그대로 다시 인스턴스가 된다.
 */
const core_1 = require("@babylonjs/core");
const Vehicle_1 = require("../vehicles/Vehicle");
const SHADOW_ONLY = 0x20000000;
const HIDDEN_Y = -50;
const NEAR_LOD = 32, FAR = 170;
class ParkedCars {
    slots = [];
    kinds = {};
    dirty = true;
    constructor(scene, world, vehicles, street, blocked) {
        this.scene = scene;
        this.world = world;
        this.vehicles = vehicles;
        const colors = {};
        for (const [name, rgb] of Object.entries(street.colors))
            colors[name] = new core_1.Color3(...rgb.map(x => Math.pow(x, 1 / 2.2) * 0.62));
        for (const v of vehicles) {
            if (!v.preset) continue;
            v.paint.diffuseColor.scaleToRef(0.66, v.paint.diffuseColor); // 장면 조명(하늘+해)에서 흰 차가 하얗게 타지 않게
            const slot = this.addSlot(v.type, v.host.position.clone(), v.host.rotationQuaternion.clone(), v.paint.diffuseColor.clone());
            slot.live = v;
            v.slot = slot;
        }
        street.cars.forEach(([type, x, z, yaw, color], i) => {
            if (blocked(x, z)) return;
            const s = Vehicle_1.VEHICLE_TYPES[type];
            const slot = this.addSlot(type, new core_1.Vector3(x, s.clear + s.box[1] / 2 + 0.012, z), core_1.Quaternion.RotationAxis(core_1.Vector3.UpReadOnly, yaw), colors[color]);
            slot.object = 'car/' + i;
        });
        for (const type of new Set(this.slots.map(s => s.type)))
            this.kinds[type] = this.buildKind(type);
        for (const s of this.slots) if (!s.live) this.addBody(s);
        for (const v of vehicles) if (!v.slot) this.shelve(v);
    }
    addSlot(type, p, q, color) {
        const slot = { type, p, q, color, live: null, body: null, object: undefined, matrix: new core_1.Matrix() };
        this.slots.push(slot);
        return slot;
    }
    /** 차종별 외형을 재질 단위로 합친 인스턴스 원본 */
    buildKind(type) {
        const v = this.vehicles.find(x => x.type === type), max = this.slots.filter(s => s.type === type).length;
        for (const w of v.wheels) w.node.position.set(w.mount.x, w.mount.y - (w.len - w.rest), w.mount.z);
        const inv = core_1.Matrix.Invert(v.visual.computeWorldMatrix(true)), groups = new Map(), all = [];
        const inside = /carpet|liner|seatcloth|doortrim|dashboard|screenglass/;
        for (const m of v.meshes) {
            if (m.material.diffuseTexture) continue;
            const vd = core_1.VertexData.ExtractFromMesh(m, true, true);
            vd.uvs = null;
            vd.transform(m.computeWorldMatrix(true).multiply(inv));
            if (!groups.has(m.material)) groups.set(m.material, []);
            groups.get(m.material).push(vd);
            const solid = core_1.VertexData.ExtractFromMesh(m, true, true);
            solid.uvs = null;
            solid.transform(m.computeWorldMatrix(true).multiply(inv));
            all.push(solid);
        }
        const build = (name, list, material, colored) => {
            const mesh = new core_1.Mesh(`parked-${type}-${name}`, this.scene);
            (list.length > 1 ? list[0].merge(list.slice(1), true) : list[0]).applyToMesh(mesh);
            mesh.material = material;
            mesh.isPickable = false;
            mesh.alwaysSelectAsActiveMesh = true;
            mesh.sortKey = 400;
            mesh.instanceMatrix = new Float32Array(16 * max);
            mesh.thinInstanceSetBuffer('matrix', mesh.instanceMatrix, 16, false);
            if (colored) {
                mesh.instanceTint = new Float32Array(4 * max).fill(1);
                mesh.thinInstanceSetBuffer('color', mesh.instanceTint, 4, false);
            }
            mesh.thinInstanceCount = 0;
            mesh.setEnabled(false);
            return mesh;
        };
        const kind = { near: [], far: [], paint: null };
        for (const [material, list] of groups) {
            let mt = material;
            if (material === v.paint) {
                mt = material.clone(`parked-${type}-paint`);
                mt.diffuseColor = new core_1.Color3(1, 1, 1);
            }
            const mesh = build(material.name, list, mt, material === v.paint);
            if (material === v.paint) kind.paint = mesh;
            (inside.test(material.name) ? kind.near : kind.far).push(mesh);
        }
        kind.shadow = build('shadow', all, v.paint, false);
        kind.shadow.layerMask = SHADOW_ONLY;
        const spec = v.spec;
        kind.shape = new core_1.PhysicsShapeContainer(this.scene);
        for (const pt of spec.parts) {
            const bx = new core_1.PhysicsShapeBox(core_1.Vector3.Zero(), core_1.Quaternion.Identity(), new core_1.Vector3(...pt.s), this.scene);
            bx.material = { friction: 0.5, restitution: 0.05 };
            kind.shape.addChild(bx, new core_1.Vector3(pt.c[0], pt.c[1] - v.H0, pt.c[2]));
        }
        return kind;
    }
    get shadowMeshes() { return Object.values(this.kinds).map(k => k.shadow); }
    addBody(slot) {
        const host = new core_1.TransformNode('parked-metal', this.scene);
        host.position.copyFrom(slot.p);
        host.rotationQuaternion = slot.q.clone();
        host.computeWorldMatrix(true);
        slot.body = new core_1.PhysicsBody(host, core_1.PhysicsMotionType.STATIC, false, this.scene);
        slot.body.shape = this.kinds[slot.type].shape;
        slot.body.disablePreStep = true;
        this.world.registerBody(slot.body, { surface: { material: 'metal' } });
    }
    removeBody(slot) {
        const node = slot.body.transformNode;
        slot.body.dispose();
        node.dispose();
        slot.body = null;
    }
    /** 쓰지 않는 Vehicle 은 땅 밑에 세워 두고 계산에서 뺀다 */
    shelve(v) {
        v.shelved = true;
        v.slot = null;
        v.placeAt(new core_1.Vector3(this.vehicles.indexOf(v) * 6, HIDDEN_Y, 0), core_1.Quaternion.Identity());
        v.body.setMotionType(core_1.PhysicsMotionType.STATIC);
        v.visual.setEnabled(false);
    }
    release(v) {
        const s = v.slot;
        v.host.computeWorldMatrix(true);
        if (core_1.Vector3.DistanceSquared(s.p, v.host.position) > 0.09) s.object = undefined; // 다른 곳에 세웠으면 구운 가시성 자리를 버린다
        s.p.copyFrom(v.host.position);
        s.q.copyFrom(v.host.rotationQuaternion);
        s.live = null;
        this.addBody(s);
        this.shelve(v);
    }
    adopt(slot, v) {
        this.removeBody(slot);
        v.shelved = false;
        v.body.setMotionType(core_1.PhysicsMotionType.DYNAMIC);
        v.placeAt(slot.p, slot.q, slot.color);
        v.visual.setEnabled(true);
        v.render(1);
        v.slot = slot;
        slot.live = v;
    }
    /** 물리 스텝마다: 가까운 자리를 실제 차량으로 */
    step(at, using) {
        const moving = using ? using.speed : 0, wake = 7 + moving * 1.3, sleep = wake + 6;
        const dist = s => Math.hypot((s.live ? s.live.host.position.x : s.p.x) - at.x, (s.live ? s.live.host.position.z : s.p.z) - at.z);
        for (const v of this.vehicles) {
            if (!v.slot || v === using || v.driven) continue;
            if (dist(v.slot) > sleep && v.speed < 0.2) { this.release(v); this.dirty = true; }
        }
        const want = this.slots.filter(s => !s.live && dist(s) < wake).sort((a, b) => dist(a) - dist(b));
        for (const s of want) {
            const v = this.vehicles.find(x => x.type === s.type && x.shelved);
            if (!v) continue;
            this.adopt(s, v);
            this.dirty = true;
        }
    }
    /** 렌더 프레임마다: 화면에 들어오는 차만 인스턴스 버퍼에 올린다 */
    render(camera, visibility) {
        const p = camera.position, dir = camera.getDirection(core_1.Vector3.Forward(this.scene.useRightHandedSystem));
        const aspect = this.scene.getEngine().getAspectRatio(camera), ty = Math.tan(camera.fov / 2), cone = Math.cos(Math.min(1.5, Math.atan(ty * Math.hypot(1, aspect)) + 0.05));
        const sin = Math.sqrt(1 - cone * cone);
        for (const type in this.kinds) {
            const kind = this.kinds[type], near = [], far = [];
            for (const s of this.slots) {
                if (s.live || s.type !== type) continue;
                const dx = s.p.x - p.x, dy = s.p.y - p.y, dz = s.p.z - p.z, d = Math.hypot(dx, dy, dz);
                if (d > FAR) continue;
                const along = dx * dir.x + dy * dir.y + dz * dir.z, off = Math.sqrt(Math.max(0, d * d - along * along));
                if (off * cone - along * sin > 3) continue;
                if (s.object && visibility && !visibility.visible(visibility.index.get(s.object))) continue;
                (d < NEAR_LOD ? near : far).push(s);
            }
            const list = near.concat(far), key = near.length + ':' + list.map(s => this.slots.indexOf(s)).join();
            if (key === kind.key && !this.dirty) continue;
            kind.key = key;
            for (const m of kind.far) this.fill(m, list, m === kind.paint);
            for (const m of kind.near) this.fill(m, near, false);
        }
        this.dirty = false;
    }
    fill(mesh, list, colored) {
        const M = mesh.instanceMatrix;
        list.forEach((s, i) => {
            core_1.Matrix.ComposeToRef(core_1.Vector3.OneReadOnly, s.q, s.p, s.matrix);
            s.matrix.copyToArray(M, i * 16);
        });
        mesh.setEnabled(list.length > 0);
        if (!list.length) return;
        mesh.thinInstanceCount = list.length;
        mesh.thinInstanceBufferUpdated('matrix');
        if (colored) {
            const C = mesh.instanceTint;
            list.forEach((s, i) => { C[i * 4] = s.color.r; C[i * 4 + 1] = s.color.g; C[i * 4 + 2] = s.color.b; C[i * 4 + 3] = 1; });
            mesh.thinInstanceBufferUpdated('color');
        }
    }
    /** 그림자맵을 다시 그리기 직전: 주차된 차 전부 */
    fillShadow() {
        for (const type in this.kinds)
            this.fill(this.kinds[type].shadow, this.slots.filter(s => s.type === type && !s.live), false);
    }
}
exports.ParkedCars = ParkedCars;


}
