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

F=c.c_float; SZ=c.c_ssize_t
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
