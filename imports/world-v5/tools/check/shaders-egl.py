"""Compile/link the exact adapted GLSL using Mesa EGL/GLES3, independent of Babylon/CDN."""
import ctypes as c,json,re,pathlib,os
os.environ.setdefault('EGL_PLATFORM','surfaceless');os.environ.setdefault('LIBGL_ALWAYS_SOFTWARE','1')
E=c.CDLL('libEGL.so.1'); I=c.c_int; P=c.c_void_p; U=c.c_uint; S=c.c_char_p
def egl(name,ret,*args):
 f=getattr(E,name);f.restype=ret;f.argtypes=args;return f
get=egl('eglGetDisplay',P,P);init=egl('eglInitialize',U,P,c.POINTER(I),c.POINTER(I));choose=egl('eglChooseConfig',U,P,c.POINTER(I),c.POINTER(P),I,c.POINTER(I));bind=egl('eglBindAPI',U,U);create=egl('eglCreateContext',P,P,P,P,c.POINTER(I));make=egl('eglMakeCurrent',U,P,P,P,P);proc=egl('eglGetProcAddress',P,S)
d=get(None);a,b=I(),I();assert init(d,c.byref(a),c.byref(b)), 'eglInitialize';assert bind(0x30A0);cfg=P();n=I();attrs=(I*5)(0x3040,0x40,0x3033,1,0x3038);assert choose(d,attrs,c.byref(cfg),1,c.byref(n)) and n.value;ctx=create(d,cfg,None,(I*3)(0x3098,3,0x3038));assert ctx and make(d,None,None,ctx),'EGL context unavailable'
def gl(n,r,*a):
 p=proc(n.encode());assert p,n;return c.CFUNCTYPE(r,*a)(p)
getstr=gl('glGetString',S,U);print(getstr(0x1F02).decode(),getstr(0x1F01).decode())
createSh=gl('glCreateShader',U,U);source=gl('glShaderSource',None,U,I,c.POINTER(S),c.POINTER(I));compileSh=gl('glCompileShader',None,U);shParam=gl('glGetShaderiv',None,U,U,c.POINTER(I));shLog=gl('glGetShaderInfoLog',None,U,I,c.POINTER(I),P);createProg=gl('glCreateProgram',U);attach=gl('glAttachShader',None,U,U);link=gl('glLinkProgram',None,U);progParam=gl('glGetProgramiv',None,U,U,c.POINTER(I));progLog=gl('glGetProgramInfoLog',None,U,I,c.POINTER(I),P)
root=pathlib.Path(__file__).resolve().parents[2];s=(root/'src/world/original-shaders.ts').read_text();sh={k:json.loads(v) for k,v in re.findall(r'^export const (\w+) = (.*);$',s,re.M)}
def adapt(src,vertex):
 src=re.sub(r'\battribute\b','in',src);src=re.sub(r'\bvarying\b','out' if vertex else 'in',src);src=re.sub(r'\btexture2D\b','texture',src);src=re.sub(r'\bgl_FragColor\b','fragColor',src)
 if not vertex:src=src.replace('precision highp float;','precision highp float; out vec4 fragColor;',1)
 return '#version 300 es\n'+src
programs={}
for name in ('world','sky'):
 prog=createProg()
 for typ,key in [(0x8B31,'Vertex'),(0x8B30,'Fragment')]:
  text=adapt(sh[name+key],typ==0x8B31).encode();shader=createSh(typ);ptr=S(text);source(shader,1,c.byref(ptr),None);compileSh(shader);ok=I();shParam(shader,0x8B81,c.byref(ok));log=c.create_string_buffer(32768);shLog(shader,len(log),None,log);assert ok.value,log.value.decode();attach(prog,shader)
 link(prog);ok=I();progParam(prog,0x8B82,c.byref(ok));log=c.create_string_buffer(32768);progLog(prog,len(log),None,log);assert ok.value,log.value.decode();print(name,'GLSL compile/link PASS');programs[name]=prog
