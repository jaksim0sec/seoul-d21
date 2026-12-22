export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.InputState = void 0;
exports.emptyIntent = emptyIntent;
function emptyIntent() {
    return {
        moveX: 0,
        moveY: 0,
        run: false,
        lookYaw: 0,
        lookPitch: 0,
        jump: false,
        interactDown: false,
        interactUp: false,
        interactHeld: false,
        secondary: false,
        toggleView: false,
    };
}
/** 기본 키 배치(행동 → 키 코드들). 첫 번째가 주 키, 나머지는 보조. */
const DEFAULT_BINDS = {
    forward: ['KeyW'], back: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
    run: ['ShiftLeft', 'ShiftRight'], walk: ['KeyC'], jump: ['Space'],
    interact: ['KeyE', 'KeyF'], drop: ['KeyQ', 'KeyG'], view: ['KeyV'],
    lookLeft: ['ArrowLeft'], lookRight: ['ArrowRight'], lookUp: ['ArrowUp'], lookDown: ['ArrowDown'],
    recenter: ['KeyR'], runToggle: ['CapsLock'],
};
const ACTION_LABELS = {
    forward: '앞으로', back: '뒤로', left: '왼쪽', right: '오른쪽', run: '달리기(누르는 동안)', runToggle: '달리기 고정(토글)', walk: '천천히 걷기',
    jump: '점프 / 넘기 / 잡고 오르기', interact: '잡기 / 열기 / 들기', drop: '놓기 / (차 안) 옆자리로', view: '1인칭 ↔ 3인칭', recenter: '카메라 뒤로 정렬',
    lookLeft: '시점 왼쪽', lookRight: '시점 오른쪽', lookUp: '시점 위', lookDown: '시점 아래',
};
exports.DEFAULT_BINDS = DEFAULT_BINDS;
exports.ACTION_LABELS = ACTION_LABELS;
/** 여러 입력 장치가 같은 InputState에 쓴다. consume()이 프레임 단위 Intent를 만든다. */
class InputState {
    binds = JSON.parse(JSON.stringify(DEFAULT_BINDS));
    /** 키 재설정 중(게임 입력 무시) */
    capturing = false;
    /** 마지막 수동 시점 입력 시각(ms) — 카메라 자동 회전은 이 뒤 잠시 쉰다 */
    lastLook = -1e9;
    recenterReq = false;
    /** 현재 1인칭인지(휠로 시점 전환할 때 사용, CharacterSystem이 매 프레임 갱신) */
    viewIsFirst = true;
    actionOf(code) { const r = []; for (const a in this.binds) if (this.binds[a].includes(code)) r.push(a); return r; }
    held(a) { const b = this.binds[a]; return !!b && b.some(c => this.keys.has(c)); }
    /** 주 키를 바꾼다. 같은 키가 다른 행동에 있으면 거기서 뺀다. */
    rebind(action, code) {
        for (const a in this.binds)
            this.binds[a] = this.binds[a].filter(c => c !== code);
        const cur = this.binds[action] ?? [];
        this.binds[action] = [code, ...cur.slice(1).filter(c => c !== code)];
    }
    resetBinds() { this.binds = JSON.parse(JSON.stringify(DEFAULT_BINDS)); }
    keys = new Set();
    edges = { jump: false, interactDown: false, interactUp: false, secondary: false, toggleView: false };
    look = { yaw: 0, pitch: 0 };
    /** 터치 스틱(우선). null이면 키보드. */
    stick = null;
    touchRun = false;
    touchInteractHeld = false;
    /** 시점 감도 배율·상하 반전(모든 장치 공통) */
    sens = 1;
    invertY = false;
    /** 가상 패드 '달리기' 토글 */
    runToggle = false;
    /** 게임패드 상태 */
    pad = { connected: false, x: 0, y: 0, run: false, interact: false, prev: [], a: false, rt: 0, lt: 0 };
    touchJumpHeld = false;
    /** 터치 조작 중(조준 보조를 넓힘) */
    touch = false;
    /** 화면을 짧게 눌러 고른 월드 지점 { point, body } — 다음 스텝의 상호작용이 이곳을 겨냥한다 */
    tap = null;
    keyDown(code) {
        if (this.keys.has(code))
            return;
        this.keys.add(code);
        for (const a of this.actionOf(code)) {
            if (a === 'jump')
                this.edges.jump = true;
            if (a === 'interact')
                this.edges.interactDown = true;
            if (a === 'drop')
                this.edges.secondary = true;
            if (a === 'view')
                this.edges.toggleView = true;
            if (a === 'recenter')
                this.recenterReq = true;
            if (a === 'runToggle' && code !== 'CapsLock')
                this.runToggle = !this.runToggle;
        }
    }
    keyUp(code) {
        const wasHeld = this.keys.delete(code);
        if (wasHeld && this.actionOf(code).includes('interact') && !this.held('interact'))
            this.edges.interactUp = true;
    }
    clearKeys() {
        this.keys.clear();
        this.stick = null;
        this.touchRun = false;
        this.touchInteractHeld = false;
        this.look.yaw = this.look.pitch = 0;
        this.lookRaw.yaw = this.lookRaw.pitch = 0;
        this.edges.jump = this.edges.interactDown = this.edges.secondary = this.edges.toggleView = false;
        this.edges.interactUp = true;
    }
    /** 시점 부드러움(0 = 즉시, 1 = 가장 부드럽게). 입력을 바로 넣지 않고 짧은 시간에 걸쳐 흘려보낸다. */
    smooth = 0.45;
    lookRaw = { yaw: 0, pitch: 0 };
    addLook(yaw, pitch) {
        if (Math.abs(yaw) + Math.abs(pitch) > 1e-6)
            this.lastLook = performance.now();
        this.lookRaw.yaw += yaw * this.sens;
        this.lookRaw.pitch += pitch * this.sens * (this.invertY ? -1 : 1);
    }
    /** 쌓인 시점 입력을 시간 상수 τ로 흘려보냄(렌더 프레임마다) */
    flushLook(dt) {
        const tau = 0.006 + 0.085 * this.smooth * this.smooth;
        const k = 1 - Math.exp(-dt / tau);
        const dy = this.lookRaw.yaw * k, dp = this.lookRaw.pitch * k;
        this.look.yaw += dy;
        this.look.pitch += dp;
        this.lookRaw.yaw -= dy;
        this.lookRaw.pitch -= dp;
    }
    /** 렌더 프레임마다: 방향키 시점 회전 + 게임패드 폴링 */
    lastPoll = -1e9;
    poll(dt) {
        this.lastPoll = performance.now();
        const k = this.keys;
        const ax = (this.held('lookLeft') ? 1 : 0) - (this.held('lookRight') ? 1 : 0);
        const ay = (this.held('lookDown') ? 1 : 0) - (this.held('lookUp') ? 1 : 0);
        if (ax || ay)
            this.addLook(ax * 2.4 * dt, ay * 1.6 * dt);
        let pads = [];
        try {
            pads = navigator.getGamepads ? Array.from(navigator.getGamepads() || []) : [];
        }
        catch {
            pads = [];
        }
        const gp = pads.find(p => p && p.connected && p.axes.length >= 2);
        const P = this.pad;
        if (!gp) {
            P.connected = false;
            P.x = P.y = 0;
            P.run = P.interact = P.a = false;
            P.rt = P.lt = 0;
            return;
        }
        P.connected = true;
        const dz = (x, y, d) => { const l = Math.hypot(x, y); if (l < d) return [0, 0]; const m = Math.min(1, (l - d) / (1 - d)); return [x / l * m, y / l * m]; };
        const [lx, ly] = dz(gp.axes[0] || 0, gp.axes[1] || 0, 0.16);
        P.x = lx;
        P.y = -ly;
        const [rx, ry] = dz(gp.axes[2] || 0, gp.axes[3] || 0, 0.12);
        const curve = (v) => Math.sign(v) * Math.pow(Math.abs(v), 1.7);
        if (rx || ry)
            this.addLook(-curve(rx) * 3.6 * dt, curve(ry) * 2.4 * dt);
        const b = (i) => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5));
        const edge = (i) => b(i) && !P.prev[i];
        if (edge(0))
            this.edges.jump = true; // A
        if (edge(1))
            this.edges.secondary = true; // B: 놓기
        if (edge(2)) {
            this.edges.interactDown = true; // X: 잡기
        }
        if (!b(2) && P.prev[2])
            this.edges.interactUp = true;
        P.interact = b(2);
        if (edge(3))
            this.edges.toggleView = true; // Y: 시점
        if (edge(11))
            this.recenterReq = true; // R3: 카메라 뒤로
        P.run = b(4) || b(6) || b(10) || b(5) || b(7); // 숄더·트리거·L3 = 달리기
        P.a = b(0);
        P.rt = gp.buttons[7] ? gp.buttons[7].value : 0;
        P.lt = gp.buttons[6] ? gp.buttons[6].value : 0;
        P.prev = gp.buttons.map((_, i) => b(i));
    }
    press(name) {
        this.edges[name] = true;
    }
    consume(out) {
        const k = this.keys;
        let x = 0, y = 0;
        if (this.stick) {
            x = this.stick.x;
            y = this.stick.y;
        }
        else if (this.pad.connected && Math.hypot(this.pad.x, this.pad.y) > 0) {
            x = this.pad.x;
            y = this.pad.y;
        }
        else {
            if (this.held('forward'))
                y += 1;
            if (this.held('back'))
                y -= 1;
            if (this.held('right'))
                x += 1;
            if (this.held('left'))
                x -= 1;
            const l = Math.hypot(x, y);
            if (l > 1) {
                x /= l;
                y /= l;
            }
            if (this.held('walk')) {
                x *= 0.5;
                y *= 0.5;
            }
        }
        out.moveX = x;
        out.moveY = y;
        out.run = (this.held('run') !== this.runToggle) || this.touchRun || this.pad.run;
        out.lookYaw = this.look.yaw;
        out.lookPitch = this.look.pitch;
        this.look.yaw = this.look.pitch = 0;
        out.jump = this.edges.jump;
        out.interactDown = this.edges.interactDown;
        out.interactUp = this.edges.interactUp;
        out.interactHeld = this.held('interact') || this.touchInteractHeld || this.pad.interact;
        out.jumpHeld = this.held('jump') || this.touchJumpHeld || this.pad.a;
        out.padAccel = this.pad.connected ? this.pad.rt - this.pad.lt : 0;
        out.touch = this.touch;
        out.tapPoint = this.tap?.point ?? null;
        out.tapBody = this.tap?.body ?? null;
        if (this.tap) {
            out.interactDown = true;
            this.tap = null;
            this.edges.interactUp = true; // 다음 스텝에 뗀 것으로 처리(짧게 누름)
            out.interactUp = false;
        }
        out.secondary = this.edges.secondary;
        out.toggleView = this.edges.toggleView;
        const late = out.tapPoint !== null;
        this.edges.jump = this.edges.interactDown = this.edges.secondary = this.edges.toggleView = false;
        this.edges.interactUp = late;
        return out;
    }
}
exports.InputState = InputState;


}
