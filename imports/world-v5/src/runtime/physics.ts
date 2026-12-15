/** The only physics owner. The browser UMD SDK is injected explicitly; no fallback physics world. */
declare const BABYLON:any;
declare const HavokPhysics:()=>Promise<unknown>;
export const B=()=>BABYLON;
export async function createPhysics(scene:any){const b=B(); if(scene.getPhysicsEngine())throw Error('Physics world already exists');const plugin=new b.HavokPlugin(true,await HavokPhysics());if(!scene.enablePhysics(new b.Vector3(0,-9.81,0),plugin))throw Error('Havok initialization failed');scene.getPhysicsEngine().setTimeStep(1/60);return plugin;}
