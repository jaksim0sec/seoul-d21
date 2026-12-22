import { homeTextures } from './HomeTextures.js';
// 구축 아파트 도장면: 창턱에서 흘러내린 빗물 자국, 균열 보수 땜질, 벗겨짐, 덧칠 얼룩을 캔버스에 그린다.
// 회색 128 = 원래 색 그대로. 월드 셰이더의 (배율 텍스처, 노멀 텍스처) 형식으로 올린다.
export function random(seed) {
    let k = seed % 2147483647;
    return () => (k = k * 16807 % 2147483647) / 2147483647;
}
const canvas = (w, h) => {
    const c = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    return [c, c.getContext('2d', { willReadFrequently: true })];
};
/** size [m] 영역을 px 로 그리는 도화지. 좌우로 이어지게 가장자리를 넘는 붓질은 반대편에도 찍는다. */
class Board {
    constructor(w, h, meters, seed) {
        [this.c, this.g] = canvas(w, h);
        this.w = w; this.h = h; this.m = meters; this.sx = w / meters[0]; this.sy = h / meters[1]; this.R = random(seed);
        this.g.fillStyle = 'rgb(128,128,128)';
        this.g.fillRect(0, 0, w, h);
    }
    wrap(draw) { for (const o of [-this.w, 0, this.w]) { this.g.save(); this.g.translate(o, 0); draw(this.g); this.g.restore(); } }
    /** 넓고 흐린 얼룩 */
    blotch(n, r0, r1, colors, a) {
        const { R } = this;
        for (let i = 0; i < n; i++) {
            const x = R() * this.w, y = R() * this.h, r = (r0 + R() * (r1 - r0)) * this.sx, c = colors[R() * colors.length | 0], k = .5 + R() * .9;
            this.wrap(g => {
                g.translate(x, y); g.scale(1, k * this.sy / this.sx);
                const f = g.createRadialGradient(0, 0, 0, 0, 0, r);
                f.addColorStop(0, `rgba(${c},${a})`); f.addColorStop(.6, `rgba(${c},${a * .6})`); f.addColorStop(1, `rgba(${c},0)`);
                g.fillStyle = f; g.fillRect(-r, -r, 2 * r, 2 * r);
            });
        }
    }
    /** y[m]에서 시작해 아래로 흐른 물때. 한 자리에서 여러 가닥이 뭉쳐 흐른다. */
    drips(n, y, len, a, color = '38,36,30', at = null) {
        const { R, sx, sy } = this;
        for (let i = 0; i < n; i++) {
            const cx = (at ? at(i) : R() * this.m[0]), k = 2 + R() * 7 | 0, strong = R() ** 2;
            for (let j = 0; j < k; j++) {
                const x = (cx + (R() - .5) * .35) * sx, w = Math.max(1, (.008 + R() ** 2 * .07) * sx), l = len * (.2 + R() * .8) * (.4 + .6 * strong) * sy, al = a * (.25 + .75 * strong) * (.4 + R() * .6), y0 = (y + R() * .02) * sy;
                this.wrap(g => {
                    const f = g.createLinearGradient(0, y0, 0, y0 + l);
                    f.addColorStop(0, `rgba(${color},${al})`); f.addColorStop(.25, `rgba(${color},${al * .8})`); f.addColorStop(1, `rgba(${color},0)`);
                    g.fillStyle = f; g.fillRect(x - w / 2, y0, w, l);
                });
            }
        }
    }
    /** 균열을 따라 퍼티·페인트로 땜질한 줄: 바탕보다 밝고 폭이 들쭉날쭉하다 */
    repair(x, y, dx, dy, light = true) {
        const { R, sx, sy } = this, pts = [[x, y]], n = 6 + R() * 10 | 0;
        for (let i = 0; i < n; i++) pts.push([pts[i][0] + dx / n + (R() - .5) * .16, pts[i][1] + dy / n + (R() - .5) * .16]);
        const tone = light ? 142 + R() * 14 : 104 + R() * 10;
        this.wrap(g => {
            g.lineJoin = g.lineCap = 'round';
            for (const [wd, col] of [[.075, `rgba(${tone},${tone},${tone - 3},.75)`], [.05, `rgba(${tone + 5},${tone + 5},${tone},.7)`], [.006, 'rgba(40,38,34,.45)']]) {
                g.strokeStyle = col; g.lineWidth = Math.max(1, wd * sx);
                g.beginPath(); pts.forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo'](a * sx, b * sy)); g.stroke();
            }
        });
    }
    /** 페인트가 일어나 콘크리트가 드러난 곳 */
    peel(n, size, y0 = 0, y1 = this.m[1]) {
        const { R, sx, sy } = this;
        for (let i = 0; i < n; i++) {
            const x = R() * this.w, y = (y0 + R() * (y1 - y0)) * sy, r = size * (.25 + R() ** 2), k = 7 + R() * 6 | 0, p = [];
            for (let j = 0; j < k; j++) { const a = j / k * 6.283, q = r * (.45 + R() * .75); p.push([Math.cos(a) * q * sx, Math.sin(a) * q * sy * .7]); }
            this.wrap(g => {
                g.translate(x, y);
                for (const [o, c] of [[2, 'rgba(50,48,44,.6)'], [0, `rgb(${94 + R() * 14},${93 + R() * 12},${90 + R() * 10})`]]) {
                    g.fillStyle = c; g.beginPath(); p.forEach(([a, b], j) => g[j ? 'lineTo' : 'moveTo'](a, b + o)); g.fill();
                }
            });
        }
    }
    /** 덧칠한 네모 자국 */
    patch(n, w0, h0) {
        const { R, sx, sy } = this;
        for (let i = 0; i < n; i++) {
            const t = 128 + (R() - .45) * 26, x = R() * this.w, y = R() * this.h, w = (.4 + R()) * w0 * sx, h = (.4 + R()) * h0 * sy;
            this.wrap(g => { g.fillStyle = `rgba(${t},${t + 1},${t},.55)`; g.fillRect(x, y, w, h); });
        }
    }
    text(str, x, y, px, color, font = '900') {
        const g = this.g; g.save(); g.translate(x * this.sx, y * this.sy); g.scale(1, this.sy / this.sx);
        g.font = `${font} ${px * this.sx}px "Noto Sans KR","Noto Sans CJK KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(str, 0, 0); g.restore();
    }
}
/** 도화지 → 월드 재질 패턴 등록 */
export function register(look, scene, name, board, tile, { rough = 128, clamp = false } = {}) {
    const b = BABYLON, { w, h } = board, src = board.g.getImageData(0, 0, w, h).data, a = new Uint8Array(src.length), n = new Uint8Array(src.length), R = random(77);
    const lum = i => src[i * 4 + 1];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, o = i * 4, g = (R() - .5) * 5;
        for (let c = 0; c < 3; c++) a[o + c] = Math.max(0, Math.min(255, src[o + c] + g));
        a[o + 3] = rough;
        const dx = lum(y * w + (x + 1) % w) - lum(y * w + (x + w - 1) % w), dy = lum(Math.min(h - 1, y + 1) * w + x) - lum(Math.max(0, y - 1) * w + x);
        n[o] = 128 - Math.max(-40, Math.min(40, dx * .5)); n[o + 1] = 128 - Math.max(-40, Math.min(40, dy * .5)); n[o + 2] = 255; n[o + 3] = 0;
    }
    const tex = data => {
        const t = new b.RawTexture(data, w, h, b.Engine.TEXTUREFORMAT_RGBA, scene, true, false, b.Texture.TRILINEAR_SAMPLINGMODE);
        t.wrapU = t.wrapV = clamp ? b.Texture.CLAMP_ADDRESSMODE : b.Texture.WRAP_ADDRESSMODE;
        t.anisotropicFilteringLevel = 8; t.gammaSpace = false;
        return t;
    };
    look.textures.set(name, { a: tex(a), n: tex(n), tile, layer: 1 });
}
export function paintTextures(look, scene, { numbers, complex }) {
    const number = numbers[0];
    const dirt = ['60,57,48', '84,80,68', '150,148,140'];
    { // 난간·창 아래 벽(높이 1.3m). 위 가장자리 = 창턱
        const p = new Board(4096, 256, [24.8, 1.3], 11), { R } = p;
        p.blotch(60, .4, 1.8, dirt, .10); p.patch(9, 1.6, .5);
        for (let i = 0; i < 11; i++) p.repair(R() * 24.8, .1 + R() * .9, (R() - .3) * 2.4, (R() - .5) * .7, R() < .8);
        p.drips(120, 0, 1.3, .62); p.drips(18, .05, 1.2, .6, '92,52,24'); p.peel(26, .1, .75, 1.3); p.peel(8, .16);
        p.g.fillStyle = 'rgba(48,45,38,.4)'; p.g.fillRect(0, 0, p.w, 4); p.g.fillStyle = 'rgba(48,45,38,.3)'; p.g.fillRect(0, p.h - 9, p.w, 9);
        register(look, scene, 'apt-band', p, [24.8, 1.3]);
    }
    { // 복도 안쪽 벽: 바닥에서 올라온 때와 긁힘
        const p = new Board(2048, 256, [12.4, 1.2], 29), { R } = p;
        p.blotch(40, .2, .9, dirt, .13); p.peel(26, .09, .8, 1.2); p.patch(5, .8, .5);
        p.g.lineWidth = 1.5;
        for (let i = 0; i < 90; i++) { const x = R() * p.w, y = (.35 + R() * .5) * p.sy; p.g.strokeStyle = `rgba(${R() < .5 ? '50,48,42' : '180,178,170'},${.15 + R() * .3})`; p.g.beginPath(); p.g.moveTo(x, y); p.g.lineTo(x + (R() - .5) * 160, y + (R() - .5) * 12); p.g.stroke(); }
        const f = p.g.createLinearGradient(0, p.h * .7, 0, p.h); f.addColorStop(0, 'rgba(40,38,32,0)'); f.addColorStop(1, 'rgba(40,38,32,.5)'); p.g.fillStyle = f; p.g.fillRect(0, 0, p.w, p.h);
        register(look, scene, 'apt-dado', p, [12.4, 1.2], { rough: 95 });
    }
    { // 큰 벽(계단실 등): 층 이음마다 땜질
        const p = new Board(2048, 2048, [15.6, 15.6], 43), { R } = p;
        p.blotch(110, .6, 3.4, dirt, .09); p.patch(16, 2, 1.4);
        for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) if (R() < .75) p.repair(R() * 15, f * 2.6 + .1, 2 + R() * 4, (R() - .5) * .15, R() < .8);
        for (let i = 0; i < 14; i++) p.repair(R() * 15, R() * 15, (R() - .5) * 2.4, .8 + R() * 2, R() < .75);
        for (let f = 0; f < 6; f++) p.drips(16, f * 2.6, 3.4, .45); p.peel(26, .24);
        register(look, scene, 'apt-wall', p, [15.6, 15.6]);
    }
    for (const no of numbers) for (const side of [0, 1]) { // 측벽: 통째로 한 장. 단지 이름과 동 번호
        const p = new Board(1024, 2048, [12.1, 33.4], 57 + side * 8 + no), { R } = p, g = p.g;
        g.fillStyle = 'rgb(40,62,56)'; g.fillRect(0, 0, p.w, 6.2 * p.sy); g.fillStyle = 'rgb(74,96,88)'; g.fillRect(0, 6.2 * p.sy, p.w, .5 * p.sy);
        g.fillStyle = 'rgb(44,64,58)'; g.fillRect(0, 28.2 * p.sy, p.w, p.h);
        p.text(complex + '아파트', 6.05, 3.2, 1.95, 'rgba(150,150,140,.95)', '700');
        p.text(String(no), 6.05, 10.4, 4.6, 'rgba(16,34,31,.93)');
        p.blotch(90, .8, 4, dirt, .10); p.patch(12, 3, 2.4);
        for (let f = 1; f < 13; f++) for (let i = 0; i < 2; i++) if (R() < .7) p.repair(R() * 9, 1.2 + f * 2.6, 2 + R() * 6, (R() - .5) * .2, R() < .85);
        for (let i = 0; i < 16; i++) p.repair(R() * 12, 2 + R() * 28, (R() - .5) * 2, 1 + R() * 3.4, R() < .8);
        p.drips(46, 0, 17, .55); p.drips(20, 6.7, 9, .42); p.drips(4, .1, 9, .4, '96,58,30'); p.peel(26, .3, 24, 33.4); p.peel(12, .3);
        const f = g.createLinearGradient(0, 30 * p.sy, 0, p.h); f.addColorStop(0, 'rgba(46,50,36,0)'); f.addColorStop(1, 'rgba(46,50,36,.6)'); g.fillStyle = f; g.fillRect(0, 0, p.w, p.h);
        register(look, scene, `apt-gable${side}-${no}`, p, [12.1, 33.4], { clamp: true });
    }
    { // 옥상 방수층: 닳은 초록, 덧바른 줄, 물 고였던 테
        const p = new Board(2048, 1024, [24, 12], 71), { R } = p, g = p.g;
        g.fillStyle = 'rgb(33,72,47)'; g.fillRect(0, 0, p.w, p.h);
        p.blotch(120, .5, 2.8, ['112,116,98', '88,104,84', '40,52,40', '24,34,26'], .4);
        for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(${22 + R() * 12},${84 + R() * 18},${52 + R() * 10},.6)`; g.fillRect(R() * p.w, R() * p.h, (1 + R() * 4) * p.sx, (.5 + R() * .6) * p.sy); }
        for (let i = 0; i < 34; i++) p.blotch(1, .3, 1.1, ['124,122,112'], .8);
        for (let i = 0; i < 15; i++) { const x = R() * p.w, y = R() * p.h, r = (.4 + R() * 1.3) * p.sx; p.wrap(q => { q.translate(x, y); q.scale(1, .5 + R() * .3); q.beginPath(); q.ellipse(0, 0, r, r * .9, 0, 0, 6.283); q.fillStyle = 'rgba(40,44,34,.3)'; q.fill(); q.lineWidth = 9; q.strokeStyle = 'rgba(96,104,84,.2)'; q.stroke(); }); }
        for (let i = 0; i < 14; i++) p.repair(R() * 24, R() * 12, (R() - .5) * 7, (R() - .5) * 2, false);
        p.peel(190, .42);
        register(look, scene, 'apt-roof', p, [24, 12], { rough: 120 });
    }
    homeTextures(look, scene, Board);
    { // 글자: 0~11행 호수판·층수, 12행 전단지, 13~15행 현수막·안내
        const p = new Board(2048, 2048, [16, 16], 91), g = p.g, { R } = p;
        g.fillStyle = '#fff'; g.fillRect(0, 0, p.w, p.h);
        for (let f = 0; f < 12; f++) for (let u = 0; u < 12; u++) { g.fillStyle = '#e9e7dc'; g.fillRect(u * 128, f * 128, 128, 128); p.text(`${f + 1}${String(u + 1).padStart(2, '0')}`, u + .5, f + .52, .42, '#2a2d2b', '700'); }
        for (let f = 0; f < 12; f++) { g.fillStyle = '#c9c4b0'; g.fillRect(1536, f * 128, 256, 128); p.text(`${f + 1}층`, 13, f + .5, .72, '#2f5a50'); }
        const ads = [['치킨', '#c8321f', '#ffe14a'], ['열쇠', '#1f4fa8', '#fff'], ['중화요리', '#b3161b', '#fff'], ['이사', '#0d7a4c', '#fff'], ['막힘', '#f2c41d', '#a01818'], ['피자', '#e25c12', '#fff'], ['과외', '#ececec', '#222'], ['인터넷', '#6a2a8c', '#fff']];
        ads.forEach(([t, bg, fg], i) => { g.fillStyle = bg; g.fillRect(i * 256, 1536, 256, 128); p.text(t, i * 2 + 1, 12.38, .5, fg); g.fillStyle = 'rgba(255,255,255,.7)'; for (let k = 0; k < 3; k++) g.fillRect(i * 256 + 40, 1620 + k * 12, 176 * (.5 + R() * .5), 5); });
        g.fillStyle = '#f3efe2'; g.fillRect(0, 1664, 2048, 128); p.text('경축  재건축 추진위원회 설립 승인  경축', 8, 13.5, .66, '#b3202a');
        g.fillStyle = '#2f6b45'; g.fillRect(0, 1792, 512, 128); p.text('헌옷 수거함', 2, 14.5, .6, '#fff');
        g.fillStyle = '#efe9d6'; g.fillRect(512, 1792, 512, 128); p.text(`${complex} ${number}동`, 6, 14.5, .5, '#24483f');
        g.fillStyle = '#f7f5ee'; g.fillRect(1024, 1792, 512, 256); p.text('안내문', 10, 14.35, .4, '#222'); g.fillStyle = '#777'; for (let k = 0; k < 8; k++) g.fillRect(1064, 1868 + k * 20, 260 + R() * 170, 7);
        g.fillStyle = '#e8c53a'; g.fillRect(1536, 1792, 512, 128); p.text('주차금지', 14, 14.5, .6, '#1c1c1c');
        g.fillStyle = '#f4f2ea'; g.fillRect(0, 1920, 1024, 128); p.text('쓰레기 무단투기 금지  CCTV 촬영중', 4, 15.5, .4, '#b3202a');
        p.g.globalCompositeOperation = 'multiply'; p.blotch(260, .1, .6, ['190,182,160'], .35);
        register(look, scene, 'apt-text', p, [1, 1], { clamp: true });
    }
}
