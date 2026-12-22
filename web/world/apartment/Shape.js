// 재질별로 정점을 모으는 작은 형상 도구. 정점 = 위치3 법선3 uv2 노후도 가림
export class Shape {
    constructor() { this.parts = new Map(); this.detail = false; this.zone = ''; this.age = .75; this.occ = 0; }
    bucket(m) {
        const k = `${m}|${this.detail ? 1 : 0}|${this.zone}`;
        let p = this.parts.get(k);
        if (!p) this.parts.set(k, p = { material: m, detail: this.detail, v: [], i: [], n: 0 });
        return p;
    }
    /** 사각형 a→b→c→d. uv는 네 모서리, occ는 값 하나 또는 네 개 */
    quad(m, a, b, c, d, uv, o = {}) {
        const face = cross(sub(b, a), sub(d, a));
        if (o.n && face[0] * o.n[0] + face[1] * o.n[1] + face[2] * o.n[2] < 0) { [b, d] = [d, b]; uv = [uv[0], uv[3], uv[2], uv[1]]; }
        const p = this.bucket(m), n = o.n ?? norm(face), age = o.age ?? this.age, occ = o.occ ?? (this.shade ? [a, b, c, d].map(q => this.shade(q)) : this.occ);
        [a, b, c, d].forEach((q, k) => p.v.push(q[0], q[1], q[2], n[0], n[1], n[2], uv[k][0], uv[k][1], age, Array.isArray(occ) ? occ[k] : occ));
        p.i.push(p.n, p.n + 1, p.n + 2, p.n, p.n + 2, p.n + 3); p.n += 4;
    }
    /** 축 정렬 상자. o.top: v를 윗변에서 잰다(물때가 위에서 흐름), o.skip: 빼는 면 '-y' 등, o.uv0: 가로 시작 */
    box(m, x0, y0, z0, x1, y1, z1, o = {}) {
        const s = o.skip ?? '', u0 = o.uv0 ?? 0, V = y => o.vTop !== undefined ? o.vTop - y : o.top ? y1 - y : y, q = (f, ...r) => { if (!s.includes(f)) this.quad(m, ...r, o); };
        const side = (a, b, l0, l1) => [[l0 + u0, V(y0)], [l1 + u0, V(y0)], [l1 + u0, V(y1)], [l0 + u0, V(y1)]];
        q('+z', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], side(0, 0, x0, x1));
        q('-z', [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], side(0, 0, x1, x0));
        q('+x', [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], side(0, 0, z1, z0));
        q('-x', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], side(0, 0, z0, z1));
        q('+y', [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]);
        q('-y', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
    }
    /** z 평면 벽 + 구멍들. f=+1 남쪽(+z)을 봄. depth 만큼 안쪽으로 옆면을 만든다 */
    wall(m, x0, x1, y0, y1, z, f, holes, depth, o = {}) {
        const xs = [...new Set([x0, x1, ...holes.flatMap(h => [h[0], h[1]])])].sort((a, b) => a - b), ys = [...new Set([y0, y1, ...(o.cuts ?? []), ...holes.flatMap(h => [h[2], h[3]])])].filter(y => y >= y0 && y <= y1).sort((a, b) => a - b), top = o.vTop ?? y1;
        for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
            const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
            if (holes.some(h => cx > h[0] && cx < h[1] && cy > h[2] && cy < h[3])) continue;
            const [a, b] = f > 0 ? [xs[i], xs[i + 1]] : [xs[i + 1], xs[i]], u = o.uv0 ?? 0, lo = ys[j], hi = ys[j + 1], oc = o.shade ? [o.shade(lo), o.shade(lo), o.shade(hi), o.shade(hi)] : this.occ;
            this.quad(m, [a, lo, z], [b, lo, z], [b, hi, z], [a, hi, z], [[a + u, top - lo], [b + u, top - lo], [b + u, top - hi], [a + u, top - hi]], { occ: oc });
        }
        for (const [a, b, c, d] of holes) { const zi = z - f * depth, [n0, n1] = [Math.min(z, zi), Math.max(z, zi)], r = o.reveal ?? m;
            for (const [p, n] of [[[a, a], [1, 0, 0]], [[b, b], [-1, 0, 0]]]) this.quad(r, [p[0], c, n0], [p[0], c, n1], [p[0], d, n1], [p[0], d, n0], [[0, .4], [depth, .4], [depth, 0], [0, 0]], { n });
            if (d < y1 - 1e-6) this.quad(r, [a, d, n0], [b, d, n0], [b, d, n1], [a, d, n1], [[a, 0], [b, 0], [b, .1], [a, .1]], { n: [0, -1, 0] });
            if (c > y0 + 1e-6) this.quad(r, [a, c, n0], [b, c, n0], [b, c, n1], [a, c, n1], [[a, 0], [b, 0], [b, .1], [a, .1]], { n: [0, 1, 0] });
        }
    }
    /** 솜이 든 것(이불·베개·방석): 가장자리가 둥글고 윗면에 잔주름이 진다 */
    soft(m, x0, y0, z0, x1, y1, z1, seed = 0) {
        const nx = Math.max(6, Math.min(16, (x1 - x0) / .12 | 0)), nz = Math.max(6, Math.min(16, (z1 - z0) / .12 | 0)), h = y1 - y0, r = Math.min(.12, (x1 - x0) / 3, (z1 - z0) / 3);
        const at = (i, j) => { const u = i / nx, v = j / nz, x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * v, e = Math.min(x - x0, x1 - x, z - z0, z1 - z), k = Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, e / r)) ** 2)); return [x, y0 + h * k * (.86 + .1 * Math.sin(x * 17 + z * 6 + seed) * Math.sin(z * 13 + seed * 2) + .06 * Math.sin(x * 31 - z * 23)), z]; };
        const p = this.bucket(m), W = nx + 1;
        for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const q = at(i, j), n = norm(cross(sub(at(i, Math.min(nz, j + 1)), at(i, Math.max(0, j - 1))), sub(at(Math.min(nx, i + 1), j), at(Math.max(0, i - 1), j)))); p.v.push(...q, ...n, q[0], q[2], this.age, this.shade ? this.shade(q) : this.occ); }
        for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const o = p.n + j * W + i; p.i.push(o, o + W, o + W + 1, o, o + W + 1, o + 1); } p.n += W * (nz + 1);
    }
    tube(m, a, b, r, seg = 6, r2 = r) {
        const d = norm(sub(b, a)), s = norm(cross(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), t = cross(d, s), L = Math.hypot(...sub(b, a));
        const at = (p, k, q) => { const w = k / seg * 6.28319, c = Math.cos(w), e = Math.sin(w); return [[p[0] + (s[0] * c + t[0] * e) * q, p[1] + (s[1] * c + t[1] * e) * q, p[2] + (s[2] * c + t[2] * e) * q], [s[0] * c + t[0] * e, s[1] * c + t[1] * e, s[2] * c + t[2] * e]]; };
        const p = this.bucket(m);
        for (let k = 0; k <= seg; k++) for (const [e, q, v] of [[a, r, 0], [b, r2, L]]) { const [x, n] = at(e, k, q); p.v.push(...x, ...n, k / seg * r * 6.28, v, this.age, this.shade ? this.shade(x) : this.occ); }
        for (let k = 0; k < seg; k++) { const o = p.n + k * 2; p.i.push(o, o + 3, o + 1, o, o + 2, o + 3); }
        p.n += (seg + 1) * 2;
    }
    lathe(m, x, y, z, prof, seg = 12) {
        const p = this.bucket(m);
        prof.forEach(([r, h], j) => {
            const a = prof[Math.max(0, j - 1)], b = prof[Math.min(prof.length - 1, j + 1)], dr = b[0] - a[0], dh = b[1] - a[1], l = Math.hypot(dr, dh) || 1;
            for (let k = 0; k <= seg; k++) { const w = k / seg * 6.28319, c = Math.cos(w), s = Math.sin(w); p.v.push(x + c * r, y + h, z + s * r, c * dh / l, -dr / l, s * dh / l, k / seg, h, this.age, this.shade ? this.shade([x + c * r, y + h, z + s * r]) : this.occ); }
        });
        for (let j = 0; j + 1 < prof.length; j++) for (let k = 0; k < seg; k++) { const o = p.n + j * (seg + 1) + k, q = o + seg + 1; p.i.push(o, q, q + 1, o, q + 1, o + 1); }
        p.n += prof.length * (seg + 1);
    }
    /** 잎 뭉치: 작은 접힌 잎 수백 장. 법선은 덩어리 바깥쪽이라 부드럽게 음영진다 */
    leaves(m, c, rad, n, size, R) {
        const p = this.bucket(m);
        for (let i = 0; i < n; i++) {
            let d; do d = [R() * 2 - 1, R() * 2 - 1, R() * 2 - 1]; while (Math.hypot(...d) > 1);
            const k = Math.hypot(...d) || .1, out = .55 + .45 * Math.cbrt(k), q = [c[0] + d[0] / k * rad[0] * out * k ** .4, c[1] + d[1] / k * rad[1] * out * k ** .4, c[2] + d[2] / k * rad[2] * out * k ** .4];
            const a = norm([R() - .5, R() * .6 - .5, R() - .5]), b = norm(cross(a, [R() - .5, 1, R() - .5])), s = size * (.6 + R() * .8), w = s * .45, nn = norm([d[0] / k + (R() - .5) * .7, d[1] / k * .8 + .35, d[2] / k + (R() - .5) * .7]), oc = Math.min(.8, .75 * (1 - k ** .4) + .25 * (1 - (d[1] + 1) / 2) + .1);
            for (const [u, v] of [[0, 0], [.5, 1], [1, 0], [.5, -1]]) p.v.push(q[0] + a[0] * u * s + b[0] * v * w, q[1] + a[1] * u * s + b[1] * v * w, q[2] + a[2] * u * s + b[2] * v * w, ...nn, u * .3, v * .3, .2, oc + 2);
            p.i.push(p.n, p.n + 1, p.n + 2, p.n, p.n + 2, p.n + 3); p.n += 4;
        }
    }
    build(scene, material, prefix, offset = [0, 0, 0]) {
        const b = BABYLON, e = scene.getEngine(), out = [];
        for (const [k, { material: id, detail, v, i, n }] of this.parts) {
            const p = new Float32Array(n * 3), nn = new Float32Array(n * 3), uv = new Float32Array(n * 2), c = new Float32Array(n * 2);
            for (let j = 0; j < n; j++) { const o = j * 10; for (let q = 0; q < 3; q++) { p[j * 3 + q] = v[o + q] + offset[q]; nn[j * 3 + q] = v[o + 3 + q]; } uv[j * 2] = v[o + 6]; uv[j * 2 + 1] = v[o + 7]; c[j * 2] = v[o + 8]; c[j * 2 + 1] = v[o + 9]; }
            const m = new b.Mesh(prefix + '/' + k, scene);
            m.setVerticesData('position', p); m.setVerticesData('normal', nn);
            m.setVerticesBuffer(new b.VertexBuffer(e, uv, 'uv', { size: 2 })); m.setVerticesBuffer(new b.VertexBuffer(e, c, 'color', { size: 2 }));
            m.setIndices(n > 65535 ? new Uint32Array(i) : new Uint16Array(i));
            m.material = material(id); m.isPickable = false; m.metadata = { cityStatic: true, cityDetail: detail }; m.freezeWorldMatrix();
            out.push(m);
        }
        return out;
    }
}
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
