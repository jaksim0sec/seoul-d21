"""Raw generator triangles -> indexed per-material mesh buffers, stable object manifest."""
import json, pathlib, sys, numpy as np
raw=pathlib.Path(sys.argv[1]); dest=pathlib.Path(sys.argv[2]); dest.mkdir(parents=True,exist_ok=True)
m=json.loads((raw/'raw.json').read_text()); materials=json.loads((pathlib.Path(__file__).parent/'data/materials.json').read_text())['materials']; data=np.memmap(raw/'raw.bin',dtype='<f4',mode='r').reshape(-1,10)
assert data.shape[1]==10
with (dest/'ikseon.bin').open('wb') as out:
 for e in m['entities']:
  e['geometry']=[]; x,y,z=e['worldOrigin']; e['cellId']=f'{int(x//32)}:{int(z//32)}'
  for key in ('base','detail'):
   if key not in e: continue
   r=e.pop(key); start=r['offset']//40; n=r['count']; assert r['offset']%40==0 and n%3==0 and start+n<=len(data)
   if not n:continue
   triangles=np.asarray(data[start:start+n]).reshape(-1,3,10); assert np.isfinite(triangles).all()
   for mat in np.unique(triangles[:,0,8]).astype(int):
    assert 0<=mat<len(materials)
    v=triangles[triangles[:,0,8]==mat].reshape(-1,10)[:,[0,1,2,3,4,5,6,7,9]].copy(); assert len(v)%3==0
    # Drop degenerate triangles before physics; preserve CCW original normals and UVs.
    p=v[:,:3].reshape(-1,3,3); good=np.linalg.norm(np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0]),axis=1)>1e-8;v=v.reshape(-1,3,9)[good].reshape(-1,9)
    if not len(v):continue
    uniq,inv=np.unique(v,axis=0,return_inverse=True); uniq=uniq.astype('<f4'); idx=inv.astype('<u4');vo=out.tell();out.write(uniq.tobytes());io=out.tell();out.write(idx.tobytes());e['geometry'].append(dict(material=int(mat),vertexOffset=vo,vertexCount=len(uniq),indexOffset=io,indexCount=len(idx),detail=key=='detail'))
# Use existing shop room for prototype props, not arbitrary street locations.
room=next(e for e in m['entities'] if e['id']=='ikseon/lot/49/room/shop'); x0,_,z0,x1,gh,z1=room['bounds']; ox,oy,oz=room['worldOrigin'];
def prop(name,kind,pos,size,motion,surface):
 e=dict(id=room['id']+'/'+name,parentId=room['id'],kind=kind,motion=motion,position=[pos[0]-ox,pos[1]-oy,pos[2]-oz],rotation=[0,0,0,1],worldOrigin=pos,cellId=room['cellId'],geometry=[],size=size,surface=surface,prop=kind);m['entities'].append(e);return e
prop('storage-crate','box',[x0+1.0,0.37,z0+1.0],[.65,.65,.65],'dynamic','wood')
prop('loading-platform','platform',[x1-1.4,.18,z0+1.6],[1.8,.26,1.8],'kinematic','metal')
prop('step-unit','stairs',[x0+1.3,0,z1-2.0],[1.1,.68,1.5],'static','concrete')
prop('stone-sample','rock',[x1-1.15,.30,z1-1.1],[.7,.6,.65],'static','stone')
# Pilot signs derive from actual entrance opening coordinates.
for e in list(m['entities']):
 if not e.get('operable'):continue
 p=e['worldOrigin'];n=e['normal'];r=e['right'];pos=[p[0]+r[0]*.5+n[0]*.52,gh-.56,p[2]+r[2]*.5+n[2]*.52];sid=e['id']+'/sign';m['entities'].append(dict(id=sid,parentId='ikseon/lot/49',kind='sign',motion='static',position=[pos[0]-ox,pos[1]-oy,pos[2]-oz],rotation=[0,0,0,1],worldOrigin=pos,cellId=room['cellId'],geometry=[],normal=n,sign=room['business']))
m['materials']=materials;m['version']=2;m['vertexStride']=9;m['frame']='RH; Y-up; metre; quaternion XYZW; x east; z south';(dest/'ikseon.json').write_text(json.dumps(m,ensure_ascii=False,separators=(',',':')))
ids={e['id'] for e in m['entities']}; assert len(ids)==len(m['entities']); assert all(e.get('parentId') in ids or not e.get('parentId') for e in m['entities']); print('entities',len(ids),'buildings',sum(e['kind']=='building' for e in m['entities']),'openings',sum(e['kind'] in ('door','window') for e in m['entities']),'operable',sum(bool(e.get('operable')) for e in m['entities']),'triangles',sum(g['indexCount']//3 for e in m['entities'] for g in e['geometry']),'bytes',(dest/'ikseon.bin').stat().st_size)
