"""Render the exported world with adapted GLSL via EGL. This is a shader/asset test, not Babylon or Havok."""
import runpy, math, numpy as np, sys
from PIL import Image
from pathlib import Path
G=runpy.run_path(str(Path(__file__).with_name('shaders-egl.py')));globals().update({k:v for k,v in G.items() if not k.startswith('__')}); F=c.c_float; SZ=c.c_ssize_t
fn=lambda n,r,*a:gl('gl'+n,r,*a)
GenTex=fn('GenTextures',None,I,c.POINTER(U));BindTex=fn('BindTexture',None,U,U);TexImage=fn('TexImage2D',None,U,I,I,I,I,I,U,U,P);TexParam=fn('TexParameteri',None,U,U,I);Mipmap=fn('GenerateMipmap',None,U);Active=fn('ActiveTexture',None,U);GenFB=fn('GenFramebuffers',None,I,c.POINTER(U));BindFB=fn('BindFramebuffer',None,U,U);FBTex=fn('FramebufferTexture2D',None,U,U,U,U,I);GenRB=fn('GenRenderbuffers',None,I,c.POINTER(U));BindRB=fn('BindRenderbuffer',None,U,U);RBStore=fn('RenderbufferStorage',None,U,U,I,I);FBRB=fn('FramebufferRenderbuffer',None,U,U,U,U);CheckFB=fn('CheckFramebufferStatus',U,U);Viewport=fn('Viewport',None,I,I,I,I);ClearColor=fn('ClearColor',None,F,F,F,F);Clear=fn('Clear',None,U);Enable=fn('Enable',None,U);Disable=fn('Disable',None,U);DepthFunc=fn('DepthFunc',None,U);GenBuf=fn('GenBuffers',None,I,c.POINTER(U));BindBuf=fn('BindBuffer',None,U,U);BufData=fn('BufferData',None,U,SZ,P,U);Use=fn('UseProgram',None,U);UL=fn('GetUniformLocation',I,U,S);AL=fn('GetAttribLocation',I,U,S);Uniform1f=fn('Uniform1f',None,I,F);Uniform1i=fn('Uniform1i',None,I,I);Uniform2f=fn('Uniform2f',None,I,F,F);Uniform3f=fn('Uniform3f',None,I,F,F,F);Uniform4f=fn('Uniform4f',None,I,F,F,F,F);UM=fn('UniformMatrix4fv',None,I,I,U,P);EnableAttrib=fn('EnableVertexAttribArray',None,U);DisableAttrib=fn('DisableVertexAttribArray',None,U);Attrib=fn('VertexAttribPointer',None,U,I,U,U,I,P);Draw=fn('DrawElements',None,U,I,U,P);DrawArrays=fn('DrawArrays',None,U,I,I);Read=fn('ReadPixels',None,I,I,I,I,U,U,P);Finish=fn('Finish',None)
def gen(f):v=U();f(1,c.byref(v));return v.value
def texture(w,h,ptr=None,repeat=False):
 t=gen(GenTex);BindTex(0x0DE1,t);TexImage(0x0DE1,0,0x8058,w,h,0,0x1908,0x1401,ptr);TexParam(0x0DE1,0x2800,0x2601 if repeat else 0x2600);TexParam(0x0DE1,0x2801,0x2703 if repeat else 0x2600);TexParam(0x0DE1,0x2802,0x2901 if repeat else 0x812F);TexParam(0x0DE1,0x2803,0x2901 if repeat else 0x812F)
 if repeat:Mipmap(0x0DE1)
 return t
def target(w,h):
 t=texture(w,h);f=gen(GenFB);BindFB(0x8D40,f);FBTex(0x8D40,0x8CE0,0x0DE1,t,0);r=gen(GenRB);BindRB(0x8D41,r);RBStore(0x8D41,0x81A6,w,h);FBRB(0x8D40,0x8D00,0x8D41,r);assert CheckFB(0x8D40)==0x8CD5;return f,t
def norm(x):return x/np.linalg.norm(x)
def look(pos,target):
 f=norm(target-pos);s=norm(np.cross(f,[0,1,0]));u=np.cross(s,f);v=np.eye(4);v[:3,:3]=[s,u,-f];v[:3,3]=-v[:3,:3]@pos;return v
def perspective(fov,aspect,n,f):
 a=1/math.tan(fov/2);return np.array([[a/aspect,0,0,0],[0,a,0,0],[0,0,-(f+n)/(f-n),-2*f*n/(f-n)],[0,0,-1,0]])
def ortho(ext,n,f):return np.array([[1/ext,0,0,0],[0,1/ext,0,0],[0,0,-2/(f-n),-(f+n)/(f-n)],[0,0,0,1]])
def uniform(p,k,v):
 l=UL(p,k.encode());
 if l<0:return
 if np.ndim(v)==2:
  x=np.ascontiguousarray(np.array(v,dtype='f4').T);UM(l,1,0,x.ctypes.data)
 elif np.ndim(v)==0:Uniform1f(l,float(v))
 else:{2:Uniform2f,3:Uniform3f,4:Uniform4f}[len(v)](l,*v)
def sampler(p,k,unit,tex):
 Active(0x84C0+unit);BindTex(0x0DE1,tex);Uniform1i(UL(p,k.encode()),unit)
def newprog(v,f):
 prog=createProg()
 for typ,txt in [(0x8B31,v),(0x8B30,f)]:
  shader=createSh(typ);ptr=S(txt.encode());source(shader,1,c.byref(ptr),None);compileSh(shader);ok=I();shParam(shader,0x8B81,c.byref(ok));log=c.create_string_buffer(32768);shLog(shader,len(log),None,log);assert ok.value,log.value.decode();attach(prog,shader)
 link(prog);ok=I();progParam(prog,0x8B82,c.byref(ok));assert ok.value;return prog
p=root/'assets/game/world';data=json.loads((p/'ikseon.json').read_text());meta=json.loads((p/'patterns.json').read_text());patterns=np.memmap(p/'patterns.bin',mode='r',dtype='u1');tex={};off=0
for i,a in enumerate(meta['patterns']):
 N=a.get('size',meta['size']);stride=N*N*4;tex[a['name']]=(texture(N,N,patterns.ctypes.data+off,True),texture(N,N,patterns.ctypes.data+off+stride,True),a['tile'],i);off+=2*stride
assert off==len(patterns)
bin=np.memmap(p/'ikseon.bin',mode='r',dtype='u1');buf=gen(GenBuf);BindBuf(0x8892,buf);BufData(0x8892,len(bin),bin.ctypes.data,0x88E4);BindBuf(0x8893,buf);Blend=fn('BlendFunc',None,U,U);DepthMask=fn('DepthMask',None,U)
name=sys.argv[1] if len(sys.argv)>1 else 'alley';cam=data['cameras'][name];pos=np.array(cam['pos']);aim=np.array(cam['target']);W,H=1000,600;vp=perspective(2*math.atan(12/cam['focalMM']),W/H,.25,6000)@look(pos,aim);l=data['lighting'];st=l['style'];az,el=np.radians([l['sunAzimuthDeg'],l['sunElevationDeg']]);sun=np.array([math.sin(az)*math.cos(el),math.sin(el),-math.cos(az)*math.cos(el)]);suncol=np.array([1,.95,.88])*3.3;zen=np.array(st['skyZenith']);hor=np.array(st['skyHorizon']);ground=(suncol*math.sin(el)*.55+hor*.62+zen*.38)*.2;center=pos+norm(aim-pos)*18;lvp=ortho(48,.1,400)@look(center+sun*160,center)
settings=dict(uCamPos=pos,uSunDir=sun,uSunColor=suncol,uSkyZenith=zen,uSkyHorizon=hor,uGroundColor=ground,uFogDensity=(.00018+.00008*l['turbidity'])*st['haze'],uFogFalloff=1/600,uCloudCover=st['cloudCover'],uCloudOffset=st['cloudOffset'],uExposure=.78*2**l['exposureEV'],uGrade=[st['saturation'],st['contrast'],st['vibrance'],st['lift']],uShadowTint=st['shadowTint'],uHighTint=st['highTint'])
items=[(e,g) for e in data['entities'] for g in e['geometry']];items.sort(key=lambda x:(data['materials'][x[1]['material']].get('alpha',1)<.999,x[1]['material']));print('draw groups',len(items),flush=True)
def drawitems(prog,matrix,shadow=False):
 attrs=[(AL(prog,k.encode()),n,off) for k,n,off in [('position',3,0),('normal',3,12),('uv',2,24),('color',1,32)]];last=-1
 for loc,n,off in attrs:
  if loc>=0:EnableAttrib(loc)
 for e,g in items:
  if shadow and (e['kind']=='context' or data['materials'][g['material']].get('alpha',1)<.999):continue
  mindex=g['material'];world=np.eye(4);world[:3,3]=e['worldOrigin'];uniform(prog,'world',world);uniform(prog,'worldViewProjection',matrix@world)
  if not shadow and mindex!=last:
   m=data['materials'][mindex];t=m.get('tex') or {};a,n,default,layer=tex.get(t.get('pattern','flat'),tex['flat']);tile=t.get('tile',default);mid=m['id'];uniform(prog,'uGlassMaterial',float(mid in ('curtain_glass','ctx_glass','window_glass','glass_store','car_glass')));weather=0 if m.get('storeMaterial') else .15 if mid in ['curtain_glass','metal_panel','water_tank'] or mid.startswith('ctx_glass') else .1 if mid in ['window_glass','glass_store'] else 0 if mid in ['mountain','ground_far','tree_leaf','plant_green'] else .45 if mid=='giwa' else .12 if mid.startswith('car_') or mid=='tire' else .75;inter=t.get('interior',[0,0,0,0]).copy();inter[3]=1 if t.get('baseBand',0)>0 else inter[3];uniform(prog,'uStoreMaterial',float(m.get('storeMaterial',False)));uniform(prog,'uStoreAlpha',m.get('alpha',1));
   if m.get('alpha',1)<.999:Enable(0x0BE2);Blend(0x0302,0x0303);DepthMask(0)
   else:Disable(0x0BE2);DepthMask(1)
   uniform(prog,'M0',m['albedo']+[m['rough']]);uniform(prog,'M1',[m['metal'],weather,layer,t.get('normal',1)]);uniform(prog,'M2',t.get('secondary',m['albedo'])+[t.get('secRough',m['rough'])]);uniform(prog,'M3',tile+[t.get('cavity',1),t.get('emissive',0)]);uniform(prog,'M4',inter);sampler(prog,'uAlbArr',0,a);sampler(prog,'uNrmArr',1,n);last=mindex
  for loc,n,off in attrs:
   if loc>=0:Attrib(loc,n,0x1406,0,36,g['vertexOffset']+off)
  Draw(0x0004,g['indexCount'],0x1405,g['indexOffset'])
 Disable(0x0BE2);DepthMask(1)
 for loc,n,off in attrs:
  if loc>=0:DisableAttrib(loc)
sp=newprog('#version 300 es\nprecision highp float;in vec3 position;uniform mat4 worldViewProjection;void main(){gl_Position=worldViewProjection*vec4(position,1.);}', '#version 300 es\nprecision highp float;out vec4 fragColor;void main(){float d=min(gl_FragCoord.z,.999999);vec3 e=fract(d*vec3(1.,255.,65025.));e-=e.yzz*vec3(1./255.,1./255.,0.);fragColor=vec4(e,1.);}')
f,shadowtex=target(3072,3072);Viewport(0,0,3072,3072);ClearColor(1,1,1,1);Clear(0x4100);Enable(0x0B71);DepthFunc(0x0203);Use(sp);drawitems(sp,lvp,True);print('shadow pass',flush=True)
# A second depth pass stores metric camera depth (same geometry and camera as color).
cp=newprog('#version 300 es\nprecision highp float;in vec3 position;uniform mat4 worldViewProjection;void main(){gl_Position=worldViewProjection*vec4(position,1.);}', '#version 300 es\nprecision highp float;out vec4 fragColor;void main(){float d=min(1./gl_FragCoord.w/120.,.999999);vec3 e=fract(d*vec3(1.,255.,65025.));e-=e.yzz*vec3(1./255.,1./255.,0.);fragColor=vec4(e,1.);}')
f,contacttex=target(W,H);Viewport(0,0,W,H);ClearColor(1,1,1,1);Clear(0x4100);Enable(0x0B71);Use(cp);drawitems(cp,vp,True);print('contact depth pass',flush=True)
fieldBytes=np.memmap(p/'light-field.bin',mode='r',dtype='u1');fieldTex=texture(512,512,fieldBytes.ctypes.data);
for mode in map(int,sys.argv[2:] or ['0','1','2','3','4']):
 f,out=target(W,H);Viewport(0,0,W,H);ClearColor(.5,.7,.9,1);Clear(0x4100);Disable(0x0B71)
 sky=newprog('#version 300 es\nprecision highp float;out vec3 dir;uniform mat4 invVP;uniform vec3 uCamPos;void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));vec2 xy=p*2.-1.;vec4 q=invVP*vec4(xy,1.,1.);dir=q.xyz/q.w-uCamPos;gl_Position=vec4(xy,0.,1.);}',adapt(sh['skyFragment'],False));Use(sky);uniform(sky,'invVP',np.linalg.inv(vp));uniform(sky,'uStudy',mode);[uniform(sky,k,v) for k,v in settings.items()];DrawArrays(0x0004,0,3);Enable(0x0B71);Use(programs['world']);[uniform(programs['world'],k,v) for k,v in settings.items()];uniform(programs['world'],'uStudy',mode);sampler(programs['world'],'uLightField',4,fieldTex);uniform(programs['world'],'uLightVP',lvp);uniform(programs['world'],'uShadowTexel',1/3072);uniform(programs['world'],'uHasShadow',1);sampler(programs['world'],'uShadow',2,shadowtex);uniform(programs['world'],'uCameraVP',vp);uniform(programs['world'],'uHasContact',1);sampler(programs['world'],'uContactDepth',3,contacttex);drawitems(programs['world'],vp);Finish();out=np.empty((H,W,4),np.uint8);Read(0,0,W,H,0x1908,0x1401,out.ctypes.data);img=Image.fromarray(out[::-1,:,:3]);img.save(root.parent/('D21-light-'+name+'-'+str(mode)+'.png'));print('rendered shader test',name,mode,flush=True)
