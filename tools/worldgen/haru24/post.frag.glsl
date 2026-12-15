#version 300 es
precision highp float;
in vec2 uv;
uniform highp sampler2D uColor,uDepth;
uniform vec2 uSize;
uniform float uAO;
out vec4 outColor;
float linearDepth(float d){return .04*65./(65.-d*(65.-.04));}
vec3 pos(vec2 q,float d){float z=linearDepth(d);return vec3((q*2.-1.)*vec2(uSize.x/uSize.y,1.)*.6128008*z,-z);}
void main(){vec3 c=texture(uColor,uv).rgb;float d=texture(uDepth,uv).r;if(d>.99998||uAO<.01){outColor=vec4(c,1.);return;}vec3 p=pos(uv,d);vec2 texel=1./uSize;vec3 dx1=pos(uv+vec2(texel.x,0),texture(uDepth,uv+vec2(texel.x,0)).r)-p;vec3 dx2=p-pos(uv-vec2(texel.x,0),texture(uDepth,uv-vec2(texel.x,0)).r);vec3 dy1=pos(uv+vec2(0,texel.y),texture(uDepth,uv+vec2(0,texel.y)).r)-p;vec3 dy2=p-pos(uv-vec2(0,texel.y),texture(uDepth,uv-vec2(0,texel.y)).r);vec3 n=normalize(cross(abs(dx1.z)<abs(dx2.z)?dx1:dx2,abs(dy1.z)<abs(dy2.z)?dy1:dy2));if(n.z<0.)n=-n;float occ=0.;float weight=0.;float radius=.33;float scale=.5/(.6128008*max(-p.z,.10));
 for(int i=0;i<8;i++){float angle=float(i)*.785398;vec2 dir=vec2(cos(angle),sin(angle));for(int j=1;j<=3;j++){float r=radius*float(j)/3.;vec2 q=uv+dir*r*scale*vec2(uSize.y/uSize.x,1.);if(any(lessThan(q,vec2(0)))||any(greaterThan(q,vec2(1))))continue;float dep=texture(uDepth,q).r;if(dep>.99998)continue;vec3 delta=pos(q,dep)-p;float dist=length(delta);float w=1.-smoothstep(.12,radius,dist);float o=max(0.,dot(n,delta/max(dist,.0001))-.07);occ+=o*w;weight+=1.;}}
 float ao=1.-clamp(occ/max(weight,1.)*3.2,0.,.50)*uAO;outColor=vec4(c*pow(ao,.52),1.);}
