// Headless integration checks against the real repository assets. No GPU rasterization.
// OffscreenCanvas is a text/texture stub for the NullEngine, not a browser rendering test.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const root=pathToFileURL(resolve('.')+'/').href;
global.window=global;global.self=global;
global.addEventListener=()=>{};
global.fetch=async(url)=>new Response(fs.readFileSync(fileURLToPath(url)));
global.OffscreenCanvas=class{constructor(w,h){this.width=w;this.height=h;this.ctx=new Proxy({canvas:this,measureText:t=>({width:t.length*10}),getImageData:()=>({data:new Uint8ClampedArray(w*h*4)}),createLinearGradient:()=>({addColorStop(){}})}, {get:(o,k)=>k in o?o[k]:()=>{},set:(o,k,v)=>(o[k]=v,true)});}getContext(){return this.ctx;}};
for(const n of ['babylon.js','babylon.loaders.js','havok.js'])vm.runInThisContext(fs.readFileSync('web/vendor/'+n,'utf8'),{filename:n});
const b=global.BABYLON;
const {loadBinary}=await import(root+'web/assets.js');
const havok=await global.HavokPhysics({wasmBinary:await loadBinary('havok')});
const engine=new b.NullEngine({renderWidth:800,renderHeight:450});engine._webGLVersion=2;
const scene=new b.Scene(engine);scene.useRightHandedSystem=true;
const cam=new b.FreeCamera('initial',new b.Vector3(.14,1.7,-94),scene); scene.activeCamera=cam;
scene.enablePhysics(new b.Vector3(0,-9.81,0),new b.HavokPlugin(true,havok));
scene.getPhysicsEngine().setSubTimeStep(1000/60);
const modules={};const load=async dir=>{for(const p of fs.readdirSync(dir,{withFileTypes:true})){const path=dir+'/'+p.name;if(p.isDirectory())await load(path);else if(path.endsWith('.js')&&!path.endsWith('/app/main.js'))modules[path.slice('web/motion/'.length,-3)]=(await import(root+path)).default}};
await load('web/motion');
const cache={};
function run(id){if(cache[id])return cache[id].exports;const m=cache[id]={exports:{}};assert(modules[id],id);modules[id](dep=>{if(dep==='@babylonjs/core')return b;if(dep==='@babylonjs/loaders/glTF')return {};const p=id.split('/');p.pop();for(const k of dep.split('/')){if(k==='..')p.pop();else if(k!=='.')p.push(k);}const target=p.join('/');return run(modules[target]?target:target+'/index')},m,m.exports);return m.exports;}
const link=new (run('world-link/HavokWorldLink').HavokWorldLink)(scene);
const {loadCity}=await import(root+'web/world/City.js');
const city=await loadCity(scene,link);console.log('city entities',city.world.entities.size, 'registered',link.specs.length, 'mesh count',scene.meshes.length);
assert.equal(city.world.entities.size,7362);
const platform=[...city.world.entities.values()].find(x=>x.record.prop==='platform');
assert(city.usables.some(x=>x.id===platform.record.id));
const door=link.specs.find(x=>x.id==='ikseon/lot/20/entry.1');assert(door);
const systemsModule=run('city/CitySystems');
const systems=systemsModule.createCitySystems(scene,link,city.street,city.visibility);
assert.equal(systems.vehicles.length,9);
assert(systems.parked.slots.length>180,'parked cars');
assert.equal(link.specs.length,39);
assert.equal(systems.usables.length,24);
const physics=scene.getPhysicsEngine();
function step(n){for(let i=0;i<n;i++)scene._advancePhysicsEngineStep(1000/60);}
function ray(x,y,z){return link.query.raycast(new b.Vector3(x,y,z),new b.Vector3(x,-5,z))}
assert(ray(.14,2,-94),'spawn ground collision');
assert(ray(82.3,2,-50),'road collision');
console.log('car spawn',systems.vehicles.map(v=>[v.id,v.host.position.asArray()]));
assert(city.world.interact({entityId:door.id,action:'open'}).accepted);
step(90);
assert(city.world.entity(door.id).state.open,'world door open');
assert(city.world.interact({entityId:door.id,action:'close'}).accepted);
step(90);
assert(!city.world.entity(door.id).state.open && link.articulatedValue(door.id)<.01,'world door close');
city.usables.find(x=>x.id===platform.record.id).use();
step(200);
assert(platform.entity.state.raised && platform.node.position.y>platform.record.worldOrigin[1]+1.9,'platform up');
city.usables.find(x=>x.id===platform.record.id).use();
step(200);
assert(!platform.entity.state.raised && Math.abs(platform.node.position.y-platform.record.worldOrigin[1])<.04,'platform down');
systems.elevator.call(1);step(900);
console.log('elevator',systems.elevator.floor,systems.elevator.y,systems.elevator.phase);
assert.equal(systems.elevator.floor,1);
assert(Math.abs(systems.elevator.y-3.3)<.05);
assert(systems.elevator.inside(new b.Vector3(89.48,3.3,-124.3)));
for(const v of systems.vehicles.filter(v=>!v.shelved)){assert(v.host.position.y>0);assert(Number.isFinite(v.speed));}
console.log('vehicles after steps',systems.vehicles.map(v=>[v.id,v.host.position.asArray(),v.speed]));

const dc=link.specs.find(x=>x.id==='office-drawer'), ds=link.interactions.begin(dc,'test-drawer');
ds.driveTo(.48,1.0);step(60);assert(link.articulatedValue(dc.id)>.47);
ds.driveTo(0,1.0);step(60);assert(link.articulatedValue(dc.id)<.01);ds.end();
const carried=link.specs.find(x=>x.id==='office-small'), cs=link.interactions.begin(carried,'test-carry');
const raised=carried.node.position.add(new b.Vector3(0,.4,0));
cs.holdAt(raised,carried.node.rotationQuaternion);step(40);assert(Math.abs(carried.node.position.y-raised.y)<.08);cs.end();
step(50);assert.equal(carried.body.getMotionType(),b.PhysicsMotionType.DYNAMIC);
const pushed=link.specs.find(x=>x.id==='office-push'), ps=link.interactions.begin(pushed,'test-push');
const from=pushed.node.position.clone();
for(let n=0;n<45;n++){ps.push(new b.Vector3(0,0,-.65));step(1);}
ps.end();assert(b.Vector3.Distance(from,pushed.node.position)>.12);
console.log('PASS drawer, carry and push');

// Exercise the original full rig and vehicle entry state machine.
const model=await loadBinary('human');
const {CharacterSystem}=run('character/CharacterSystem');
const home=systems.parked.slots[0];
const player=await CharacterSystem.create(scene,link,'data:;base64,'+Buffer.from(model).toString('base64'),new b.Vector3(.14,.15,-94));
player.behavior.usables=[...city.usables,...systems.usables];
systems.bindPlayer(player);
function tick(n){for(let i=0;i<n;i++){scene._advancePhysicsEngineStep(1000/60);player.render(1/60,1);systems.render(1);}}
tick(10);assert.equal(player.motor.support,'grounded');
player.input.keyDown('KeyW');tick(100);player.input.keyUp('KeyW');tick(12);console.log('walk to',player.motor.footPosition.asArray());
player.reset(home.p.add(new b.Vector3(2.5,-.7,0)),0);tick(5);
const sedan=home.live;assert(sedan,'car adopted near player');
const entry=systems.usables.find(x=>x.id==='enter-'+sedan.id), point=entry.pos(), pos=point.add(new b.Vector3(1.1,0,0));
pos.y=.06;
player.reset(pos,-Math.PI/2);tick(5);
console.log('usable',player.behavior.view.usable,'focus',player.behavior.interaction.focus?.id);
assert.equal(player.behavior.pickUsable()?.id,entry.id,'driver seat accessible');
player.input.keyDown('KeyE');tick(2);player.input.keyUp('KeyE');tick(230);
console.log('seat phase',player.behavior.view.vehicle?.phase);
assert.equal(player.behavior.view.vehicle?.phase,'drive');
const z=sedan.host.position.z;
player.input.keyDown('KeyW');tick(200);player.input.keyUp('KeyW');
console.log('driven distance',sedan.host.position.z-z,sedan.speed);
assert(Math.abs(sedan.host.position.z-z)>1);
player.input.keyDown('KeyS');tick(120);player.input.keyUp('KeyS');
player.input.keyDown('Space');tick(60);player.input.keyUp('Space');
console.log('speed before exit',sedan.speed);
assert(sedan.speed<.9,'vehicle slowed with normal controls');
player.input.keyDown('KeyE');tick(2);player.input.keyUp('KeyE');tick(230);
console.log('exit phase',player.behavior.view.vehicle?.phase);
assert(!player.behavior.view.vehicle,'exited car');
console.log('PASS full character entry / drive / exit');
city.look.enableShadows(scene.activeCamera,false,systems.casters(),city.visibility);
const total=city.look.shadowCasters.length;
for(const tier of [0,1,2]){
 city.look.setPerformanceTier(tier);city.look.update(scene.activeCamera,true);
 assert(city.look.renderRecords.filter(r=>r.fixed&&r.mesh.layerMask===0x0fffffff).length<city.look.renderRecords.length*.5,'hidden meshes culled');
 assert(city.look.shadow.renderList.length<total);
 if(tier>0)assert.equal(city.look.contact.renderList.length,0);
}
assert(ray(.14,2,-94),'culling preserves far collision');
const slide=scene.getMeshByName('site-sliding-deck'),start=slide.position.z;
tick(120);assert(Math.abs(slide.position.z-start)>.1);
console.log('PASS rendering culling / moving support');

// 관통·주차 차량·터치 판정
const V=(x,y,z)=>new b.Vector3(x,y,z);
const walk=(from,yaw,n)=>{player.reset(from,yaw);tick(3);player.input.keyDown('KeyW');tick(n);player.input.keyUp('KeyW');tick(5);return player.motor.footPosition.clone();};
let blockedCount=0,tried=0;
for(const l of city.world.entities.values()){
  const r=l.record;if(r.kind!=='building'||r.typology==='convenience_store')continue;
  tried++;const [x0,z0,x1,z1]=r.sourceRect,c=[(x0+x1)/2,(z0+z1)/2];let hit=false;
  for(const y of [.5,1.2,2.2,3.5])for(const [ax,az] of [[x0-3,c[1]],[x1+3,c[1]],[c[0],z0-3],[c[0],z1+3]]){const skip=[];for(let k=0;k<8;k++){const h=link.query.raycast(V(ax,y,az),V(c[0],y,c[1]),{ignore:skip});if(!h)break;if(h.body.transformNode.name.startsWith(r.id+'/')){hit=true;break;}skip.push(h.body);}}
  if(hit)blockedCount++;else console.log('no wall',r.id,r.typology,r.sourceRect);
}
console.log('solid buildings',blockedCount,'/',tried);assert.equal(blockedCount,tried);
const slot=systems.parked.slots.find(s=>s.object&&!s.live&&s.type==='sedan'&&Math.abs(s.p.x-94.36)<.1&&Math.abs(s.p.z+67.65)<.1);assert(slot);
const side=slot.p.x+3.2;let end=walk(V(side,.1,slot.p.z),-Math.PI/2,240);
console.log('walk into parked car',side.toFixed(2),'->',end.x.toFixed(2),'live',slot.live?.id);
assert(slot.live,'parked car becomes drivable');assert(end.x>slot.p.x+.9,'parked car blocks player');
const still=slot.live.host.position.clone();tick(600);
console.log('parked drift',b.Vector3.Distance(still,slot.live.host.position).toFixed(4));assert(b.Vector3.Distance(still,slot.live.host.position)<.02);
const pole=city.street.props.find(p=>p[4]>6&&p[3]<.5&&Math.abs(p[0])<70);end=walk(V(pole[0]-2,.2,pole[2]),Math.PI/2,200);
console.log('walk into pole',pole.slice(0,3),end.asArray());
const liveCar=systems.vehicles.find(v=>!v.shelved);player.input.tap={point:V(0,0,0),body:null};tick(2);
// 차 문을 화면에서 눌러 탄다
player.reset(V(slot.p.x+2,.1,slot.p.z),0);tick(30);
const car=systems.vehicles.find(v=>v.slot===slot);assert(car);
const du=systems.usables.filter(u=>u.id.endsWith('-'+car.id)).sort((x,y)=>b.Vector3.Distance(x.pos(),player.motor.footPosition)-b.Vector3.Distance(y.pos(),player.motor.footPosition))[0];
player.input.tap={point:du.pos(),body:car.body};tick(3);
assert.equal(player.behavior.view.vehicle?.veh,car,'tap door enters car');
console.log('PASS collisions / parked cars / tap');
// 모든 이동 지점: 바닥 위에 서고, 어느 쪽으로든 빠져나갈 수 있어야 한다
const stuck=[];
for(const st of [...city.stations,...systemsModule.CITY_SYSTEM_STATIONS]){
  let far=0;
  for(let k=0;k<8;k++){const a=V(...st.foot),e=walk(a,k*Math.PI/4,130);if(e.y>-1)far=Math.max(far,Math.hypot(e.x-a.x,e.z-a.z));}
  console.log('station',st.id,far.toFixed(1));if(far<2)stuck.push(st.id);
}
assert.deepEqual(stuck,[],'stations not trapped');
let t0=performance.now();for(let i=0;i<300;i++)scene._advancePhysicsEngineStep(1000/60);console.log('physics step ms',((performance.now()-t0)/300).toFixed(2));
process.exit(0);
