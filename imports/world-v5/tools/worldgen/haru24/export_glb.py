from pathlib import Path
import json,struct,numpy as np
p=Path(__file__).parent;meta=json.loads((p/'store.json').read_text());v=np.fromfile(p/'mesh.bin',dtype='<f4').reshape(-1,12);blob=bytearray();views=[];access=[];nodes=[];meshes=[];materials=[];matkeys={};
def view(data,target=None):
 while len(blob)%4:blob.append(0)
 offset=len(blob);blob.extend(data);x={'buffer':0,'byteOffset':offset,'byteLength':len(data)}
 if target:x['target']=target
 views.append(x);return len(views)-1
def accessor(a,typ):
 x={'bufferView':view(a.astype('<f4').tobytes(),34962),'componentType':5126,'count':len(a),'type':typ}
 if typ=='VEC3':x.update(min=a.min(0).tolist(),max=a.max(0).tolist())
 access.append(x);return len(access)-1
def material(rough,alpha,em):
 key=tuple(round(float(t),3) for t in (rough,alpha,em))
 if key not in matkeys:
  r,a,e=key;m={'name':f'atlas_{r}_{a}_{e}','pbrMetallicRoughness':{'baseColorTexture':{'index':0},'baseColorFactor':[1,1,1,a],'metallicFactor':0,'roughnessFactor':r},'doubleSided':True}
  if a<.999:m['alphaMode']='BLEND'
  if e>0:m.update(emissiveFactor=[e,e,e],emissiveTexture={'index':0})
  matkeys[key]=len(materials);materials.append(m)
 return matkeys[key]
tr=v.reshape(-1,3,12);ids=tr[:,0,9].astype(int);by={e['renderId']:e for e in meta['entities'] if 'renderId' in e};order=np.argsort(ids,kind='stable');cuts=np.r_[0,np.flatnonzero(np.diff(ids[order]))+1,len(order)]
for l,r in zip(cuts[:-1],cuts[1:]):
 t=tr[order[l:r]];oid=int(t[0,0,9]);e=by.get(oid);origin=np.array(e['local']['position'] if e else [0,0,0],dtype='f4');prims=[];props=t[:,0,:][:,[8,10,11]];unique,inv=np.unique(props,axis=0,return_inverse=True)
 for j,key in enumerate(unique):
  a=t[inv==j].reshape(-1,12);prims.append({'attributes':{'POSITION':accessor(a[:,:3]-origin,'VEC3'),'NORMAL':accessor(a[:,3:6],'VEC3'),'TEXCOORD_0':accessor(a[:,6:8],'VEC2')},'material':material(*key),'mode':4})
 name=e['id'] if e else 'store.static';meshes.append({'name':name,'primitives':prims});nodes.append({'name':name,'mesh':len(meshes)-1,'translation':origin.tolist()})
img=view((p/'atlas.png').read_bytes());doc={'asset':{'version':'2.0','generator':'D21 Haru24 exporter'},'scene':0,'scenes':[{'nodes':list(range(len(nodes)))}],'nodes':nodes,'meshes':meshes,'materials':materials,'textures':[{'source':0,'sampler':0}],'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071}],'images':[{'bufferView':img,'mimeType':'image/png'}],'accessors':access,'bufferViews':views,'buffers':[{'byteLength':len(blob)}]}
j=json.dumps(doc,separators=(',',':')).encode();j+=b' '*((-len(j))%4);blob+=b'\0'*((-len(blob))%4);total=12+8+len(j)+8+len(blob);(p/'haru24.glb').write_bytes(struct.pack('<4sII',b'glTF',2,total)+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(blob),b'BIN\0')+blob);assert len(nodes)==1+len(meta['doors'])+len(meta['products']);print('GLB',len(nodes),'nodes',len(materials),'materials',total)
