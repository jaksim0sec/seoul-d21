export default function(require,module,exports){
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const core_1 = require("@babylonjs/core");
const havok_1 = __importDefault(require("@babylonjs/havok"));
const HavokPhysics_wasm_url_1 = __importDefault(require("@babylonjs/havok/lib/esm/HavokPhysics.wasm?url"));
const character_1 = require("../character");
const devices_2 = require("../character/input/devices");
const devices_3 = require("../character/input/Intent");
const HavokWorldLink_1 = require("../world-link/HavokWorldLink");
const systems_1 = require("../city/CitySystems");
const $ = (id) => document.getElementById(id);
async function main() {
    const canvas = $('render');
    let engine;
    let graphics = 'WebGL';
    engine=new core_1.Engine(canvas,true,{preserveDrawingBuffer:false,stencil:true});
    const mobile = matchMedia("(pointer: coarse)").matches;
    engine.setHardwareScalingLevel(Math.max(1, devicePixelRatio / (mobile ? 0.9 : 1.25)));
    const scene = new core_1.Scene(engine);
    // 느린 프레임에서 밀린 물리를 몰아 풀다 더 느려지는 악순환 차단(프레임당 최대 4스텝)
    core_1.Scene.MaxDeltaTime = 1000 / 15;
    scene.skipPointerMovePicking=true;
    scene.useRightHandedSystem = true;
    scene.clearColor = new core_1.Color4(.51, .73, .96, 1);
    scene.fogMode = core_1.Scene.FOGMODE_EXP2;
    scene.fogDensity = .0032;
    scene.fogColor = new core_1.Color3(.62, .77, .92);
    const hemi = new core_1.HemisphericLight('sky-fill', new core_1.Vector3(.15, 1, .2), scene);
    hemi.intensity = .82;
    hemi.groundColor = new core_1.Color3(.47, .49, .58);
    const sun = new core_1.DirectionalLight('afternoon', new core_1.Vector3(.32, -.76, -.57), scene);
    sun.intensity = 1.15;
    sun.diffuse = new core_1.Color3(1, .95, .85);
    const havokOpts = { wasmBinary: HavokPhysics_wasm_url_1.default };
    const havok = await (0, havok_1.default)(havokOpts);
    scene.enablePhysics(new core_1.Vector3(0, -9.81, 0), new core_1.HavokPlugin(true, havok));
    scene.getPhysicsEngine().setSubTimeStep(1000 / 60);
    const world = new HavokWorldLink_1.HavokWorldLink(scene);
    $('loading-text').textContent='익선동 거리 불러오는 중';
    const initialCamera=new core_1.FreeCamera("loading",core_1.Vector3.Zero(),scene);scene.activeCamera=initialCamera; const city=await require("@d21/city").loadCity(scene,world);
    const spawn=new core_1.Vector3(.14,.15,-94);
    const outer = systems_1.createCitySystems(scene,world,city.street,city.visibility);
    const player = await character_1.CharacterSystem.create(scene, world, require("@d21/model"), spawn.clone());
    initialCamera.dispose();city.look.enableShadows(scene.activeCamera, mobile, [...outer.casters(), ...player.rig.meshes], city.visibility);
    if (outer.parked) {
        outer.parked.fillShadow();
        city.look.onShadowRedraw = () => outer.parked.fillShadow();
        city.look.addStaticCasters(outer.parked.shadowMeshes);
    }
    scene.activeCamera.maxZ=6000;
    window.city=city;
    outer.bindPlayer(player);
    player.behavior.usables = [...city.usables,...outer.usables];
    city.stations.push(...systems_1.CITY_SYSTEM_STATIONS);
    window.citySystems = outer;
    (0, character_1.bindKeyboardMouse)(canvas, player.input);
    const vpad = (0, devices_2.bindVirtualPad)(canvas, player.input);
    // 화면을 짧게 누르면 그 물체를 쓴다(문·상자·차 문·버튼). 끌면 시점 회전.
    player.input.onTap = (x, y) => {
        const v = player.behavior.view;
        if (v.vehicle || v.interaction || v.traverse) return;
        const r = canvas.getBoundingClientRect();
        const ray = scene.createPickingRay(x - r.left, y - r.top, core_1.Matrix.Identity(), scene.activeCamera);
        const hit = world.query.raycast(ray.origin, ray.origin.add(ray.direction.scale(9)));
        if (hit) player.input.tap = { point: hit.point, body: hit.body };
    };
    {
        // 안내 문구 자체도 버튼
        const p = $('prompt'), inp = player.input;
        const up = () => { if (inp.touchInteractHeld) { inp.press('interactUp'); inp.touchInteractHeld = false; } };
        p.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { p.setPointerCapture(e.pointerId); } catch { } inp.press('interactDown'); inp.touchInteractHeld = true; });
        for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) p.addEventListener(n, up);
    }
    // 조작 설정 패널(Tab): 감도·상하 반전·카메라 자동 회전·키 재설정. 브라우저에 저장(막힌 환경이면 이번 세션만)
    const store = { get(k) { try { return localStorage.getItem('d21.' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('d21.' + k, v); } catch { } } };
    const inp = player.input;
    inp.sens = Math.max(0.3, Math.min(3, parseFloat(store.get('sens') ?? '1') || 1));
    inp.invertY = store.get('invertY') === '1';
    // 카메라 자동 회전: PC는 기본 끔(손대지 않으면 카메라가 절대 안 움직임), 터치 기기만 기본 켬
    {
        const saved = store.get('autoCam2');
        player.autoCam = saved === null ? matchMedia('(pointer: coarse)').matches : saved === '1';
    }
    try { const b = JSON.parse(store.get('binds') ?? 'null'); if (b && typeof b === 'object') for (const a in inp.binds) if (Array.isArray(b[a])) inp.binds[a] = b[a].filter(x => typeof x === 'string'); } catch { }
    const keyName = (c) => ({ Space: 'Space', ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'L-Alt', CapsLock: 'Caps', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Tab: 'Tab', Enter: 'Enter', Backspace: '⌫' })[c] ?? c.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num');
    {
        const tools = document.querySelector('.tools');
        const wrap = document.createElement('div');
        wrap.className = 'opts';
        wrap.innerHTML = `<button id="padBtn" title="가상 조이스틱 표시">조이스틱</button><button id="setBtn" title="조작 설정 (Tab)">설정 ⚙</button>`;
        tools.prepend(wrap);
        const panel = document.createElement('div');
        panel.id = 'settings';
        panel.hidden = true;
        panel.innerHTML = `<div class="hd"><b>조작 설정</b><span>Tab 열기/닫기</span><button id="setClose" aria-label="닫기">✕</button></div>
<div class="row"><label>시점 감도 <output id="sensOut"></output></label><input id="sens" type="range" min="0.3" max="3" step="0.05"></div>
<div class="row"><label>시점 부드러움 <output id="smOut"></output></label><input id="smooth" type="range" min="0" max="1" step="0.05"></div>
<div class="row chk"><label><input id="inv" type="checkbox"> 상하 반전</label><label><input id="auto" type="checkbox"> 카메라 자동 회전 (3인칭·운전, PC 기본 끔)</label></div>
<div class="sub">키 배치 — 버튼을 누르고 새 키 입력 (Esc 취소)</div><div id="binds"></div>
<div class="foot"><button id="bindReset">기본 키로 되돌리기</button></div>
<div class="sub">월드 동작 확인</div><div class="foot"><button id="worldDoors">시내 문 전환</button><button id="worldLift">적재 발판</button><button id="worldCrate">창고 상자 충격</button></div>
<div class="help">마우스: 클릭=시점 잠금, 좌클릭=잡기, 우클릭=놓기, 휠=카메라 거리(끝까지 당기면 1인칭), 휠 클릭=카메라 정렬<br>게임패드: 왼스틱 이동 · 오른스틱 시점 · A 점프 · X 잡기 · B 놓기 · Y 시점 · LB/RB/트리거 달리기 · R3 카메라 정렬<br>터치: 왼쪽 스틱 이동(끝까지 밀면 달리기) · 화면 끌기 시점 · 오른쪽 버튼</div>`;
        document.body.appendChild(panel);
        const st = document.createElement('style');
        st.textContent = `.tools .opts{display:flex;gap:8px}.tools #padBtn.on,.tools #setBtn.on{background:#ffd36acc;color:#1b1b1b}
#settings{position:fixed;top:64px;right:16px;width:min(380px,92vw);max-height:calc(100vh - 90px);overflow:auto;z-index:30;color:#eef2ec;background:#18232bee;border:1px solid #ffffff30;border-radius:14px;padding:14px 16px;font:13px system-ui,sans-serif;backdrop-filter:blur(14px);box-shadow:0 10px 40px #0007}
#settings .hd{display:flex;align-items:center;gap:10px;margin-bottom:10px}#settings .hd span{opacity:.6;font-size:11px;flex:1}#settings .hd button{width:28px;height:28px;border-radius:8px;padding:0}
#settings .row{margin:8px 0}#settings .row label{display:flex;justify-content:space-between}#settings input[type=range]{width:100%}
#settings .chk{display:flex;flex-direction:column;gap:6px}#settings .chk label{justify-content:flex-start;gap:8px}
#settings .sub{margin:14px 0 6px;opacity:.75;font-size:12px}
#settings #binds{display:grid;grid-template-columns:1fr auto;gap:4px 10px;align-items:center}
#settings #binds button{height:auto;min-width:86px;padding:5px 10px;border-radius:7px;font:12px ui-monospace,monospace;border:1px solid #ffffff40;background:#ffffff14;color:#fff;cursor:pointer}
#settings #binds button.wait{background:#ffd36acc;color:#111}
#settings .foot{margin-top:10px}#settings .foot button{height:auto;padding:6px 12px;border-radius:8px}
#settings .help{margin-top:12px;font-size:11px;line-height:1.6;opacity:.7}
#lockhint{position:fixed;left:50%;top:56%;transform:translateX(-50%);z-index:15;pointer-events:none;color:#fff;font:600 13px system-ui,sans-serif;text-shadow:0 1px 6px #000;background:#0006;padding:7px 14px;border-radius:20px}`;
        document.head.appendChild(st);
        const hint = document.createElement('div');
        hint.id = 'lockhint';
        document.body.appendChild(hint);
        const sens = $('sens'), inv = $('inv'), auto = $('auto'), padBtn = $('padBtn'), setBtn = $('setBtn'), sensOut = $('sensOut');
        const showSens = () => { sensOut.textContent = `${(+sens.value).toFixed(2)}×`; };
        const sm = $('smooth'), smOut = $('smOut');
        inp.smooth = Math.max(0, Math.min(1, parseFloat(store.get('smooth') ?? '0.45')));
        sm.value = String(inp.smooth);
        const showSm = () => { smOut.textContent = inp.smooth < 0.05 ? '끔' : `${Math.round(inp.smooth * 100)}%`; };
        showSm();
        sm.oninput = () => { inp.smooth = parseFloat(sm.value); store.set('smooth', sm.value); showSm(); };
        sm.addEventListener('keydown', (e) => { if (e.code !== 'Tab') e.stopPropagation(); });
        sens.value = String(inp.sens);
        showSens();
        inv.checked = inp.invertY;
        auto.checked = player.autoCam;
        sens.oninput = () => { inp.sens = parseFloat(sens.value); store.set('sens', sens.value); showSens(); };
        inv.onchange = () => { inp.invertY = inv.checked; store.set('invertY', inv.checked ? '1' : '0'); };
        auto.onchange = () => { player.autoCam = auto.checked; store.set('autoCam2', auto.checked ? '1' : '0'); };
        padBtn.classList.toggle('on', vpad.shown);
        padBtn.onclick = (e) => { vpad.toggle(); padBtn.classList.toggle('on', vpad.shown); e.currentTarget.blur(); };
        const ORDER = ['forward', 'back', 'left', 'right', 'run', 'runToggle', 'walk', 'jump', 'interact', 'drop', 'view', 'recenter', 'lookLeft', 'lookRight', 'lookUp', 'lookDown'];
        const L = devices_3.ACTION_LABELS;
        let waiting = null;
        const draw = () => {
            const box = $('binds');
            box.innerHTML = '';
            for (const a of ORDER) {
                const lab = document.createElement('span');
                lab.textContent = L[a];
                const b = document.createElement('button');
                b.textContent = waiting === a ? '키 입력…' : (inp.binds[a]?.length ? inp.binds[a].map(keyName).join(' / ') : '—');
                b.classList.toggle('wait', waiting === a);
                b.onclick = (e) => { waiting = a; inp.capturing = true; inp.clearKeys(); draw(); e.currentTarget.blur(); };
                box.append(lab, b);
            }
        };
        draw();
        addEventListener('keydown', (e) => {
            if (!waiting)
                return;
            e.preventDefault();
            e.stopImmediatePropagation();
            if (e.code !== 'Escape' && e.code !== 'Tab') {
                inp.rebind(waiting, e.code);
                store.set('binds', JSON.stringify(inp.binds));
            }
            waiting = null;
            setTimeout(() => { inp.capturing = false; }, 0);
            draw();
        }, true);
        $('worldDoors').onclick=()=>{const entries=[...city.world.articulated.keys()];const open=entries.some(id=>!city.world.entity(id).state.open);for(const id of entries)city.world.interact({entityId:id,action:open?'open':'close'});};
        $('worldLift').onclick=()=>{const lift=city.world.kinematics.find(l=>l.record.prop==='platform');if(lift)city.world.interact({entityId:lift.record.id,action:'toggle'});};
        $('worldCrate').onclick=()=>{const crate=[...city.world.entities.values()].find(l=>l.record.motion==='dynamic');if(crate)city.world.interact({entityId:crate.record.id,action:'impulse',impulse:[16,4,3]});};
        $('bindReset').onclick = () => { inp.resetBinds(); store.set('binds', JSON.stringify(inp.binds)); draw(); };
        const open = (v) => {
            panel.hidden = !v;
            setBtn.classList.toggle('on', v);
            if (v) { try { document.exitPointerLock?.(); } catch { } inp.clearKeys(); }
            else { waiting = null; inp.capturing = false; draw(); }
        };
        setBtn.onclick = (e) => { open(panel.hidden); e.currentTarget.blur(); };
        $('setClose').onclick = () => open(false);
        addEventListener('keydown', (e) => { if (e.code === 'Tab' && !waiting) { e.preventDefault(); open(panel.hidden); } });
        for (const el of [sens, inv, auto])
            el.addEventListener('keydown', (e) => { if (e.code !== 'Tab') e.stopPropagation(); });
        const coarse = matchMedia('(pointer: coarse)').matches;
        scene.onAfterRenderObservable.add(() => {
            const locked = document.pointerLockElement === canvas;
            const msg = coarse || vpad.shown || !panel.hidden || locked ? '' : inp.lockBlocked ? '드래그로 시점 조작 · 방향키로도 회전 · Tab 설정' : '클릭하면 마우스로 시점 조작 · Esc 해제 · Tab 설정';
            if (hint.textContent !== msg) { hint.textContent = msg; hint.hidden = !msg; }
        });
    }
    const ctl = document.querySelector('.controls');
    if (ctl)
        ctl.textContent = 'WASD 이동 · Shift 달리기 · C 천천히 걷기 · Space 점프/오르기 · E/F 잡기 · Q/G 놓기 · V 시점 · R 카메라 정렬 · 휠 거리 · Tab 설정';
    const stations = $('station');
    const ALL_STATIONS = city.stations;
    for (const st of ALL_STATIONS) {
        const option = document.createElement('option');
        option.value = st.id;
        option.textContent = st.label;
        stations.appendChild(option);
    }
    const go = () => { const st = ALL_STATIONS.find(x => x.id === stations.value) ?? ALL_STATIONS[0]; player.reset(new core_1.Vector3(...st.foot), st.yaw); city.look.update(scene.activeCamera, true); };
    stations.onchange = go;
    $('reset').onclick = go;
    $('view').onclick = () => player.input.press('toggleView');
    $('loading').hidden = true;
    player.render(1 / 60);
    let hudAt=0, qualityAt=performance.now(), fpsAverage=30, slowWindows=0, fastWindows=0, drops=0;
    scene.onBeforeRenderObservable.add(() => {
        if (player.motor.footPosition.y < -8)
            player.reset(spawn.clone());
        // 물리(60Hz 고정 스텝) 사이 렌더 보간 계수
        const sub = scene.getPhysicsEngine().getSubTimeStep();
        const alpha = sub > 0 ? Math.max(0, Math.min(1, (scene._physicsTimeAccumulator ?? sub) / sub)) : 1;
        const fdt = Math.min(0.05, engine.getDeltaTime() / 1000 || 1 / 60);
        player.input.poll(fdt);
        player.render(fdt, alpha);
        if (outer.parked?.dirty) city.look.invalidateShadow();
        city.look.update(scene.activeCamera);
        outer.render(alpha);
        const v = player.behavior.view;
        const focus = player.behavior.interaction.focus;
        const current = v.interaction;
        const now=performance.now();
        if(now-qualityAt>1800){
            qualityAt=now; fpsAverage=fpsAverage*.6+engine.getFps()*.4;
            if(fpsAverage<28){slowWindows++;fastWindows=0;}else if(fpsAverage>52){fastWindows++;slowWindows=0;}else{slowWindows=0;fastWindows=0;}
            if(slowWindows>=2&&city.look.performanceTier<2){city.look.setPerformanceTier(city.look.performanceTier+1);slowWindows=0;drops++;}
            // 한 번 내려간 기기는 다시 올려도 또 내려간다. 단계가 오르내리며 화면이 깜빡이지 않게 복귀는 한 번만
            if(fastWindows>=5&&drops<2&&city.look.performanceTier>(mobile?1:0)){city.look.setPerformanceTier(city.look.performanceTier-1);fastWindows=0;}
            const old=engine.getHardwareScalingLevel(), limit=Math.max(1.9,devicePixelRatio*1.6);
            if(fpsAverage<25 && old<limit)engine.setHardwareScalingLevel(Math.min(limit,old*1.12));
            else if(fpsAverage>57 && drops<2 && old>Math.max(1,devicePixelRatio/(mobile?.9:1.25)))engine.setHardwareScalingLevel(Math.max(Math.max(1,devicePixelRatio/(mobile?.9:1.25)),old/1.06));
        }
        if(now-hudAt>=180){
        hudAt=now;
        $('status').textContent = `${graphics} · ${Math.round(engine.getFps())} FPS · ${player.behavior.firstPerson ? '1인칭' : '3인칭'}`;
        $('state').textContent = `${v.traverse?.plan.kind ?? v.mode} · ${player.motor.support} · ${player.motor.velocity.length().toFixed(1)} m/s · (디버그) 체력 ${Math.round((v.stamina ?? 1) * 100)}%${v.winded ? ' 탈진' : ''}`;
        const pos = player.motor.footPosition;
        $('coords').textContent = `X ${pos.x.toFixed(2)}  Y ${pos.y.toFixed(2)}  Z ${pos.z.toFixed(2)} · L ${v.hands.L.weight.toFixed(2)} / R ${v.hands.R.weight.toFixed(2)}`;
        }
        const vh = v.vehicle;
        $('prompt').textContent = vh ? (vh.msgT > 0 ? vh.msg : vh.phase === 'drive' ? (vh.side === 'R' ? `${vh.veh.spec.label} 조수석 · E 내리기 · Q 운전석으로` : `${vh.veh.spec.label} · ${Math.round(vh.veh.speed * 3.6)} km/h · W/S 가속·브레이크 · A/D 조향 · Space 사이드 · E 내리기 · Q 조수석으로`) : '') : current ? `${current.spec.label ?? current.spec.id} · ${current.phase === 'release' ? '놓는 중' : current.spec.kind === 'hinge' || current.spec.kind === 'slide' ? 'E 길게 + W/S · 조절' : 'E · 놓기'}` : focus ? `E · ${focus.label ?? focus.id}` : v.usable ? `E · ${v.usable}` : '';
        if (vpad.shown) {
            // 터치에서는 키 이름 대신 행동만
            const el = $('prompt');
            if (vh && vh.phase === 'drive' && !(vh.msgT > 0)) el.textContent = '';
            else el.textContent = el.textContent.replace('E 길게 + W/S · 조절', '누른 채 스틱 위아래로 조절').replace(/^E · /, '').replace(' · E · 놓기', ' · 놓기');
            const drive = vh?.phase === 'drive', act = current ? (current.spec.kind === 'carry' ? '내려놓기' : '놓기') : focus ? (focus.kind === 'carry' ? '들기' : focus.kind === 'push' ? '밀기' : '열기') : v.usable ? (/타기/.test(v.usable) ? '타기' : '사용') : '';
            vpad.setButtons(drive
                ? { interact: { text: '내리기' }, jump: { text: '사이드' }, secondary: { text: '옆자리' }, run: { text: '달리기', off: true }, view: { text: '시점' } }
                : { interact: { text: act || '잡기', ready: !!act }, jump: { text: '점프' }, secondary: { text: '놓기', off: !current }, run: { text: '달리기' }, view: { text: '시점' } });
        }
        $('prompt').hidden = !$('prompt').textContent;
    });
    // ───────── 소리: 에셋 없이 WebAudio로 합성(발소리·숨·심장·착지·문·차·엘리베이터) ─────────
    // 첫 클릭/키/터치에서 켜진다(브라우저 자동재생 정책). M = 음소거, 설정 패널 '음량'.
    const sfx = (() => {
        let ctx = null, master = null, noiseBuf = null, muted = store.get('muted') === '1';
        let vol = Math.max(0, Math.min(1, parseFloat(store.get('vol') ?? '0.8')));
        const loops = {};
        const ensure = () => {
            if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            try { ctx = new AC(); } catch { ctx = null; return; }
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -14; comp.ratio.value = 4;
            master = ctx.createGain();
            master.gain.value = muted ? 0 : vol * 2.4;
            master.connect(comp).connect(ctx.destination);
            noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
            const d = noiseBuf.getChannelData(0);
            for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        };
        for (const ev of ['pointerdown', 'keydown', 'touchstart'])
            addEventListener(ev, ensure, { capture: true, passive: true });
        const setVol = (v) => { vol = v; store.set('vol', String(v)); if (master) master.gain.setTargetAtTime(muted ? 0 : vol * 2.4, ctx.currentTime, 0.05); };
        const toggleMute = () => { muted = !muted; store.set('muted', muted ? '1' : '0'); if (master) master.gain.setTargetAtTime(muted ? 0 : vol * 2.4, ctx.currentTime, 0.05); return muted; };
        // 위치 소리: 카메라 기준 거리 감쇠 + 좌우
        const place = (pos) => {
            const cam = scene.activeCamera;
            if (!pos || !cam) return { g: 1, pan: 0 };
            const d = pos.subtract(cam.globalPosition ?? cam.position), dist = d.length();
            const right = core_1.Vector3.Cross(cam.upVector ?? core_1.Vector3.Up(), cam.getForwardRay(1).direction).normalize();
            return { g: 1 / (1 + 0.28 * Math.max(0, dist - 1.5)), pan: dist > 0.3 ? Math.max(-0.85, Math.min(0.85, core_1.Vector3.Dot(d, right) / dist)) : 0 };
        };
        const out = (gain, pan) => {
            const g = ctx.createGain();
            g.gain.value = gain;
            if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(master); }
            else g.connect(master);
            return g;
        };
        // 짧은 소리 조각: 필터 거친 잡음 + 낮은 쿵
        const burst = (o) => {
            if (!ctx || ctx.state !== 'running') return;
            const t = ctx.currentTime + (o.delay ?? 0), dst = out(o.gain, o.pan ?? 0);
            if (o.noise) {
                const src = ctx.createBufferSource();
                src.buffer = noiseBuf;
                src.playbackRate.value = o.rate ?? 1;
                const f = ctx.createBiquadFilter();
                f.type = o.ftype ?? 'bandpass'; f.frequency.value = o.freq; f.Q.value = o.q ?? 0.8;
                if (o.sweep) f.frequency.exponentialRampToValueAtTime(o.sweep, t + o.dur);
                const e = ctx.createGain();
                e.gain.setValueAtTime(0.0001, t);
                e.gain.exponentialRampToValueAtTime(o.noise, t + (o.att ?? 0.004));
                e.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
                src.connect(f).connect(e).connect(dst);
                src.start(t, Math.random() * 1.5);
                src.stop(t + o.dur + 0.05);
            }
            for (const tone of o.tones ?? []) {
                const os = ctx.createOscillator();
                os.type = tone.type ?? 'sine';
                os.frequency.setValueAtTime(tone.f, t);
                if (tone.to) os.frequency.exponentialRampToValueAtTime(tone.to, t + tone.dur);
                const e = ctx.createGain();
                e.gain.setValueAtTime(0.0001, t);
                e.gain.exponentialRampToValueAtTime(tone.g, t + (tone.att ?? 0.004));
                e.gain.exponentialRampToValueAtTime(0.0001, t + tone.dur);
                os.connect(e).connect(dst);
                os.start(t);
                os.stop(t + tone.dur + 0.05);
            }
        };
        const jit = (x, a = 0.1) => x * (1 + (Math.random() * 2 - 1) * a);
        // 계속 나는 소리(엔진·바람·삐걱임·엘리베이터 모터): 노드를 한 번 만들고 값만 바꾼다
        const loop = (name, build) => {
            if (!ctx || ctx.state !== 'running') return null;
            if (!loops[name]) loops[name] = build();
            return loops[name];
        };
        const noiseLoop = (ftype, freq, q) => {
            const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
            const f = ctx.createBiquadFilter(); f.type = ftype; f.frequency.value = freq; f.Q.value = q;
            const g = ctx.createGain(); g.gain.value = 0;
            const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
            src.connect(f).connect(g); if (p) g.connect(p).connect(master); else g.connect(master);
            src.start();
            return { src, f, g, p };
        };
        const setLoop = (L, gain, pan = 0, tc = 0.08) => { if (!L) return; L.g.gain.setTargetAtTime(gain, ctx.currentTime, tc); if (L.p) L.p.pan.setTargetAtTime(pan, ctx.currentTime, 0.1); };
        // ── 개별 소리 ──
        const SURF = {
            concrete: { freq: 1700, q: 0.7, n: 0.55, thump: 95 },
            metal: { freq: 2600, q: 1.4, n: 0.4, thump: 120, ring: [430, 1170] },
            wood: { freq: 900, q: 0.9, n: 0.5, thump: 150 },
        };
        const step = (power, surf, pan) => {
            const S = SURF[surf] ?? SURF.concrete, g = 0.16 + 0.5 * power;
            burst({ gain: g, pan, noise: S.n, freq: jit(S.freq, 0.12), q: S.q, dur: jit(0.07 + 0.05 * power, 0.15), rate: jit(1, 0.1),
                tones: [{ f: jit(S.thump, 0.1), to: S.thump * 0.6, g: 0.5 + 0.4 * power, dur: 0.07 }, ...(S.ring ? S.ring.map(f => ({ f: jit(f, 0.03), g: 0.05 * power + 0.02, dur: 0.22 })) : [])] });
        };
        const land = (v, surf) => {
            const k = Math.max(0, Math.min(1, (v - 1.5) / 7));
            if (k <= 0) return;
            const S = SURF[surf] ?? SURF.concrete;
            burst({ gain: 0.35 + 0.65 * k, noise: 0.7, ftype: 'lowpass', freq: 700 + 900 * k, dur: 0.16 + 0.1 * k, tones: [{ f: 70, to: 38, g: 0.9, dur: 0.22 + 0.12 * k }, ...(S.ring ? [{ f: 520, g: 0.08 * k, dur: 0.4 }] : [])] });
            if (k > 0.5) burst({ gain: 0.25 * k, noise: 0.6, freq: 750, q: 1.2, dur: 0.28, delay: 0.08, att: 0.03 }); // 억 하는 숨
        };
        const breathOut = (g, len = 0.32, delay = 0) => burst({ gain: g, noise: 0.5, freq: jit(720, 0.1), q: 1.1, dur: len, att: len * 0.25, delay });
        const breathIn = (g, len = 0.3, delay = 0) => burst({ gain: g, noise: 0.45, freq: jit(1250, 0.1), q: 0.9, dur: len, att: len * 0.6, delay, sweep: 1700 });
        const beat = (g) => { burst({ gain: g, tones: [{ f: 58, to: 42, g: 1, dur: 0.09 }] }); burst({ gain: g * 0.7, delay: 0.16, tones: [{ f: 52, to: 40, g: 1, dur: 0.08 }] }); };
        const click = (g, pan) => { burst({ gain: g, pan, noise: 0.8, ftype: 'highpass', freq: 2600, dur: 0.018 }); burst({ gain: g * 0.8, pan, delay: 0.05, noise: 0.7, ftype: 'highpass', freq: 3200, dur: 0.015 }); };
        const slam = (g, pan, car) => burst({ gain: g, pan, noise: 0.9, ftype: 'lowpass', freq: car ? 900 : 600, dur: car ? 0.16 : 0.22, tones: [{ f: car ? 95 : 70, to: 45, g: 1, dur: car ? 0.14 : 0.2 }, { f: car ? 330 : 210, g: 0.25, dur: 0.08 }] });
        const ding = (g, pan) => { burst({ gain: g, pan, tones: [{ f: 1318, g: 0.6, dur: 1.4, att: 0.005 }, { f: 2636, g: 0.12, dur: 0.6 }] }); burst({ gain: g, pan, delay: 0.45, tones: [{ f: 1046, g: 0.6, dur: 1.6 }, { f: 2092, g: 0.1, dur: 0.6 }] }); };
        return { ensure, setVol, toggleMute, get master() { return master; }, get vol() { return vol; }, get muted() { return muted; }, get ctx() { return ctx; }, place, step, land, breathIn, breathOut, beat, click, slam, ding, burst, loop, noiseLoop, setLoop };
    })();
    // 발밑 재질(물리 레이캐스트로 밟은 물체 이름을 본다)
    const surfaceAt = (p) => {
        try {
            const res = new core_1.PhysicsRaycastResult();
            scene.getPhysicsEngine().raycastToRef(p.add(new core_1.Vector3(0, 0.3, 0)), p.add(new core_1.Vector3(0, -0.6, 0)), res);
            const n = (res.hasHit && res.body?.transformNode?.name) || '';
            if (/elev|host|steel|truck|sedan|bongo|metal|rail/i.test(n)) return 'metal';
            if (/wood|crate|table|pallet|shelf|desk|bench/i.test(n)) return 'wood';
        } catch { }
        return 'concrete';
    };
    {
        // 설정 패널에 음량 줄 추가
        const panel = document.getElementById('settings');
        const row = document.createElement('div');
        row.className = 'row';
        row.innerHTML = `<label>음량 <output id="volOut"></output></label><input id="vol" type="range" min="0" max="1" step="0.05">`;
        panel?.querySelector('.row')?.before(row);
        const vs = document.getElementById('vol'), vo = document.getElementById('volOut');
        if (vs) {
            const show = () => { vo.textContent = sfx.muted ? '음소거 (M)' : `${Math.round(sfx.vol * 100)}%`; };
            vs.value = String(sfx.vol); show();
            vs.oninput = () => { sfx.setVol(parseFloat(vs.value)); show(); };
            vs.addEventListener('keydown', (e) => { if (e.code !== 'Tab') e.stopPropagation(); });
            addEventListener('keydown', (e) => { if (e.code === 'KeyM' && !e.repeat && document.activeElement?.tagName !== 'INPUT') { sfx.toggleMute(); show(); } });
        }
    }
    {
        const st = { clock: 0, sup: { L: 1, R: 1 }, air: false, vyMin: 0, breathT: 0, breathPh: 0, beatT: 0, exert: 0, doors: new Map(), elevPhase: '', vehDoor: new Map(), lastStepT: 0 };
        const world_ = world;
        scene.onBeforeRenderObservable.add(() => {
            const ctx = sfx.ctx;
            if (!ctx || ctx.state !== 'running') return;
            const dt = Math.min(0.05, engine.getDeltaTime() / 1000 || 1 / 60), now = ctx.currentTime;
            st.clock += dt;
            const m = player.motor, v = player.behavior.view, inVeh = !!v.vehicle && v.vehicle.phase !== 'approach' && v.vehicle.phase !== 'open';
            const hs = Math.hypot(m.velocity.x, m.velocity.z);
            // 발소리: 발이 디딤으로 바뀌는 순간
            const sup = player.solver.diag?.support ?? {};
            if (!inVeh && m.support === 'grounded') {
                for (const s2 of ['L', 'R']) {
                    const cur = sup[s2] ?? 0;
                    if (st.sup[s2] < 0.5 && cur >= 0.5 && hs > 0.35 && st.clock - st.lastStepT > 0.12) {
                        st.lastStepT = st.clock;
                        const power = Math.max(0, Math.min(1, (hs - 0.6) / 5.5));
                        sfx.step(power, surfaceAt(m.footPosition), player.behavior.firstPerson ? (s2 === 'L' ? -0.12 : 0.12) : 0);
                    }
                    st.sup[s2] = cur;
                }
            }
            else st.sup.L = st.sup.R = 1;
            // 도약·착지
            if (!inVeh) {
                const air = m.support === 'airborne';
                if (air && !st.air) { st.vyMin = 0; if (m.velocity.y > 2.5) sfx.breathOut(0.25, 0.16); }
                if (air) st.vyMin = Math.min(st.vyMin, m.velocity.y);
                if (!air && st.air && !v.traverse) sfx.land(-st.vyMin, surfaceAt(m.footPosition));
                st.air = air;
            }
            // 숨: 뛰거나 지칠수록 빠르고 크게. 가만히 쉬면 들리지 않는다
            const fat = v.fatigue ?? 0, running = !inVeh && hs > 4.3 ? 1 : 0;
            st.exert += ((Math.max(fat, running * 0.45, hs > 2 && !inVeh ? 0.12 : 0)) - st.exert) * (1 - Math.exp(-dt * 0.8));
            const e = st.exert;
            if (e > 0.1) {
                st.breathT -= dt;
                if (st.breathT <= 0) {
                    const T = 3.4 - 2.5 * Math.min(1, e), g = 0.05 + 0.32 * e * e;
                    sfx.breathIn(g * 0.8, T * 0.32);
                    sfx.breathOut(g, T * 0.38, T * 0.4);
                    st.breathT = T * (0.92 + Math.random() * 0.16);
                }
            }
            else st.breathT = 0.3;
            // 심장: 많이 지쳤을 때만
            if (fat > 0.45) {
                st.beatT -= dt;
                if (st.beatT <= 0) { sfx.beat(0.35 * (fat - 0.45) / 0.55 + 0.05); st.beatT = 60 / (80 + 70 * fat); }
            }
            // 문·서랍: 값 변화량으로 걸쇠·삐걱임·쾅
            let creak = 0, creakPan = 0, rub = 0, rubPan = 0;
            for (const spec of world_.specs ?? []) {
                const art = spec.hinge ?? spec.slide;
                if (!art) continue;
                const val = world_.articulatedValue(spec.id) ?? 0, prev = st.doors.get(spec.id);
                const w = prev ? (val - prev.val) / dt : 0, rest = art.initial ?? art.min ?? 0, tol = spec.hinge ? 0.04 : 0.01;
                const closed = Math.abs(val - rest) < tol, moving = Math.abs(w) > (spec.hinge ? 0.06 : 0.02);
                st.doors.set(spec.id, { val, w, closed, moving, peak: moving ? Math.max(prev?.peak ?? 0, Math.abs(w)) : 0 });
                if (!prev) continue;
                const pos = spec.node?.getAbsolutePosition?.(), pl = sfx.place(pos);
                // 닫힌 채 움직이기 시작 = 걸쇠 딸깍, 움직이다 닫힘에 닿음 = 쾅(빠를수록 큼)
                if (moving && !prev.moving && prev.closed) sfx.click(0.5 * pl.g, pl.pan);
                if (closed && !prev.closed && (prev.peak ?? 0) > (spec.hinge ? 0.3 : 0.08)) sfx.slam(Math.min(1, Math.abs(prev.w) * (spec.hinge ? 0.6 : 3) + 0.25) * pl.g, pl.pan, false);
                if (spec.hinge) { const c = Math.min(1, Math.abs(w) / 1.6) * pl.g; if (c > creak) { creak = c; creakPan = pl.pan; } }
                else { const c = Math.min(1, Math.abs(w) / 0.6) * pl.g; if (c > rub) { rub = c; rubPan = pl.pan; } }
            }
            const CR = sfx.loop('creak', () => { const L = sfx.noiseLoop('bandpass', 900, 9); const lfo = ctx.createOscillator(); lfo.frequency.value = 23; const lg = ctx.createGain(); lg.gain.value = 500; lfo.connect(lg).connect(L.f.frequency); lfo.start(); L.lfo = lfo; return L; });
            if (CR) { CR.lfo.frequency.setTargetAtTime(14 + 30 * creak, now, 0.1); sfx.setLoop(CR, 0.55 * creak * creak, creakPan); }
            sfx.setLoop(sfx.loop('rub', () => sfx.noiseLoop('lowpass', 420, 0.7)), 0.3 * rub, rubPan);
            // 엘리베이터: 모터 웅웅, 도착 딩, 문 모터
            const el = outer.elevator;
            if (el) {
                const ep = new core_1.Vector3(0, el.y + 1.2, 0), elMesh = scene.getMeshByName('elev-floor');
                const pl = sfx.place(elMesh ? elMesh.getAbsolutePosition().add(new core_1.Vector3(0, 1.2, 0)) : ep);
                const hum = sfx.loop('elevHum', () => { const L = sfx.noiseLoop('lowpass', 260, 1.5); const o = ctx.createOscillator(); o.frequency.value = 110; const og = ctx.createGain(); og.gain.value = 0.25; o.connect(og).connect(L.g); o.start(); return L; });
                sfx.setLoop(hum, el.phase === 'moving' ? 0.28 * pl.g : 0, pl.pan, 0.3);
                const dm = sfx.loop('elevDoor', () => sfx.noiseLoop('bandpass', 380, 2));
                sfx.setLoop(dm, el.phase === 'opening' || el.phase === 'closing' ? 0.18 * pl.g : 0, pl.pan, 0.1);
                if (st.elevPhase === 'moving' && el.phase !== 'moving') sfx.ding(0.35 * pl.g, pl.pan);
                st.elevPhase = el.phase;
            }
            // 차: 문 소리, 엔진(속도·가속 페달로 회전수), 타이어 끌림, 바람
            let eng = null;
            for (const veh of outer.vehicles ?? []) {
                const pl = sfx.place(veh.host?.position);
                for (const [k, a] of [['L', veh.doorAngle ?? 0], ['R', veh.doorAngleR ?? 0]]) {
                    const key = veh.id + k, prev = st.vehDoor.get(key) ?? a;
                    if (prev < 0.03 && a >= 0.03) sfx.click(0.55 * pl.g, pl.pan);
                    if (prev >= 0.03 && a < 0.03) sfx.slam(0.9 * pl.g, pl.pan, true);
                    st.vehDoor.set(key, a);
                }
                if (v.vehicle && v.vehicle.veh === veh && inVeh) eng = veh;
            }
            const E = sfx.loop('engine', () => {
                const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
                const o2 = ctx.createOscillator(); o2.type = 'square';
                const g2 = ctx.createGain(); g2.gain.value = 0.35;
                const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; f.Q.value = 2;
                const g = ctx.createGain(); g.gain.value = 0;
                o1.connect(f); o2.connect(g2).connect(f); f.connect(g).connect(sfx.master);
                o1.start(); o2.start();
                const rumble = sfx.noiseLoop('lowpass', 180, 1);
                return { o1, o2, f, g, rumble, rpm: 0 };
            });
            if (E) {
                if (eng) {
                    const sp = Math.abs(eng.fwdSpeed ?? eng.speed), big = eng.type === 'truck', mid = eng.type === 'bongo';
                    const span = big ? 4.2 : mid ? 5.5 : 7.5, gear = Math.min(5, Math.floor(sp / span));
                    const th = Math.max(eng.ctl.throttle, 0);
                    const want = (big ? 650 : 800) + (sp - gear * span) / span * (big ? 1500 : 3200) + gear * (big ? 120 : 250) + th * (big ? 350 : 700);
                    E.rpm += (want - E.rpm) * (1 - Math.exp(-dt * 6));
                    const f0 = E.rpm / 60 * (big ? 3 : 2);
                    E.o1.frequency.setTargetAtTime(f0, now, 0.04);
                    E.o2.frequency.setTargetAtTime(f0 * 0.5, now, 0.04);
                    E.f.frequency.setTargetAtTime(220 + th * 1400 + E.rpm * 0.12, now, 0.06);
                    E.g.gain.setTargetAtTime((0.1 + 0.16 * th) * (player.behavior.firstPerson ? 0.8 : 0.6), now, 0.1);
                    sfx.setLoop(E.rumble, (big ? 0.35 : 0.18) + 0.2 * th, 0, 0.1);
                }
                else { E.g.gain.setTargetAtTime(0, now, 0.25); sfx.setLoop(E.rumble, 0, 0, 0.25); E.rpm = 0; }
            }
            let skid = 0, wind = 0;
            if (eng) {
                const lin = eng.body.getLinearVelocity(), r = eng.dirWorld(new core_1.Vector3(1, 0, 0));
                const lat = Math.abs(core_1.Vector3.Dot(lin, r));
                skid = Math.min(1, Math.max(0, (lat - 1.8) / 4) + (eng.ctl.handbrake > 0.5 && eng.speed > 3 ? 0.5 : 0));
                wind = Math.min(1, Math.max(0, (eng.speed - 6) / 20));
            }
            else if (m.support === 'airborne') wind = Math.min(1, Math.max(0, (-m.velocity.y - 4) / 10));
            sfx.setLoop(sfx.loop('skid', () => sfx.noiseLoop('bandpass', 1400, 3)), 0.35 * skid);
            sfx.setLoop(sfx.loop('wind', () => sfx.noiseLoop('lowpass', 500, 0.5)), 0.22 * wind, 0, 0.3);
        });
    }
    // ───────── 몰입 화면: 개발 도구(구역 선택·디버그 수치·깨알 조작 안내)는 기본 숨김, F1 / ☰ 로 켬 ─────────
    {
        const css = document.createElement('style');
        css.textContent = `body.immersive #overlay .brand,body.immersive #overlay .tools,body.immersive #overlay .meta,body.immersive #overlay .controls{display:none!important}
#devBtn{position:fixed;top:12px;left:12px;z-index:31;width:34px;height:34px;border-radius:10px;border:1px solid #ffffff38;background:#0d151a73;color:#fff;font:17px system-ui;cursor:pointer;opacity:.5;padding:0}
#devBtn:hover,body:not(.immersive) #devBtn{opacity:.95}body:not(.immersive) #overlay .brand{padding-left:44px}
#lockhint:empty,#lockhint[hidden]{display:none}
body.vpad-on #overlay .prompt{pointer-events:auto;touch-action:none;bottom:auto;top:62%;padding:12px 20px;font-size:15px}
#overlay .prompt{top:auto;bottom:15%;font:600 13px system-ui,sans-serif;background:#0a1115b3;padding:8px 14px;border-radius:18px;letter-spacing:.2px;color:#f3f5f2;box-shadow:0 2px 14px #0005}
#speedo{position:fixed;right:24px;bottom:22px;z-index:12;color:#fff;font:700 30px system-ui,sans-serif;text-shadow:0 1px 10px #000b;pointer-events:none;font-variant-numeric:tabular-nums}#speedo small{font-size:12px;font-weight:600;opacity:.75;margin-left:5px}
#toast{position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:32;color:#fff;font:600 12px system-ui,sans-serif;background:#0a1115b8;padding:8px 15px;border-radius:16px;pointer-events:none;transition:opacity 1s;white-space:nowrap}`;
        document.head.appendChild(css);
        const dev = store.get('devui') === '1';
        document.body.classList.toggle('immersive', !dev);
        const btn = document.createElement('button');
        btn.id = 'devBtn'; btn.textContent = '☰'; btn.title = '개발 도구 (F1)';
        document.body.appendChild(btn);
        const toggle = () => { const on = document.body.classList.toggle('immersive'); store.set('devui', on ? '0' : '1'); btn.blur(); canvas.focus(); };
        btn.onclick = toggle;
        addEventListener('keydown', (e) => { if (e.code === 'F1') { e.preventDefault(); toggle(); } });
        const sp = document.createElement('div'); sp.id = 'speedo'; sp.hidden = true; document.body.appendChild(sp);
        const toast = document.createElement('div'); toast.id = 'toast';
        const touch = matchMedia('(pointer: coarse)').matches;
        toast.textContent = touch ? '☰ 개발 도구 · 화면 오른쪽 드래그 = 시점' : 'Tab 설정 · M 소리 끄기 · F1 개발 도구';
        document.body.appendChild(toast);
        setTimeout(() => { toast.style.opacity = '0'; }, 6000);
        setTimeout(() => toast.remove(), 7200);
        // 운전 중 조작 안내는 처음 몇 초만, 이후엔 속도만(3인칭에서만 — 1인칭은 계기판이 보임)
        let driveT = 0, lastPhase = '';
        scene.onBeforeRenderObservable.add(() => {
            const vh = player.behavior.view.vehicle, pr = document.getElementById('prompt');
            const dt = Math.min(0.05, engine.getDeltaTime() / 1000 || 1 / 60);
            const ph = vh ? vh.phase : '';
            if (ph === 'drive') driveT += dt; else driveT = 0;
            if (ph === 'drive' && lastPhase !== 'drive' && lastPhase !== '') driveT = 0;
            lastPhase = ph;
            if (vh && ph === 'drive' && !(vh.msgT > 0) && driveT > 5) { pr.hidden = true; }
            const showSp = !!vh && ph === 'drive' && vh.side === 'L' && !player.behavior.firstPerson;
            sp.hidden = !showSp;
            if (showSp) sp.innerHTML = `${Math.round(vh.veh.speed * 3.6)}<small>km/h</small>`;
        });
    }
    engine.runRenderLoop(() => scene.render());
    window.addEventListener('resize', () => engine.resize());
    // Headless 검증/통합 개발용 상태 참조. 별도 가짜 물리 상태를 만들지 않는다.
    Object.assign(window, { d21: { scene, engine, world, player, sfx } });
}
module.exports.ready = main();


}

