export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.bindKeyboardMouse = bindKeyboardMouse;
exports.bindTouch = bindTouch;
/**
 * 입력 장치 바인딩: 키보드·마우스(포인터 잠금), 터치(가상 스틱·시선 드래그·버튼).
 * InputState에만 쓴다.
 */
const config_1 = require("../config");
function bindKeyboardMouse(canvas, input) {
    const kd = (e) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || input.capturing)
            return;
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) || (input.actionOf(e.code).length && !e.ctrlKey && !e.metaKey))
            e.preventDefault();
        input.keyDown(e.code);
        capsSync(e);
    };
    // Caps Lock은 OS마다 down/up 이벤트가 달라서(맥은 켤 때 down, 끌 때 up) 실제 잠금 상태를 그대로 따른다
    const capsSync = (e) => { if (e.code === 'CapsLock' && input.binds.runToggle?.includes('CapsLock') && e.getModifierState) input.runToggle = e.getModifierState('CapsLock'); };
    const ku = (e) => { input.keyUp(e.code); capsSync(e); };
    const blur = () => input.clearKeys();
    const lockChange = () => { if (document.pointerLockElement !== canvas && !lockBlocked)
        input.clearKeys(); };
    // 포인터 잠금이 막힌 환경(미리보기 iframe 등)에서는 마우스 드래그로 시점 조작
    let lockBlocked = false, dragging = false, lastX = 0, lastY = 0;
    const click = (e) => {
        if (e.pointerType ? e.pointerType === 'touch' : matchMedia('(pointer: coarse)').matches)
            return;
        if (document.pointerLockElement !== canvas && !lockBlocked) {
            try {
                const r = canvas.requestPointerLock?.();
                if (r && typeof r.catch === 'function')
                    r.catch(() => { lockBlocked = true; input.lockBlocked = true; });
            }
            catch {
                lockBlocked = true;
                input.lockBlocked = true;
            }
        }
    };
    const lockError = () => { lockBlocked = true; input.lockBlocked = true; };
    const mm = (e) => {
        if (document.pointerLockElement !== canvas)
            return;
        const s = config_1.CharacterConfig.camera.lookSensitivity;
        input.addLook(-e.movementX * s, e.movementY * s);
    };
    // 드래그 시점은 pointer 이벤트로(Babylon이 pointerdown 기본 동작을 막아 호환 mouse 이벤트가 오지 않음)
    const pm = (e) => {
        if (!dragging || e.pointerType === 'touch' || document.pointerLockElement === canvas)
            return;
        const s = config_1.CharacterConfig.camera.lookSensitivity;
        const dx = e.clientX - lastX, dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        input.addLook(-dx * s * 1.6, dy * s * 1.6);
    };
    const dragStart = (e) => {
        if (document.pointerLockElement === canvas || e.pointerType === 'touch')
            return;
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
    };
    const dragEnd = () => { dragging = false; };
    const md = (e) => {
        if (document.pointerLockElement !== canvas)
            return;
        if (e.button === 0) {
            input.press('interactDown');
            input.touchInteractHeld = true;
        }
        if (e.button === 2)
            input.press('secondary');
        if (e.button === 1)
            input.recenterReq = true;
    };
    const mu = (e) => {
        if (document.pointerLockElement !== canvas)
            return;
        if (e.button === 0) {
            input.press('interactUp');
            input.touchInteractHeld = false;
        }
    };
    const ctx = (e) => e.preventDefault();
    let wheelAcc = 0;
    const wheel = (e) => {
        const c = config_1.CharacterConfig.camera;
        e.preventDefault();
        if (input.viewIsFirst) {
            // 1인칭에서 휠을 당기면 3인칭으로(가까운 거리부터)
            wheelAcc += e.deltaY;
            if (wheelAcc > 120) { wheelAcc = 0; c.tpDistance = 1.8; input.press('toggleView'); }
            return;
        }
        wheelAcc = 0;
        const next = c.tpDistance * Math.exp(e.deltaY * 0.0012);
        if (next < 1.4 && e.deltaY < 0 && c.tpDistance <= 1.45) { input.press('toggleView'); return; } // 끝까지 당기면 1인칭
        c.tpDistance = Math.max(1.4, Math.min(5.5, next));
    };
    canvas.addEventListener('wheel', wheel, { passive: false });
    addEventListener('keydown', kd);
    addEventListener('keyup', ku);
    addEventListener('blur', blur);
    document.addEventListener('pointerlockchange', lockChange);
    canvas.addEventListener('click', click);
    document.addEventListener('pointerlockerror', lockError);
    canvas.addEventListener('pointerdown', dragStart);
    addEventListener('pointerup', dragEnd);
    addEventListener('pointermove', pm);
    addEventListener('mousemove', mm);
    canvas.addEventListener('mousedown', md);
    addEventListener('mouseup', mu);
    canvas.addEventListener('contextmenu', ctx);
    return () => {
        removeEventListener('keydown', kd);
        removeEventListener('keyup', ku);
        removeEventListener('blur', blur);
        document.removeEventListener('pointerlockchange', lockChange);
        canvas.removeEventListener('click', click);
        removeEventListener('mousemove', mm);
        document.removeEventListener('pointerlockerror', lockError);
        canvas.removeEventListener('pointerdown', dragStart);
        removeEventListener('pointerup', dragEnd);
        removeEventListener('pointermove', pm);
        canvas.removeEventListener('mousedown', md);
        removeEventListener('mouseup', mu);
        canvas.removeEventListener('contextmenu', ctx);
    };
}
/**
 * 터치: 화면 왼쪽 절반 = 이동 스틱(끝까지 밀면 달리기), 오른쪽 = 시선 드래그.
 * 버튼은 data-act 속성을 가진 요소(jump / interact / secondary / view).
 */
/**
 * 가상 조이스틱(포인터 이벤트 — 터치·마우스·펜 공통).
 * 왼쪽 아래: 이동 스틱(누른 자리로 따라옴, 끝까지 밀면 달리기). 오른쪽 아래: 점프·잡기·놓기·달리기·시점 버튼.
 * 화면 나머지(캔버스)를 손가락으로 끌면 시점 회전. 터치 기기에서는 자동 표시, 데스크톱은 도구 막대 버튼으로 토글.
 */
function bindVirtualPad(canvas, input) {
    const css = `
#vpad{position:fixed;inset:0;pointer-events:none;z-index:20;display:none;user-select:none;-webkit-user-select:none}
#vpad.show{display:block}
#vpad .zone{position:absolute;left:0;bottom:0;width:42vw;height:62vh;pointer-events:auto;touch-action:none}
#vpad .base{position:absolute;width:132px;height:132px;margin:-66px 0 0 -66px;border-radius:50%;border:2px solid #ffffff55;background:radial-gradient(circle,#ffffff14,#1c292766);box-shadow:0 4px 18px #0004;transition:opacity .2s}
#vpad .knob{position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:#f2f4eecc;border:2px solid #fff;box-shadow:0 2px 10px #0006}
#vpad .base.run{border-color:#ffd36a;box-shadow:0 0 0 3px #ffd36a55}
#vpad .btns{position:absolute;right:calc(14px + env(safe-area-inset-right));bottom:calc(16px + env(safe-area-inset-bottom));width:236px;height:216px;pointer-events:none}
#vpad .btns button{position:absolute;pointer-events:auto;touch-action:none;border-radius:50%;border:2px solid #ffffff66;background:#202c34b8;color:#fff;font:600 13px system-ui,sans-serif;backdrop-filter:blur(8px);padding:0;line-height:1}
/* 손가락은 그림보다 넓게 눌린다 */
#vpad .btns button::after{content:'';position:absolute;inset:-9px;border-radius:50%}
#vpad .btns button.ready{background:#f0b63fe0;color:#1b1b1b;border-color:#fff}
#vpad .btns button.off{display:none}
#vpad .btns button.down,#vpad .btns button.on{background:#ffd36acc;color:#1b1b1b;border-color:#fff}
#vpad [data-act=jump]{width:84px;height:84px;right:0;bottom:0;font-size:15px}
#vpad [data-act=interact]{width:74px;height:74px;right:100px;bottom:0}
#vpad [data-act=run]{width:66px;height:66px;right:4px;bottom:102px}
#vpad [data-act=secondary]{width:56px;height:56px;right:92px;bottom:94px}
#vpad [data-act=view]{width:52px;height:52px;right:166px;bottom:72px}
#stick,#touch-actions{display:none!important}
body.vpad-on .meta{bottom:auto!important;top:58px;left:12px}
body.vpad-on .controls{display:none}
@media (max-width:700px){#vpad .base{width:116px;height:116px;margin:-58px 0 0 -58px}}`;
    const st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);
    const root = document.createElement('div');
    root.id = 'vpad';
    root.innerHTML = `<div class="zone"><div class="base"><div class="knob"></div></div></div><div class="btns"><button data-act="view">시점</button><button data-act="secondary">놓기</button><button data-act="run">달리기</button><button data-act="interact">잡기</button><button data-act="jump">점프</button></div>`;
    document.body.appendChild(root);
    const zone = root.querySelector('.zone'), base = root.querySelector('.base'), knob = root.querySelector('.knob');
    const home = () => ({ x: Math.min(110, innerWidth * 0.16), y: innerHeight - Math.min(120, innerHeight * 0.2) });
    const place = (x, y) => { const r = zone.getBoundingClientRect(); base.style.left = `${x - r.left}px`; base.style.top = `${y - r.top}px`; };
    const reset = () => { const h = home(); place(h.x, h.y); knob.style.transform = ''; base.classList.remove('run'); base.style.opacity = '0.55'; };
    reset();
    addEventListener('resize', reset);
    let moveId = null;
    const o = { x: 0, y: 0 };
    const R = 58;
    zone.addEventListener('pointerdown', (e) => {
        // 떼는 이벤트를 잃어버린 손가락이 스틱을 계속 쥐고 있지 않게, 새로 누르면 넘겨받는다
        if (moveId !== null && zone.hasPointerCapture?.(moveId))
            return;
        moveId = e.pointerId;
        try { zone.setPointerCapture(e.pointerId); } catch { }
        // 기본 위치 근처를 누르면 그 자리 그대로, 멀면 누른 곳으로 스틱을 옮김
        const h = home();
        if (Math.hypot(e.clientX - h.x, e.clientY - h.y) > R * 1.2) { o.x = e.clientX; o.y = e.clientY; } else { o.x = h.x; o.y = h.y; }
        place(o.x, o.y);
        base.style.opacity = '1';
        input.stick = { x: 0, y: 0 };
        move(e);
        e.preventDefault();
    });
    const move = (e) => {
        if (e.pointerId !== moveId)
            return;
        let dx = e.clientX - o.x, dy = e.clientY - o.y;
        const l = Math.hypot(dx, dy);
        // 손가락이 스틱 밖으로 많이 나가면 스틱이 따라옴(되돌아올 때 방향이 꺾이지 않게)
        if (l > R * 1.6) { o.x += dx * (1 - R * 1.6 / l); o.y += dy * (1 - R * 1.6 / l); place(o.x, o.y); dx = e.clientX - o.x; dy = e.clientY - o.y; }
        const ll = Math.hypot(dx, dy), k = ll > R ? R / ll : 1;
        knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
        let m = Math.min(1, ll / R);
        m = m < 0.12 ? 0 : (m - 0.12) / 0.88;
        input.stick = ll > 1e-3 ? { x: dx / ll * m, y: -dy / ll * m } : { x: 0, y: 0 };
        const run = m > 0.97 && ll > R * 1.15;
        input.touchRun = run;
        base.classList.toggle('run', run || input.runToggle);
        e.preventDefault();
    };
    zone.addEventListener('pointermove', move);
    const end = (e) => {
        if (e.pointerId !== moveId)
            return;
        moveId = null;
        input.stick = null;
        input.touchRun = false;
        reset();
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    zone.addEventListener('lostpointercapture', end);
    // 캔버스 위 터치 드래그 = 시점
    const looks = new Map();
    canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') looks.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), drag: false }); });
    addEventListener('pointermove', (e) => {
        const l = looks.get(e.pointerId);
        if (!l)
            return;
        // 손가락이 살짝 흔들린 정도는 시점 회전이 아니라 누르기로 본다
        if (!l.drag && Math.hypot(e.clientX - l.x0, e.clientY - l.y0) < 9)
            return;
        if (!l.drag) { l.drag = true; l.x = e.clientX; l.y = e.clientY; return; }
        const s = config_1.CharacterConfig.camera.touchSensitivity * (720 / Math.max(360, Math.min(innerWidth, innerHeight * 1.8)));
        input.addLook(-(e.clientX - l.x) * s, (e.clientY - l.y) * s);
        l.x = e.clientX;
        l.y = e.clientY;
    });
    const lookEnd = (e) => looks.delete(e.pointerId);
    addEventListener('pointerup', (e) => {
        const l = looks.get(e.pointerId);
        if (l && !l.drag && performance.now() - l.t < 350)
            input.onTap?.(e.clientX, e.clientY);
        lookEnd(e);
    });
    addEventListener('pointercancel', lookEnd);
    for (const b of Array.from(root.querySelectorAll('[data-act]'))) {
        const act = b.dataset.act;
        b.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            try { b.setPointerCapture(e.pointerId); } catch { }
            b.classList.add('down');
            if (act === 'jump') {
                input.press('jump');
                input.touchJumpHeld = true;
            }
            if (act === 'interact') {
                input.press('interactDown');
                input.touchInteractHeld = true;
            }
            if (act === 'secondary')
                input.press('secondary');
            if (act === 'view')
                input.press('toggleView');
            if (act === 'run') {
                input.runToggle = !input.runToggle;
                b.classList.toggle('on', input.runToggle);
                base.classList.toggle('run', input.runToggle);
            }
        });
        const up = (e) => {
            b.classList.remove('down');
            if (act === 'jump')
                input.touchJumpHeld = false;
            if (act === 'interact' && input.touchInteractHeld) {
                input.press('interactUp');
                input.touchInteractHeld = false;
            }
        };
        b.addEventListener('pointerup', up);
        b.addEventListener('pointercancel', up);
        b.addEventListener('lostpointercapture', up);
        b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    const touchDevice = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
    const release = () => { moveId = null; looks.clear(); input.stick = null; input.touchRun = input.touchJumpHeld = false; reset(); for (const b of root.querySelectorAll('.down')) b.classList.remove('down'); };
    addEventListener('blur', release);
    document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
    /** 버튼 글자·강조를 지금 할 수 있는 행동에 맞춘다 */
    const buttons = Object.fromEntries(Array.from(root.querySelectorAll('[data-act]')).map(b => [b.dataset.act, b]));
    const setButtons = (map) => { for (const act in map) { const b = buttons[act], m = map[act]; if (b.textContent !== m.text) b.textContent = m.text; b.classList.toggle('ready', !!m.ready); b.classList.toggle('off', !!m.off); } };
    const setShown = (v) => { input.touch = v; root.classList.toggle('show', v); document.body.classList.toggle('vpad-on', v); if (v) reset(); if (!v) { input.stick = null; input.touchRun = false; } };
    setShown(touchDevice);
    return { root, setShown, setButtons, toggle: () => setShown(!root.classList.contains('show')), get shown() { return root.classList.contains('show'); } };
}
exports.bindVirtualPad = bindVirtualPad;
function bindTouch(surface, stickEl, knobEl, buttons, input) {
    let moveId = null;
    let lookId = null;
    const origin = { x: 0, y: 0 };
    const last = { x: 0, y: 0 };
    const R = 56;
    const setKnob = (dx, dy) => {
        knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    surface.addEventListener('touchstart', (e) => {
        for (const t of Array.from(e.changedTouches)) {
            if (t.clientX < innerWidth * 0.45 && moveId === null) {
                moveId = t.identifier;
                origin.x = t.clientX;
                origin.y = t.clientY;
                stickEl.style.left = `${t.clientX - 70}px`;
                stickEl.style.top = `${t.clientY - 70}px`;
                stickEl.classList.add('on');
                input.stick = { x: 0, y: 0 };
            }
            else if (lookId === null) {
                lookId = t.identifier;
                last.x = t.clientX;
                last.y = t.clientY;
            }
        }
        e.preventDefault();
    }, { passive: false });
    surface.addEventListener('touchmove', (e) => {
        for (const t of Array.from(e.changedTouches)) {
            if (t.identifier === moveId) {
                let dx = t.clientX - origin.x;
                let dy = t.clientY - origin.y;
                const l = Math.hypot(dx, dy);
                if (l > R) {
                    dx *= R / l;
                    dy *= R / l;
                }
                setKnob(dx, dy);
                const m = Math.min(1, l / R);
                input.stick = { x: dx / R, y: -dy / R };
                input.touchRun = m > 0.97 && l > R * 1.35;
            }
            else if (t.identifier === lookId) {
                const s = config_1.CharacterConfig.camera.touchSensitivity;
                input.addLook(-(t.clientX - last.x) * s, (t.clientY - last.y) * s);
                last.x = t.clientX;
                last.y = t.clientY;
            }
        }
        e.preventDefault();
    }, { passive: false });
    const end = (e) => {
        for (const t of Array.from(e.changedTouches)) {
            if (t.identifier === moveId) {
                moveId = null;
                input.stick = null;
                input.touchRun = false;
                setKnob(0, 0);
                stickEl.classList.remove('on');
            }
            else if (t.identifier === lookId)
                lookId = null;
        }
    };
    surface.addEventListener('touchend', end);
    surface.addEventListener('touchcancel', end);
    for (const b of Array.from(buttons.querySelectorAll('[data-act]'))) {
        const act = b.dataset.act;
        b.addEventListener('touchstart', (e) => {
            e.preventDefault();
            e.stopPropagation();
            b.classList.add('down');
            if (act === 'jump')
                input.press('jump');
            if (act === 'interact') {
                input.press('interactDown');
                input.touchInteractHeld = true;
            }
            if (act === 'secondary')
                input.press('secondary');
            if (act === 'view')
                input.press('toggleView');
        }, { passive: false });
        const up = (e) => {
            e.preventDefault();
            b.classList.remove('down');
            if (act === 'interact') {
                input.press('interactUp');
                input.touchInteractHeld = false;
            }
        };
        b.addEventListener('touchend', up);
        b.addEventListener('touchcancel', up);
        // 마우스로도 누를 수 있게(데스크톱 검수)
        b.addEventListener('mousedown', (e) => {
            e.stopPropagation();
            if (act === 'view')
                input.press('toggleView');
        });
    }
}


}
