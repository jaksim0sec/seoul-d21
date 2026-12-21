export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TraversalSensor = void 0;
/**
 * 정면 장애물 형상 분석 → Vault/Mantle 가능 여부.
 *
 * 객체 종류(상자/벽/난간/가구/바위)를 묻지 않는다. 오직 형상 질의 결과(정면 벽면, 윗면 높이·평탄도,
 * 두께, 넘어간 뒤 바닥, 서 있을 공간)만으로 판정한다. 움직이는 강체 위 장애물이면 기준점을
 * 강체 로컬로 저장해 실행 중 강체가 움직여도 따라간다.
 */
const core_1 = require("@babylonjs/core");
const config_1 = require("../config");
const UP = new core_1.Vector3(0, 1, 0);
class TraversalSensor {
    q;
    constructor(q) {
        this.q = q;
    }
    /**
     * @param foot 현재 발 위치
     * @param dir  진행/바라보는 수평 방향(단위)
     * @param ignore 무시할 강체(들고 있는 물체)
     */
    /** 공중(점프·낙하 중) 잡기: 손이 닿는 높이의 모서리를 찾아 올라서기 계획을 만든다. */
    probeAir(foot, dir, ignore = []) {
        return this.probe(foot, dir, ignore, 0, true);
    }
    probe(foot, dir, ignore = [], extra = 0, air = false) {
        const T = config_1.CharacterConfig.traverse;
        const reachD = air ? 0.55 : T.probeDistance + extra;
        const maxH = air ? 2.05 : T.mantleMax, minH = air ? 0.45 : T.minHeight;
        const f = { ignore };
        const r = config_1.CharacterConfig.capsule.radius;
        // 1) 정면 벽면: 여러 높이에서 수평 레이
        let wall = null;
        for (const h of air ? [0.5, 0.8, 1.1, 1.4, 1.7, 1.95] : [0.36, 0.55, 0.8, 1.15, 1.45]) {
            const from = foot.add(UP.scale(h));
            const to = from.add(dir.scale(r + reachD));
            const hit = this.q.raycast(from, to, f);
            if (!hit)
                continue;
            if (Math.abs(hit.normal.y) > 0.6)
                continue;
            const nh = new core_1.Vector3(hit.normal.x, 0, hit.normal.z).normalize();
            if (core_1.Vector3.Dot(nh, dir) > -T.minApproachDot)
                continue;
            if (hit.surface.tags.includes('noTraverse'))
                return null;
            wall = { p: hit.point, n: nh };
            break;
        }
        if (!wall)
            return null;
        const a = wall.n.scale(-1); // 벽 안쪽 방향
        const wallDist = core_1.Vector3.Dot(wall.p.subtract(foot), a);
        if (wallDist > r + reachD)
            return null;
        // 2) 윗면
        const topFrom = wall.p.add(a.scale(0.1));
        topFrom.y = foot.y + maxH + 0.4;
        const topTo = topFrom.clone();
        topTo.y = foot.y + minH - 0.08;
        const top = this.q.raycast(topFrom, topTo, f);
        if (!top || top.normal.y < 0.75 || top.distance < 0.02)
            return null;
        if (top.surface.tags.includes('noTraverse'))
            return null;
        const height = top.point.y - foot.y;
        if (height < minH || height > maxH)
            return null;
        const edge = new core_1.Vector3(wall.p.x, top.point.y, wall.p.z).addInPlace(a.scale(0.04));
        if (air) {
            // 공중 잡기는 '매달릴 높이'가 있을 때만: 모서리 바로 앞 아래로 0.6 m 이상 비어 있어야 함(계단 단 제외)
            // (아래가 뚫린 보·처마도 잡을 수 있게 '벽면 연속'이 아니라 '모서리 아래 바닥까지 높이'로 판정)
            const below0 = wall.p.subtract(a.scale(0.06));
            below0.y = top.point.y - 0.03;
            const gb = this.q.raycast(below0, new core_1.Vector3(below0.x, top.point.y - 3, below0.z), f);
            const drop = gb ? top.point.y - gb.point.y : 3;
            if (drop < 0.6)
                return null;
        }
        // 3) 모서리 위 머리 공간
        const headroom = this.q.raycast(edge.add(UP.scale(0.03)), edge.add(UP.scale(0.95)), f);
        if (headroom)
            return null;
        // 4) 두께
        let depth = Infinity;
        let behind = null;
        for (const d of [0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1.1]) {
            const p = edge.add(a.scale(d));
            const from = p.add(UP.scale(0.25));
            const to = p.add(UP.scale(-(height + 1.4)));
            const h = this.q.raycast(from, to, f);
            if (!h || h.point.y < top.point.y - 0.3) {
                depth = d;
                break;
            }
        }
        // 얇은 높은 벽(두께 0.45 m 이하)은 올라설 수 없으니 잡고 넘어간다(지상·공중 공통)
        const climbOver = depth <= 0.45 && height > T.vaultMax;
        if ((!air && depth <= T.vaultMaxDepth && height <= T.vaultMax) || climbOver) {
            // VAULT: 뒤쪽 착지점
            const lp = edge.add(a.scale(depth + r + 0.3));
            const g = this.q.raycast(lp.add(UP.scale(0.3)), new core_1.Vector3(lp.x, foot.y - 1.6, lp.z), f);
            if (g && g.normal.y >= 0.7 && !g.surface.tags.includes('noStand')) {
                behind = g.point;
                // 넘어가는 경로 공간: 윗면 위 0.55 m 수평 통로
                const lane0 = edge.add(a.scale(-0.3)).addInPlace(UP.scale(0.6));
                const lane1 = behind.add(UP.scale(Math.max(0.6, top.point.y - behind.y + 0.6)));
                const blockedLane = this.q.sphereCast(lane0, lane1, 0.2, f);
                const roomAtLand = this.standRoom(behind, f);
                if (!blockedLane && roomAtLand)
                    return this.plan('vault', foot, a, edge, behind, height, depth, top.body, g.body);
            }
        }
        // MANTLE: 윗면에 서기
        if (top.surface.tags.includes('noStand'))
            return null;
        const sp = edge.add(a.scale(r + 0.12));
        const sg = this.q.raycast(sp.add(UP.scale(0.4)), sp.add(UP.scale(-0.3)), f);
        if (!sg || sg.normal.y < 0.75 || Math.abs(sg.point.y - top.point.y) > 0.15)
            return null;
        if (!this.standRoom(sg.point, f))
            return null;
        return this.plan('mantle', foot, a, edge, sg.point, height, depth, top.body, sg.body);
    }
    standRoom(foot, f) {
        const r = config_1.CharacterConfig.capsule.radius * 0.9;
        const hgt = config_1.CharacterConfig.capsule.height - 0.05;
        const c0 = foot.add(UP.scale(hgt / 2 + 0.6));
        const c1 = foot.add(UP.scale(hgt / 2 + 0.05));
        const hit = this.q.capsuleCast(c0, c1, r, hgt, f);
        return !hit;
    }
    plan(kind, foot, dir, edge, land, height, depth, body, landingBody) {
        const p = {
            kind,
            height,
            dir: dir.clone(),
            edge: edge.clone(),
            land: land.clone(),
            start: foot.clone(),
            anchor: null,
            depth,
        };
        if (body && this.q.bodyMass(body) === Infinity) {
            const fr = this.q.bodyFrame(body);
            if (fr) {
                const inv = core_1.Quaternion.Inverse(fr.rotation);
                const toLocal = (v) => v.subtract(fr.position).rotateByQuaternionToRef(inv, new core_1.Vector3());
                p.anchor = body;
                p.anchorLocal = { edge: toLocal(edge), land: toLocal(land), dir: dir.rotateByQuaternionToRef(inv, new core_1.Vector3()) };
            }
        }
        if (landingBody && this.q.bodyMass(landingBody) === Infinity) {
            const fr = this.q.bodyFrame(landingBody);
            p.landAnchor = { body: landingBody, local: land.subtract(fr.position).rotateByQuaternionToRef(core_1.Quaternion.Inverse(fr.rotation), new core_1.Vector3()) };
        }
        return p;
    }
    /** 앵커 강체가 움직였으면 계획 점들을 현재 위치로 갱신. */
    refresh(p) {
        if (p.landAnchor) {
            const fr = this.q.bodyFrame(p.landAnchor.body);
            p.landAnchor.local.rotateByQuaternionToRef(fr.rotation, p.land).addInPlace(fr.position);
        }
        if (!p.anchor || !p.anchorLocal)
            return;
        const fr = this.q.bodyFrame(p.anchor);
        const toWorld = (v, out) => v.rotateByQuaternionToRef(fr.rotation, out).addInPlace(fr.position);
        toWorld(p.anchorLocal.edge, p.edge);
        p.anchorLocal.dir.rotateByQuaternionToRef(fr.rotation, p.dir);
        p.dir.y = 0;
        p.dir.normalize();
    }
}
exports.TraversalSensor = TraversalSensor;


}
