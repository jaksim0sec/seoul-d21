/** Shared world-character contract. RH, Y-up, metres, radians, XYZW quaternions. No Babylon types cross this boundary. */
export type Vec3 = [number,number,number];
export type Quat = [number,number,number,number];
export type Motion = 'static'|'kinematic'|'dynamic';
export interface Transform { position:Vec3; rotation:Quat; }
export interface PhysicalSurface { id:string; friction:number; restitution:number; }
export interface ContactAnchor { id:string; entityId:string; localPosition:Vec3; localNormal:Vec3; purpose:'handle'|'support'; }
export interface SpatialEntity { id:string; parentId?:string; kind:string; motion:Motion; local:Transform; cellId:string; surface?:PhysicalSurface; anchors:ContactAnchor[]; state:Record<string,unknown>; }
export interface SpatialHit { entityId:string; point:Vec3; normal:Vec3; distance:number; fraction:number; surface:PhysicalSurface; }
export interface SupportContact { entityId:string; localPoint:Vec3; worldPoint:Vec3; normal:Vec3; pointVelocity:Vec3; }
export type QueryShape = {kind:'sphere';radius:number}|{kind:'capsule';radius:number;height:number}|{kind:'box';size:Vec3};
export interface QueryFilter { ignoreEntityId?:string; }
export interface InteractionRequest { entityId:string; action:'open'|'close'|'toggle'|'raise'|'lower'|'impulse'; impulse?:Vec3; }
export interface InteractionResult { accepted:boolean; reason?:string; state?:Record<string,unknown>; }
export interface SpatialQuery {
 entity(id:string):SpatialEntity|undefined;
 worldTransform(id:string):Transform|undefined;
 rayCast(from:Vec3,to:Vec3,filter?:QueryFilter):SpatialHit|null;
 shapeCast(shape:QueryShape,from:Transform,to:Vec3,filter?:QueryFilter):SpatialHit|null;
 /** Closest overlapping contact, not an exhaustive list. */
 overlap(shape:QueryShape,pose:Transform,filter?:QueryFilter):SpatialHit|null;
 pointVelocity(id:string,worldPoint:Vec3):Vec3|undefined;
 support(hit:SpatialHit):SupportContact|undefined;
 contactAnchors(id:string):ContactAnchor[];
 interact(request:InteractionRequest):InteractionResult;
}
