export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HumanRig = void 0;
/**
 * 인체 모델(GLB) 로드와 관절 노드 바인딩.
 *
 * 모델 요구사항(교체 시 지켜야 할 것):
 *  - JOINTS의 이름을 가진 노드가 있어야 한다(TransformNode 또는 스킨 뼈에 연결된 노드).
 *  - 바인드 포즈에서 관절 로컬 회전이 항등, 위 Skeleton.ts의 축 규약을 따른다.
 *  - 원점 = 두 발 사이 바닥, 정면 +Z, 단위 m.
 */
const core_1 = require("@babylonjs/core");
require("@babylonjs/loaders/glTF");
const Skeleton_1 = require("./Skeleton");
class HumanRig {
    root;
    joints;
    meshes;
    skeleton;
    /** 관절별 메시(1인칭에서 머리 숨김 등 표시 제어용). */
    meshesByJoint = new Map();
    constructor(root, joints, measure, meshes) {
        this.root = root;
        this.joints = joints;
        this.meshes = meshes;
        this.skeleton = new Skeleton_1.Skeleton(measure);
        for (const m of meshes) {
            let n = m.parent;
            while (n && !Skeleton_1.JOINTS.includes(n.name))
                n = n.parent;
            if (!n)
                continue;
            const list = this.meshesByJoint.get(n.name) ?? [];
            list.push(m);
            this.meshesByJoint.set(n.name, list);
        }
    }
    static async load(scene, url, parent) {
        const c = await (0, core_1.LoadAssetContainerAsync)(url, scene);
        c.addAllToScene();
        const top = c.rootNodes[0];
        top.parent = parent;
        const joints = {};
        const all = top.getChildTransformNodes(false);
        for (const j of Skeleton_1.JOINTS) {
            const n = all.find((x) => x.name === j);
            if (!n)
                throw new Error(`인체 모델에 관절 노드 없음: ${j}`);
            if (!n.rotationQuaternion)
                n.rotationQuaternion = core_1.Quaternion.FromEulerVector(n.rotation);
            joints[j] = n;
        }
        // 바인드 측정
        const offset = {};
        for (const j of Skeleton_1.JOINTS)
            offset[j] = joints[j].position.clone();
        // pelvis의 모델 공간 위치: 모델 루트(top 이하) 누적
        const pelvisModel = core_1.Vector3.Zero();
        for (let n = joints.pelvis; n && n !== parent; n = n.parent) {
            if (n.position)
                pelvisModel.addInPlace(n.position);
        }
        offset.pelvis = pelvisModel;
        // pelvis 이외의 중간 노드(glTF 루트 등)는 원점이어야 한다
        for (let n = joints.pelvis.parent; n && n !== parent; n = n.parent) {
            n.position?.setAll(0);
            if (n.rotationQuaternion)
                n.rotationQuaternion.set(0, 0, 0, 1);
            n.rotation?.setAll(0);
            n.scaling?.setAll(1);
        }
        const len = (j) => offset[j].length();
        const meshes = top.getChildMeshes(false);
        // 키·발 측정: 바운딩
        let maxY = -Infinity;
        let footFwd = 0.12, footHeel = 0.04;
        parent.computeWorldMatrix(true);
        for (const m of meshes) {
            m.computeWorldMatrix(true);
            const bb = m.getBoundingInfo().boundingBox;
            maxY = Math.max(maxY, bb.maximumWorld.y - parent.getAbsolutePosition().y);
        }
        for (const m of meshes) {
            let n = m.parent;
            while (n && n.name !== 'foot_L')
                n = n.parent;
            if (!n)
                continue;
            const bb = m.getBoundingInfo().boundingBox;
            footFwd = Math.max(footFwd, bb.maximum.z);
            footHeel = Math.max(footHeel, -bb.minimum.z);
        }
        const ankleH = pelvisModel.y + offset.thigh_L.y + offset.shin_L.y + offset.foot_L.y;
        const measure = {
            offset,
            thigh: len('shin_L'),
            shin: len('foot_L'),
            upperArm: len('forearm_L'),
            forearm: len('hand_L'),
            ankleHeight: Math.max(0.03, ankleH),
            footForward: footFwd,
            footHeel,
            height: maxY,
            pelvisHeight: pelvisModel.y,
        };
        for (const m of meshes) {
            m.receiveShadows = true;
            m.isPickable = false;
        }
        return new HumanRig(parent, joints, measure, meshes);
    }
    /** 포즈를 노드에 기록. 렌더링 직전 1회. */
    apply(p) {
        for (const j of Skeleton_1.JOINTS)
            this.joints[j].rotationQuaternion.copyFrom(p.q[j]);
        this.joints.pelvis.position.copyFrom(p.pelvisPos);
    }
    /** 특정 관절 이하 메시 표시 레이어 지정(카메라 layerMask와 조합). */
    setLayer(j, mask) {
        for (const m of this.meshesByJoint.get(j) ?? [])
            m.layerMask = mask;
    }
}
exports.HumanRig = HumanRig;


}
