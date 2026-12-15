"""Bake geometry-derived top-down occluder height and facade color (not a lightmap)."""
from pathlib import Path
s=Path(__file__).with_name('render-egl.py').read_text(); exec(s[:s.index('sp=newprog')])
size=512; f,t=target(size,size);Viewport(0,0,size,size);ClearColor(0,0,0,0);Clear(0x4100);Enable(0x0B71);DepthFunc(0x0203)
prog=newprog('#version 300 es\nprecision highp float;in vec3 position;uniform mat4 world;out float height;void main(){vec3 p=(world*vec4(position,1.)).xyz;height=p.y;gl_Position=vec4(p.x/192.,p.z/192.,1.-clamp(p.y,0.,160.)/80.,1.);}', '#version 300 es\nprecision highp float;in float height;uniform vec3 base;out vec4 fragColor;void main(){if(height<.6)discard;fragColor=vec4(clamp(base,0.,1.),clamp(height/160.,0.,1.));}')
Use(prog);loc=AL(prog,b'position');EnableAttrib(loc);byid={m['id']:m for m in data['materials']}
for e,g in items:
 if e['kind'] not in ('building','context'):continue
 m=data['materials'][g['material']];mid=m['id'];
 if mid in ('ground_far','mountain','tree_leaf','plant_green'):continue
 wall=e.get('params',{}).get('wall');base=byid.get(wall,m)['albedo'];
 if e['kind']=='building' and not wall:base=[.30,.24,.18] if 'hanok' in e.get('typology','') else [.35,.34,.32]
 world=np.eye(4);world[:3,3]=e['worldOrigin'];uniform(prog,'world',world);uniform(prog,'base',base);Attrib(loc,3,0x1406,0,36,g['vertexOffset']);Draw(0x0004,g['indexCount'],0x1405,g['indexOffset'])
Finish();arr=np.empty((size,size,4),np.uint8);Read(0,0,size,size,0x1908,0x1401,arr.ctypes.data)
assert np.count_nonzero(arr[:,:,3])>1000
(root/'assets/game/world/light-field.bin').write_bytes(arr.tobytes());import base64
(root/'src/world/light-field.ts').write_text('export const lightFieldSize = 512;\nexport const lightFieldBase64 = '+json.dumps(base64.b64encode(arr.tobytes()).decode())+';\n')
print('Baked occupied pixels',np.count_nonzero(arr[:,:,3]),'max height',int(arr[:,:,3].max())*160/255)
