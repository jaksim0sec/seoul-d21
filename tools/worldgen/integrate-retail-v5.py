"""Upgrade existing V4 Haru24 lots to four original retail brands.
Run once on the V4 world source archive.
No road/sidewalk from the isolated asset is imported.
"""
from pathlib import Path
import json, math, sys, numpy as np
from PIL import Image
root=Path(__file__).resolve().parents[2]; p=root/'assets/game/world'; src=Path(sys.argv[1])
d=json.loads((p/'ikseon.json').read_text()); pat=json.loads((p/'patterns.json').read_text()); m=json.loads((src/'store.json').read_text()); assert pat['patterns'][-1]['name']=='haru-atlas'
pat['patterns'].pop()
old_pattern_bytes=sum(2*4*x.get('size',pat['size'])**2 for x in pat['patterns'])
with (p/'patterns.bin').open('r+b') as f:f.truncate(old_pattern_bytes)
mesh=np.fromfile(src/'mesh.bin',dtype='<f4').reshape(-1,3,12); atlas=Image.open(src/'atlas.png').convert('RGB'); G=atlas.width//256
# Shader texture encoding: native Seoul pattern RGB is a linear half-scale modulation.
rgb=np.asarray(atlas,dtype=np.float32)/255.; lin=np.where(rgb<=.04045,rgb/12.92,((rgb+.055)/1.055)**2.4)
rgba=np.empty((atlas.height,atlas.width,4),np.uint8);rgba[:,:,:3]=np.round(lin*127.5);rgba[:,:,3]=128
normal=np.empty_like(rgba);normal[:]=[128,128,255,0]
with (p/'patterns.bin').open('ab') as f:f.write(rgba.tobytes());f.write(normal.tobytes())
pat['patterns'].append({'name':'haru-atlas','tile':[1,1],'size':atlas.width});(p/'patterns.json').write_text(json.dumps(pat,separators=(',',':')))
idx=np.floor(mesh[:,0,6]*G).astype(int)+G*np.floor(mesh[:,0,7]*G).astype(int)
valid=~np.isin(idx,[m['textures']['road'],m['textures']['sidewalk']]);mesh=mesh[valid];idx=idx[valid]
# Lot north along side road; east on main sidewalk; west on arterial sidewalk.
placements=[(20,'익선북점',[-1.1,.055,-87.78],math.pi),(61,'돈화문점',[69.35,.055,-23.7],math.pi/2),(89,'삼일대로점',[-79.45,.055,62.0],-math.pi/2),(98,'종로남점',[-50.3,.055,70.7],0)]
# Baseline geometry retained except selected unenterable original mass.
old={e['id']:e for e in d['entities']}; ids={f'ikseon/lot/{x[0]}' for x in placements};assert all(old[i]['kind']=='building' for i in ids)
remove=set(ids)
while True:
 new=remove|{e['id'] for e in d['entities'] if e.get('parentId') in remove}
 if new==remove:break
 remove=new
# V4 shop geometry was appended. The fourth original building geometry stays in the binary unused.
old_store=[e for e in d['entities'] if e['id'] in remove and not e['id'].startswith('ikseon/lot/98')]
cut=min(g['vertexOffset'] for e in old_store for g in e['geometry'])
d['entities']=[e for e in d['entities'] if e['id'] not in remove]
assert all(g['indexOffset']+g['indexCount']*4<=cut for e in d['entities'] for g in e['geometry'])
with (p/'ikseon.bin').open('r+b') as f:f.truncate(cut)
firstmat=next(i for i,x in enumerate(d['materials']) if x['id'].startswith('haru_'))
assert all(g['material']<firstmat for e in d['entities'] for g in e['geometry'])
d['materials']=d['materials'][:firstmat]
d['cameras']={k:v for k,v in d['cameras'].items() if not k.startswith('하루24 ')}
by={e['id']:e for e in d['entities']}; matmap={}
def material(r,a,em):
 key=tuple(round(float(x),3) for x in (r,a,em))
 if key not in matmap:
  matmap[key]=len(d['materials']);d['materials'].append(dict(id='haru_'+str(len(matmap)),albedo=[1,1,1],rough=key[0],metal=0,alpha=key[1]*.58 if key[1]<.999 else 1,storeMaterial=True,tex=dict(pattern='haru-atlas',tile=[1,1],normal=0,cavity=0,emissive=key[2])))
 return matmap[key]
# only a few material cohorts, avoiding 4000 independent stock draw calls
def append_geo(f,e,tr,origin,R,local_origin):
 if not len(tr):return
 for prop in np.unique(tr[:,0,:][:,[8,10,11]],axis=0):
  a=tr[np.all(tr[:,0,:][:,[8,10,11]]==prop,axis=1)].reshape(-1,12)
  v=np.empty((len(a),9),'<f4');v[:,:3]=(a[:,:3]-local_origin)@R.T;v[:,3:6]=a[:,3:6]@R.T;v[:,6:8]=a[:,6:8];v[:,8]=np.where((a[:,2]<3.33)&(a[:,1]<3.05),-1.,.12)
  v=v.reshape(-1,3,9);q=v[:,:,:3];v=v[np.linalg.norm(np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0]),axis=1)>1e-9].reshape(-1,9)
  if not len(v):continue
  u,iv=np.unique(v,axis=0,return_inverse=True);u=u.astype('<f4');iv=iv.astype('<u4').ravel();vo=f.tell();f.write(u.tobytes());io=f.tell();f.write(iv.tobytes());e['geometry'].append(dict(material=material(*prop),vertexOffset=vo,vertexCount=len(u),indexOffset=io,indexCount=len(iv),detail=True))
manifest=[]
with (p/'ikseon.bin').open('ab') as f:
 for (lot,branch,center,angle),brand in zip(placements,m['brands']):
  k=brand[0];business=brand[1]+' '+branch
  base=f'ikseon/lot/{lot}';center=np.array(center);co,si=round(math.cos(angle)),round(math.sin(angle));R=np.array([[co,0,si],[0,1,0],[-si,0,co]])
  cell=f'{int(center[0]//32)}:{int(center[2]//32)}';coords=lambda a:(center+R@np.array(a)).tolist()
  def entity(id,kind,pos,parent,**kw):
   org=np.array(pos);e=dict(id=id,kind=kind,motion='static',position=(org-np.array(by[parent]['worldOrigin'])).tolist(),rotation=[0,0,0,1],worldOrigin=org.tolist(),parentId=parent,cellId=cell,geometry=[],**kw);by[id]=e;d['entities'].append(e);return e
  def size(s):return (np.abs(R)@np.array(s)).tolist()
  olde=old[base];e=entity(base,'building',center,'ikseon',business=business,typology='convenience_store',sourceRect=olde['sourceRect'],params={'floors':1,'height':3.5,'wall':'paint_concrete'})
  # Fit store footprint into actual lot. Projecting sign extends to +4.15, back wall to -4.56.
  corners=np.array([coords([x,0,z]) for x in [-3.85,3.85] for z in [-4.57,4.16]])
  lo,hi=corners.min(0),corners.max(0);x0,z0,x1,z1=olde['sourceRect'];assert lo[0]>=x0-.1 and hi[0]<=x1+.1 and lo[2]>=z0-.1 and hi[2]<=z1+.1,(branch,lo,hi,olde['sourceRect'])
  room=entity(base+'/room/shop','room',center,base,business=business)
  # Preserve all fixture/product identities and only remap shop graphics, never product artwork.
  tr=mesh.copy();oid=tr[:,0,9].astype(int)
  source_uv=np.floor(mesh[:,0,6:8]*G).astype(int)
  mapping={'fascia.base':'brand.'+k+'.base','mint':'brand.'+k+'.trim','orange':'brand.'+k+'.accent','sign':'brand.'+k+'.promo'}
  for key in ('promo','event','price','snack','daily','ramen','coolerhead','services','pos','counterad'):
   if key in m['textures']:mapping[key]='brand.'+k+'.'+key
  if k!='haru':
   mapping.update({'fascia':'brand-sign.'+k+'.main','fascia.right':'brand-sign.'+k+'.right','blade':'brand-sign.'+k+'.blade'})
  for key,dest in mapping.items():
   if key not in m['textures']:continue
   a,b=m['textures'][key],m['textures'][dest];n=m['largeTextures'].get(key,1)
   mask=(oid<16)&(source_uv[:,0]>=a%G)&(source_uv[:,0]<a%G+n)&(source_uv[:,1]>=a//G)&(source_uv[:,1]<a//G+n)
   tr[mask,:,6]+=(b%G-a%G)/G;tr[mask,:,7]+=(b//G-a//G)/G
  # Keep existing glass/door geometry and stock availability.
  absent=set()
  for it in m['products']:
   prev=old.get(base+'/'+it['id'])
   if (prev is not None and not prev.get('stocked',True)) or (prev is None and (int(it['oid'])*73+lot*17)%101<5):absent.add(int(it['oid']))
  append_geo(f,e,tr[((oid==0)|(oid>=16))&~np.isin(oid,list(absent))],center,R,np.zeros(3))
  # Stock remains static in main world for now, but retains per-item ID, SKU, transform & fixture ownership.
  productby={x['id']:x for x in m['products']}
  for x in m['entities']:
   if x['id']=='store':continue
   id=base+'/'+x['id'];parent=room['id'] if x['parentId']=='store' else base+'/'+x['parentId'];pos=x['local']['position']
   if x['kind']=='product':
    it=productby[x['id']];entity(id,'product',coords(it['center']),parent,sku=it['sku'],size=size(it['size']),visualOnly=True,stocked=it['oid'] not in absent);continue
   if x['kind']=='door':
    door=next(z for z in m['doors'] if z['id']==x['id']);pivot=np.array(pos)
    if 'pivot' in door:pivot[[0,2]]=door['pivot']
    q=entity(id,'door',coords(pivot),parent,size=size(x['size']),surface='glass',colliderOffset=(R@(np.array(pos)-pivot)).tolist(),doorTravel=(R@np.array([door.get('slide',0),0,0])).tolist(),doorAngle=door.get('angle',0),doorAnchor=(R@(np.array(pos)-pivot+np.array(x['anchors'][0]['localPosition']))).tolist(),doorNormal=(R@np.array([0,0,1])).tolist(),storeDoor=True)
    q['motion']='kinematic';append_geo(f,q,tr[oid==door['oid']],coords(pivot),R,pivot);continue
   entity(id,x['kind'],coords(pos),parent,size=size(x['size']),surface='glass' if x['kind']=='window' else 'metal' if x['kind'] in ['shelf','refrigerator'] else 'concrete',boxCollider=True)
  entity(base+'/floor','floor',coords([0,-.045,-.45]),room['id'],size=size([7.38,.09,7.8]),surface='tile',boxCollider=True)
  entity(base+'/roof','slab',coords([0,3.23,-.46]),base,size=size([7.6,.38,8.0]),surface='concrete',boxCollider=True)
  for name, local, aim, mm in [('street',[-4.3,1.72,10.1],[0,1.50,3.0],19),('inside',[-1.45,1.65,2.70],[.48,1.28,-2.5],23),('snacks',[-2.62,1.64,1.75],[-2.32,1.15,-2.4],24)]:
   d['cameras'][business+' '+name]=dict(pos=coords(local),target=coords(aim),focalMM=mm)
  if lot==61:
   d['cameras'][business+' street']=dict(pos=coords([4.2,1.72,8.8]),target=coords([0,1.50,3]),focalMM=20)
   d['cameras'][business+' front']=dict(pos=coords([0,1.695,8.55]),target=coords([0,1.495,3]),focalMM=21)
  if lot==98:
   d['cameras'][business+' street']=dict(pos=coords([4.4,1.72,8.0]),target=coords([0,1.50,3]),focalMM=19)
  manifest.append(dict(lot=base,branch=branch,brand=k,business=business,position=center.tolist(),yaw=angle,footprint=[lo.tolist(),hi.tolist()],removedOriginalDescendants=sorted(x for x in remove if x.startswith(base+'/'))))
(p/'ikseon.json').write_text(json.dumps(d,ensure_ascii=False,separators=(',',':')));(p/'haru24-placements.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2))
assert set(old)<=set(e['id'] for e in d['entities']), sorted(set(old)-set(e['id'] for e in d['entities']))[:10]
(p/'retail-catalog.json').write_text(json.dumps(m['catalog'],ensure_ascii=False,indent=2))
print('installed',len(placements),'stores; entities',len(d['entities']),'new materials',len(matmap))
