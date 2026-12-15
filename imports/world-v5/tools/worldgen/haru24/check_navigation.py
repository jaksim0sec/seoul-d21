import json,numpy as np,collections
from pathlib import Path
p=Path(__file__).parent;m=json.loads((p/'store.json').read_text());step=.05;xs=np.arange(-3.59,3.59,step);zs=np.arange(-4.24,3.33,step);X,Z=np.meshgrid(xs,zs);blocked=np.zeros_like(X,dtype=bool)
for x0,z0,x1,z1,id in m['obstacles']:blocked|=(X>x0-.21)&(X<x1+.21)&(Z>z0-.21)&(Z<z1+.21)
for d in m['doors']:
 oid=d['oid'];f=1 if oid in [1,2,3] else 0;cx,_,cz=d['center'];w,_,dep=d['size'];a=f*d.get('angle',0);co,si=np.cos(a),np.sin(a);px,pz=d.get('pivot',[0,0]);q,r=cx-px,cz-pz;cx=px+co*q+si*r+f*d.get('slide',0);cz=pz-si*q+co*r;W=abs(co)*w+abs(si)*dep;D=abs(si)*w+abs(co)*dep;blocked|=(abs(X-cx)<W/2+.21)&(abs(Z-cz)<D/2+.21)
def idx(x,z):return (int(np.argmin(abs(zs-z))),int(np.argmin(abs(xs-x))))
start=idx(-1.45,2.7);seen=set([start]);q=collections.deque([start]);assert not blocked[start]
while q:
 i,j=q.popleft()
 for y,x in [(i+1,j),(i-1,j),(i,j+1),(i,j-1)]:
  if 0<=y<len(zs) and 0<=x<len(xs) and not blocked[y,x] and (y,x) not in seen:seen.add((y,x));q.append((y,x))
for n,c in m['cameras'].items():
 if n in ('entry','aisle','cooler','checkout','leftaisle','stock'):print(n,'reachable',idx(c['pos'][0],c['pos'][2]) in seen);assert idx(c['pos'][0],c['pos'][2]) in seen,n
