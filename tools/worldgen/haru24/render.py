from pathlib import Path
import os,ctypes as c,math,json,numpy as np
from PIL import Image
BASE=Path(__file__).parent
# reuse known-working EGL and helper setup from D21 (standalone copy created below)
exec((BASE/'egl_helpers.py').read_text())
meta=json.loads((BASE/'store.json').read_text());mesh=np.fromfile(BASE/'mesh.bin',dtype='f4').reshape(-1,12);W,H=1200,800
prog=newprog((BASE/'vertex.glsl').read_text(),(BASE/'fragment.glsl').read_text());sp=newprog((BASE/'vertex.glsl').read_text(),(BASE/'shadow.glsl').read_text());buf=gen(GenBuf);BindBuf(0x8892,buf);BufData(0x8892,mesh.nbytes,mesh.ctypes.data,0x88E4)
for j,n,off in [(0,3,0),(1,3,12),(2,2,24),(3,4,32)]:EnableAttrib(j);Attrib(j,n,0x1406,0,48,off)
im=np.ascontiguousarray(np.array(Image.open(BASE/'atlas.png').convert('RGBA')));atl=texture(im.shape[1],im.shape[0],im.ctypes.data,True);BindTex(0x0DE1,atl);TexParam(0x0DE1,0x2802,0x812F);TexParam(0x0DE1,0x2803,0x812F)
state=np.full((1,2048,4),255,np.uint8);st=texture(2048,1,state.ctypes.data)
# hardware depth texture
shadowtex=gen(GenTex);BindTex(0x0DE1,shadowtex);TexImage(0x0DE1,0,0x81A6,1536,1536,0,0x1902,0x1405,None);TexParam(0x0DE1,0x2800,0x2600);TexParam(0x0DE1,0x2801,0x2600);TexParam(0x0DE1,0x2802,0x812F);TexParam(0x0DE1,0x2803,0x812F);sf=gen(GenFB);BindFB(0x8D40,sf);FBTex(0x8D40,0x8D00,0x0DE1,shadowtex,0);color=texture(1536,1536);FBTex(0x8D40,0x8CE0,0x0DE1,color,0);assert CheckFB(0x8D40)==0x8CD5
post=newprog((BASE/'post.vert.glsl').read_text(),(BASE/'post.frag.glsl').read_text());
sceneFB,sceneColor=target(W,H);sceneDepth=gen(GenTex);BindTex(0x0DE1,sceneDepth);TexImage(0x0DE1,0,0x81A6,W,H,0,0x1902,0x1405,None);TexParam(0x0DE1,0x2800,0x2600);TexParam(0x0DE1,0x2801,0x2600);TexParam(0x0DE1,0x2802,0x812F);TexParam(0x0DE1,0x2803,0x812F);BindFB(0x8D40,sceneFB);FBTex(0x8D40,0x8D00,0x0DE1,sceneDepth,0);assert CheckFB(0x8D40)==0x8CD5;
finalFB,finalColor=target(W,H);
sun=norm(np.array([-.36,.76,.54]));light=ortho(10,.1,45)@look(sun*18,np.array([0,0,0]));door=np.zeros(9,'f4');door[1:3]=1;door[3]=.88;piv=np.zeros((9,2),'f4');ang=np.zeros(9,'f4');slide=np.zeros(9,'f4')
for d in meta['doors']:
 i=d['oid'];piv[i]=d.get('pivot',[0,0]);ang[i]=d.get('angle',0);slide[i]=d.get('slide',0)
U1=fn('Uniform1fv',None,I,I,P);U2=fn('Uniform2fv',None,I,I,P);Blend=fn('BlendFunc',None,U,U);DepthMask=fn('DepthMask',None,U)
def setup(p,vp,eye):
 Use(p);uniform(p,'uVP',vp);uniform(p,'uLightVP',light);uniform(p,'uSun',sun);uniform(p,'uEye',eye);uniform(p,'uPower',1);uniform(p,'uShadowOn',1);sampler(p,'uAtlas',0,atl);sampler(p,'uState',1,st);sampler(p,'uShadow',2,shadowtex)
 for name,v in [('uDoor',door),('uAngle',ang),('uSlide',slide)]:U1(UL(p,(name+'[0]').encode()),9,v.ctypes.data)
 U2(UL(p,b'uPivot[0]'),9,piv.ctypes.data)
# shadow pass
BindFB(0x8D40,sf);Viewport(0,0,1536,1536);ClearColor(1,1,1,1);Clear(0x4100);Enable(0x0B71);DepthFunc(0x0203);setup(sp,light,sun*18);DrawArrays(0x0004,0,meta['opaqueVertices']);Finish()
for name,cam in meta['cameras'].items():eye=np.array(cam['pos']);aim=np.array(cam['target']);vp=perspective(math.radians(63),W/H,.04,65)@look(eye,aim);BindFB(0x8D40,sceneFB);Viewport(0,0,W,H);ClearColor(.54,.73,.87,1);Clear(0x4100);Enable(0x0B71);setup(prog,vp,eye);DrawArrays(0x0004,0,meta['opaqueVertices']);Enable(0x0BE2);Blend(0x0302,0x0303);DepthMask(0);DrawArrays(0x0004,meta['opaqueVertices'],len(mesh)-meta['opaqueVertices']);DepthMask(1);Disable(0x0BE2);BindFB(0x8D40,finalFB);Disable(0x0B71);Use(post);sampler(post,'uColor',0,sceneColor);sampler(post,'uDepth',1,sceneDepth);uniform(post,'uSize',[W,H]);uniform(post,'uAO',1);DrawArrays(0x0004,0,3);Finish();out=np.empty((H,W,4),np.uint8);Read(0,0,W,H,0x1908,0x1401,out.ctypes.data);Image.fromarray(out[::-1,:,:3]).save(BASE/('view-'+name+'.jpg'),quality=94);print(name,flush=True)
