// 동 앞뒤 마당: 화단, 웃자란 나무, 주차장, 분리수거장, 평상, 경비 초소
import { Shape } from './Shape.js';
import { random } from './Paint.js';
import { LENGTH as L, NORTH as NZ, CENTER as CX, TOWER_Z, bike, chair, hang, jar } from './Apartment.js';

export function buildGrounds(seed = 77) {
    const s = new Shape(), R = random(seed), pick = a => a[R() * a.length | 0], mix = (a, b) => a + R() * (b - a), yes = p => R() < p;
    s.age = .6;
    const flat = (m, x0, z0, x1, z1, y, o = {}) => s.quad(m, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [[x0, z1], [x1, z1], [x1, z0], [x0, z0]], o);
    const text = (cell, a, b, h0, h1, z, f, m = 'apt_text') => { const [c, r, w, h] = cell, [p, q] = f > 0 ? [a, b] : [b, a]; s.quad(m, [p, h0, z], [q, h0, z], [q, h1, z], [p, h1, z], [[c / 16, (r + h) / 16], [(c + w) / 16, (r + h) / 16], [(c + w) / 16, r / 16], [c / 16, r / 16]], { age: .2 }); };
    s.zone = 'ground'; flat('apt_asphalt', -60, -130, L + 60, 70, 0); s.zone = 'far'; flat('ground_far', -700, -700, 780, 700, -.06);
    // 멀리: 같은 시기에 지은 비슷한 동들
    for (const [x, z, w, d, h] of [[-160, -60, 80, 12, 34], [-160, -108, 80, 12, 34], [-150, 20, 13, 70, 34], [120, -46, 80, 12, 34], [122, 4, 80, 12, 34], [118, -100, 80, 12, 39], [-70, -170, 80, 12, 39], [30, -165, 80, 12, 39], [130, -180, 80, 12, 39], [-10, 95, 60, 14, 12], [60, 100, 40, 16, 15], [110, 90, 50, 14, 11], [-90, 100, 60, 14, 14], [-40, 190, 80, 12, 42], [70, 210, 80, 12, 42], [190, 160, 80, 12, 42]]) { s.box('context_building', x, 0, z, x + w, h, z + d, { skip: '-y+y' }); s.box('ctx_concrete', x - .2, h, z - .2, x + w + .2, h + 1, z + d + .2, { skip: '-y' }); }
    // 남쪽: 화단 → 보도 → 주차
    const bed = (x0, x1, z0, z1) => { s.zone = 'bed' + (x0 / 30 | 0); s.box('curb_granite', x0, 0, z0, x1, .16, z0 + .14); s.box('curb_granite', x0, 0, z1 - .14, x1, .16, z1); s.box('curb_granite', x0, 0, z0, x0 + .14, .16, z1); s.box('curb_granite', x1 - .14, 0, z0, x1, .16, z1); flat('soil', x0 + .1, z0 + .1, x1 - .1, z1 - .1, .12); };
    bed(0, CX - 3.2, .1, 5); bed(CX + 3.2, L, .1, 5); s.zone = 'walk'; s.box('sidewalk_block', -6, 0, 5, L + 6, .13, 6.9); s.box('curb_granite', -6, 0, 6.9, L + 6, .14, 7.05);
    bed(1, CX - 3.4, NZ - 4.2, NZ - .1); bed(CX + 3.4, L - 1, NZ - 4.2, NZ - .1);
    // 낮은 초록 철책
    const fence = (x0, x1, z) => { s.zone = 'fence' + z; for (let x = x0; x <= x1 + .01; x += 1.8) s.tube('fence', [x, .1, z], [x, .75, z], .022, 5); s.tube('fence', [x0, .7, z], [x1, .7, z], .02, 5); s.tube('fence', [x0, .35, z], [x1, .35, z], .015, 5); };
    fence(.4, CX - 3.6, 4.85); fence(CX + 3.6, L - .4, 4.85); fence(1.4, CX - 3.8, NZ - 4.05); fence(CX + 3.8, L - 1.4, NZ - 4.05);
    // 회양목·철쭉 줄과 잡초
    for (const [a, b, z] of [[.8, CX - 3.8, 4.3], [CX + 3.8, L - .8, 4.3], [1.6, CX - 4, NZ - 3.5], [CX + 4, L - 1.6, NZ - 3.5]]) for (let x = a; x < b; x += .8) { s.zone = 'hedge' + (x / 20 | 0) + z; s.leaves(yes(.85) ? 'leaf_dark' : 'leaf_mid', [x, .5, z + mix(-.1, .1)], [.52, mix(.38, .5), .42], 110, .085, R); }
    for (let i = 0; i < 260; i++) { const n = yes(.55), x = mix(1.5, L - 1.5), z = n ? mix(NZ - 3, NZ - .4) : mix(.5, 3.7); if (Math.abs(x - CX) < 4) continue; s.zone = 'weed' + (x / 20 | 0); s.leaves(pick(['leaf_mid', 'leaf_light', 'leaf_dry', 'leaf_dark']), [x, .22, z], [.22, .14, .2], 16, .1, R); }
    // 나무: 관리 안 돼 4~6층까지 웃자랐다
    const tree = (x, z, h, r, leaf, n, lean = 0) => { s.zone = 'tree' + (x / 14 | 0) + (z > 0 ? 's' : 'n'); const top = [x + lean, h * .72, z + mix(-.3, .3)]; s.tube('bark', [x, 0, z], [x + lean * .4, h * .35, z], .17 + h * .009, 9, .13 + h * .006); s.tube('bark', [x + lean * .4, h * .35, z], top, .13 + h * .006, 8, .05);
        const k = 9 + (h | 0) * .5 | 0; for (let i = 0; i < k; i++) { const t = .3 + .7 * i / (k - 1), a = i * 2.4 + R(), q = r * (1.05 - .55 * Math.abs(t - .55) * 1.6) * (i === k - 1 ? .1 : 1), c = [x + lean * t + Math.cos(a) * q * .62, h * t, z + Math.sin(a) * q * .62]; s.tube('bark', [x + lean * t * .9, h * (t - .12), z], c, .05, 5, .015); s.leaves(leaf, c, [r * .74, r * .56, r * .74], n / k * 2.3 | 0, .2, R); } };
    for (const [x, h, r, l] of [[5, 13, 2.7, 'leaf_mid'], [12.5, 10, 2.3, 'leaf_dark'], [20, 14.5, 2.9, 'leaf_mid'], [28, 9, 2.4, 'leaf_light'], [50, 12, 2.6, 'leaf_mid'], [58, 15, 3, 'leaf_dark'], [66, 10, 2.4, 'leaf_mid'], [74, 12.5, 2.6, 'leaf_light']]) tree(x, 2.4, h, r, l, 1500, mix(-.5, .5));
    for (const [x, h, r] of [[4, 12, 2.4], [10.5, 15, 2.7], [17, 11, 2.3], [24, 16, 2.8], [31, 12.5, 2.4], [49, 14, 2.6], [56, 11, 2.3], [63, 16.5, 2.9], [70, 12, 2.4], [77, 14, 2.5]]) tree(x, NZ - 2.4, h, r, yes(.75) ? 'leaf_dark' : 'leaf_mid', 1500, mix(-.4, .4));
    for (let i = 0; i < 9; i++) tree(-2 + i * 11 + mix(-1.5, 1.5), 27 + mix(-.5, .5), mix(9, 14), mix(2.4, 3), pick(['leaf_mid', 'leaf_dark']), 1000);
    // 주차선과 바닥 땜질
    s.zone = 'line'; const line = (x0, z0, x1, z1) => flat('paint_white', x0, z0, x1, z1, .012, { age: .9 });
    for (let x = 1; x <= L - 1; x += 2.35) { line(x - .05, 7.4, x + .05, 12.2); line(x - .05, NZ - 17, x + .05, NZ - 12.2); } line(1, 7.35, L - 1, 7.45); line(1, NZ - 17.05, L - 1, NZ - 16.95);
    for (let i = 0; i < 9; i++) { const x = mix(2, L - 8), z = yes(.5) ? mix(12.5, 17) : mix(NZ - 11.5, NZ - 6); flat('ground_far', x, z, x + mix(1.5, 6), z + mix(.7, 1.6), .006); } for (const [x, z] of [[14, 15], [47, 14.4], [66, NZ - 9], [22, NZ - 8]]) s.lathe('grate_iron', x, .012, z, [[.38, 0], [0, .004]], 20);
    // 담장과 바깥 가로수 그늘
    s.zone = 'wall'; for (let k = 0; k < 6; k++) s.box('apt_wall', -12 + k * 18, 0, 29.5, 6 + k * 18, 1.9, 29.7, { top: true }); s.box('concrete_raw', -12, 1.9, 29.42, 96, 2.0, 29.78);
    // 가로등
    for (const [x, z, d] of [[9, 7.3, 1], [33, 7.3, 1], [57, 7.3, 1], [15, NZ - 5, -1], [64, NZ - 5, -1]]) { s.zone = 'lamp' + x; s.tube('fence', [x, 0, z], [x, 4.6, z], .07, 8, .045); s.tube('fence', [x, 4.5, z], [x, 4.8, z + d * .9], .035, 6); s.lathe('foam', x, 4.62, z + d * 1.0, [[.02, 0], [.17, .04], [.19, .13], [.05, .2], [0, .2]], 12); }
    // ── 분리수거장(서쪽 끝 북측) ──
    s.zone = 'recycle'; { const x = -5.5, z = NZ - 8; for (const a of [0, 4.6]) for (const b of [0, 2.4]) s.tube('steel', [x + a, 0, z + b], [x + a, 2.5 - b * .12, z + b], .04, 6); s.box('sandwich_blue', x - .3, 2.42, z - .3, x + 4.9, 2.5, z + 2.8); s.occ = .35;
        for (let k = 0; k < 4; k++) { const a = x + .55 + k * 1.15; for (const q of [[-.45, -.45], [.45, -.45], [-.45, .45], [.45, .45]]) s.tube('steel', [a + q[0], 0, z + .7 + q[1]], [a + q[0], 1.15, z + .7 + q[1]], .018, 5); s.box('sack', a - .43, .12, z + .27, a + .43, mix(.85, 1.05), z + 1.13); for (let j = 0; j < 12; j++) { const m = pick(['cloth_white', 'plastic_blue', 'cloth_mint', 'wood_old', 'steel', 'plastic_red']), px = a + mix(-.3, .3), pz = z + .7 + mix(-.3, .3), h = mix(.9, 1.15); s.tube(m, [px, h, pz], [px + mix(-.12, .12), h + mix(.02, .2), pz + mix(-.12, .12)], .045, 7); } }
        s.occ = 0; for (let k = 0; k < 9; k++) { const w = mix(.25, .5), h = mix(.12, .35); s.box('wood_old', x + 3.2 + (k % 3) * .3, .02 + (k / 3 | 0) * .2, z + 1.9, x + 3.2 + (k % 3) * .3 + w, .02 + (k / 3 | 0) * .2 + h, z + 1.9 + w); }
        text([0, 15, 8, 1], x + .4, x + 4.2, 1.9, 2.3, z - .05, -1); for (let k = 0; k < 3; k++) { const a = x + 5.6 + k * .62; s.box('bin', a, .08, z + .2, a + .5, .95, z + .72); s.box('dark', a - .02, .95, z + .17, a + .52, 1.02, z + .76); }
        s.box('fence', x + 7.8, 0, z + .1, x + 8.9, 1.55, z + .95); s.box('fence', x + 7.75, 1.55, z + .05, x + 8.95, 1.66, z + 1); text([0, 14, 4, 1], x + 7.95, x + 8.75, 1.05, 1.3, z + .09, -1); s.box('dark', x + 8, 1.36, z + .085, x + 8.7, 1.48, z + .1);
        s.box('mat_yellow', x + 9.6, .1, z + .3, x + 11.5, .42, z + 1.1); s.box('mat_yellow', x + 9.6, .42, z + .9, x + 11.5, .85, z + 1.12); for (const q of [9.5, 11.4]) s.box('mat_yellow', x + q, .1, z + .28, x + q + .2, .62, z + 1.1);   // 버려진 소파
        for (let k = 0; k < 7; k++) { const a = x + 12 + (k % 4) * .5 + mix(-.1, .1), b = z + .5 + (k / 4 | 0) * .45; s.lathe(k % 3 ? 'cloth_white' : 'sack', a, 0, b, [[.16, 0], [.25, .12], [.24, .3], [.1, .44], [.03, .47], [.08, .55]], 9); } }
    // ── 평상과 사람 자리(나무 그늘, 현관 옆) ──
    s.zone = 'rest'; { const x = CX + 5.2, z = NZ - 5.6; s.box('wood_old', x, .34, z, x + 2.4, .42, z + 1.7); s.box('mat_yellow', x + .06, .42, z + .06, x + 2.34, .435, z + 1.64); for (const a of [.1, 2.3]) for (const b of [.1, 1.6]) s.box('wood_old', x + a - .05, 0, z + b - .05, x + a + .05, .34, z + b + .05); s.lathe('basin_red', x + .8, .435, z + .8, [[.17, 0], [.24, .13], [.26, .14], [.22, .12], [0, .03]], 14); for (let k = 0; k < 12; k++) s.tube('leaf_mid', [x + .8 + mix(-.13, .13), .48, z + .8 + mix(-.13, .13)], [x + .8 + mix(-.2, .2), .62, z + .8 + mix(-.2, .2)], .012, 4); s.box('wood_old', x + 1.6, .435, z + .4, x + 1.95, .47, z + .75); chair(s, x + 3.1, 0, z + .4, 'plastic_blue'); chair(s, x + 3.8, 0, z + .9, 'foam'); chair(s, x - .5, 0, z + 1.1, 'plastic_red'); }
    // 자전거 거치대
    s.zone = 'bikes'; { const x = CX - 10.5, z = NZ - 5.4; s.tube('steel', [x - .8, .35, z + .3], [x + 6, .35, z + .3], .02, 5); for (let k = 0; k < 6; k++) if (k !== 3) bike(s, x + k * 1.15, 0, z + mix(-.15, .15), pick(['plastic_red', 'plastic_blue', 'steel', 'rust', 'cloth_mint', 'fence'])); }
    // 게시판·주차금지 물통·현수막
    s.zone = 'sign'; { const x = CX - 4.6, z = TOWER_Z - 1.2; for (const q of [0, 1.5]) s.tube('steel', [x - q, 0, z], [x - q, 2, z], .03, 6); s.box('sash_silver', x - 1.5, .9, z - .04, x, 1.95, z + .04); for (const q of [.1, .8]) text([8, 14, 4, 2], x - 1.45 + q, x - .8 + q, 1.05, 1.8, z - .045, -1);
        for (const a of [CX - 1.4, CX + 3.4]) { s.lathe('plastic_blue', a, 0, NZ - 11, [[.14, 0], [.17, .36], [.18, .38]], 12); s.tube('steel', [a, 0, NZ - 11], [a, .9, NZ - 11], .012, 5); text([12, 14, 4, 1], a - .24, a + .24, .62, .82, NZ - 11.02, -1); }
        text([0, 13, 16, 1], 18, 27, 2.1, 2.8, 29.38, -1, 'apt_banner'); for (const a of [18, 27]) s.tube('wood_old', [a, 0, 29.36], [a, 3, 29.36], .03, 6); }
    // 1층 앞 장독과 텃밭
    s.zone = 'garden'; for (let k = 0; k < 5; k++) jar(s, 7.6 + k * .7, .12, .9 + (k % 2) * .3, mix(.2, .3)); for (let k = 0; k < 9; k++) { const x = 60 + k * .55; s.leaves('leaf_light', [x, .32, 1], [.24, .16, .3], 60, .12, R); s.tube('wood_old', [x, .1, 1], [x, 1.2, 1], .01, 4); s.leaves('leaf_mid', [x, .75, 1], [.17, .4, .17], 60, .1, R); }
    for (const x of [69.6, 73.6]) s.tube('steel', [x, .1, 1.1], [x, 1.9, 1.1], .02, 5); hang(s, 69.9, 73.3, 1.85, 1.1, R, pick);
    return s;
}
/** 차 자리 [x, z, yaw, 색]: 이중주차 포함 */
export function parking(seed = 5) {
    const R = random(seed), out = [], c = () => ['#dcdcd8', '#dcdcd8', '#a9adb0', '#17181a', '#17181a', '#6d7277', '#243a66', '#7a1f1c'][R() * 8 | 0];
    for (let k = 0; k < 33; k++) { const x = 2.2 + k * 2.35; if (R() < .72) out.push([x, 9.9, R() < .75 ? Math.PI : 0, c()]); if (R() < .8) out.push([x, NZ - 14.6, R() < .75 ? 0 : Math.PI, c()]); }
    for (const x of [8, 19.6, 25, 52, 63.5]) out.push([x, 13.6, Math.PI / 2, c()]);
    for (const x of [14, 28.5, 58, 70]) out.push([x, NZ - 11, -Math.PI / 2, c()]);
    return out;
}
