import json, pathlib, math, numpy as np
root=pathlib.Path(__file__).resolve().parents[2]; p=root/'assets/game/world';d=json.loads((p/'ikseon.json').read_text());b=(p/'ikseon.bin').read_bytes();ids={e['id']:e for e in d['entities']};assert len(ids)==len(d['entities']);n=0;doors=[]
for e in d['entities']:
 if e.get('parentId'):
  a=ids[e['parentId']];assert max(abs(a['worldOrigin'][i]+e['position'][i]-e['worldOrigin'][i]) for i in range(3))<1e-4,e['id']
 assert abs(sum(x*x for x in e['rotation'])-1)<1e-5
 for g in e['geometry']:
  v=np.frombuffer(b,dtype='<f4',count=g['vertexCount']*d['vertexStride'],offset=g['vertexOffset']);idx=np.frombuffer(b,dtype='<u4',count=g['indexCount'],offset=g['indexOffset']);assert np.isfinite(v).all() and idx.max()<g['vertexCount'] and len(idx)%3==0; n+=len(idx)//3
 if e.get('operable'):assert e['motion']=='kinematic' and .7<e['width']<1.2 and e['height']>1.8;doors.append(e)
assert doors and any(e['motion']=='dynamic' for e in d['entities']) and any(e.get('prop')=='platform' for e in d['entities']);print(f'PASS: {len(ids)} unique IDs, hierarchy and transforms, {n} valid triangles, {len(doors)} movable doors')
