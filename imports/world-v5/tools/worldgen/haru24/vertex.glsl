#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUV;
layout(location=3) in vec4 aInfo;
uniform mat4 uVP,uLightVP;
uniform float uDoor[9];
uniform vec2 uPivot[9];
uniform float uAngle[9],uSlide[9];
uniform sampler2D uState;
out vec3 vP,vN;
out vec2 vUV;
out vec4 vInfo,vShadow;
flat out float vAlive;
void main(){int id=int(aInfo.y+.5);vec3 p=aPos,n=aNormal;vAlive=1.;if(id>15){vAlive=texelFetch(uState,ivec2(id,0),0).r;}else if(id>0 && id<9){float a=uDoor[id]*uAngle[id],co=cos(a),si=sin(a);vec2 q=p.xz-uPivot[id];p.xz=vec2(co*q.x+si*q.y,-si*q.x+co*q.y)+uPivot[id];p.x+=uDoor[id]*uSlide[id];n.xz=vec2(co*n.x+si*n.z,-si*n.x+co*n.z);}vP=p;vN=n;vUV=aUV;vInfo=aInfo;vShadow=uLightVP*vec4(p,1.);gl_Position=uVP*vec4(p,1.);}
