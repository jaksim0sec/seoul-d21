import {OriginalLook,GameWorld} from "./World.js";
import {Visibility} from "./Visibility.js";
import {loadWorldAssets} from "../assets.js";
export async function loadCity(scene,link){
 const b=window.BABYLON,physics=link.plugin;
 const {data, bin, patterns, patternBin, lightField, street, visibility} = await loadWorldAssets();
    const look = new OriginalLook(scene, data.lighting, patterns, patternBin, lightField);
    const world = new GameWorld(scene, physics, look, street);
    world.load(data, bin);
    look.createSky();


 world.link=link;
 const usables=[];
 const stations=[{id:'start',label:'하루24 익선북점',foot:[.14,.15,-94],yaw:0}];
 for(const live of world.entities.values()){
   const {record:r,node,bodies}=live,body=bodies[0];
   for(const part of bodies)link.registerBody(part,{surface:{material:r.surface||'concrete'}});
   if(!body)continue;
   const base={id:r.id,node,body};
   if(r.storeDoor||r.operable){
     const a=live.entity.anchors[0],n=a.localNormal,p=a.localPosition;
     const grips=[1,-1].map(sign=>({normal:n.map(x=>sign*x),position:p.map((x,i)=>x+n[i]*(r.operable?.065*sign:.065*(sign-1)))}));
     const travel=r.doorTravel||[0,0,0],d=Math.hypot(...travel),angle=r.doorAngle||-Math.PI/2;
     const art=d?{kind:'slide',slide:{axis:travel.map(x=>x/d),min:0,max:d}}:{kind:'hinge',hinge:{pivot:r.worldOrigin,axis:[0,Math.sign(angle),0],min:0,max:Math.abs(angle)}};
     link.registerInteractable({...base,label:d?'미닫이문':'문',grips,...art});
     world.articulated.set(r.id,art.slide??art.hinge);
   }else if(r.prop==='platform'){
     const [x,y,z]=r.worldOrigin;
     const button=b.MeshBuilder.CreateBox(r.id+'/call-switch',{width:.18,height:.28,depth:.12},scene);
     button.position.set(x+r.size[0]/2+.3,y+1.05,z);
     const mat=new b.StandardMaterial(r.id+'/switch-mat',scene);mat.diffuseColor=new b.Color3(.85,.65,.11);button.material=mat;
     usables.push({id:r.id,pos:()=>button.position,radius:2.1,label:()=>live.target>.5?'적재 발판 내리기':'적재 발판 올리기',can:()=>true,use:()=>world.interact({entityId:r.id,action:'toggle'})});
     usables.push({id:r.id+'/deck',pos:()=>node.position.add(new b.Vector3(0,.12,0)),radius:1.25,label:()=>live.target>.5?'적재 발판 내리기':'적재 발판 올리기',can:pl=>Math.abs(pl.motor.footPosition.y-node.position.y)<.5,use:()=>world.interact({entityId:r.id,action:'toggle'})});
     stations.push({id:'loading-platform',label:'상점 적재 발판',foot:[x-r.size[0]/2-.75,y-.1,z],yaw:Math.PI/2});
   }else if(r.motion==='dynamic'){
     node.cityHalfSize=r.size.map(x=>x/2);link.registerInteractable({...base,label:'창고 상자',kind:'carry',carry:{twoHanded:true},grips:[1,-1].map(k=>({position:[k*.27,.23,-.33],normal:[0,0,-1],hand:k>0?'left':'right'}))});
   }
 }
 for(const [key,c] of Object.entries(data.cameras)){
  if(!['alley','street','crosswalk','court','res_alley'].includes(key)&&!key.endsWith(' street'))continue;
  const [x,y,z]=c.pos;
  const hit=scene.pickWithRay(new b.Ray(new b.Vector3(x,y,z),new b.Vector3(0,-1,0),6),m=>m.isVisible&&m.isEnabled());
  if(hit.hit)stations.push({id:key,label:({alley:'골목',court:'안뜰',crosswalk:'횡단보도',street:'대로',res_alley:'주택가'})[key]||key.replace(' street',' 앞'),foot:[x,hit.pickedPoint.y+.08,z],yaw:Math.atan2(c.target[0]-x,c.target[2]-z)});
 }
 link.onBeforeStep(dt=>world.advance(dt));
 return {world,look,stations,link,usables,street,visibility:new Visibility(visibility.meta,visibility.bytes)};
};

