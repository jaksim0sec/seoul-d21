// 아파트 한 동 검수 화면. 게임과 같은 렌더러(web/world/World.js)를 쓴다.
import { OriginalLook } from '../web/world/World.js';
import { apartmentMaterials, buildApartment, LENGTH as L, NORTH as NZ, ROOF_Y, CENTER as CX, TOWER_Z } from '../web/world/apartment/Apartment.js';
import { paintTextures } from '../web/world/apartment/Paint.js';
import { buildGrounds, parking } from '../web/world/apartment/Grounds.js';
import vehicleModule from '../web/motion/vehicles/Vehicle.js';

const b = BABYLON, $ = id => document.getElementById(id), say = t => new Promise(r => { $('msg').textContent = t; setTimeout(r, 20); });
const mobile = matchMedia('(pointer: coarse)').matches;
async function start() {
    const canvas = $('c'), engine = new b.Engine(canvas, true, { stencil: false }), scene = new b.Scene(engine);
    engine.setHardwareScalingLevel(Math.max(1, devicePixelRatio / (mobile ? 1 : 1.25)) / Math.min(devicePixelRatio, 1.0));
    scene.useRightHandedSystem = true; scene.clearColor = new b.Color4(.5, .7, .9, 1);
    const cam = new b.FreeCamera('eye', new b.Vector3(0, 2, 0), scene); cam.minZ = .08; cam.maxZ = 6000; cam.fov = 1.05; cam.layerMask = 0x0fffffff; cam.inputs.clear();
    const { materials, lighting, patterns, bytes } = await loadLook();
    await say('벽에 얼룩을 입히는 중');
    const look = new OriginalLook(scene, lighting, patterns, bytes, new ArrayBuffer(512 * 512 * 4));
    paintTextures(look, scene, { numbers: [103, 102], complex: '새솔' });
    await say('아파트를 세우는 중');
    const mat = apartmentMaterials(look, materials, [103, 102]);
    buildApartment({ number: 103 }).build(scene, mat, 'apt103');
    const back = buildApartment({ number: 102, seed: 2207, inside: false }); for (const [k, p] of back.parts) if (p.detail) back.parts.delete(k);   // 뒤쪽 동은 배경용
    back.build(scene, mat, 'apt102', [-7, 0, -47]);
    buildGrounds().build(scene, mat, 'yard');
    look.createSky();
    const cars = buildCars(scene);
    look.enableShadows(cam, mobile, cars);
    look.onUpdate = null;
    // 이 페이지는 한 동 규모라 세부를 더 멀리까지 보여준다
    const homeY = ROOF_Y - 5 * 2.6, unit = u => u * 6.2 + (u > 5 ? 5.6 : 0), at = (u, x, h, z) => [unit(u) + (u % 2 ? 6.2 - x : x), homeY + h, z];
    const views = [
        ['단지 앞', [-9, 1.65, 21], [26, 11, 0]], ['복도 쪽', [70, 1.65, NZ - 9], [36, 12, NZ]], ['복도 안', [73.5, ROOF_Y - 13 + 1.6, NZ + .42], [64, ROOF_Y - 13 + 1.05, NZ + 1.25]],
        ['현관', [CX + 9.5, 1.6, NZ - 11.5], [CX - .5, 2.2, TOWER_Z]], ['옥상', [3, ROOF_Y + 1.7, -8.6], [30, ROOF_Y - .4, -4.6]], ['옥상 텃밭', [12.4, ROOF_Y + 1.6, -6.6], [21, ROOF_Y + .5, -1.4]],
        ['베란다', [20, 9, 15], [25, 11.5, 0]], ['측벽', [-20, 1.7, 10], [0, 17, -6]], ['분리수거장', [1.5, 1.65, NZ - 12.5], [-1, 1, NZ - 7]], ['할머니 거실', at(9, 3.55, 1.45, -5.6), at(9, 5.6, .8, -2.9)], ['할머니 안방', at(9, 2.9, 1.4, -2.0), at(9, .9, .75, -4.0)], ['할머니 부엌', at(9, 1.0, 1.5, -5.3), at(9, 5.2, .9, -7.4)],
        ['가족 거실', at(10, 3.6, 1.5, -5.7), at(10, 5.0, .3, -3.1)], ['가족 식탁', at(10, 1.0, 1.5, -5.2), at(10, 4.0, .75, -7.1)], ['아이방', at(10, 2.7, 1.55, -10.2), at(10, .5, .55, -8.3)],
        ['자취방', at(2, 1.95, 1.5, -7.75), at(2, .8, .7, -10)], ['빈집', at(4, 2.2, 1.5, -7.2), at(4, 4.6, .6, -3)], ['욕실', at(9, 4.95, 1.55, -8.5), at(9, 5.6, .6, -10)],
        ['1층 우편함', [CX + .5, 1.95, TOWER_Z + .5], [CX + 2.7, 1.55, TOWER_Z + 1.9]], ['계단', [CX - 2.1, homeY + 1.5, NZ + .5], [CX - 1.6, homeY + 1.35, TOWER_Z]], ['엘리베이터', [CX - .2, homeY + 1.5, NZ + .3], [CX + .3, homeY + 1.0, NZ + 3]], ['위에서', [-24, 47, 42], [38, 14, -6]]];
    views.push(...views.splice(0, 9));   // 실내를 앞에
    const base = look.settings.uExposure; let eye = 1;
    let yaw = 0, pitch = 0, go = 0;
    const show = i => { const [, p, t] = views[i]; cam.position.set(...p); const d = new b.Vector3(...t).subtract(cam.position).normalize(); yaw = Math.atan2(d.x, d.z); pitch = Math.asin(d.y); look.update(cam, true);[...$('nav').children].forEach((e, k) => e.classList.toggle('on', k === i)); $('nav').children[i]?.scrollIntoView({ inline: 'center', block: 'nearest' }); eye = 0; };
    views.forEach(([n], i) => { const e = document.createElement('button'); e.textContent = n; e.onclick = () => show(i); $('nav').append(e); });
    let last = null; canvas.addEventListener('pointerdown', e => { last = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if (!last) return; yaw += (e.clientX - last[0]) * .0042; pitch = Math.max(-1.45, Math.min(1.45, pitch + (e.clientY - last[1]) * .0042)); last = [e.clientX, e.clientY]; });
    for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => last = null);
    for (const e of document.querySelectorAll('[data-m]')) { e.addEventListener('pointerdown', q => { go = +e.dataset.m; e.setPointerCapture(q.pointerId); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(n, () => go = 0); }
    const keys = new Set(); addEventListener('keydown', e => keys.add(e.code)); addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
    let shown = 0;
    scene.onBeforeRenderObservable.add(() => {
        const dt = Math.min(.05, engine.getDeltaTime() / 1000), f = go + (keys.has('KeyW') || keys.has('ArrowUp')) - (keys.has('KeyS') || keys.has('ArrowDown')), r = keys.has('KeyD') - keys.has('KeyA'), v = (keys.has('ShiftLeft') ? 9 : 3) * dt;
        const d = new b.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)), h = new b.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
        cam.position.addInPlace(h.scale(f * v)).addInPlace(new b.Vector3(-Math.cos(yaw), 0, Math.sin(yaw)).scale(r * v)); cam.setTarget(cam.position.add(d)); look.update(cam);
        // 눈 적응: 실내·계단실에서는 서서히 밝게 본다
        const q = cam.position, indoor = q.x > 0 && q.x < L && q.y > .4 && q.y < ROOF_Y && ((q.z > NZ + 1.5 && q.z < -.1) || (Math.abs(q.x - CX) < 2.8 && q.z > TOWER_Z && q.z < NZ + 1.5)), want = indoor ? 1.75 : 1;
        const next = eye ? eye + (want - eye) * (1 - Math.exp(-dt * 2.5)) : want; if (Math.abs(next - eye) > .002) { eye = next; for (const m of look.materials) m.setFloat('uExposure', base * eye); look.sky.setFloat('uExposure', base * (1 + (eye - 1) * .5)); }
        if (performance.now() - shown > 500) { shown = performance.now(); $('fps').textContent = Math.round(engine.getFps()) + ' FPS'; }
    });
    show(0); Object.assign(window, { view: { scene, engine, cam, look, show, views } });
    await scene.whenReadyAsync(); $('load').hidden = true; $('load').style.display = 'none';
    engine.runRenderLoop(() => scene.render()); addEventListener('resize', () => engine.resize());
}
async function loadLook() {
    const { json, bin } = await import('./source.js');
    const [data, patterns, all] = await Promise.all([json('ikseon.json'), json('patterns.json'), bin()]);
    const n = patterns.patterns.filter(p => p.name !== 'haru-atlas');
    const bytes = all.slice(0, n.length * patterns.size ** 2 * 8);
    return { materials: data.materials.filter(m => !m.id.startsWith('haru')), lighting: data.lighting, patterns: { ...patterns, patterns: n }, bytes };
}
/** 게임 차량의 외형만 빌려 세운다(물리 없음) */
function buildCars(scene) {
    const hemi = new b.HemisphericLight('sky', new b.Vector3(.15, 1, .2), scene); hemi.intensity = .75; hemi.groundColor = new b.Color3(.4, .42, .48);
    const sun = new b.DirectionalLight('sun', new b.Vector3(.24, -.72, -.65), scene); sun.intensity = 1;
    const M = { exports: {} }; vehicleModule(() => b, M, M.exports);
    const { Vehicle, VEHICLE_TYPES } = M.exports, std = (n, c, s = .1) => { const m = new b.StandardMaterial(n, scene); m.diffuseColor = b.Color3.FromHexString(c); m.specularColor = new b.Color3(s, s, s); return m; };
    const pal = { glass: '#1d2a33', tire: '#1b1b1b', rim: '#b8bcbf', dark: '#26292b', light: '#d8d2b8', tail: '#8c1f22', chrome: '#a9adb0', seatMat: '#3a3a3e', dash: '#2b2e31', carpet: '#1f2122', liner: '#c9c6bd', trimIn: '#3b3d40', screen: '#101820', plate: '#c9c9c2', amber: '#e89a2c', plastic: '#26282a', gate: '#cfd3d4', bedFloor: '#6b6f70' }, mats = Object.fromEntries(Object.entries(pal).map(([k, c]) => [k, std(k, c, k === 'glass' ? .6 : .12)]));
    const s = VEHICLE_TYPES.sedan, v = Object.create(Vehicle.prototype); Object.assign(v, { scene, type: 'sedan', id: 'car', spec: s, H0: s.clear + s.box[1] / 2, steer: 0, ctl: { throttle: 0 }, wheels: [] });
    for (const [x, z, front, left] of [[s.track, s.axleF, true, true], [-s.track, s.axleF, true, false], [s.track, s.axleR, false, true], [-s.track, s.axleR, false, false]]) v.wheels.push({ front, left, mount: new b.Vector3(x, s.r - v.H0, z) });
    v.build(mats); for (const w of v.wheels) w.node.position.copyFrom(w.mount);
    const inv = b.Matrix.Invert(v.visual.computeWorldMatrix(true)), groups = new Map();
    for (const m of v.meshes) { if (m.material.diffuseTexture) continue; const d = b.VertexData.ExtractFromMesh(m, true, true); d.uvs = null; d.transform(m.computeWorldMatrix(true).multiply(inv)); if (!groups.has(m.material)) groups.set(m.material, []); groups.get(m.material).push(d); }
    const spots = parking(), out = [];
    for (const [m, list] of groups) {
        const mesh = new b.Mesh('cars-' + m.name, scene); (list.length > 1 ? list[0].merge(list.slice(1), true) : list[0]).applyToMesh(mesh); mesh.material = m; mesh.alwaysSelectAsActiveMesh = true; mesh.isPickable = false; mesh.sortKey = 200;
        const M4 = new Float32Array(16 * spots.length), C = new Float32Array(4 * spots.length).fill(1);
        spots.forEach(([x, z, y, c], i) => { b.Matrix.Compose(b.Vector3.One(), b.Quaternion.RotationAxis(b.Axis.Y, y), new b.Vector3(x, v.H0, z)).copyToArray(M4, i * 16); const q = b.Color3.FromHexString(c); C.set([q.r * .8, q.g * .8, q.b * .8, 1], i * 4); });
        mesh.thinInstanceSetBuffer('matrix', M4, 16, true); if (m === v.paint) { m.diffuseColor = new b.Color3(1, 1, 1); mesh.thinInstanceSetBuffer('color', C, 4, true); } out.push(mesh);
    }
    v.visual.dispose(false, false); return out;
}
start().catch(e => { console.error(e); $('msg').textContent = '불러오지 못했어: ' + e.message; });
