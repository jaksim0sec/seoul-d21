#version 300 es
precision highp float;
flat in float vAlive;in vec4 vInfo;out vec4 outColor;
void main(){if(vAlive<.5||vInfo.z<.999)discard;outColor=vec4(vec3(gl_FragCoord.z),1.);}
