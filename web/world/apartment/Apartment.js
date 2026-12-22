// 구축 복도식 아파트 한 동. x = 길이 방향, +z = 남쪽(베란다), -z = 북쪽(바깥 복도). 단위 m.
import { Shape, norm } from './Shape.js';
import { homeMaterials, buildHome, buildCore, HOMES } from './Interior.js';
import { random } from './Paint.js';

export const DIM = { units: 12, floors: 12, unit: 6.2, core: 5.6, floor: 2.6, base: .9, depth: 10.6, corridor: 1.5, tower: 3.4, parapet: 1.3 };
const L = DIM.units * DIM.unit + DIM.core, NZ = -(DIM.depth + DIM.corridor), ROOF = DIM.base + DIM.floors * DIM.floor, TOP = ROOF + DIM.parapet, CX = L / 2;
const unitX = u => u * DIM.unit + (u >= DIM.units / 2 ? DIM.core : 0);

/** 도시 재질에 없는 것만 추가한다 */
export function apartmentMaterials(look, base, numbers) {
    const T = (id, pattern, albedo, rough, tex = {}, metal = 0) => ({ id, albedo, rough, metal, tex: { pattern, ...tex } });
    const list = [
        T('apt_cream', 'apt-band', [.47, .43, .345], .88), T('apt_green', 'apt-band', [.135, .20, .175], .85), T('apt_wall', 'apt-wall', [.47, .43, .345], .88),
        ...numbers.flatMap(no => [0, 1].map(k => T(`apt_gable${k}_${no}`, `apt-gable${k}-${no}`, [.47, .43, .345], .88))),
        T('apt_dado', 'apt-dado', [.19, .26, .235], .55), T('apt_inner', 'apt-wall', [.60, .59, .53], .85), T('apt_ceil', 'apt-wall', [.62, .61, .57], .9),
        T('apt_roof', 'apt-roof', [.30, .30, .30], .75, { normal: .6 }), T('apt_text', 'apt-text', [.62, .62, .60], .6), T('apt_banner', 'apt-text', [.72, .70, .66], .8),
        T('apt_floor', 'concrete', [.40, .39, .365], .85, { secondary: [.27, .26, .245], normal: .4 }),
        T('door_teal', 'paint', [.13, .215, .20], .42), T('door_brown', 'paint', [.20, .125, .085], .42), T('door_grey', 'paint', [.30, .31, .31], .4), T('door_navy', 'paint', [.075, .10, .155], .4),
        T('sash_white', 'flat', [.62, .62, .60], .45), T('sash_yellowed', 'flat', [.55, .52, .42], .5), T('sash_brown', 'flat', [.13, .075, .045], .45), T('sash_silver', 'flat', [.42, .43, .44], .4), T('sash_dark', 'flat', [.05, .05, .055], .4),
        T('tank_yellow', 'plaster', [.56, .43, .13], .6), T('tank_blue', 'plaster', [.10, .19, .31], .55), T('jar', 'flat', [.085, .045, .028], .22), T('foam', 'plaster', [.66, .66, .63], .9), T('basin_red', 'flat', [.36, .055, .04], .5),
        T('soil', 'soil', [.13, .095, .065], .95), T('rust', 'plaster', [.20, .095, .05], .9), T('steel', 'flat', [.36, .365, .37], .55, {}, .5), T('apt_asphalt', 'asphalt', [.15, .148, .145], .92, { secondary: [.085, .083, .08], tile: [2.6, 2.6] }), T('apt_glass', 'interior', [.02, .022, .024], .05, { secondary: [.1, .085, .07], secRough: .05, normal: 0, cavity: 0, interior: [1, 1, .1, 0] }), T('foil', 'metal', [.6, .6, .6], .35, {}, .9),
        T('cloth_white', 'flat', [.66, .66, .64], .95), T('cloth_red', 'flat', [.42, .10, .10], .95), T('cloth_blue', 'flat', [.13, .20, .36], .95), T('cloth_pink', 'flat', [.55, .33, .33], .95), T('cloth_mint', 'flat', [.30, .47, .42], .95), T('cloth_yellow', 'flat', [.58, .47, .18], .95),
        T('mat_yellow', 'paint', [.47, .36, .15], .5), T('wood_old', 'wood', [.24, .17, .11], .85), T('plastic_blue', 'flat', [.06, .16, .38], .5), T('plastic_red', 'flat', [.42, .06, .05], .5), T('pepper', 'flat', [.45, .03, .02], .35),
        T('leaf_dark', 'flat', [.035, .075, .025], .75), T('leaf_mid', 'flat', [.065, .135, .035], .75), T('leaf_light', 'flat', [.13, .20, .05], .75), T('leaf_dry', 'flat', [.17, .12, .06], .9),
        T('bark', 'wood', [.10, .08, .065], .95, { tile: [.6, 1.2] }), T('dark', 'flat', [.018, .018, .02], .8), T('bulb', 'flat', [.8, .72, .55], .6, { emissive: 2.2 }), T('fence', 'flat', [.09, .20, .14], .5), T('sack', 'plaster', [.55, .55, .52], .95), T('bin', 'flat', [.42, .30, .06], .6),
    ];
    const defs = new Map([...base, ...list, ...homeMaterials(T)].map(m => [m.id, m])), made = new Map();
    return id => {
        if (!made.has(id)) { if (!defs.has(id)) throw Error('재질 없음: ' + id); made.set(id, look.material(defs.get(id))); }
        return made.get(id);
    };
}

export function buildApartment({ number = 103, seed = 1994, inside = true } = {}) {
    const s = new Shape(), R = random(seed), pick = a => a[R() * a.length | 0], yes = p => R() < p, mix = (a, b) => a + R() * (b - a);
    const zone = x => { s.zone = 'z' + Math.min(3, Math.floor(x / (L / 4))); };
    const detail = (on = true) => { s.detail = on; };
    /** 글자판: 칸(16×16 격자)을 z 또는 x 평면에 붙인다 */
    const label = (cell, x0, y0, x1, y1, z, f, o = {}) => {
        const [c, r, w = 1, h = 1] = cell, u0 = c / 16, u1 = (c + w) / 16, v0 = r / 16, v1 = (r + h) / 16, [a, b] = f > 0 ? [x0, x1] : [x1, x0];
        s.quad(o.m ?? 'apt_text', [a, y0, z], [b, y0, z], [b, y1, z], [a, y1, z], [[u0, v1], [u1, v1], [u1, v0], [u0, v0]], { age: .15, occ: o.occ ?? s.occ });
    };
    const glass = (x0, x1, y0, y1, z, f, room) => { const [a, b] = f > 0 ? [x0, x1] : [x1, x0]; s.quad('apt_glass', [a, y0, z], [b, y0, z], [b, y1, z], [a, y1, z], [[0, 0], [1, 0], [1, 1], [0, 1]], { age: 2 + room, occ: 0 }); };
    const plant = (x, y, z, h, w, kind = 'leaf_mid', n = 60) => s.leaves(kind, [x, y + h * .6, z], [w, h * .5, w], n, .09, R);

    // ───── 북쪽: 바깥 복도 ─────
    const pz = NZ, wz = -DIM.depth, shadeWall = y0 => y => .42 + .33 * Math.min(1, Math.max(0, (y - y0) / 2.45));
    for (let f = 0; f < DIM.floors; f++) {
        const y = DIM.base + f * DIM.floor, paint = f < 2 || f === DIM.floors - 1 ? 'apt_green' : 'apt_cream';
        for (const [a, b] of [[0, unitX(5) + DIM.unit], [unitX(6), L]]) for (let k = 0; k < 3; k++) {
            const x0 = a + (b - a) * k / 3, x1 = a + (b - a) * (k + 1) / 3; zone(x0 + 1); detail(false);
            // 난간벽: 바깥은 물때, 안쪽은 그늘
            s.quad(paint, [x1, y - .15, pz], [x0, y - .15, pz], [x0, y + 1.15, pz], [x1, y + 1.15, pz], [[x1 + f * 7.3, 1.3], [x0 + f * 7.3, 1.3], [x0 + f * 7.3, 0], [x1 + f * 7.3, 0]]);
            s.quad('apt_dado', [x0, y, pz + .12], [x1, y, pz + .12], [x1, y + 1.15, pz + .12], [x0, y + 1.15, pz + .12], [[x0, 1.2], [x1, 1.2], [x1, 0], [x0, 0]], { occ: [.6, .6, .35, .35] });
            s.box('concrete_raw', x0, y + 1.15, pz - .025, x1, y + 1.2, pz + .145, { skip: '-x+x' });
            s.quad('apt_floor', [x0, y, pz + .12], [x1, y, pz + .12], [x1, y, wz], [x0, y, wz], [[x0, 0], [x1, 0], [x1, 1.4], [x0, 1.4]].map(q => q), { n: [0, 1, 0], occ: [.45, .45, .72, .72] });
            s.quad('apt_ceil', [x0, y - .15, pz], [x1, y - .15, pz], [x1, y - .15, wz], [x0, y - .15, wz], [[x0, 0], [x1, 0], [x1, 1.5], [x0, 1.5]], { n: [0, -1, 0], occ: [.35, .35, .8, .8] });
        }
        for (let u = 0; u < DIM.units; u++) {
            const x = unitX(u), flip = u % 2, X = (a, b) => flip ? [x + DIM.unit - b, x + DIM.unit - a] : [x + a, x + b];
            zone(x + 3); detail(false);
            const home = inside && f === 7 ? HOMES[u] : null;   // 들어가 볼 수 있는 집
            const [d0, d1] = X(3.7, 4.66), [w0, w1] = X(.8, 2.3), holes = [[d0, d1, y, y + 2.05], [w0, w1, y + 1.15, y + 2.1]];
            s.wall('apt_inner', x, x + DIM.unit, y + 1.2, y + 2.45, wz, -1, holes, .11, { vTop: y + 2.45, uv0: u * 3.1 + f * 5, shade: shadeWall(y), reveal: 'apt_inner' });
            s.wall('apt_dado', x, x + DIM.unit, y, y + 1.2, wz, -1, holes.map(h => [h[0], h[1], h[2], Math.min(h[3], y + 1.2)]), .11, { vTop: y + 1.2, uv0: u * 4.7 + f * 3, shade: shadeWall(y), reveal: 'apt_dado' });
            // 현관문
            s.occ = .55;
            const dm = pick(['door_teal', 'door_teal', 'door_teal', 'door_brown', 'door_grey', 'door_navy']), dz = wz + .08;
            if (home) { // 열린 문: 복도 쪽으로 젖혀 있다
                const h = flip ? d0 : d1; s.box(dm, h - .02, y + .01, wz - .97, h + .02, y + 2.04, wz - .02); s.box('sash_dark', h + (flip ? .02 : -.05), y + .95, wz - .9, h + (flip ? .05 : -.02), y + 1.25, wz - .82);
                label([u, f], (flip ? d1 + .08 : d0 - .42), y + 1.55, (flip ? d1 + .42 : d0 - .08), y + 1.71, wz - .012, -1);
            } else s.box(dm, d0, y, dz, d1, y + 2.05, dz + .04, { skip: '+z' });
            detail();
            const hinge = flip ? d0 : d1, lock = flip ? d1 - .1 : d0 + .1;
            if (!home) { for (const q of [[.12, .95], [1.05, 1.9]]) s.box(dm, d0 + .16, y + q[0], dz - .012, d1 - .16, y + q[1], dz, { skip: '+z' });
            s.box('sash_dark', lock - .035, y + .98, dz - .035, lock + .035, y + 1.24, dz); s.box('steel', lock - .03, y + .9, dz - .07, lock + (flip ? -.13 : .13), y + .93, dz - .04);
            s.box('dark', (d0 + d1) / 2 - .015, y + 1.5, dz - .02, (d0 + d1) / 2 + .015, y + 1.53, dz);
            s.box('sash_silver', d0 + .3, y + .42, dz - .018, d1 - .3, y + .5, dz);                                   // 우유 투입구
            label([u, f], d0 + .33, y + 1.63, d1 - .33, y + 1.79, dz - .016, -1);
            for (let k = 0; k < 4; k++) if (yes(.38)) { const ax = mix(d0 + .05, d1 - .24), ay = y + mix(.6, 1.45); label([2 * (R() * 8 | 0), 12, 2, 1], ax, ay, ax + .2, ay + .1, dz - .016 - k * .001, -1); } }
            // 초인종·계량기함
            const [m0, m1] = X(3.05, 3.5); s.box('meter_box', m0, y + .55, wz - .1, m1, y + 1.12, wz); s.box('sash_white', (flip ? d0 - .16 : d1 + .08), y + 1.3, wz - .025, (flip ? d0 - .08 : d1 + .16), y + 1.42, wz);
            // 부엌·작은방 창 + 방범창
            const gz = wz + .07; if (home) s.box('home_glass', w0 + .04, y + 1.19, gz, w1 - .04, y + 2.06, gz + .004, { skip: '-x+x-y+y+z' }); else glass(w0 + .04, (w0 + w1) / 2, y + 1.19, y + 2.06, gz, -1, R()); glass((w0 + w1) / 2, w1 - .04, y + 1.19, y + 2.06, gz, -1, R());
            const sash = pick(['sash_yellowed', 'sash_white', 'sash_silver', 'sash_brown']);
            for (const [a, b, c, d] of [[w0, w1, 1.15, 1.19], [w0, w1, 2.06, 2.1], [w0, w0 + .04, 1.15, 2.1], [w1 - .04, w1, 1.15, 2.1], [(w0 + w1) / 2 - .025, (w0 + w1) / 2 + .025, 1.15, 2.1]]) s.box(sash, a, y + c, gz - .04, b, y + d, gz + .02);
            const bar = yes(.6) ? 'steel' : 'rust'; for (let b = w0 + .06; b < w1; b += .115) s.box(bar, b, y + 1.12, wz - .035, b + .014, y + 2.13, wz - .021);
            for (const h of [1.14, 1.62, 2.1]) s.box(bar, w0 - .02, y + h, wz - .04, w1 + .02, y + h + .018, wz - .018);
            if (yes(.5)) s.tube('sash_white', [(w0 + w1) / 2 + .9 * (flip ? -1 : 1), y + 2.2, wz + .02], [(w0 + w1) / 2 + .9 * (flip ? -1 : 1), y + 2.2, wz - .16], .06, 8);
            // 복도 세간: 집집마다 다르다
            const at = (a) => flip ? x + DIM.unit - a : x + a, nz = pz + .32;
            if (yes(.34)) { // 스티로폼 상자 고추·상추
                const n = 1 + (R() * 3 | 0); for (let k = 0; k < n; k++) { const cx = at(.6 + k * .68), t = pick(['foam', 'foam', 'basin_red', 'plastic_blue']); s.box(t, cx - .28, y, nz - .17, cx + .28, y + .26, nz + .17); s.box('soil', cx - .25, y + .26, nz - .14, cx + .25, y + .265, nz + .14, { skip: '-y' });
                    const tall = yes(.6); plant(cx, y + .22, nz, tall ? .85 : .3, .24, 'leaf_mid', tall ? 90 : 60); if (tall) for (const q of [-.15, .15]) { s.tube('wood_old', [cx + q, y + .2, nz], [cx + q, y + 1.1, nz], .008, 4); for (let j = 0; j < 4; j++) { const px = cx + mix(-.2, .2), py = y + mix(.45, .85), z = nz + mix(-.15, .15); s.tube('pepper', [px, py, z], [px + .01, py - .08, z], .011, 5, .003); } } }
            }
            if (yes(.2)) bike(s, at(2.4), y, nz - .02, pick(['plastic_red', 'plastic_blue', 'steel', 'fence']));
            if (yes(.2)) for (let k = 0, n = 2 + R() * 3 | 0; k < n; k++) jar(s, at(3.3 + k * .42), y, nz + .02, mix(.13, .19));
            if (yes(.24)) laundry(s, at(1.3), y, nz + .1, R, pick);
            if (yes(.3)) { const bx = at(5.1), h = mix(.2, .45); s.box('wood_old', bx - .22, y, wz - .36, bx + .22, y + h, wz - .06); if (yes(.5)) s.box('wood_old', bx - .15, y + h, wz - .3, bx + .16, y + h + .2, wz - .08); }
            if (yes(.35)) { const ux = at(4.95); s.tube(pick(['plastic_blue', 'cloth_red', 'dark']), [ux, y + .03, wz - .1], [ux + .05, y + .8, wz - .03], .028, 6, .012); }
            if (u % 3 === 1) { s.box('sash_white', x + 2.9, y + 2.38, -11.5, x + 3.3, y + 2.45, -11.2); s.box(yes(.5) ? 'bulb' : 'foam', x + 2.94, y + 2.35, -11.46, x + 3.26, y + 2.38, -11.24); }
            s.occ = 0;
            // 난간 밖 배수구
            if (u % 2) s.tube('pvc_grey', [x + .3, y + .04, pz + .1], [x + .3, y - .02, pz - .16], .03, 6);
            // 난간에 널린 이불
            if (yes(.07)) quilt(s, x + mix(1, 4), y + 1.2, pz - .03, -1, R, pick);
        }
    }
    // 위층 바닥이 없는 맨 위 복도의 지붕 처마
    detail(false); zone(CX);
    // ───── 계단실·엘리베이터 탑 ─────
    const c0 = CX - DIM.core / 2, c1 = CX + DIM.core / 2, tz = NZ - DIM.tower, towerTop = ROOF + 3.4, th = [];
    for (let f = 0; f < DIM.floors; f++) th.push([c0 + .7, c0 + 2.3, DIM.base + f * DIM.floor + 1.75, DIM.base + f * DIM.floor + 2.45]);
    th.push([c0 + 3, c1 - .5, .15, 2.75]);
    s.wall('apt_wall', c0, c1, 0, towerTop, tz, -1, th, .16, { vTop: towerTop });
    for (let f = 0; f < DIM.floors; f++) {
        const [a, b, c, d] = th[f]; detail(false); if (inside) s.box('home_glass', a, c, tz + .12, b, d, tz + .124, { skip: '-x+x-y+y+z' }); else { glass(a, (a + b) / 2, c, d, tz + .12, -1, .3 + f * .01); glass((a + b) / 2, b, c, d, tz + .12, -1, .31 + f * .01); } detail();
        for (const [p, q, r, t] of [[a, b, c, c + .04], [a, b, d - .04, d], [(a + b) / 2 - .02, (a + b) / 2 + .02, c, d]]) s.box('sash_silver', p, r, tz + .07, q, t, tz + .13);
    }
    detail(false);
    for (const [xx, n] of [[c0, -1], [c1, 1]]) {
        const z0 = tz, z1 = NZ, q = n > 0 ? [z1, z0] : [z0, z1]; s.quad('apt_wall', [xx, 0, q[0]], [xx, 0, q[1]], [xx, towerTop, q[1]], [xx, towerTop, q[0]], [[q[0], towerTop], [q[1], towerTop], [q[1], 0], [q[0], 0]].map(([a, b]) => [Math.abs(a), b]), { n: [n, 0, 0] });
        s.quad('apt_wall', [xx, ROOF, NZ], [xx, ROOF, -4.6], [xx, towerTop, -4.6], [xx, towerTop, NZ], [[0, 3.4], [7.5, 3.4], [7.5, 0], [0, 0]], { n: [n, 0, 0] });
    }
    // 탑 안 복도: 엘리베이터 문과 큰 층수 글자
    for (let f = 0; f < DIM.floors; f++) {
        const y = DIM.base + f * DIM.floor; s.occ = .68;
        const z0 = inside ? NZ : tz + .16;
        s.quad('apt_floor', [c0, y, z0], [c1, y, z0], [c1, y, wz], [c0, y, wz], [[0, z0], [5.6, z0], [5.6, wz], [0, wz]], { n: [0, 1, 0] });
        s.quad('apt_ceil', [c0, y - .15, z0], [c1, y - .15, z0], [c1, y - .15, wz], [c0, y - .15, wz], [[0, z0], [5.6, z0], [5.6, wz], [0, wz]], { n: [0, -1, 0], occ: .78 });
        const lift = inside ? { 0: c0 + .8, 7: c0 + 2.6 }[f] : undefined;   // 문이 열린 엘리베이터
        s.wall('apt_inner', c0, c1, y, y + 2.45, wz, -1, lift === undefined ? [] : [[lift, lift + .9, y, y + 2.05]], .12);
        for (const e of [c0 + .8, c0 + 2.6]) if (e !== lift) { s.box('sash_dark', e - .1, y, wz - .05, e + 1.0, y + 2.15, wz - .02); s.box('steel', e, y, wz - .07, e + .44, y + 2.05, wz - .05); s.box('steel', e + .46, y, wz - .07, e + .9, y + 2.05, wz - .05); }
        label([12, f, 2, 1], c0 + 4.1, y + 1.25, c0 + 5.3, y + 1.85, wz - .012, -1); s.occ = 0;
    }
    // 현관 캐노피
    const ex0 = c0 + 2.7, ex1 = c1 + .2; s.box('apt_green', ex0, 2.85, tz - 2.2, ex1, 3.2, tz, { top: true }); label([4, 14, 4, 1], ex0 + .35, 2.9, ex1 - .35, 3.17, tz - 2.21, -1);
    for (const x of [ex0 + .12, ex1 - .12]) s.tube('apt_cream', [x, 0, tz - 2.0], [x, 2.85, tz - 2.0], .11, 10);
    for (let k = 0; k < 3; k++) s.box('step_concrete', c0 + 2.9, 0, tz - 1.2 + k * .3, c1 - .3, .15 * (k + 1), tz + .2);
    if (!inside) { s.occ = .85; s.box('dark', c0 + 3, .45, tz + 1.6, c1 - .5, 2.75, tz + 1.62); } s.occ = .4; label([8, 14, 2, 2], c0 + 1.6, 1.2, c0 + 2.3, 1.95, tz - .012, -1); s.occ = 0;
    detail(); s.box('bulb', CX + .9, 2.8, tz - 1.2, CX + 1.2, 2.85, tz - .9); detail(false);

    // ───── 남쪽: 베란다 ─────
    for (let u = 0; u < DIM.units; u++) for (let f = 0; f < DIM.floors; f++) {
        const x = unitX(u), y = DIM.base + f * DIM.floor, x1 = x + DIM.unit, paint = f < 2 || f === DIM.floors - 1 ? 'apt_green' : 'apt_cream'; zone(x + 3); detail(false);
        s.quad(paint, [x, y - .3, 0], [x1, y - .3, 0], [x1, y + 1, 0], [x, y + 1, 0], [[x + f * 3.7, 1.3], [x1 + f * 3.7, 1.3], [x1 + f * 3.7, 0], [x + f * 3.7, 0]]);
        s.box('concrete_raw', x + .1, y + 1, -.2, x1 - .1, y + 1.04, .04, { skip: '-x+x-y' });
        const w0 = x + .1, w1 = x1 - .1, s0 = y + 1.04, s1 = y + 2.3, home = inside && f === 7 ? HOMES[u] : null, open = !home && yes(.09);
        if (open) { // 새시를 안 단 집: 안쪽 벽과 난간, 빨래
            const bz = -1.35; s.occ = .55; s.wall('apt_inner', w0, w1, y, s1, bz, 1, [[w0 + 1.4, w1 - 1.4, y, y + 2.1]], .1, { vTop: s1, shade: () => .5 }); glass(w0 + 1.44, (w0 + w1) / 2, y, y + 2.06, bz - .06, 1, R()); glass((w0 + w1) / 2, w1 - 1.44, y, y + 2.06, bz - .06, 1, R());
            s.quad('apt_floor', [w0, y, 0], [w1, y, 0], [w1, y, bz], [w0, y, bz], [[0, 0], [6, 0], [6, 1.3], [0, 1.3]], { n: [0, 1, 0] }); s.quad('apt_ceil', [w0, s1, 0], [w1, s1, 0], [w1, s1, bz], [w0, s1, bz], [[0, 0], [6, 0], [6, 1.3], [0, 1.3]], { n: [0, -1, 0], occ: .6 });
            for (const q of [w0, w1]) s.quad('apt_inner', [q, y, 0], [q, y, bz], [q, s1, bz], [q, s1, 0], [[0, 2.3], [1.3, 2.3], [1.3, 0], [0, 0]], { n: [q === w0 ? 1 : -1, 0, 0] });
            detail(); s.occ = .3; for (const h of [.18, .36]) s.tube('steel', [w0, y + 1 + h, -.05], [w1, y + 1 + h, -.05], .018, 6); hang(s, w0 + .3, w1 - .3, y + 2.12, -.55, R, pick); s.occ = 0;
        } else {
            const fr = pick(['sash_white', 'sash_white', 'sash_yellowed', 'sash_yellowed', 'sash_brown', 'sash_brown', 'sash_silver', 'sash_silver', 'sash_dark']), n = 4, zz = -.12, W = (w1 - w0) / n, room = R();
            if (home) s.box('home_glass', w0, s0 + .05, zz, w1, s1 - .05, zz + .004, { skip: '-x+x-y+y-z' }); else for (let k = 0; k < n; k++) glass(w0 + W * k + .03, w0 + W * (k + 1) - .03, s0 + .05, s1 - .05, zz + (k % 2) * .035, 1, Math.min(.99, room * .9 + (k >> 1) * .05));
            for (const [a, b, c, d] of [[w0, w1, s0, s0 + .06], [w0, w1, s1 - .06, s1]]) s.box(fr, a, c, zz - .05, b, d, zz + .09, { skip: '-z' });
            for (let k = 0; k <= n; k++) { const e = w0 + W * k; s.box(fr, Math.max(w0, e - .035), s0, zz - .02, Math.min(w1, e + .035), s1, zz + .08, { skip: '-z-y+y' }); }
            detail();
            if (yes(.3)) { for (let k = 1; k < 5; k++) s.box('sash_silver', w0, s0 + k * .11, .0, w1, s0 + k * .11 + .018, .02); }   // 추락방지 난간
        }
        detail(false);
        s.box(paint === 'apt_green' ? 'apt_green' : 'apt_cream', x, s1, -.14, x1, y + DIM.floor - .3 + .001, 0, { top: true, skip: '-z-x+x', uv0: f * 5 });
        s.box('apt_cream', x - .11, y - .3, -.2, x + .11, y + DIM.floor - .3, .09, { top: true, skip: '-z-y+y', uv0: u * 3 + f });
        detail();
        if (yes(.6)) aircon(s, x + pick([1.1, 4.3]) + mix(-.2, .2), y + mix(-.1, .1), R, yes(.15));
        if (yes(.17)) { // 창밖 화분대
            const a = x + mix(.5, 2.6), n = 2 + R() * 3 | 0; s.box('rust', a, y + 1.0, .04, a + n * .34, y + 1.02, .34); for (const h of [1.12, 1.24]) s.tube('rust', [a, y + h, .34], [a + n * .34, y + h, .34], .008, 4); for (let k = 0; k < n; k++) { const px = a + .17 + k * .34; s.lathe('pot_red', px, y + 1.02, .19, [[.09, 0], [.13, .2], [.14, .22], [.12, .22]], 10); plant(px, y + 1.2, .19, mix(.25, .5), .16, pick(['leaf_mid', 'leaf_light', 'leaf_dark']), 50); }
        }
        if (yes(.07)) quilt(s, x + mix(.6, 3.6), y + 1.06, .03, 1, R, pick);
        if (yes(.1)) dish(s, x + mix(.4, 5.6), y + .75, .28, .24);
    }
    detail(false);
    s.box('apt_cream', L - .11, DIM.base - .3, -.2, L + .0, ROOF, .09, { top: true, skip: '-z' });
    for (const a of [c0]) { const h = []; for (let f = 0; f < DIM.floors; f++) h.push([CX - .5, CX + .5, DIM.base + f * DIM.floor + 1.2, DIM.base + f * DIM.floor + 1.9]); s.wall('apt_wall', a, c1, 0, ROOF, 0, 1, h, .12, { vTop: ROOF }); for (const q of h) { glass(q[0], q[1], q[2], q[3], -.1, 1, R()); s.box('sash_silver', CX - .02, q[2], -.1, CX + .02, q[3], -.04); } }
    // 기단
    for (const [a, b] of [[0, c0], [c1, L]]) { s.quad('plinth_mortar', [a, 0, .02], [b, 0, .02], [b, .6, .02], [a, .6, .02], [[a, 0], [b, 0], [b, .6], [a, .6]]); s.quad('plinth_mortar', [b, 0, NZ - .02], [a, 0, NZ - .02], [a, .75, NZ - .02], [b, .75, NZ - .02], [[b, 0], [a, 0], [a, .75], [b, .75]]); }
    // 세로 배관: 빗물 홈통, 노란 가스관
    for (let u = 0; u < DIM.units; u++) {
        const x = unitX(u); zone(x + 3); detail(false);
        if (u % 2 === 0) s.tube('pvc_grey', [x + .22, .1, .14], [x + .22, ROOF + .2, .14], .055, 8);
        else { const g = x + .24; s.tube('gas_yellow', [g, .5, .13], [g, ROOF - 1, .13], .022, 6); detail(); for (let f = 0; f < DIM.floors; f++) { const y = DIM.base + f * DIM.floor + .78; s.tube('gas_yellow', [g, y, .13], [g + .55, y, .13], .014, 5); s.tube('gas_yellow', [g + .55, y, .13], [g + .55, y, -.02], .014, 5); } }
        if (u % 3 === 0) { detail(false); s.tube('pvc_grey', [x + .3, .1, NZ - .14], [x + .3, ROOF, NZ - .14], .05, 8); }
    }
    // ───── 측벽 ─────
    detail(false);
    for (const [x, n, id] of [[0, -1, `apt_gable0_${number}`], [L, 1, `apt_gable1_${number}`]]) {
        zone(x); const [a, b] = n > 0 ? [0, NZ] : [NZ, 0];
        s.quad(id, [x, 0, a], [x, 0, b], [x, TOP, b], [x, TOP, a], [[0, 1], [12.1, 1], [12.1, 0], [0, 0]].map(([p, q]) => [p, q * TOP]), { n: [n, 0, 0] });
        s.tube('pvc_grey', [x + n * .1, .1, -1.2], [x + n * .1, TOP - .6, -1.2], .055, 8); if (n > 0) s.tube('wire', [x + .05, .5, -9.6], [x + .05, TOP, -9.6], .018, 5);
        for (let f = 0; f < DIM.floors; f++) { const y = DIM.base + f * DIM.floor; s.occ = .6; s.quad('apt_inner', [x - n * .12, y + 1.15, NZ + .12], [x - n * .12, y + 1.15, wz], [x - n * .12, y + 2.45, wz], [x - n * .12, y + 2.45, NZ + .12], [[0, 1.3], [1.4, 1.3], [1.4, 0], [0, 0]], { n: [-n, 0, 0] }); s.quad('apt_dado', [x - n * .12, y, NZ + .12], [x - n * .12, y, wz], [x - n * .12, y + 1.15, wz], [x - n * .12, y + 1.15, NZ + .12], [[0, 1.2], [1.4, 1.2], [1.4, 0], [0, 0]], { n: [-n, 0, 0] }); s.box('apt_cream', Math.min(x, x - n * .13), y + 1.2, NZ, Math.max(x, x - n * .13), y + 2.46, NZ + .16, { top: true }); s.occ = 0; }
    }
    if (inside) {
        for (const u in HOMES) { zone(unitX(+u) + 3); detail(false); buildHome(s, HOMES[u], { x: unitX(+u), y: DIM.base + 7 * DIM.floor, flip: u % 2 === 1 }); }
        zone(CX); buildCore(s, { c0, c1, tz, nz: NZ, wz, dim: DIM });
        s.occ = 0; s.age = .75;
    }
    rooftop(s, { R, pick, yes, mix, zone, detail, plant, c0, c1, towerTop, tz });
    return s;
}

/** 옥상: 초록 방수, 물탱크, 무동력 환풍기, 안테나 숲, 누군가의 텃밭과 장독대 */
function rooftop(s, { R, pick, yes, mix, zone, detail, plant, c0, c1, towerTop, tz }) {
    const y = ROOF; detail(false);
    for (let k = 0; k < 4; k++) { const a = L * k / 4, b = L * (k + 1) / 4; zone(a + 1); s.quad('apt_roof', [a, y, 0], [b, y, 0], [b, y, NZ], [a, y, NZ], [[a, 0], [b, 0], [b, 12.1], [a, 12.1]], { n: [0, 1, 0] }); 
        for (const [z, f, h] of [[0, 1, 1], [NZ, -1, 1]]) { s.quad('apt_green', ...(f > 0 ? [[a, y - .02, 0], [b, y - .02, 0], [b, TOP, 0], [a, TOP, 0]] : [[b, y - .15, NZ], [a, y - .15, NZ], [a, TOP, NZ], [b, TOP, NZ]]), [[a, 1.3], [b, 1.3], [b, 0], [a, 0]]); const i = z - f * .15; s.quad('concrete_raw', ...(f > 0 ? [[b, y, i], [a, y, i], [a, TOP, i], [b, TOP, i]] : [[a, y, i], [b, y, i], [b, TOP, i], [a, TOP, i]]), [[a, 0], [b, 0], [b, 1.3], [a, 1.3]], { occ: [.4, .4, .1, .1] }); s.quad('apt_roof', ...(f > 0 ? [[b, y + .22, i - .012], [a, y + .22, i - .012]] : [[a, y + .22, i + .012], [b, y + .22, i + .012]]), ...(f > 0 ? [[a, y, i - .012], [b, y, i - .012]] : [[b, y, i + .012], [a, y, i + .012]]), [[a, 0], [b, 0], [b, .2], [a, .2]], { n: [0, 0, -f] }); s.box('concrete_raw', a, TOP, Math.min(z, i) - .04, b, TOP + .06, Math.max(z, i) + .04, { skip: '-x+x' }); }
    }
    for (const [x, n] of [[0, 1], [L, -1]]) { zone(x); s.box('concrete_raw', Math.min(x, x + n * .15), y, NZ, Math.max(x, x + n * .15), TOP, 0); s.box('concrete_raw', Math.min(x - n * .04, x + n * .19), TOP, NZ, Math.max(x - n * .04, x + n * .19), TOP + .06, 0); }
    // 옥탑(기계실) 뒷면·지붕·문
    zone(CX); s.wall('apt_wall', c0, c1, y, towerTop, -4.6, 1, [[c0 + .8, c0 + 1.75, y + .12, y + 2.1], [c1 - 2.2, c1 - 1.1, y + 1.2, y + 1.9]], .14, { vTop: towerTop }); s.box('door_grey', c0 + .8, y + .12, -4.74, c0 + 1.75, y + 2.1, -4.7); s.box('dark', c1 - 2.2, y + 1.2, -4.76, c1 - 1.1, y + 1.9, -4.74); for (let k = 0; k < 7; k++) s.box('steel', c1 - 2.2, y + 1.23 + k * .1, -4.72, c1 - 1.1, y + 1.27 + k * .1, -4.66);
    s.box('apt_green', c0 - .3, towerTop, tz - .3, c1 + .3, towerTop + .3, -4.3, { top: true }); for (const q of [-.25, .25]) s.tube('rust', [c0 + 2.6 + q, y, -4.45], [c0 + 2.6 + q, towerTop + .9, -4.45], .02, 6); for (let h = .3; h < 4; h += .3) s.tube('rust', [c0 + 2.35, y + h, -4.45], [c0 + 2.85, y + h, -4.45], .012, 5);
    s.tube('steel', [CX, towerTop + .3, -9], [CX, towerTop + 4.6, -9], .035, 6, .008); for (const a of [0, 2.1, 4.2]) s.tube('wire', [CX, towerTop + 3, -9], [CX + Math.cos(a) * 2, towerTop + .3, -9 + Math.sin(a) * 2], .006, 4);
    // 물탱크 둘
    for (const [x, m, w] of [[c1 + 2, 'tank_yellow', 5], [c0 - 7.4, 'tank_blue', 4]]) { zone(x); s.box('concrete_raw', x, y, -10.4, x + .4, y + .7, -6.9); s.box('concrete_raw', x + w - .4, y, -10.4, x + w, y + .7, -6.9); s.box(m, x, y + .7, -10.3, x + w, y + 2.7, -7);
        for (let i = 0; i < w; i++) for (let j = 0; j < 2; j++) { s.box(m, x + i + .06, y + .76 + j, -7, x + i + .94, y + 1.64 + j, -6.94, { skip: '-z' }); s.box(m, x + i + .06, y + .76 + j, -10.36, x + i + .94, y + 1.64 + j, -10.3, { skip: '+z' }); } s.lathe(m, x + w - 1, y + 2.7, -8.6, [[.4, 0], [.4, .12], [.0, .2]], 14);
        s.tube('foil', [x + .5, y + .9, -6.9], [x + .5, y + .16, -6.4], .07, 8); s.tube('foil', [x + .5, y + .16, -6.4], [x + .5, y + .16, -4], .07, 8); s.tube('foil', [x + .5, y + .16, -4], [m === 'tank_yellow' ? c1 : c0, y + .16, -4], .07, 8); for (const q of [-.2, .2]) s.tube('rust', [x + w + .12, y, -8.6 + q], [x + w + .12, y + 3, -8.6 + q], .016, 5); for (let h = .3; h < 2.9; h += .3) s.tube('rust', [x + w + .12, y + h, -8.8], [x + w + .12, y + h, -8.4], .01, 4); }
    // 굴뚝·환풍기: 두 집마다
    for (let u = 0; u < DIM.units; u += 2) { const x = unitX(u) + DIM.unit; if (Math.abs(x - CX) < 9) continue; zone(x); s.box('apt_wall', x - .75, y, -6.2, x + .75, y + 1.25, -5.4, { top: true }); s.box('concrete_raw', x - .85, y + 1.25, -6.3, x + .85, y + 1.36, -5.3); for (const q of [-.38, .38]) turbine(s, x + q, y + 1.36, -5.8, yes(.25)); }
    for (let u = 1; u < DIM.units; u += 2) { const x = unitX(u) + 2.6; zone(x); s.tube('pvc_grey', [x, y, -2.2], [x, y + .7, -2.2], .06, 8); s.tube('pvc_grey', [x, y + .7, -2.2], [x + .16, y + .62, -2.2], .06, 8); }
    // 안테나와 접시
    for (let k = 0; k < 13; k++) { const x = mix(2, L - 2), z = yes(.6) ? -.35 : NZ + .35; if (x > c0 - 1 && x < c1 + 1) continue; zone(x); if (yes(.55)) yagi(s, x, y, z, mix(2.2, 3.6), R); else { s.tube('steel', [x, y, z], [x, y + 1.5, z], .02, 5); dish(s, x, y + 1.5, z + .16, mix(.25, .42)); } }
    for (let k = 0; k < 5; k++) { const a = mix(3, L / 2 - 6) + (k % 2) * L / 2, b = a + mix(8, 20); zone(a); let p = [a, y + mix(1.5, 2.5), -.35]; for (let j = 1; j <= 6; j++) { const q = [a + (b - a) * j / 6, y + 1.9 - Math.sin(j / 6 * 3.14) * .5, -.35 - j * .9]; if (q[0] < L - 1 && (q[0] < c0 || q[0] > c1 || q[2] > -4.3)) s.tube('wire', p, q, .007, 4); p = q; } }
    // 옥상 텃밭·장독대·평상 (10층 할머니네)
    zone(20); for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) { const x = 15.2 + j * .85, z = -2 - i * .95, t = pick(['foam', 'foam', 'basin_red', 'plastic_blue', 'pot_black']); s.box(t, x - .33, y, z - .22, x + .33, y + .3, z + .22); s.box('soil', x - .3, y + .3, z - .19, x + .3, y + .305, z + .19, { skip: '-y' }); const tall = i < 2; plant(x, y + .27, z, tall ? mix(.8, 1.25) : .32, .27, tall ? 'leaf_mid' : 'leaf_light', tall ? 150 : 90); if (tall) { s.tube('wood_old', [x, y + .25, z], [x, y + 1.6, z], .012, 5); for (let k = 0; k < 6; k++) { const a = x + mix(-.22, .22), b = y + mix(.55, 1.15), c = z + mix(-.2, .2); s.tube('pepper', [a, b, c], [a, b - .1, c], .014, 5, .003); } } }
    for (let i = 0; i < 11; i++) jar(s, 23.4 + (i % 4) * .72 + mix(-.06, .06), y, -1.3 - (i / 4 | 0) * .72, i < 4 ? mix(.2, .26) : mix(.26, .36));
    s.box('wood_old', 9.2, y + .32, -5.2, 12, y + .4, -3.2); s.box('mat_yellow', 9.25, y + .4, -5.15, 11.95, y + .415, -3.25); for (const a of [9.35, 11.85]) for (const b of [-5.05, -3.35]) s.box('wood_old', a - .06, y, b - .06, a + .06, y + .32, b + .06); s.lathe('basin_red', 11.2, y + .415, -4.6, [[.2, 0], [.27, .16], [.29, .17], [.25, .15], [.0, .03]], 16);
    for (const [x0, x1, z] of [[56, 66, -2.4], [56, 66, -4.2]]) { zone(60); for (const x of [x0, x1]) { s.tube('rust', [x, y, z], [x, y + 1.95, z], .028, 6); s.tube('rust', [x, y + 1.95, z - .3], [x, y + 1.95, z + .3], .02, 5); } hang(s, x0 + .3, x1 - .3, y + 1.92, z, R, pick, .75); }
    zone(70); chair(s, 68.6, y, -6.6, 'plastic_blue'); chair(s, 69.6, y, -7.2, 'plastic_red'); chair(s, 12.6, y, -4.2, 'foam');
    for (const [x, z] of [[7, -3], [31, -8.5], [52, -7.5], [66, -9.6]]) { zone(x); s.lathe('basin_red', x, y, z, [[.3, 0], [.38, .5], [.41, .52], [.36, .5], [0, .32]], 16); s.tube('pvc_grey', [x + .6, y + .06, z], [x + 2.4, y + .06, z + .5], .045, 6); s.box('wood_old', x - 1.2, y, z - .3, x - .55, y + .1, z + .6); s.box('foam', x - 1.1, y + .1, z - .2, x - .65, y + .34, z + .2); }
    for (let i = 0; i < 26; i++) { const x = 72 + mix(0, 1.4), z = -9.5 + mix(0, .9); s.box('brick_red', x, y + (i / 9 | 0) * .06, z, x + .19, y + .057 + (i / 9 | 0) * .06, z + .09); } s.box('sash_silver', 48.5, y, NZ + .2, 48.56, y + 2, NZ + .5); s.tube('pvc_grey', [50, y + .06, NZ + .4], [54, y + .06, NZ + .35], .05, 7); s.tube('pvc_grey', [50.3, y + .16, NZ + .4], [53.6, y + .16, NZ + .42], .05, 7);
    for (let i = 0; i < 60; i++) { const x = mix(.4, L - .4), z = yes(.5) ? -.25 : NZ + .25; if (x > c0 && x < c1 && z < -5) continue; zone(x); s.leaves(yes(.5) ? 'leaf_dry' : 'leaf_dark', [x, y + .04, z], [.25, .05, .1], 14, .07, R); }   // 구석에 난 이끼·잡초
}

// ───── 소품 ─────
export function jar(s, x, y, z, r) { s.lathe('jar', x, y, z, [[r * .62, 0], [r * .9, r * .6], [r, r * 1.2], [r * .92, r * 1.75], [r * .66, r * 2.1], [r * .72, r * 2.18], [r * .7, r * 2.22]], 14); s.lathe('jar', x, y + r * 2.2, z, [[r * .78, 0], [r * .76, r * .1], [r * .2, r * .22], [r * .14, r * .34], [0, r * .36]], 14); }
export function bike(s, x, y, z, m) {
    const r = .31; for (const o of [-.5, .5]) { for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283, b = (k + 1) / 16 * 6.283; s.tube('tire', [x + o + Math.cos(a) * r, y + r + Math.sin(a) * r, z], [x + o + Math.cos(b) * r, y + r + Math.sin(b) * r, z], .02, 5); if (k % 2) s.tube('steel', [x + o, y + r, z], [x + o + Math.cos(a) * r, y + r + Math.sin(a) * r, z], .003, 3); } }
    const A = [x - .5, y + r, z], B = [x + .5, y + r, z], C = [x - .06, y + .3, z], D = [x - .2, y + .78, z], E = [x + .38, y + .8, z]; for (const [p, q] of [[A, C], [A, D], [C, D], [C, E], [D, E], [E, B]]) s.tube(m, p, q, .017, 6);
    s.tube('steel', E, [x + .34, y + .98, z], .013, 5); s.tube('dark', [x + .3, y + .99, z - .24], [x + .3, y + .99, z + .24], .013, 5); s.box('dark', x - .33, y + .84, z - .06, x - .1, y + .88, z + .06); s.tube('steel', D, [x - .21, y + .85, z], .012, 5); s.box('steel', x + .5, y + .7, z - .15, x + .78, y + .72, z + .15); for (const q of [-.15, .15]) s.box('steel', x + .5, y + .7, z + q - .005, x + .78, y + .9, z + q + .005);
}
export function chair(s, x, y, z, m) { s.box(m, x - .21, y + .4, z - .21, x + .21, y + .44, z + .21); s.box(m, x - .21, y + .5, z - .22, x + .21, y + .84, z - .19); for (const a of [-.18, .18]) for (const b of [-.18, .18]) s.tube(m, [x + a, y + .4, z + b], [x + a * 1.2, y, z + b * 1.2], .018, 5); }
const CLOTH = ['cloth_white', 'cloth_white', 'cloth_red', 'cloth_blue', 'cloth_pink', 'cloth_mint', 'cloth_yellow', 'dark'];
/** 줄에 널린 빨래. 옷은 어깨가 넓고 아래가 물결친다 */
export function hang(s, x0, x1, y, z, R, pick, fill = .9) {
    s.tube('wire', [x0 - .3, y, z], [x1 + .3, y, z], .005, 4);
    for (let x = x0; x < x1 - .4;) { const kind = R(), w = kind < .45 ? .5 + R() * .12 : kind < .75 ? .34 + R() * .1 : .7 + R() * .5, h = kind < .45 ? .55 + R() * .15 : kind < .75 ? .5 + R() * .35 : .8 + R() * .3; if (R() < fill) cloth(s, pick(CLOTH), x, y, z, w, h, kind < .45, R); x += w + .05 + R() * .12; }
}
function cloth(s, m, x, y, z, w, h, shirt, R) {
    const n = 8, p = R() * 6, off = (i, v) => z + Math.sin(i * 1.7 + p) * .025 * v; const col = (i, v) => { const t = i / n; return [x + t * w, y - v * h, off(i, v)]; };
    for (let i = 0; i < n; i++) { const c = shirt && (i === 0 || i === n - 1) ? .45 : 1; s.quad(m, col(i, c), col(i + 1, c), col(i + 1, 0), col(i, 0), [[0, 1], [1, 1], [1, 0], [0, 0]], { age: .1 }); }
}
function laundry(s, x, y, z, R, pick) { for (const q of [-.45, .45]) { s.tube('steel', [x + q, y, z - .22], [x + q, y + .95, z + .2], .009, 4); s.tube('steel', [x + q, y, z + .22], [x + q, y + .95, z - .2], .009, 4); } for (const q of [-.2, -.07, .07, .2]) { s.tube('steel', [x - .45, y + .95, z + q], [x + .45, y + .95, z + q], .005, 4); if (R() < .8) cloth(s, pick(CLOTH), x - .4 + R() * .1, y + .95, z + q, .45 + R() * .3, .35 + R() * .35, R() < .4, R); } }
/** 난간에 걸친 이불: 주름과 줄무늬, 아랫단이 들쭉날쭉 */
function quilt(s, x, y, z, f, R, pick) { const w = 1.1 + R() * .5, h = .6 + R() * .3, n = 14, a = pick(['cloth_pink', 'cloth_mint', 'cloth_blue', 'cloth_white']), b = pick(['cloth_white', 'cloth_yellow', 'cloth_red', 'cloth_white']), p = R() * 6, W = i => Math.sin(i * 1.3 + p) * .022 + Math.sin(i * .5 + p) * .015 + .03; for (let i = 0; i < n; i++) for (let j = 0; j < 5; j++) { const P = (q, r) => [x + q / n * w + Math.sin(r * 2 + p) * .012, y + .03 - r / 5 * h * (1 + Math.sin(q * .6 + p) * .06), z + f * (W(q) * (.35 + r / 5) + .012)]; s.quad(i % 4 === 1 || j === 4 ? b : a, P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j), [[0, 1], [1, 1], [1, 0], [0, 0]], { n: [0, .15, f], age: .1, occ: .12 * (Math.sin(i * 1.3 + p) + 1) }); } s.box(a, x, y + .02, Math.min(z, z - f * .22), x + w, y + .055, Math.max(z, z - f * .22) + .01); }
function aircon(s, x, y, R, old) { const m = old ? 'sash_yellowed' : 'ac_unit'; s.box(m, x - .4, y + .08, .16, x + .4, y + .66, .46); const F = (r0, r1, z, m) => { for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283, b = (k + 1) / 16 * 6.283, P = (w, r) => [x - .1 + Math.cos(w) * r, y + .37 + Math.sin(w) * r, z]; s.quad(m, P(a, r1), P(b, r1), P(b, r0), P(a, r0), [[0, 0], [1, 0], [1, 1], [0, 1]], { n: [0, 0, 1] }); } }; F(.002, .24, .463, 'pvc_grey'); F(.24, .255, .468, m); F(.0, .06, .47, m); for (let k = 0; k < 8; k++) s.box(m, x - .33, y + .16 + k * .055, .466, x + .13, y + .166 + k * .055, .47); s.box('dark', x + .2, y + .2, .461, x + .34, y + .23, .464); for (const q of [-.33, .33]) { s.box('rust', x + q - .02, y + .04, 0, x + q + .02, y + .08, .5); s.tube('rust', [x + q, y - .25, .02], [x + q, y + .05, .44], .013, 4); } s.tube('foam', [x + .4, y + .3, .3], [x + .58, y + .5, .08], .022, 6); s.tube('foam', [x + .58, y + .5, .08], [x + .58, y + 1.0, .06], .022, 6); }
function dish(s, x, y, z, r) { const seg = 14, c = norm([.25, .55, .8]), a = norm([c[2], 0, -c[0]]), b = [c[1] * a[2] - c[2] * a[1], c[2] * a[0] - c[0] * a[2], c[0] * a[1] - c[1] * a[0]], P = (q, w, h) => [0, 1, 2].map(i => [x, y, z][i] + a[i] * Math.cos(w) * q + b[i] * Math.sin(w) * q + c[i] * h); for (const [r0, r1, h0, h1] of [[0, r * .55, -.0, r * .08], [r * .55, r, r * .08, r * .26]]) for (let k = 0; k < seg; k++) { const w = k / seg * 6.283, v = (k + 1) / seg * 6.283; s.quad('sash_white', P(r1, w, h1), P(r1, v, h1), P(r0 + .001, v, h0), P(r0 + .001, w, h0), [[0, 0], [1, 0], [1, 1], [0, 1]], { age: .5 }); } s.tube('steel', P(r * .95, 4.7, r * .24), P(0, 0, r * .95), .008, 4); s.box('dark', ...P(0, 0, r * .95).map(v => v - .03), ...P(0, 0, r * .95).map(v => v + .03)); s.tube('steel', [x, y, z], [x, y - .1, z - .2], .015, 5); }
function yagi(s, x, y, z, h, R) { s.tube('steel', [x, y, z], [x, y + h, z], .017, 5); const a = R() * .8 - .4, c = Math.cos(a), d = Math.sin(a); for (const t of [h - .08, h - .65]) { s.tube('steel', [x - c * .7, y + t, z - d * .7], [x + c * .7, y + t, z + d * .7], .01, 4); for (let k = 0; k < 9; k++) { const q = -.65 + k * .16, w = .34 - k * .02; s.tube('steel', [x + c * q - d * w, y + t, z + d * q + c * w], [x + c * q + d * w, y + t, z + d * q - c * w], .005, 3); } } }
/** 무동력 환풍기: 날개가 겹친 둥근 터빈 */
function turbine(s, x, y, z, rusty) { const m = rusty ? 'rust' : 'steel'; s.lathe(m, x, y, z, [[.13, 0], [.13, .22]], 12); const n = 22, J = 8; for (let k = 0; k < n; k++) for (let j = 0; j < J; j++) { const at = (jj, o) => { const t = jj / J * 3.14159, w = (k + o) / n * 6.283 + Math.sin(t) * .35, r = .06 + Math.sin(t) * (.2 + o * .035); return [x + Math.cos(w) * r, y + .22 + (1 - Math.cos(t)) * .17, z + Math.sin(w) * r]; }; s.quad(m, at(j, 0), at(j + 1, 0), at(j + 1, .95), at(j, .95), [[0, 0], [0, 1], [1, 1], [1, 0]]); } s.lathe(m, x, y + .55, z, [[.08, 0], [.05, .03], [0, .035]], 10); }
export const LENGTH = L, NORTH = NZ, ROOF_Y = ROOF, CENTER = CX, TOWER_Z = tzOf();
function tzOf() { return NZ - DIM.tower; }
