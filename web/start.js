import citySystems from "./motion/city/CitySystems.js";
import parkedCars from "./motion/city/ParkedCars.js";
import module0 from "./motion/app/main.js";
import module1 from "./motion/character/CharacterSystem.js";
import module2 from "./motion/character/behavior/BehaviorController.js";
import module3 from "./motion/character/behavior/InteractionController.js";
import module4 from "./motion/character/behavior/traversalPath.js";
import module5 from "./motion/character/behavior/types.js";
import module6 from "./motion/character/camera/ViewCameras.js";
import module7 from "./motion/character/config.js";
import module8 from "./motion/character/index.js";
import module9 from "./motion/character/input/Intent.js";
import module10 from "./motion/character/input/devices.js";
import module11 from "./motion/character/motor/CharacterMotor.js";
import module12 from "./motion/character/pose/Gait.js";
import module13 from "./motion/character/pose/PoseSolver.js";
import module14 from "./motion/character/rig/HumanRig.js";
import module15 from "./motion/character/rig/Skeleton.js";
import module16 from "./motion/character/rig/ik.js";
import module17 from "./motion/character/sense/TraversalSensor.js";
import module18 from "./motion/world-link/HavokWorldLink.js";
import module19 from "./motion/vehicles/Vehicle.js";
import module20 from "./motion/world-link/types.js";
import {loadCity} from "./world/City.js";
import {loadBinary} from "./assets.js";
const modules = {
  "city/CitySystems": citySystems,
  "city/ParkedCars": parkedCars,
  "app/main": module0,
  "character/CharacterSystem": module1,
  "character/behavior/BehaviorController": module2,
  "character/behavior/InteractionController": module3,
  "character/behavior/traversalPath": module4,
  "character/behavior/types": module5,
  "character/camera/ViewCameras": module6,
  "character/config": module7,
  "character/index": module8,
  "character/input/Intent": module9,
  "character/input/devices": module10,
  "character/motor/CharacterMotor": module11,
  "character/pose/Gait": module12,
  "character/pose/PoseSolver": module13,
  "character/rig/HumanRig": module14,
  "character/rig/Skeleton": module15,
  "character/rig/ik": module16,
  "character/sense/TraversalSensor": module17,
  "world-link/HavokWorldLink": module18,
  "vehicles/Vehicle": module19,
  "world-link/types": module20
};
const status = document.getElementById("loading-text");
async function start(){
  if (!window.BABYLON || typeof window.HavokPhysics !== "function") throw Error("렌더링 엔진을 불러오지 못했습니다.");
  status.textContent = "인체 모델 및 물리 엔진 불러오는 중";
  const [model, wasm] = await Promise.all([loadBinary("human"), loadBinary("havok")]);
  const modelFile = new File([model], "mannequin.glb", {type:"model/gltf-binary"});
  const external = {
    "@babylonjs/core": window.BABYLON,
    "@babylonjs/loaders/glTF": {},
    "@babylonjs/havok": window.HavokPhysics,
    "@babylonjs/havok/lib/esm/HavokPhysics.wasm?url": wasm,
    "@d21/city": {loadCity},
    "@d21/model": modelFile,
  };
  const cache = Object.create(null);
  function resolve(from, dep){
    const parts = from.split("/"); parts.pop();
    for(const part of dep.split("/")) {
      if (part === "..") parts.pop(); else if (part !== ".") parts.push(part);
    }
    const key = parts.join("/");
    return modules[key] ? key : key + "/index";
  }
  function run(id){
    if(cache[id]) return cache[id].exports;
    if(!modules[id]) throw Error("모듈 누락: " + id);
    const module = {exports:{}}; cache[id] = module;
    modules[id](dep => {
      if(Object.hasOwn(external,dep)) return external[dep];
      if(dep.startsWith(".")) return run(resolve(id,dep));
      throw Error("외부 모듈 미등록: " + dep);
    }, module, module.exports);
    return module.exports;
  }
  await run("app/main").ready;
}
start().catch(err => {
  console.error(err);
  status.textContent = "초기화 실패: " + (err instanceof Error ? err.message : String(err));
});

