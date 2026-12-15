from pathlib import Path
import json,base64,numpy as np,struct
p=Path(__file__).parent;m=json.loads((p/'store.json').read_text());mesh=np.fromfile(p/'mesh.bin',dtype='f4').reshape(-1,12)
# Use actual mesh bounds rather than dimensions inferred from packaging design.
for item in m['products']:
 v=mesh[mesh[:,9]==item['oid'],:3];lo=v.min(0);hi=v.max(0);item['center']=((lo+hi)/2).tolist();item['size']=(hi-lo).tolist()
(p/'store.json').write_text(json.dumps(m,ensure_ascii=False,separators=(',',':')))
enc=lambda x:base64.b64encode((p/x).read_bytes()).decode();pack=dict(postVertex=(p/'post.vert.glsl').read_text(),postFragment=(p/'post.frag.glsl').read_text(),meta=m,mesh=enc('mesh.bin'),atlas='data:image/png;base64,'+enc('atlas.png'),**{x:(p/(x+'.glsl')).read_text() for x in ['vertex','fragment','shadow']});html=(p/'viewer.template.html').read_text().replace('__PACK__',json.dumps(pack,ensure_ascii=False,separators=(',',':'))).replace('__JS__',(p/'viewer.js').read_text());(p.parent/'SEOUL-D21-haru24-v5.html').write_text(html)
# Contract-compatible local transforms for adapter (preview uses original store-coordinate positions).
by={x['id']:x for x in m['entities']};out=[]
for x in m['entities']:
 e=json.loads(json.dumps(x));parent=by.get(x.get('parentId'));e['worldOrigin']=e['local']['position'][:];
 if parent:e['local']['position']=[a-b for a,b in zip(e['worldOrigin'],parent['local']['position'])]
 if x['kind']=='product':
  item=next(z for z in m['products'] if z['id']==x['id']);e['collisionProxy']={'kind':'box','size':item['size']}
 elif x['kind']=='door':e['collisionProxy']={'kind':'box','size':e['size']};e['motionSpec']=next(z for z in m['doors'] if z['id']==x['id'])
 elif x['kind'] not in ['building']:e['collisionProxy']={'kind':'box','size':e['size']}
 out.append(e)
(p/'spatial-manifest.json').write_text(json.dumps(dict(frame=m['frame'],entities=out),ensure_ascii=False,separators=(',',':')))
assert len({x['id'] for x in m['entities']})==len(m['entities']);assert np.isfinite(mesh).all();assert mesh.shape[0]==m['vertexCount'];assert m['opaqueVertices']%3==0;assert max(x['oid'] for x in m['products'])<2048;assert set(x['parentId'] for x in m['entities'] if x.get('parentId'))<=set(by);print('mesh and entity checks PASS')
