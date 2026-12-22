export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CITY_SYSTEM_STATIONS = void 0;
exports.createCitySystems = createCitySystems;
/**
 * 동쪽 확장 구역: 도로·주차장(승용차·봉고차·트럭), 라바콘·경사로, 3층 가건물 + 엘리베이터.
 */
const core_1 = require("@babylonjs/core");
const Vehicle_1 = require("../vehicles/Vehicle");
const ParkedCars_1 = require("./ParkedCars");
const V = (x, y, z) => new core_1.Vector3(x, y, z);
const UP = V(0, 1, 0);
exports.CITY_SYSTEM_STATIONS = [
    { id: 'vehicles', label: '돈화문로 차량', foot: [84.5, 0.06, -40], yaw: -Math.PI/2 },
    { id: 'prefab', label: '대로변 공사 사무소 / 엘리베이터', foot: [92.8, 0.06, -131.5], yaw: 0 },
];
function createCitySystems(scene, world, street = null, visibility = null) {
    const dx = 4, dz = -136;
    const wp = (x,y,z) => V(x+dx,y,z+dz);
    const material = (name, hex, spec = 0.08) => { const m = new core_1.StandardMaterial(name, scene); m.diffuseColor = core_1.Color3.FromHexString(hex); m.specularColor = new core_1.Color3(spec, spec, spec); return m; };
    const mats = {
        asphalt: material('asphalt', '#55595a'), line: material('roadline', '#e9e3c8'), panel: material('panel', '#e4e6e1'), trim: material('trim', '#3d6fa5'),
        slab: material('slab', '#b9b6ad'), shaft: material('shaft', '#8d9497'), steel: material('steel', '#a9b0b3', 0.4), cone: material('cone', '#e8692a'),
        winDark: material('window', '#2c3a44', 0.5), btn: material('button', '#f2c14e'), carFloor: material('carfloor', '#6d6f70'),
        glass: material('carglass', '#1d2a33', 0.6), tire: material('tire', '#1b1b1b'), rim: material('rim', '#b8bcbf', 0.5), dark: material('cardark', '#26292b'),
        light: material('headlight', '#fff7d6'), tail: material('taillight', '#b0262a'), chrome: material('chrome', '#cfd4d6', 0.7), seatMat: material('seatcloth', '#3a3a3e'),
        blue: material('vanblue', '#2f5f9e'), cargo: material('cargobox', '#d8d4c8'),
        dash: material('dashboard', '#2b2e31', 0.15), carpet: material('carpet', '#1f2122'), liner: material('liner', '#c9c6bd'),
        trimIn: material('doortrim', '#3b3d40', 0.1), screen: material('screenglass', '#101820', 0.6), plate: material('plate', '#f2f2ea'),
        amber: material('amberlamp', '#e89a2c', 0.3), plastic: material('blackplastic', '#26282a', 0.12), gate: material('cargogate', '#cfd3d4', 0.45), bedFloor: material('bedfloor', '#7b7e80', 0.1),
    };
    mats.screen.emissiveColor = new core_1.Color3(0.05, 0.12, 0.16);
    mats.glass.diffuseColor = core_1.Color3.FromHexString('#3a5565');
    mats.light.emissiveColor = new core_1.Color3(0.6, 0.58, 0.45);
    mats.tail.emissiveColor = new core_1.Color3(0.3, 0.04, 0.04);
    mats.amber.emissiveColor = new core_1.Color3(0.35, 0.2, 0.03);
    mats.btn.emissiveColor = new core_1.Color3(0.35, 0.25, 0.05);
    mats.glass.alpha = 0.32;
    const meshes = [];
    function box(name, p, size, mat, mass = 0, animated = false, rot = core_1.Quaternion.Identity(), role) {
        const mesh = core_1.MeshBuilder.CreateBox(name, { width: size[0], height: size[1], depth: size[2] }, scene);
        mesh.position.copyFrom(wp(...p));
        mesh.rotationQuaternion = rot;
        mesh.material = mat;
        mesh.receiveShadows = true;
        mesh.computeWorldMatrix(true);
        meshes.push(mesh);
        const a = new core_1.PhysicsAggregate(mesh, core_1.PhysicsShapeType.BOX, { mass, friction: mass ? 0.6 : 0.85, restitution: 0.05 }, scene);
        if (animated) {
            a.body.setMotionType(core_1.PhysicsMotionType.ANIMATED);
            a.body.disablePreStep = true;
        }
        world.registerBody(a.body, { role, surface: { material: mat.name } });
        return { mesh, body: a.body };
    }
    const plane = (name, w, h, mat, pos, rotY) => {
        const p = core_1.MeshBuilder.CreatePlane(name, { width: w, height: h, sideOrientation: core_1.Mesh.DOUBLESIDE }, scene);
        p.position.copyFrom(wp(...pos));
        p.rotation.y = rotY;
        p.material = mat;
        p.isPickable = false;
        return p;
    };
    const label = (text, w, pos, rotY, bg = '#253c42') => {
        const tex = new core_1.DynamicTexture(`lbl-${text}`, { width: 512, height: 256 }, scene, false);
        const ctx = tex.getContext();
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, 512, 256);
        ctx.fillStyle = '#f4f1e8';
        ctx.font = 'bold 150px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(text, 256, 190, 480);
        tex.update();
        const m = new core_1.StandardMaterial(`lblm-${text}`, scene);
        m.diffuseTexture = tex;
        m.emissiveColor = new core_1.Color3(0.4, 0.4, 0.4);
        return plane(`lbl-${text}`, w, w / 2, m, pos, rotY);
    };
    // ── 차량 ──
    let playerRef = null;
    const vmats = mats;
    const vehicles = [
        new Vehicle_1.Vehicle(scene, world, 'sedan', 'sedan', V(82.3, 0, -40), 0, vmats),
        new Vehicle_1.Vehicle(scene, world, 'bongo', 'bongo', V(82.3, 0, -29), 0, vmats),
        new Vehicle_1.Vehicle(scene, world, 'truck', 'truck', V(82.3, 0, -17), 0, vmats),
    ];
    for (const v of vehicles) v.preset = true;
    if (street) {
        // 가까운 주차 차량과 바꿔 끼울 여분
        for (let i = 0; i < 4; i++) vehicles.push(new Vehicle_1.Vehicle(scene, world, 'sedan', `sedan-${i + 2}`, V(0, -50, 0), 0, vmats));
        for (let i = 0; i < 2; i++) vehicles.push(new Vehicle_1.Vehicle(scene, world, 'bongo', `bongo-${i + 2}`, V(0, -50, 0), 0, vmats));
    }
    // 고정 배치 차량·공사 구역과 겹치는 자리는 비운다
    const blocked = (x, z) => vehicles.some(v => v.preset && Math.abs(v.host.position.x - x) < 2.6 && Math.abs(v.host.position.z - z) < 6.5) || (x > 86 && x < 102 && z > -133 && z < -106);
    const parked = street ? new ParkedCars_1.ParkedCars(scene, world, vehicles, street, blocked) : null;
    world.onBeforeStep(dt => {
        const using = playerRef?.behavior.view.vehicle?.veh ?? null;
        if (parked && playerRef) parked.step(using ? using.host.position : playerRef.motor.footPosition, using);
        for (const v of vehicles) if (!v.shelved) v.step(dt);
    });
    // ── 가건물(3층) + 엘리베이터 ──
    const FH = 3.2, NF = 3, X0 = 84, X1 = 96, Z0 = 8, Z1 = 16, TW = 0.15;
    const sx0 = 84.25, sx1 = 86.75, sz0 = 10.45, sz1 = 12.95; // 승강로(벽 포함)
    const dz0 = 11.0, dz1 = 12.4, DH = 2.2; // 승강장 문 개구부(1.4 m)
    // 바닥판(승강로 구멍 제외)
    for (let f = 0; f <= NF; f++) {
        const y = f * FH;
        if (f === 0) {
            box('pf-floor0', [(sx1 + X1) / 2, 0.05, (Z0 + Z1) / 2], [X1 - sx1, 0.1, Z1 - Z0], mats.slab);
            box('pf-floor0b', [(X0 + sx1) / 2, 0.05, (Z0 + sz0) / 2], [sx1 - X0, 0.1, sz0 - Z0], mats.slab);
            box('pf-floor0c', [(X0 + sx1) / 2, 0.05, (sz1 + Z1) / 2], [sx1 - X0, 0.1, Z1 - sz1], mats.slab);
            continue;
        }
        const t = 0.22;
        box(`pf-slab${f}a`, [(sx1 + X1) / 2, y - t / 2 + 0.1, (Z0 + Z1) / 2], [X1 - sx1, t, Z1 - Z0], mats.slab);
        box(`pf-slab${f}b`, [(X0 + sx1) / 2, y - t / 2 + 0.1, (Z0 + sz0) / 2], [sx1 - X0, t, sz0 - Z0], mats.slab);
        box(`pf-slab${f}c`, [(X0 + sx1) / 2, y - t / 2 + 0.1, (sz1 + Z1) / 2], [sx1 - X0, t, Z1 - sz1], mats.slab);
    }
    const H = NF * FH + 0.1;
    // 외벽(남쪽 1층 출입구 개구부)
    const ex0 = 88.2, ex1 = 89.8, EH = 2.3;
    box('pf-wallS1', [(X0 + ex0) / 2, H / 2, Z0], [ex0 - X0, H, TW], mats.panel);
    box('pf-wallS2', [(ex1 + X1) / 2, H / 2, Z0], [X1 - ex1, H, TW], mats.panel);
    box('pf-wallS3', [(ex0 + ex1) / 2, (EH + H) / 2, Z0], [ex1 - ex0, H - EH, TW], mats.panel);
    box('pf-wallN', [(X0 + X1) / 2, H / 2, Z1], [X1 - X0, H, TW], mats.panel);
    box('pf-wallW', [X0, H / 2, (Z0 + Z1) / 2], [TW, H, Z1 - Z0], mats.panel);
    box('pf-wallE', [X1, H / 2, (Z0 + Z1) / 2], [TW, H, Z1 - Z0], mats.panel);
    // 층 띠·창문(장식)
    for (let f = 0; f < NF; f++) {
        const y = f * FH;
        for (const [z, ry] of [[Z0 - 0.09, Math.PI], [Z1 + 0.09, 0]]) {
            const band = core_1.MeshBuilder.CreateBox('pf-band', { width: X1 - X0 + 0.3, height: 0.18, depth: 0.04 }, scene);
            band.position.copyFrom(wp((X0 + X1) / 2, y + FH - 0.1, z));
            band.material = mats.trim;
            band.isPickable = false;
            for (let x = 90.6; x < 95.6; x += 2.2) {
                if (f === 0 && z < Z0 && x < 90.8)
                    continue;
                plane('pf-win', 1.4, 1.1, mats.winDark, [x, y + 1.55, z], ry);
            }
        }
    }
    box('pf-roof', [(X0 + X1) / 2, H + 0.08, (Z0 + Z1) / 2], [X1 - X0 + 0.4, 0.16, Z1 - Z0 + 0.4], mats.trim);
    // 승강로 벽
    box('shaft-S', [(sx0 + sx1) / 2, H / 2, sz0], [sx1 - sx0, H, TW], mats.shaft);
    box('shaft-N', [(sx0 + sx1) / 2, H / 2, sz1], [sx1 - sx0, H, TW], mats.shaft);
    box('shaft-E1', [sx1, H / 2, (sz0 + dz0) / 2], [TW, H, dz0 - sz0], mats.shaft);
    box('shaft-E2', [sx1, H / 2, (dz1 + sz1) / 2], [TW, H, sz1 - dz1], mats.shaft);
    for (let f = 0; f < NF; f++) {
        const y = f * FH;
        box(`shaft-lintel${f}`, [sx1, y + (DH + FH) / 2 + 0.05, (dz0 + dz1) / 2], [TW, FH - DH - 0.1, dz1 - dz0], mats.shaft);
        label(`${f + 1}F`, 0.6, [sx1 + 0.09, y + 2.55, (dz0 + dz1) / 2], Math.PI / 2);
    }
    // 내부 소품(상층 책상·상자)
    for (let f = 1; f < NF; f++) {
        const y = f * FH + (f ? 0.1 : 0.1);
        box(`desk${f}`, [93.5, y + 0.38, 14.6], [1.6, 0.76, 0.8], mats.steel);
        box(`crate${f}`, [91, y + 0.3, 9.2], [0.8, 0.6, 0.8], mats.cone, 0);
    }

    // Original v15 drawer, one-hand/two-hand carry and push constraints in the office.
    const wood = material('office-wood', '#987654'), dark = material('office-drawer','#55544d');
    for(const [name,at,size] of [
      ['left',[92.0,.6,9.6],[.12,1.2,.8]], ['right',[93.3,.6,9.6],[.12,1.2,.8]],
      ['top',[92.65,1.2,9.6],[1.42,.12,.8]], ['bottom',[92.65,.1,9.6],[1.42,.16,.8]],
      ['back',[92.65,.6,9.95],[1.42,1.2,.12]]
    ]) box('cabinet-'+name,at,size,wood);
    const drawer=box('office-drawer',[92.65,.84,9.5],[1.16,.28,.58],dark,0,true);
    world.registerInteractable({id:'office-drawer',kind:'slide',node:drawer.mesh,body:drawer.body,label:'서랍',slide:{axis:[0,0,-1],min:0,max:.48},grips:[{position:[0,0,-.31],normal:[0,0,-1]}]});
    box('office-table',[94.5,.82,12.5],[1.7,.12,1.2],wood);
    for(const x of [93.85,95.15]) for(const z of [12,13]) box('office-table-leg',[x,.38,z],[.1,.76,.1],wood);
    const small=box('office-small',[94.1,1.02,12.5],[.28,.28,.28],mats.cone,2);
    const big=box('office-big',[94.85,1.08,12.5],[.55,.4,.36],mats.steel,9);
    const push=box('office-push',[89.5,.6,13.1],[1,1,.85],wood,35);
    const grip=(x,y,z,hand='any')=>({position:[x,y,z],normal:[0,0,-1],hand});
    world.registerInteractable({id:'office-small',kind:'carry',node:small.mesh,body:small.body,label:'작은 상자',grips:[grip(0,0,-.15)]});
    world.registerInteractable({id:'office-big',kind:'carry',node:big.mesh,body:big.body,label:'양손 상자',carry:{twoHanded:true},grips:[grip(.24,0,-.19,'left'),grip(-.24,0,-.19,'right')]});
    world.registerInteractable({id:'office-push',kind:'push',node:push.mesh,body:push.body,label:'밀기 상자',grips:[grip(.3,.32,-.43,'left'),grip(-.3,.32,-.43,'right')]});
    // Retain the moving-support motion scenarios as working loading equipment at the construction site.
    const horizontal=box('site-sliding-deck',[87.5,.22,22],[2.7,.44,2.2],mats.steel,0,true);
    const rotating=box('site-turntable',[92,.22,25],[3,.44,3],mats.steel,0,true);
    const deckControls={horizontal:true,rotating:true};
    let slideTime=0, turnTime=0;
    world.onBeforeStep(dt=>{
        if(deckControls.horizontal)slideTime+=dt;
        if(deckControls.rotating)turnTime+=dt;
        horizontal.body.setTargetTransform(wp(87.5,.22,22+Math.sin(slideTime*.7)*2.2),core_1.Quaternion.Identity());
        rotating.body.setTargetTransform(wp(92,.22,25),core_1.Quaternion.RotationAxis(UP,turnTime*.55));
    });
    // ── 엘리베이터 ──
    const car = { w: 2.1, d: 2.1, x: (sx0 + sx1) / 2 - 0.02, z: (sz0 + sz1) / 2 };
    const floorTop = (f) => (f === 0 ? 0.1 : f * FH + 0.1);
    const plat = box('elev-floor', [car.x, floorTop(0) - 0.1, car.z], [car.w, 0.2, car.d], mats.carFloor, 0, true);
    const carParts = [
        { b: box('elev-wallW', [car.x - car.w / 2 + 0.04, 1.3, car.z], [0.06, 2.4, car.d], mats.steel, 0, true), off: V(-car.w / 2 + 0.04, 1.3, 0) },
        { b: box('elev-wallS', [car.x, 1.3, car.z - car.d / 2 + 0.04], [car.w, 2.4, 0.06], mats.steel, 0, true), off: V(0, 1.3, -car.d / 2 + 0.04) },
        { b: box('elev-wallN', [car.x, 1.3, car.z + car.d / 2 - 0.04], [car.w, 2.4, 0.06], mats.steel, 0, true), off: V(0, 1.3, car.d / 2 - 0.04) },
        { b: box('elev-ceil', [car.x, 2.55, car.z], [car.w, 0.08, car.d], mats.steel, 0, true), off: V(0, 2.55, 0) },
    ];
    const panelMesh = core_1.MeshBuilder.CreateBox('elev-panel', { width: 0.3, height: 0.5, depth: 0.04 }, scene);
    panelMesh.material = mats.btn;
    panelMesh.isPickable = false;
    const doorPanels = [];
    for (let f = 0; f < NF; f++) {
        const pair = [];
        for (const sgn of [-1, 1]) {
            const zc = (dz0 + dz1) / 2 + sgn * (dz1 - dz0) / 4;
            const b = box(`elev-door${f}${sgn}`, [sx1 + 0.11, floorTop(f) + DH / 2, zc], [0.05, DH, (dz1 - dz0) / 2 + 0.02], mats.steel, 0, true);
            pair.push({ b, zc, sgn });
        }
        doorPanels.push(pair);
        // 호출 버튼(승강장 쪽)
        const btn = core_1.MeshBuilder.CreateBox(`elev-call${f}`, { width: 0.04, height: 0.22, depth: 0.12 }, scene);
        btn.position.copyFrom(wp(sx1 + 0.1, floorTop(f) + 1.15, dz1 + 0.32));
        btn.material = mats.btn;
        btn.isPickable = false;
    }
    const elev = {
        y: floorTop(0), v: 0, floor: 0, target: 0, queue: [], door: 0, phase: 'idle', hold: 0,
        floors: NF, floorTop,
        call(f) { if (f === this.floor && this.phase !== 'moving') { this.phase = 'opening'; this.hold = 0; return; } if (!this.queue.includes(f) && f !== this.target) this.queue.push(f); },
        inside(p) { return Math.abs(p.x - dx - car.x) < car.w / 2 && Math.abs(p.z - dz - car.z) < car.d / 2 && Math.abs(p.y - this.y) < 0.6; },
    };
    world.onBeforeStep(dt => {
        const e = elev;
        const pp = playerRef?.motor.footPosition;
        // 문 끼임 방지: 닫히는 중 문턱 근처에 사람이 있으면 다시 연다
        const atDoor = pp && Math.abs(pp.x - dx - (sx1 + 0.05)) < 0.55 && pp.z - dz > dz0 - 0.1 && pp.z - dz < dz1 + 0.1 && Math.abs(pp.y - e.y) < 1;
        if (e.phase === 'closing' && atDoor)
            e.phase = 'opening';
        if (e.phase === 'idle') {
            if (e.door > 0) {
                e.hold += dt;
                if (e.hold > 4.5 && !atDoor)
                    e.phase = 'closing';
                if (e.queue.length && e.hold > 1.2 && !atDoor)
                    e.phase = 'closing';
            }
            else if (e.queue.length) {
                e.target = e.queue.shift();
                e.phase = e.target === e.floor ? 'opening' : 'moving';
            }
        }
        if (e.phase === 'opening') {
            e.door = Math.min(1, e.door + dt / 0.9);
            if (e.door >= 1) { e.phase = 'idle'; e.hold = 0; }
        }
        else if (e.phase === 'closing') {
            e.door = Math.max(0, e.door - dt / 1.0);
            if (e.door <= 0)
                e.phase = 'idle';
        }
        else if (e.phase === 'moving') {
            const ty = floorTop(e.target), d = ty - e.y, dist = Math.abs(d);
            const vmax = 1.35, acc = 1.1;
            const want = Math.sign(d) * Math.min(vmax, Math.sqrt(2 * acc * dist));
            e.v += Math.max(-acc * dt, Math.min(acc * dt, want - e.v));
            e.y += e.v * dt;
            if (dist < 0.004 || (Math.sign(ty - e.y) !== Math.sign(d))) {
                e.y = ty;
                e.v = 0;
                e.floor = e.target;
                e.phase = 'opening';
            }
        }
        // 강체 배치
        const ry = e.y;
        plat.body.setTargetTransform(wp(car.x, ry - 0.1, car.z), core_1.Quaternion.Identity());
        for (const c of carParts)
            c.b.body.setTargetTransform(wp(car.x + c.off.x, ry + c.off.y, car.z + c.off.z), core_1.Quaternion.Identity());
        panelMesh.position.copyFrom(wp(car.x - car.w / 2 + 0.09, ry + 1.2, car.z + 0.55));
        panelMesh.rotation.y = Math.PI / 2;
        for (let f = 0; f < NF; f++) {
            const open = (Math.abs(floorTop(f) - ry) < 0.02 ? e.door : 0);
            const s = open * open * (3 - 2 * open);
            for (const dp of doorPanels[f])
                dp.b.body.setTargetTransform(wp(sx1 + 0.11, floorTop(f) + DH / 2, dp.zc + dp.sgn * s * ((dz1 - dz0) / 2 + 0.02)), core_1.Quaternion.Identity());
        }
    });
    // ── 사용 대상(E) ──
    const usables = [];
    for(const [key,name,x,z] of [['horizontal','이동 적재판',85.5,22],['rotating','회전 적재판',90,25]]){
        const button=box('site-switch-'+key,[x,.65,z],[.16,1.3,.16],mats.btn);
        usables.push({id:'site-switch-'+key,pos:()=>wp(x,1.05,z),radius:1.8,label:()=>name+(deckControls[key]?' 정지':' 가동'),use:()=>{deckControls[key]=!deckControls[key];}});
    }
    for (const veh of vehicles) {
        usables.push({
            id: `enter-${veh.id}`, body: veh.body,
            pos: () => veh.toWorld(veh.doorPoint(veh.spec.door.len * 0.6, 0.45)),
            radius: veh.type === 'truck' ? 2.4 : 2.0,
            label: () => `${veh.spec.label} 운전석 타기`,
            can: (pl) => !veh.shelved && !pl.behavior.view.vehicle && veh.speed < 1.2,
            use: (pl) => pl.behavior.enterVehicle(veh, 'L'),
        });
        usables.push({
            id: `enterR-${veh.id}`, body: veh.body,
            pos: () => veh.toWorld(veh.doorPoint(veh.spec.door.len * 0.6, 0.45, 0.05, 'R')),
            radius: veh.type === 'truck' ? 2.4 : 2.0,
            label: () => `${veh.spec.label} 조수석 타기`,
            can: (pl) => !veh.shelved && !pl.behavior.view.vehicle && veh.speed < 1.2,
            use: (pl) => pl.behavior.enterVehicle(veh, 'R'),
        });
    }
    for (let f = 0; f < NF; f++) {
        usables.push({
            id: `call-${f}`,
            pos: () => wp(sx1 + 0.12, floorTop(f) + 1.15, (dz0 + dz1) / 2),
            radius: 2.4,
            label: () => (elev.floor === f && elev.door > 0.5 ? '엘리베이터 (열림)' : '엘리베이터 호출'),
            can: (pl) => !elev.inside(pl.motor.footPosition),
            use: () => elev.call(f),
        });
    }
    usables.push({
        id: 'elev-panel',
        pos: () => wp(car.x - car.w / 2 + 0.1, elev.y + 1.2, car.z + 0.55),
        radius: 2.2,
        label: () => `${((elev.floor + 1) % NF) + 1}층으로 (숫자키 1~${NF})`,
        can: (pl) => elev.inside(pl.motor.footPosition) && elev.phase !== 'moving',
        use: () => { elev.call((elev.floor + 1) % NF); },
    });
    const bindPlayer = (pl) => {
        playerRef = pl;
        // 엘리베이터 안에서 숫자키로 층 선택
        addEventListener('keydown', (e) => {
            const m = /^(Digit|Numpad)([1-9])$/.exec(e.code);
            if (!m || !elev.inside(pl.motor.footPosition))
                return;
            const f = +m[2] - 1;
            if (f < NF)
                elev.call(f);
        });
    };
    return {
        meshes, vehicles, parked, elevator: elev, usables, bindPlayer,
        render(alpha) {
            const p=scene.activeCamera?.position;
            if (parked && scene.activeCamera) parked.render(scene.activeCamera, visibility);
            for (const v of vehicles){
                if (v.shelved) continue;
                const dist=p?core_1.Vector3.DistanceSquared(v.host.position,p):0;
                const visible=v.driven||dist<100*100;
                if(v.visual.isEnabled()!==visible)v.visual.setEnabled(visible);
                if(visible)v.render(alpha);
            }
        },
        casters: () => vehicles.flatMap(v => v.meshes),
    };
}


}
