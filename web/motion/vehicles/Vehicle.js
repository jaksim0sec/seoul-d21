export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Vehicle = exports.VEHICLE_TYPES = void 0;
/**
 * 레이캐스트 서스펜션 차량. 차체는 Havok DYNAMIC 강체 1개(상자), 바퀴는 레이 4개.
 * 매 물리 스텝: 바퀴별 스프링·댐퍼 → 접지 하중, 타이어 종·횡력(마찰원 제한) → 접지점에 힘.
 * 좌표: 차 로컬 +Z 앞, +X 왼쪽(운전석, 한국 좌핸들), +Y 위. 원점 = 충돌 상자 중심.
 */
const core_1 = require("@babylonjs/core");
const V = (x, y, z) => new core_1.Vector3(x, y, z);
const UP = V(0, 1, 0);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// 공통 치수 규약(모두 지면 기준 y, 차 로컬 z = 앞쪽 +): box = 물리 호스트 외곽 [폭, 높이, 길이], clear = 외곽 바닥 지상고,
// parts = 실제 충돌 상자들 {c: 중심, s: 크기}, r = 바퀴 반지름, track = 바퀴 x(반폭), axleF/axleR = 앞·뒤 차축 z,
// seat = 운전석 골반 위치(hipY, x, z), wheel = 핸들 중심, door = 앞문 [경첩 z, 길이, 아래 y, 위 y, 허리선, 창 앞쪽 기울기],
// cabin = 실내 앞뒤 범위, dash = 대시보드 {z 중심, 깊이, 윗면 y}
// 외형은 실제 특정 차종이 아니라 차급(중형 세단 / 1톤 캡오버 카고 / 5톤 캡오버 카고)의 일반적인 비례를 따른 창작 디자인
exports.VEHICLE_TYPES = {
    sedan: {
        label: '승용차', mass: 1500, box: [1.83, 1.26, 4.8], clear: 0.2, r: 0.33, track: 0.82, tireW: 0.215, axleF: 1.42, axleR: -1.38,
        freq: 1.55, zeta: 0.42, susp: 0.3, engine: 7800, brake: 13500, vmax: 36, steer: 0.62, mu: 1.12, rwd: true, comDrop: 0.3,
        parts: [{ c: [0, 0.53, 0], s: [1.83, 0.62, 4.78] }, { c: [0, 1.15, -0.32], s: [1.5, 0.6, 2.2] }],
        seat: { hipY: 0.56, x: 0.38, z: -0.25 }, wheel: { y: 0.98, x: 0.38, z: 0.24, tilt: 0.42, rad: 0.19 },
        door: { hinge: 0.8, len: 1.1, y0: 0.3, y1: 1.36, belt: 0.88, slant: 0.6 }, roofY: 1.44, cabin: { z0: -1.42, z1: 0.9 },
        dash: { z: 0.56, d: 0.4, top: 0.96 }, cam: { dist: 5.8, h: 1.6 },
        color: '#9aa1a6',
    },
    bongo: {
        label: '1톤 트럭', mass: 1900, box: [1.74, 1.62, 4.96], clear: 0.35, r: 0.31, track: 0.79, tireW: 0.19, axleF: 1.8, axleR: -0.84,
        freq: 1.7, zeta: 0.45, susp: 0.28, engine: 9800, brake: 19000, vmax: 30, steer: 0.62, mu: 1.05, rwd: true, comDrop: 0.42,
        parts: [{ c: [0, 1.185, 1.69], s: [1.74, 1.57, 1.58] }, { c: [0, 0.74, -0.78], s: [1.74, 0.24, 3.24] },
            { c: [0.85, 1.06, -0.78], s: [0.04, 0.4, 3.24] }, { c: [-0.85, 1.06, -0.78], s: [0.04, 0.4, 3.24] }, { c: [0, 1.06, -2.38], s: [1.74, 0.4, 0.04] }, { c: [0, 1.1, 0.83], s: [1.74, 0.48, 0.04] }],
        seat: { hipY: 1.06, x: 0.43, z: 1.42 }, wheel: { y: 1.38, x: 0.43, z: 1.82, tilt: 0.92, rad: 0.19 },
        door: { hinge: 2.22, len: 1.02, y0: 0.74, y1: 1.82, belt: 1.26, slant: 0.2 }, roofY: 1.97, cabin: { z0: 0.96, z1: 2.26 },
        dash: { z: 2.15, d: 0.26, top: 1.18 }, cam: { dist: 7.2, h: 2.3 },
        color: '#e8eaea',
    },
    truck: {
        label: '5톤 트럭', mass: 6500, box: [2.3, 2.45, 8.2], clear: 0.5, r: 0.52, track: 1.03, tireW: 0.26, dual: true, axleF: 3.0, axleR: -1.9,
        freq: 1.35, zeta: 0.5, susp: 0.34, engine: 30000, brake: 62000, vmax: 26, steer: 0.55, mu: 1.0, rwd: true, comDrop: 0.75,
        parts: [{ c: [0, 1.825, 3.2], s: [2.3, 2.25, 1.8] }, { c: [0, 1.15, -0.935], s: [2.3, 0.42, 6.23] },
            { c: [1.13, 1.58, -0.935], s: [0.04, 0.44, 6.23] }, { c: [-1.13, 1.58, -0.935], s: [0.04, 0.44, 6.23] }, { c: [0, 1.58, -4.03], s: [2.3, 0.44, 0.04] }, { c: [0, 2.03, 2.16], s: [2.3, 1.34, 0.05] }],
        seat: { hipY: 1.84, x: 0.56, z: 3.1 }, wheel: { y: 2.2, x: 0.56, z: 3.56, tilt: 1.12, rad: 0.24 },
        door: { hinge: 3.86, len: 1.12, y0: 1.22, y1: 2.72, belt: 2.1, slant: 0.08 }, roofY: 2.95, cabin: { z0: 2.38, z1: 3.98 },
        dash: { z: 3.84, d: 0.24, top: 2.02 }, cam: { dist: 11.5, h: 3.8 },
        color: '#eef0f0',
    },
};
class Vehicle {
    type;
    spec;
    scene;
    world;
    id;
    host;
    body;
    visual;
    wheels = [];
    door;
    doorAngle = 0;
    doorAngleR = 0;
    doorR;
    /** 계기판 표시(탑승 중일 때만 갱신) */
    showGauge = false;
    gaugeTex = null;
    gaugeT = 0;
    steerWheel;
    /** 조작 입력(0..1 / -1..1) */
    ctl = { throttle: 0, brake: 0, steer: 0, handbrake: 1 };
    steer = 0;
    driven = false;
    H0;
    prev = { p: V(0, 0, 0), q: new core_1.Quaternion() };
    cur = { p: V(0, 0, 0), q: new core_1.Quaternion() };
    speed = 0;
    fwdSpeed = 0;
    constructor(scene, world, type, id, pos, yaw, mats) {
        this.scene = scene;
        this.world = world;
        this.type = type;
        this.id = id;
        const s = this.spec = exports.VEHICLE_TYPES[type];
        this.H0 = s.clear + s.box[1] / 2;
        // 물리 호스트(보이지 않는 상자)
        const host = this.host = core_1.MeshBuilder.CreateBox(`${id}-host`, { width: s.box[0], height: s.box[1], depth: s.box[2] }, scene);
        host.isVisible = false;
        host.isPickable = false;
        host.position.set(pos.x, pos.y + this.H0 + 0.05, pos.z);
        host.rotationQuaternion = core_1.Quaternion.RotationAxis(UP, yaw);
        const agg = new core_1.PhysicsAggregate(host, core_1.PhysicsShapeType.BOX, { mass: s.mass, friction: 0.5, restitution: 0.05 }, scene);
        this.body = agg.body;
        if (s.parts) {
            // 실제 모양에 가까운 복합 충돌체(캡 + 적재함 바닥 + 옆판 등). 외곽 상자는 질량·관성 기준으로만 쓴다
            const ct = new core_1.PhysicsShapeContainer(scene);
            for (const pt of s.parts) {
                const bx = new core_1.PhysicsShapeBox(V(0, 0, 0), core_1.Quaternion.Identity(), V(pt.s[0], pt.s[1], pt.s[2]), scene);
                bx.material = { friction: 0.5, restitution: 0.05 };
                ct.addChild(bx, V(pt.c[0], pt.c[1] - this.H0, pt.c[2]));
            }
            ct.material = { friction: 0.5, restitution: 0.05 };
            const old = this.body.shape;
            this.body.shape = ct;
            old?.dispose?.();
        }
        const [w, h, l] = s.box;
        // 관성: 상자 + 요 관성 약간 키움(직진 안정), 무게중심 낮춤(전복 방지)
        // Havok 관성은 질량당 값(단위 질량 기준)
        const I = V((h * h + l * l) / 12, (w * w + l * l) / 12 * 1.25, (w * w + h * h) / 12);
        this.body.setMassProperties({ mass: s.mass, centerOfMass: V(0, -s.comDrop, 0), inertia: I, inertiaOrientation: core_1.Quaternion.Identity() });
        this.body.setLinearDamping(0.02);
        this.body.setAngularDamping(0.35);
        world.registerBody(this.body, { role: 'prop', surface: { material: 'metal' } });
        // 바퀴
        const restX0 = s.mass / 4 * 9.81 / (s.mass / 4 * (2 * Math.PI * s.freq) ** 2);
        const wheelCY = s.r - this.H0; // 정지 시 바퀴 중심(로컬)
        for (const [x, z, front, left] of [[s.track, s.axleF, true, true], [-s.track, s.axleF, true, false], [s.track, s.axleR, false, true], [-s.track, s.axleR, false, false]]) {
            const mountY = wheelCY + (s.susp - restX0);
            this.wheels.push({ mount: V(x, mountY, z), front, left, comp: restX0, rest: restX0, compV: 0, len: s.susp, spin: 0, spinV: 0, contact: false, load: 0, node: null, prevComp: restX0 });
        }
        this.k = s.mass / 4 * (2 * Math.PI * s.freq) ** 2;
        this.c = 2 * s.zeta * Math.sqrt(this.k * s.mass / 4);
        this.build(mats);
        this.snapshot();
        this.prev.p.copyFrom(this.cur.p);
        this.prev.q.copyFrom(this.cur.q);
    }
    k = 0;
    c = 0;
    // ───────── 외형(보간 대상 TransformNode 아래) ─────────
    build(mats) {
        const s = this.spec, sc = this.scene, [w, h, l] = s.box;
        const root = this.visual = new core_1.TransformNode(`${this.id}-visual`, sc);
        root.rotationQuaternion = new core_1.Quaternion();
        const mat = (n, hex, sp = 0.35, pw = 48) => { const m = new core_1.StandardMaterial(`${this.id}-${n}`, sc); m.diffuseColor = core_1.Color3.FromHexString(hex); m.specularColor = new core_1.Color3(sp, sp, sp); m.specularPower = pw; return m; };
        const paint = this.paint = mat('paint', s.color, 0.45, 64);
        const G = -this.H0; // 지면(로컬 y)
        const meshes = this.meshes = [];
        const reg = (m, parent = root) => { m.parent = parent; m.isPickable = false; m.receiveShadows = true; meshes.push(m); return m; };
        // 상자: 위치는 지면 기준 y
        const B = (name, size, pos, mt, parent = root, local = false) => {
            const m = core_1.MeshBuilder.CreateBox(`${this.id}-${name}`, { width: size[0], height: size[1], depth: size[2] }, sc);
            m.position.set(pos[0], pos[1] + (local ? 0 : G), pos[2]);
            m.material = mt;
            return reg(m, parent);
        };
        // 각기둥: 옆 단면(z, y) 볼록 다각형을 x 방향으로 ±hw(y) 만큼 뽑는다(창 기울기·텀블홈 표현). 면마다 정점 분리(각진 음영)
        const prism = (name, prof, hw, mt, o = {}) => {
            const par = o.parent ?? root, yo = o.local ? 0 : G, x0 = o.x0 ?? 0, H = typeof hw === 'function' ? hw : () => hw;
            const L = prof.map(([z, y]) => [x0 + H(y), y + yo, z]), R = prof.map(([z, y]) => [x0 - H(y), y + yo, z]);
            const n = prof.length, cy = L.reduce((a, p) => a + p[1], 0) / n, cz = L.reduce((a, p) => a + p[2], 0) / n, C = [x0, cy, cz];
            const tris = [];
            for (let i = 1; i < n - 1; i++) { tris.push([L[0], L[i], L[i + 1]]); tris.push([R[0], R[i], R[i + 1]]); }
            for (let i = 0; i < n; i++) { const j = (i + 1) % n; tris.push([L[i], R[i], R[j]]); tris.push([L[i], R[j], L[j]]); }
            const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
            const pos = [], ind = [], outs = [];
            for (let [a, b, c] of tris) {
                const nn = cr(sub(b, a), sub(c, a));
                if (dot(nn, nn) < 1e-12) continue;
                const m = [(a[0] + b[0] + c[0]) / 3 - C[0], (a[1] + b[1] + c[1]) / 3 - C[1], (a[2] + b[2] + c[2]) / 3 - C[2]];
                if (dot(nn, m) < 0) [b, c] = [c, b];
                const k = pos.length / 3;
                pos.push(...a, ...b, ...c);
                ind.push(k, k + 1, k + 2);
                outs.push(m);
            }
            let nr = [];
            core_1.VertexData.ComputeNormals(pos, ind, nr);
            if (outs.length && dot([nr[0], nr[1], nr[2]], outs[0]) < 0) {
                for (let k = 0; k < ind.length; k += 3) { const t = ind[k + 1]; ind[k + 1] = ind[k + 2]; ind[k + 2] = t; }
                nr = [];
                core_1.VertexData.ComputeNormals(pos, ind, nr);
            }
            const vd = new core_1.VertexData();
            vd.positions = pos; vd.indices = ind; vd.normals = nr;
            const mesh = new core_1.Mesh(`${this.id}-${name}`, sc);
            vd.applyToMesh(mesh);
            mesh.material = mt;
            return reg(mesh, par);
        };
        // 두 점(z, y)을 잇는 얇은 판(유리·기둥)의 단면
        const slab = (a, b, t) => { const dz = b[0] - a[0], dy = b[1] - a[1], ln = Math.hypot(dz, dy) || 1, nz = -dy / ln * t, ny = dz / ln * t; return [a, b, [b[0] + nz, b[1] + ny], [a[0] + nz, a[1] + ny]]; };
        // 바퀴집(검은 반원판)
        const arch = (z, rr) => {
            for (const sg of [1, -1]) {
                const d = core_1.MeshBuilder.CreateDisc(`${this.id}-arch`, { radius: rr, arc: 0.5, tessellation: 20, sideOrientation: core_1.Mesh.DOUBLESIDE }, sc);
                d.position.set(sg * (o_archX + 0.004), s.r + G, z);
                d.rotation.set(0, sg > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
                d.material = mats.tire;
                reg(d);
            }
        };
        let o_archX = w / 2;
        const { glass, tire, rim, dark, light, tail, chrome, seatMat } = mats;
        const amber = mats.amber ?? mats.cone ?? tail;
        const plastic = mats.plastic ?? dark;
        const d = s.door, dl = d.len, dz0 = d.hinge - dl, dz1 = d.hinge;
        if (this.type === 'sedan') {
            // ── 중형 세단: 낮은 보닛, 누운 앞유리, 패스트백에 가까운 C필러, 짧은 트렁크 ──
            const hwB = (y) => 0.915 - 0.03 * Math.max(0, Math.min(1, (0.5 - y) / 0.26)); // 아래쪽이 살짝 말려 들어감
            const hwG = (y) => 0.86; // 유리면 폭(지붕·옆유리·기둥이 맞물리도록 일정)
            o_archX = 0.915;
            prism('noseBody', [[2.38, 0.24], [2.44, 0.42], [2.42, 0.6], [2.3, 0.66], [1.3, 0.8], [0.9, 0.845], [0.9, 0.24]], hwB, paint);
            prism('tailBody', [[-1.42, 0.24], [-1.42, 0.9], [-2.2, 0.92], [-2.38, 0.86], [-2.44, 0.5], [-2.36, 0.24]], hwB, paint);
            // 실내 구간: 바닥·문턱·뒷문 패널(앞문 구간은 문짝)
            B('pan', [1.8, 0.04, 2.34], [0, 0.22, -0.26], plastic);
            for (const sg of [1, -1]) {
                B('sill', [0.08, 0.1, 2.34], [sg * 0.875, 0.27, -0.26], dark);
                prism(`rearDoor${sg}`, [[dz0 - 0.01, 0.3], [dz0 - 0.01, 0.9], [-1.42, 0.9], [-1.42, 0.3]], 0.03, paint, { x0: sg * 0.885 });
                prism(`aPost${sg}`, [[0.9, 0.3], [0.9, 0.86], [dz1 + 0.005, 0.86], [dz1 + 0.005, 0.3]], 0.03, paint, { x0: sg * 0.885 });
                B('rearHandle', [0.03, 0.03, 0.14], [sg * 0.92, 0.78, -1.05], chrome);
                B('seamR', [0.012, 0.56, 0.012], [sg * 0.918, 0.6, -1.3], dark);
                B('beltTrim', [0.015, 0.02, dz0 + 1.42], [sg * 0.9, 0.9, (dz0 - 1.42) / 2], chrome);
            }
            // 유리 지붕(그린하우스)
            const A0 = [0.9, 0.86], A1 = [0.04, 1.42], R0 = [-0.95, 1.44], R1 = [-1.82, 0.93];
            prism('windshield', slab(A0, A1, 0.02), (y) => hwG(y) - 0.04, glass);
            prism('roof', [[0.06, 1.39], [0.03, 1.43], [-0.2, 1.45], [-0.94, 1.44], [-0.98, 1.39]], 0.875, paint);
            prism('rearGlass', slab(R0, R1, 0.025), (y) => hwG(y) - 0.05, glass);
            for (const sg of [1, -1]) {
                prism(`aPillar${sg}`, slab(A0, [A1[0] + 0.03, A1[1] - 0.02], 0.05), 0.035, paint, { x0: sg * (hwG(1.15) - 0.02) });
                prism(`cPillar${sg}`, slab([-0.9, 1.43], [-1.74, 0.92], 0.07), 0.04, paint, { x0: sg * (hwG(1.15) - 0.02) });
                prism(`rearSide${sg}`, [[dz0 - 0.01, 0.9], [dz0 - 0.01, 1.36], [-0.92, 1.39], [-1.58, 0.96], [-1.58, 0.9]], 0.012, glass, { x0: sg * hwG(1.12) });
                B('bPillar', [0.05, 0.5, 0.08], [sg * hwG(1.12), 1.15, dz0 - 0.03], dark);
                B('roofRail', [0.03, 0.03, 1.0], [sg * (hwG(1.42) - 0.01), 1.43, -0.45], dark);
            }
            // 앞: 가로로 긴 그릴, 얇은 헤드램프, 아래 흡기구
            prism('grille', [[2.45, 0.42], [2.44, 0.56], [2.4, 0.58], [2.4, 0.42]], 0.42, dark);
            B('intake', [1.1, 0.09, 0.04], [0, 0.31, 2.4], dark);
            for (const sg of [1, -1]) {
                prism(`headL${sg}`, [[2.42, 0.58], [2.4, 0.64], [2.22, 0.68], [2.26, 0.6]], 0.17, light, { x0: sg * 0.66 });
                B('fog', [0.14, 0.05, 0.03], [sg * 0.62, 0.33, 2.39], light);
                prism(`tailL${sg}`, [[-2.4, 0.74], [-2.37, 0.84], [-2.26, 0.88], [-2.3, 0.76]], 0.2, tail, { x0: sg * 0.66 });
            }
            B('plateF', [0.52, 0.11, 0.02], [0, 0.45, 2.455], mats.plate);
            B('plateR', [0.52, 0.11, 0.02], [0, 0.6, -2.45], mats.plate);
            B('bumperLineR', [1.7, 0.03, 0.02], [0, 0.42, -2.445], dark);
            arch(s.axleF, s.r + 0.07);
            arch(s.axleR, s.r + 0.07);
        }
        else {
            // ── 캡오버 카고 트럭(1톤 / 5톤): 캡이 앞바퀴 위, 뒤는 짐칸(적재함 + 옆 문짝) ──
            const big = this.type === 'truck';
            const F = big ? 4.1 : 2.48, cabBack = big ? 2.3 : 0.92, cw = w / 2, cabBot = big ? 0.7 : 0.4;
            const wsB = big ? [4.06, 1.62] : [2.36, 1.12], wsT = big ? [3.98, 2.78] : [2.02, 1.88], roofY = s.roofY;
            const floorY = s.seat.hipY - (big ? 0.5 : 0.42);
            const lower = big ? mat('lower', '#3c4247', 0.2) : paint;
            o_archX = cw;
            // 앞 얼굴(앞유리 아래 덩어리)
            prism('nose', big ? [[4.04, 0.72], [4.1, 0.8], [4.1, 1.6], [4.06, 1.63], [3.84, 1.63], [3.84, 0.72]] : [[2.42, 0.42], [2.5, 0.54], [2.5, 1.04], [2.36, 1.13], [2.24, 1.13], [2.24, 0.42]], cw, paint);
            prism('windshield', slab(wsB, wsT, 0.025), cw - 0.06, glass);
            prism('roof', [[wsT[0] + 0.02, wsT[1] - 0.02], [wsT[0] - 0.1, roofY], [cabBack + 0.03, roofY], [cabBack, roofY - 0.06], [cabBack, wsT[1] - 0.06]], cw, paint);
            B('backWall', [w, roofY - cabBot - 0.06, 0.06], [0, (roofY + cabBot) / 2 - 0.03, cabBack + 0.03], paint);
            B('rearWin', [w * 0.5, big ? 0.35 : 0.3, 0.02], [0, roofY - (big ? 0.55 : 0.42), cabBack + 0.065], glass);
            B('cabFloor', [w - 0.06, 0.05, F - cabBack - 0.2], [0, floorY, (F + cabBack) / 2 - 0.08], plastic);
            for (const sg of [1, -1]) {
                // 문 아래(바퀴집 위)·문 앞 모서리·문 뒤 기둥
                prism(`cabLow${sg}`, [[F - 0.06, cabBot], [F - 0.06, d.y0], [cabBack, d.y0], [cabBack, cabBot]], 0.03, big ? lower : paint, { x0: sg * (cw - 0.03) });
                prism(`cabCorner${sg}`, [[F, d.y0 - 0.02], [wsB[0], wsB[1]], [wsT[0], wsT[1]], [dz1 - d.slant + 0.01, wsT[1] - 0.02], [dz1 + 0.005, d.belt], [dz1 + 0.005, d.y0 - 0.02]], 0.03, paint, { x0: sg * (cw - 0.03) });
                prism(`cabRear${sg}`, [[dz0 - 0.005, d.y0 - 0.02], [dz0 - 0.005, roofY - 0.04], [cabBack, roofY - 0.04], [cabBack, d.y0 - 0.02]], 0.03, paint, { x0: sg * (cw - 0.03) });
                B('drip', [0.04, 0.04, dl + 0.1], [sg * (cw + 0.005), roofY - 0.06, (dz0 + dz1) / 2], dark);
                prism(`aPillar${sg}`, slab(wsB, [wsT[0] + 0.02, wsT[1] - 0.03], 0.06), 0.05, dark, { x0: sg * (cw - 0.05) });
                // 발판
                const stepZ = big ? 3.74 : 1.22;
                for (const [i, sy] of (big ? [[0, 0.55], [1, 0.95]] : [[0, 0.5]]))
                    B(`step${i}`, [0.3, 0.04, big ? 0.3 : 0.34], [sg * (cw - 0.12), sy, stepZ], chrome);
            }
            if (big) {
                B('band', [w + 0.01, 0.12, 0.012], [0, 1.66, F + 0.006], lower);
                for (let i = 0; i < 5; i++)
                    B(`slat${i}`, [1.5, 0.05, 0.03], [0, 1.0 + i * 0.11, F + 0.01], dark);
                B('bumper', [w + 0.04, 0.4, 0.2], [0, 0.66, F + 0.05], lower);
                for (const sg of [1, -1]) {
                    B('headL', [0.38, 0.16, 0.03], [sg * 0.78, 0.74, F + 0.16], light);
                    B('turn', [0.14, 0.1, 0.03], [sg * 1.04, 0.74, F + 0.16], amber);
                    B('cornerDef', [0.06, 0.9, 0.3], [sg * (cw - 0.01), 2.25, 3.94], lower);
                }
                B('visor', [w * 0.9, 0.04, 0.26], [0, 2.86, 4.08], lower);
                for (const x of [-0.6, -0.3, 0, 0.3, 0.6])
                    B('marker', [0.08, 0.05, 0.05], [x, 2.97, 3.96], amber);
            }
            else {
                for (let i = 0; i < 3; i++)
                    B(`slat${i}`, [0.9, 0.04, 0.02], [0, 0.66 + i * 0.09, 2.505], dark);
                B('bumper', [w + 0.02, 0.16, 0.1], [0, 0.4, 2.5], plastic);
                for (const sg of [1, -1]) {
                    prism(`headL${sg}`, [[2.505, 0.82], [2.505, 0.98], [2.44, 1.03], [2.44, 0.82]], 0.17, light, { x0: sg * 0.62 });
                    B('turn', [0.1, 0.07, 0.02], [sg * 0.8, 0.86, 2.5], amber);
                }
            }
            B('plateF', [0.52, 0.11, 0.02], [0, big ? 0.62 : 0.46, F + (big ? 0.16 : 0.06)], mats.plate);
            // ── 프레임·짐칸 ──
            const bedF = big ? 2.18 : 0.84, bedR = -l / 2 + (big ? 0.05 : 0.08), bedY = big ? 1.36 : 0.86, sideH = big ? 0.44 : 0.4, bw = w;
            const bedL = bedF - bedR, bedZ = (bedF + bedR) / 2;
            B('rails', [big ? 0.9 : 0.72, big ? 0.3 : 0.16, l - (big ? 0.6 : 0.3)], [0, big ? 1.0 : 0.62, -0.1], dark);
            B('bedFloor', [bw, 0.08, bedL], [0, bedY - 0.04, bedZ], mats.bedFloor ?? plastic);
            for (let i = 0; i < Math.round(bedL / 0.5); i++)
                B(`cross${i}`, [bw - 0.1, 0.08, 0.06], [0, bedY - 0.12, bedR + 0.25 + i * 0.5], dark);
            const gate = mats.gate ?? chrome;
            for (const sg of [1, -1]) {
                B('sideGate', [0.04, sideH, bedL], [sg * (bw / 2 - 0.02), bedY + sideH / 2, bedZ], gate);
                for (const k of [0.33, 0.66])
                    B('rib', [0.012, 0.03, bedL - 0.04], [sg * (bw / 2 + 0.006), bedY + sideH * k, bedZ], dark);
                for (let i = 0; i <= (big ? 3 : 2); i++)
                    B('post', [0.05, sideH + 0.02, 0.05], [sg * (bw / 2 + 0.01), bedY + sideH / 2, bedR + i * bedL / (big ? 3 : 2)], dark);
            }
            B('tailGate', [bw, sideH, 0.04], [0, bedY + sideH / 2, bedR + 0.02], gate);
            const hbH = big ? 1.34 : 0.48;
            B('headboard', [bw, hbH, 0.05], [0, bedY + hbH / 2, bedF - 0.01], gate);
            // 캡 보호 프레임(짐칸 앞)
            const gTop = big ? bedY + hbH + 0.1 : bedY + 0.76;
            for (const x of [-bw / 2 + 0.05, -bw / 6, bw / 6, bw / 2 - 0.05])
                B('guardBar', [0.04, gTop - bedY, 0.04], [x, (gTop + bedY) / 2, bedF - 0.01], dark);
            B('guardTop', [bw, 0.05, 0.05], [0, gTop, bedF - 0.01], dark);
            // 뒤: 범퍼 바·등·번호판·흙받이
            const rbY = big ? 0.62 : 0.5;
            B('rearBar', [bw - 0.2, 0.1, 0.08], [0, rbY, -l / 2 + 0.06], dark);
            for (const sg of [1, -1]) {
                B('tail', [0.26, 0.12, 0.04], [sg * (bw / 2 - 0.25), rbY, -l / 2 + 0.03], tail);
                const fx = sg * (s.track - (big ? 0.15 : 0));
                B('flap', [big ? 0.6 : 0.3, big ? 0.4 : 0.28, 0.02], [fx, big ? 0.42 : 0.34, s.axleR - s.r - 0.12], plastic);
                B('fender', [big ? 0.62 : 0.3, 0.03, s.r * 2.3], [fx, s.r * 2 + 0.06, s.axleR], plastic);
            }
            B('plateR', [0.52, 0.11, 0.02], [0, rbY - 0.12, -l / 2 + 0.03], mats.plate);
            if (big) {
                const tank = core_1.MeshBuilder.CreateCylinder(`${this.id}-tank`, { diameter: 0.5, height: 0.9, tessellation: 18 }, sc);
                tank.rotation.x = Math.PI / 2;
                tank.position.set(-0.75, 0.82 + G, 0.9);
                tank.material = chrome;
                reg(tank);
                for (const sg of [1, -1])
                    for (const gy of [0.62, 0.9])
                        B('guard', [0.04, 0.06, 3.6], [sg * (cw - 0.04), gy, 0.55], dark);
            }
            else {
                const spare = core_1.MeshBuilder.CreateCylinder(`${this.id}-spare`, { diameter: 0.62, height: 0.19, tessellation: 18 }, sc);
                spare.position.set(0, 0.48 + G, -1.95);
                spare.material = tire;
                reg(spare);
            }
            arch(s.axleF, s.r + 0.06);
        }
        // 운전석 핸들
        const sw = this.steerWheel = new core_1.TransformNode(`${this.id}-steer`, sc);
        sw.parent = root;
        sw.position.set(s.wheel.x, s.wheel.y + G, s.wheel.z);
        sw.rotation.x = -s.wheel.tilt;
        const tor = core_1.MeshBuilder.CreateTorus(`${this.id}-steerRing`, { diameter: s.wheel.rad * 2, thickness: 0.035, tessellation: 24 }, sc);
        tor.material = dark;
        tor.rotation.x = Math.PI / 2;
        reg(tor, sw);
        const spoke = core_1.MeshBuilder.CreateBox(`${this.id}-spoke`, { width: s.wheel.rad * 2, height: 0.03, depth: 0.02 }, sc);
        spoke.material = dark;
        reg(spoke, sw);
        const hub0 = core_1.MeshBuilder.CreateCylinder(`${this.id}-hubpad`, { diameter: 0.11, height: 0.04, tessellation: 12 }, sc);
        hub0.material = dark;
        hub0.rotation.x = Math.PI / 2;
        reg(hub0, sw);
        // 앞문 두 개(운전석 +X, 조수석 -X): 경첩 노드 아래 바깥 패널·창(앞쪽이 기둥 따라 기움)·손잡이·안쪽 내장
        const dh = d.y1 - d.y0, pb = d.belt - d.y0, gh = d.y1 - d.belt, xo = this.type === 'sedan' ? 0.915 : w / 2;
        for (const sg of [1, -1]) {
            const hinge = new core_1.TransformNode(`${this.id}-doorHinge${sg}`, sc);
            hinge.parent = root;
            hinge.position.set(sg * (xo + 0.005), d.y0 + G, d.hinge);
            if (sg > 0)
                this.door = hinge;
            else
                this.doorR = hinge;
            prism('doorPanel', [[-0.005, 0], [-0.005, pb], [-dl, pb], [-dl, 0]], 0.03, paint, { parent: hinge, local: true, x0: -sg * 0.025 });
            prism('doorGlass', [[-0.03, pb], [-d.slant, dh - 0.03], [-dl + 0.04, dh - 0.03], [-dl + 0.04, pb]], 0.012, glass, { parent: hinge, local: true, x0: -sg * 0.03 });
            prism('doorFrame', [[-d.slant, dh - 0.02], [-d.slant + 0.03, dh], [-dl, dh], [-dl, dh - 0.035]], 0.02, this.type === 'sedan' ? dark : paint, { parent: hinge, local: true, x0: -sg * 0.03 });
            B('doorFrameB', [0.04, gh, 0.04], [-sg * 0.03, pb + gh / 2, -dl + 0.02], dark, hinge, true);
            if (this.type === 'sedan')
                B('doorBelt', [0.015, 0.02, dl - 0.04], [sg * 0.01, pb, -dl / 2], chrome, hinge, true);
            B('handle', [0.04, 0.035, 0.16], [sg * 0.01, pb * 0.72, -dl + 0.16], chrome, hinge, true);
            B('trim', [0.03, pb * 0.9, dl * 0.94], [-sg * 0.07, pb * 0.5, -dl / 2], mats.trimIn, hinge, true);
            B('armrest', [0.08, 0.05, dl * 0.45], [-sg * 0.12, pb * 0.68, -dl * 0.55], mats.trimIn, hinge, true);
            B('innerHandle', [0.03, 0.03, 0.1], [-sg * 0.1, pb * 0.82, -dl * 0.55], chrome, hinge, true);
            // 사이드미러(차체 고정). 트럭은 팔이 긴 큰 거울
            const big = this.type !== 'sedan';
            const my = this.type === 'sedan' ? d.belt + 0.08 : d.y1 - 0.25;
            const mir = B('mirror', big ? [0.05, 0.36, 0.2] : [0.07, 0.12, 0.18], [sg * (xo + (big ? 0.3 : 0.12)), my, d.hinge + 0.02], big ? dark : paint);
            B('mirrorGlass', [0.01, big ? 0.32 : 0.1, big ? 0.16 : 0.14], [sg * 0.03, 0, -0.03], glass, mir, true);
            B('mirrorArm', [big ? 0.3 : 0.1, 0.03, 0.03], [-sg * (big ? 0.16 : 0.06), big ? -0.1 : -0.03, 0], dark, mir, true);
            B('seam', [0.012, dh * 0.5, 0.012], [sg * (xo + 0.006), d.y0 + dh * 0.27, d.hinge - dl - 0.01], dark);
        }
        // ── 실내 ──
        const fY = s.seat.hipY - 0.36, cab = s.cabin, cabL = cab.z1 - cab.z0, cabZ = (cab.z0 + cab.z1) / 2;
        B('floor', [w * 0.86, 0.04, cabL], [0, fY, cabZ], mats.carpet);
        const D = s.dash, dashTop = D.top;
        B('dash', [w * 0.9, 0.28, D.d], [0, dashTop - 0.14, D.z], mats.dash);
        const dtp = B('dashTop', [w * 0.9, 0.04, D.d], [0, dashTop + 0.01, D.z - 0.02], mats.dash);
        dtp.rotation.x = 0.1;
        B('binnacle', [0.44, 0.1, 0.16], [s.wheel.x, dashTop + 0.04, D.z - D.d / 2 + 0.1], mats.dash);
        const tex = this.gaugeTex = new core_1.DynamicTexture(`${this.id}-gauge`, { width: 256, height: 128 }, sc, false);
        const gm = new core_1.StandardMaterial(`${this.id}-gaugeMat`, sc);
        gm.diffuseTexture = tex;
        gm.emissiveTexture = tex;
        gm.specularColor = new core_1.Color3(0, 0, 0);
        const gp = core_1.MeshBuilder.CreatePlane(`${this.id}-gaugePlane`, { width: 0.36, height: 0.18 }, sc);
        gp.material = gm;
        gp.position.set(s.wheel.x, dashTop + 0.02 + G, D.z - D.d / 2 + 0.015);
        gp.rotation.set(-0.25, Math.PI, 0);
        reg(gp);
        this.drawGauge(0);
        B('vent', [0.5, 0.05, 0.03], [0, dashTop - 0.06, D.z - D.d / 2 - 0.005], dark);
        B('screen', [0.24, 0.14, 0.02], [0, dashTop - 0.13, D.z - D.d / 2 - 0.005], mats.screen);
        const col = B('column', [0.07, 0.07, 0.3], [s.wheel.x, s.wheel.y - 0.09, s.wheel.z + 0.14], dark);
        col.rotation.x = -(Math.PI / 2 - s.wheel.tilt) * 0.6;
        const leverZ = this.type === 'sedan' ? s.seat.z + 0.45 : s.seat.z + 0.5;
        if (this.type === 'sedan') {
            B('console', [0.26, 0.24, 0.9], [0, fY + 0.14, s.seat.z + 0.25], mats.dash);
            B('gearBase', [0.12, 0.03, 0.16], [0, fY + 0.275, leverZ], dark);
        }
        const lever = core_1.MeshBuilder.CreateCylinder(`${this.id}-lever`, { diameter: 0.025, height: this.type === 'sedan' ? 0.16 : 0.42 }, sc);
        lever.position.set(this.type === 'sedan' ? 0 : s.seat.x * 0.35, (this.type === 'sedan' ? fY + 0.36 : fY + 0.22) + G, leverZ);
        lever.rotation.x = -0.2;
        lever.material = chrome;
        reg(lever);
        const knob = core_1.MeshBuilder.CreateSphere(`${this.id}-knob`, { diameter: 0.05, segments: 8 }, sc);
        knob.position.y = this.type === 'sedan' ? 0.09 : 0.22;
        knob.material = dark;
        reg(knob, lever);
        const roofIn = s.roofY - 0.08;
        B('liner', [w * 0.8, 0.02, cabL * 0.92], [0, roofIn, cabZ], mats.liner);
        if (this.type === 'sedan')
            B('rvMirror', [0.24, 0.07, 0.03], [0, roofIn - 0.1, s.wheel.z + 0.3], dark);
        for (const sg of [1, -1])
            B('visor', [0.38, 0.02, 0.2], [sg * s.seat.x, roofIn - 0.02, Math.min(cab.z1 - 0.15, s.wheel.z + 0.2)], mats.liner);
        // 좌석
        const seat = (x, z, wd, back = 0.62) => {
            B('seatCushion', [wd, 0.12, 0.5], [x, s.seat.hipY - 0.12, z - 0.02], seatMat);
            const bk = B('seatBack', [wd, back, 0.1], [x, s.seat.hipY + 0.24, z - 0.3], seatMat);
            bk.rotation.x = -0.16;
            B('headrest', [wd * 0.5, 0.18, 0.09], [x, s.seat.hipY + 0.66, z - 0.36], seatMat);
            B('seatBase', [wd * 0.8, s.seat.hipY - 0.18 - fY, 0.4], [x, (s.seat.hipY - 0.18 + fY) / 2, z], dark);
        };
        seat(s.seat.x, s.seat.z, 0.5);
        seat(-s.seat.x, s.seat.z, 0.5);
        if (this.type === 'sedan')
            seat(0, s.seat.z - 0.95, w * 0.8);
        else
            B('midSeat', [0.3, 0.1, 0.42], [0, s.seat.hipY - 0.13, s.seat.z - 0.04], seatMat);
        // 바퀴(트럭 뒤는 복륜)
        for (const wh of this.wheels) {
            const n = new core_1.TransformNode(`${this.id}-wheel`, sc);
            n.parent = root;
            n.rotationQuaternion = new core_1.Quaternion();
            const twins = s.dual && !wh.front ? [0, 0.29] : [0];
            for (const off of twins) {
                const xo2 = wh.left ? -off : off; // 복륜 안쪽 바퀴
                const t = core_1.MeshBuilder.CreateCylinder(`${this.id}-tire`, { diameter: s.r * 2, height: s.tireW, tessellation: 24 }, sc);
                t.rotation.z = Math.PI / 2;
                t.position.x = xo2;
                t.material = tire;
                reg(t, n);
                const hub = core_1.MeshBuilder.CreateCylinder(`${this.id}-rim`, { diameter: s.r * 1.25, height: s.tireW + 0.01, tessellation: 16 }, sc);
                hub.rotation.z = Math.PI / 2;
                hub.position.x = xo2;
                hub.material = rim;
                reg(hub, n);
                const cap = core_1.MeshBuilder.CreateCylinder(`${this.id}-cap`, { diameter: s.r * 0.45, height: s.tireW + 0.03, tessellation: 12 }, sc);
                cap.rotation.z = Math.PI / 2;
                cap.position.x = xo2;
                cap.material = dark;
                reg(cap, n);
                // 휠 스포크 5개(회전이 보이도록)
                for (let k = 0; k < 5; k++) {
                    const sp = core_1.MeshBuilder.CreateBox(`${this.id}-spk`, { width: s.tireW + 0.016, height: s.r * 0.5, depth: s.r * 0.1 }, sc);
                    const ang = k * Math.PI * 2 / 5;
                    sp.position.set(xo2, Math.cos(ang) * s.r * 0.36, Math.sin(ang) * s.r * 0.36);
                    sp.rotation.x = -ang;
                    sp.material = dark;
                    reg(sp, n);
                }
            }
            wh.node = n;
        }
        this.mergeParts();
    }
    /** 함께 움직이는 부품(차체·앞문·핸들·바퀴)끼리 같은 재질을 합친다: 대당 드로우콜 150여 개 → 40여 개 */
    mergeParts() {
        const pivots = new Set([this.visual, this.door, this.doorR, this.steerWheel, ...this.wheels.map(w => w.node)]);
        const groups = new Map(), out = [];
        for (const m of this.meshes) {
            if (m.material.diffuseTexture) { out.push(m); continue; } // 계기판
            let pivot = m.parent;
            while (!pivots.has(pivot)) pivot = pivot.parent;
            const key = pivot.uniqueId + '/' + m.material.uniqueId;
            if (!groups.has(key)) groups.set(key, { pivot, material: m.material, list: [] });
            groups.get(key).list.push(m);
        }
        for (const { pivot, material, list } of groups.values()) {
            const inv = core_1.Matrix.Invert(pivot.computeWorldMatrix(true));
            const parts = list.map(m => {
                const vd = core_1.VertexData.ExtractFromMesh(m, true, true);
                vd.uvs = null;
                vd.transform(m.computeWorldMatrix(true).multiply(inv));
                return vd;
            });
            const vd = parts.length > 1 ? parts[0].merge(parts.slice(1), true) : parts[0];
            const mesh = new core_1.Mesh(`${this.id}-${material.name}`, this.scene);
            vd.applyToMesh(mesh);
            mesh.material = material;
            mesh.parent = pivot;
            mesh.isPickable = false;
            mesh.receiveShadows = true;
            out.push(mesh);
        }
        const merged = new Set(out);
        for (const m of this.meshes) if (!merged.has(m)) m.setParent(null);
        for (const m of this.meshes) if (!merged.has(m)) m.dispose();
        this.meshes = out;
    }
    /** 주차 자리로 옮긴다(위치·속도·문·바퀴 상태를 모두 정지 상태로). */
    placeAt(p, q, color) {
        this.host.position.copyFrom(p);
        this.host.rotationQuaternion.copyFrom(q);
        this.host.computeWorldMatrix(true);
        const plugin = this.scene.getPhysicsEngine().getPhysicsPlugin();
        this.body.disablePreStep = false; // 순간이동은 이 상태에서만 물리에 반영된다
        plugin.setPhysicsBodyTransformation(this.body, this.host);
        this.body.disablePreStep = true;
        this.body.setLinearVelocity(core_1.Vector3.Zero());
        this.body.setAngularVelocity(core_1.Vector3.Zero());
        this.ctl.throttle = this.ctl.brake = this.ctl.steer = 0;
        this.ctl.handbrake = 1;
        this.steer = this.speed = this.fwdSpeed = this.doorAngle = this.doorAngleR = 0;
        this.driven = this.showGauge = false;
        for (const w of this.wheels) { w.comp = w.prevComp = w.rest; w.contact = true; w.spin = w.spinV = 0; }
        this.snapshot();
        this.snapshotPrev();
        if (color) this.paint.diffuseColor.copyFrom(color);
    }
    // ───────── 상태 ─────────
    snapshot() {
        const n = this.host;
        this.cur.p.copyFrom(n.position);
        this.cur.q.copyFrom(n.rotationQuaternion);
    }
    /** 현재 물리 자세 기준 로컬→월드 */
    toWorld(v, out = new core_1.Vector3()) { return v.rotateByQuaternionToRef(this.cur.q, out).addInPlace(this.cur.p); }
    dirWorld(v, out = new core_1.Vector3()) { return v.rotateByQuaternionToRef(this.cur.q, out); }
    toLocal(v) { const inv = core_1.Quaternion.Inverse(this.cur.q); return v.subtract(this.cur.p).rotateByQuaternionToRef(inv, new core_1.Vector3()); }
    get yaw() { const f = this.dirWorld(V(0, 0, 1)); return Math.atan2(f.x, f.z); }
    /** 지면 기준 로컬 좌표(지상고 포함) → 충돌상자 중심 기준 로컬 */
    g(x, yGround, z) { return V(x, yGround - this.H0, z); }
    // ───────── 물리 스텝 ─────────
    step(dt) {
        const s = this.spec, b = this.body, q = this.world.query;
        this.snapshotPrev();
        const rot = this.host.rotationQuaternion, pos = this.host.position;
        const up = UP.rotateByQuaternionToRef(rot, new core_1.Vector3());
        const fwd0 = V(0, 0, 1).rotateByQuaternionToRef(rot, new core_1.Vector3());
        const lin = b.getLinearVelocity();
        this.speed = lin.length();
        this.fwdSpeed = core_1.Vector3.Dot(lin, fwd0);
        // 조향: 속도가 빠를수록 최대 조향각 감소, 부드럽게
        const steerMax = s.steer / (1 + Math.abs(this.fwdSpeed) / 14);
        const target = clamp(this.ctl.steer, -1, 1) * steerMax;
        const rate = 2.2 + Math.abs(target - this.steer) * 1.5;
        this.steer += clamp(target - this.steer, -rate * dt, rate * dt);
        const massW = s.mass / 4;
        const ignore = { ignore: [b] };
        let drive = 0;
        for (const w of this.wheels)
            if (!w.front === s.rwd)
                drive++;
        // 안티롤: 같은 차축 좌우 압축 차이
        const comps = [];
        for (const w of this.wheels) {
            const m = w.mount.rotateByQuaternionToRef(rot, new core_1.Vector3()).addInPlace(pos);
            const L = w.len + s.r;
            const hit = q.raycast(m, m.subtract(up.scale(L)), ignore);
            w.prevComp = w.comp;
            if (hit) {
                w.contact = true;
                w.comp = clamp(L - hit.distance, 0, w.len);
                w.hit = hit;
            }
            else {
                w.contact = false;
                w.comp = 0;
                w.hit = null;
            }
            w.compV = (w.comp - w.prevComp) / dt;
            comps.push(w.comp);
        }
        // 주차 중: 타이어 마찰을 바퀴마다 따로 풀면 서로 되밀어 제자리에서 떨며 기어간다 → 차체 단위로 멈춘다
        const w0 = b.getAngularVelocity();
        const parked = !this.driven && this.ctl.handbrake > 0.5 && Math.hypot(lin.x, lin.z) < 0.35 && Math.abs(w0.y) < 0.3 && up.y > 0.9 && this.wheels.every(w => w.contact);
        if (parked) {
            b.setLinearVelocity(V(0, lin.y, 0));
            b.setAngularVelocity(V(w0.x * 0.9, 0, w0.z * 0.9));
        }
        const arb = this.k * 0.6;
        for (let i = 0; i < 4; i++) {
            const w = this.wheels[i];
            if (!w.contact)
                continue;
            const other = this.wheels[i ^ 1];
            let Fs = this.k * w.comp + this.c * w.compV + arb * (w.comp - other.comp);
            if (w.comp > w.len * 0.92)
                Fs += (w.comp - w.len * 0.92) * this.k * 8; // 범프 스톱
            Fs = Math.max(0, Fs);
            w.load = Fs;
            const n = w.hit.normal;
            const cp = w.hit.point;
            // 접지점 속도·방향
            const vp = q.pointVelocity(b, cp, new core_1.Vector3());
            let fwd = fwd0.clone();
            if (w.front)
                fwd = fwd.rotateByQuaternionToRef(core_1.Quaternion.RotationAxis(up, this.steer), new core_1.Vector3());
            fwd.subtractInPlace(n.scale(core_1.Vector3.Dot(fwd, n))).normalize();
            const side = core_1.Vector3.Cross(n, fwd).normalize();
            const vLong = core_1.Vector3.Dot(vp, fwd), vLat = core_1.Vector3.Dot(vp, side);
            const maxF = s.mu * Fs;
            // 횡력: 미끄럼 속도 비례(포화) + 저속 떨림 방지 상한(한 스텝에 미끄럼을 넘겨 되돌리지 않게)
            const hand = !w.front && this.ctl.handbrake > 0.5;
            const latGrip = hand ? 0.42 : 1;
            let Fy = -vLat * Math.min(maxF / 0.45, massW / dt * 0.85) * latGrip;
            // 종력: 구동 + 브레이크 + 구름저항
            let Fx = 0;
            if (!w.front === s.rwd && drive > 0) {
                const top = clamp(1 - Math.abs(this.fwdSpeed) / s.vmax, 0, 1);
                const rev = this.ctl.throttle < 0 ? 0.45 : 1;
                Fx += this.ctl.throttle * s.engine / drive * (this.ctl.throttle < 0 ? Math.min(1, clamp(1 + this.fwdSpeed / 6, 0, 1)) : top) * rev;
            }
            const brakeF = (this.ctl.brake * s.brake / 4) + (hand ? s.brake * 0.45 : 0) + (this.ctl.handbrake > 0.5 && w.front && !this.driven ? s.brake / 4 : 0);
            if (brakeF > 0)
                Fx -= clamp(vLong * massW / dt * 0.9, -brakeF, brakeF);
            Fx -= vLong * 22 + Math.sign(vLong) * Math.min(Math.abs(vLong) * 400, 60);
            // 마찰원
            const tot = Math.hypot(Fx, Fy);
            if (tot > maxF * latGrip + 1e-6 && tot > 0) {
                const k = maxF * (hand ? 0.75 : 1) / tot;
                Fx *= k;
                Fy *= k;
            }
            w.dbg = [Math.round(Fx), Math.round(Fy), Math.round(Fs)];
            if (parked)
                Fx = Fy = 0;
            const F = n.scale(Fs).addInPlace(fwd.scale(Fx)).addInPlace(side.scale(Fy));
            // 힘 작용점: 접지점보다 조금 위(롤 토크 완화)
            const at = cp.add(up.scale(s.r * 0.55));
            b.applyForce(F, at);
            w.spinV = vLong / s.r;
        }
        for (const w of this.wheels) {
            if (!w.contact) {
                // 공중: 구동바퀴는 스로틀로 헛돎, 나머지는 서서히 감속
                w.spinV *= Math.exp(-dt * 1.5);
                if (!w.front === s.rwd)
                    w.spinV += this.ctl.throttle * dt * 20;
            }
            w.spin = (w.spin + w.spinV * dt) % (Math.PI * 2);
        }
        // 공기저항(속도²)
        const v2 = lin.lengthSquared();
        if (v2 > 1)
            b.applyForce(lin.scale(-0.42 * Math.sqrt(v2) * (this.type === 'truck' ? 2.6 : this.type === 'bongo' ? 1.5 : 1)), b.getObjectCenterWorld());
    }
    snapshotPrev() {
        // 직전 스텝 결과를 prev로, 현재 물리 자세를 cur로(물리 스텝 직전 호출)
        this.prev.p.copyFrom(this.cur.p);
        this.prev.q.copyFrom(this.cur.q);
        this.snapshot();
    }
    /** 렌더: 물리 스텝 사이 보간 */
    render(alpha) {
        const a = clamp(alpha, 0, 1);
        // 물리 스텝 후 상태가 cur에 반영되도록: 렌더 시점의 host = 최신 물리 결과
        const p1 = this.host.position, q1 = this.host.rotationQuaternion;
        core_1.Vector3.LerpToRef(this.cur.p, p1, a, this.visual.position);
        core_1.Quaternion.SlerpToRef(this.cur.q, q1, a, this.visual.rotationQuaternion);
        this.visual.computeWorldMatrix(true);
        const s = this.spec;
        for (const w of this.wheels) {
            const len = w.contact ? w.len - w.comp : w.len;
            w.node.position.set(w.mount.x, w.mount.y - len, w.mount.z);
            const steerQ = core_1.Quaternion.RotationAxis(UP, w.front ? this.steer : 0);
            steerQ.multiplyToRef(core_1.Quaternion.RotationAxis(V(1, 0, 0), w.spin), w.node.rotationQuaternion);
        }
        this.door.rotation.y = -this.doorAngle;
        this.doorR.rotation.y = this.doorAngleR;
        if (this.showGauge) {
            this.gaugeT += 1;
            if (this.gaugeT % 6 === 0)
                this.drawGauge(Math.abs(this.fwdSpeed));
        }
        this.steerWheel.rotation.z = -this.steer * 7.5;
        this.steerWheel.rotation.x = -s.wheel.tilt;
    }
    /** 렌더용 보간 자세(카메라·운전자) */
    get visualPose() { return { p: this.visual.position, q: this.visual.rotationQuaternion }; }
    drawGauge(v) {
        const t = this.gaugeTex;
        if (!t)
            return;
        const c = t.getContext();
        c.fillStyle = '#0d1114';
        c.fillRect(0, 0, 256, 128);
        const kmh = v * 3.6, rpm = Math.min(1, 0.12 + (this.ctl.throttle > 0 ? 0.35 * this.ctl.throttle : 0) + (kmh % 40) / 55);
        const dial = (cx, frac, label) => {
            c.strokeStyle = '#3a4a52';
            c.lineWidth = 6;
            c.beginPath();
            c.arc(cx, 72, 44, Math.PI * 0.8, Math.PI * 2.2);
            c.stroke();
            c.strokeStyle = '#7fd3ff';
            c.beginPath();
            c.arc(cx, 72, 44, Math.PI * 0.8, Math.PI * (0.8 + 1.4 * Math.max(0, Math.min(1, frac))));
            c.stroke();
            const a = Math.PI * (0.8 + 1.4 * Math.max(0, Math.min(1, frac)));
            c.strokeStyle = '#ff6a3d';
            c.lineWidth = 3;
            c.beginPath();
            c.moveTo(cx, 72);
            c.lineTo(cx + Math.cos(a) * 38, 72 + Math.sin(a) * 38);
            c.stroke();
            c.fillStyle = '#9fb0b8';
            c.font = '13px sans-serif';
            c.textAlign = 'center';
            c.fillText(label, cx, 118);
        };
        dial(64, kmh / 160, 'km/h');
        dial(192, rpm, 'rpm');
        c.fillStyle = '#e8f3f7';
        c.font = 'bold 26px sans-serif';
        c.textAlign = 'center';
        c.fillText(String(Math.round(kmh)), 64, 82);
        t.update();
    }
    /** 핸들 잡는 점(차 로컬). side: 'L'(+X) / 'R' */
    gripLocal(side) {
        const s = this.spec, G = -this.H0, t = s.wheel.tilt;
        const c = V(s.wheel.x, s.wheel.y + G, s.wheel.z);
        const turn = clamp(this.steer * 7.5, -1.3, 1.3);
        const phi = (side === 'L' ? 1.2 : -1.2) + turn;
        const u = V(1, 0, 0), vv = V(0, Math.cos(t), -Math.sin(t));
        return c.add(u.scale(Math.sin(phi) * s.wheel.rad)).addInPlace(vv.scale(Math.cos(phi) * s.wheel.rad));
    }
    /** 운전석 손잡이(문 바깥, 문 각도 반영) — 지면 기준 로컬 */
    doorPoint(along, upFrac, out = 0.05, side = 'L') {
        const s = this.spec, d = s.door;
        const a = side === 'L' ? this.doorAngle : this.doorAngleR;
        const hx = s.box[0] / 2 + 0.02, hz = d.hinge;
        const lz = -along, lx = out;
        // 경첩 기준 회전: 문 로컬 (lx, lz) → 차 로컬. rotation.y = -a
        const ca = Math.cos(-a), sa = Math.sin(-a);
        const X = hx + (lx * ca + lz * sa), Z = hz + (-lx * sa + lz * ca);
        // 조수석 문은 좌우 대칭
        return this.g(side === 'L' ? X : -X, d.y0 + (d.y1 - d.y0) * upFrac, Z);
    }
}
exports.Vehicle = Vehicle;


}
