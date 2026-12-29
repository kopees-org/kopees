export const LIB=`#version 300 es
precision highp float;precision highp int;uniform vec2 R;uniform int N;out vec4 O;
#define PI 3.14159265
uint sd;float rnd(){sd=sd*747796405u+2891336453u;uint w=((sd>>((sd>>28)+4u))^sd)*277803737u;return float((w>>22)^w)/4294967296.;}
float h1(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*ns(p);p=p*2.03+1.7;a*=.5;}return s;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float box(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float cyl(vec3 p,float r,float h,float e){vec2 d=abs(vec2(length(p.xz),p.y))-vec2(r,h)+e;return min(max(d.x,d.y),0.)+length(max(d,0.))-e;}
float tor(vec3 p,float a,float b){return length(vec2(length(p.xz)-a,p.y))-b;}
float cone(vec3 p,float h,float r1,float r2){vec2 q=vec2(length(p.xz),p.y),k1=vec2(r2,h),k2=vec2(r2-r1,2.*h),ca=vec2(q.x-min(q.x,(q.y<0.)?r1:r2),abs(q.y)-h),cb=q-k1+k2*clamp(dot(k1-q,k2)/dot(k2,k2),0.,1.);float s=(cb.x<0.&&ca.y<0.)?-1.:1.;return s*sqrt(min(dot(ca,ca),dot(cb,cb)));}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
// kind 0 matte, 1 coat (matte under a clear gloss), 2 metal, 3 glass, 4 light
struct M{vec3 c;int k;float r;};
#define U(d,m) {float t_=d;if(t_<r.x)r=vec2(t_,float(m));}
vec2 map(vec3 p);M mat(int m,vec3 p,vec3 n);vec3 env(vec3 d);
vec3 nrm(vec3 p){vec2 e=vec2(1,-1)*.0006;return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);}
float hit(vec3 o,vec3 d,float sg,out int m){float t=.002;for(int i=0;i<190;i++){vec2 h=map(o+d*t);h.x*=sg;if(h.x<.0004*max(1.,t*.4)){m=int(h.y);return t;}t+=h.x*.9;if(t>40.)break;}return -1.;}
vec3 hemi(vec3 n){float a=2.*PI*rnd(),z=2.*rnd()-1.;return normalize(n+vec3(sqrt(1.-z*z)*vec2(cos(a),sin(a)),z)*.999);}
vec4 trace(vec3 o,vec3 d,vec3 LP,float LR,vec3 LC,bool cut){vec3 T=vec3(1),L=vec3(0);float A=1.;bool spec=true;float sg=1.;
for(int b=0;b<9;b++){int m;float t=hit(o,d,sg,m);
if(t<0.){if(b==0&&cut)return vec4(0);vec3 e=env(d);L+=T*(spec?e:min(e,vec3(6.)));break;}
vec3 p=o+d*t,n=nrm(p)*sg;M a=mat(m,p,n);
if(sg<0.)T*=exp(-(1.-a.c)*t*1.6);
if(a.k==4){if(spec||LR>=0.)L+=T*a.c*(spec?1.:.9);break;}
if(a.k==3){float ior=sg>0.?1./1.46:1.46;float c=clamp(-dot(d,n),0.,1.);float F=.035+.965*pow(1.-c,5.);vec3 nn=normalize(n+a.r*(vec3(rnd(),rnd(),rnd())-.5));vec3 rf=refract(d,nn,ior);if(rf==vec3(0)||rnd()<F){d=reflect(d,nn);o=p+n*.003;}else{d=rf;o=p-n*.004;sg=-sg;}spec=true;continue;}
if(a.k==2){d=normalize(reflect(d,n)+a.r*hemi(n));if(dot(d,n)<0.)break;T*=a.c;o=p+n*.002;spec=true;continue;}
if(a.k==1){float c=clamp(-dot(d,n),0.,1.);if(rnd()<.04+.96*pow(1.-c,5.)){d=normalize(reflect(d,n)+a.r*hemi(n));o=p+n*.002;spec=true;continue;}}
T*=a.c;// A negative radius is a lamp in the scene itself, which gets weaker with distance.
if(LR!=0.){vec3 q=LP+abs(LR)*normalize(vec3(rnd(),rnd(),rnd())-.5)*pow(rnd(),.333);vec3 l=q-p;float D=length(l);l/=D;float nl=dot(n,l);if(nl>0.){int mm;float s=hit(p+n*.003,l,1.,mm);if(s<0.||s>D||(LR<0.&&mat(mm,p,n).k==4))L+=T*LC*nl/(LR<0.?D*D:1.);}}
o=p+n*.002;d=hemi(n);spec=false;if(b>3){float q=max(T.x,max(T.y,T.z));if(rnd()>q)break;T/=q;}}
return vec4(min(L,vec3(14)),A);}
void cam(vec3 ro,vec3 ta,float f,float ap,out vec3 o,out vec3 d){vec2 uv=(gl_FragCoord.xy+vec2(rnd(),rnd())-.5*R)/R.x;vec3 w=normalize(ta-ro),u=normalize(cross(w,vec3(0,1,0))),v=cross(u,w);d=normalize(uv.x*u+uv.y*v+f*w);float fd=length(ta-ro);vec3 fp=ro+d*fd/dot(d,w);float a=2.*PI*rnd(),q=ap*sqrt(rnd());o=ro+(u*cos(a)+v*sin(a))*q;d=normalize(fp-o);}
void seed(){sd=uint(gl_FragCoord.x)*1973u+uint(gl_FragCoord.y)*9277u+uint(N)*26699u|1u;rnd();rnd();}
`;
const main=(ro,ta,f,ap,lp,lr,lc,cut=false)=>`void main(){seed();vec3 o,d;cam(vec3(${ro}),vec3(${ta}),float(${f}),float(${ap}),o,d);O=trace(o,d,vec3(${lp}),float(${lr}),vec3(${lc}),${cut});}`;
const cutout=(glsl,o={})=>({w:480,h:480,exposure:o.e??.42,glsl:`vec3 env(vec3 d){float k=smoothstep(.55,.95,dot(d,normalize(vec3(-.6,.7,.45))));return mix(vec3(${o.lo??'.42,.38,.36'}),vec3(${o.hi??'1.05,1.,.95'}),d.y*.5+.5)+k*vec3(2.6,2.4,2.1);}
${glsl}`,main:main(o.ro??'2.2,1.9,4.6',o.ta??'0,0,0',o.f??2.1,0,'-4,6,4',1.2,o.lc??'1.5,1.4,1.25',true)});
export const SCENES={
// ---- Haven: a small room, sculpted and lit
home:{w:900,h:1950,exposure:.40,glsl:`
vec3 env(vec3 d){return vec3(.50,.43,.40);}
vec2 map(vec3 p){vec2 r=vec2(p.y,0.);
 vec3 q=p-vec3(0,0,-2.2);float wall=-q.z+0.;wall=p.z+2.2;
 vec2 a=vec2(p.x,p.y);float arch=length(vec2(a.x,max(a.y-2.55,0.)))-1.35;arch=max(arch,-(p.z+4.1));wall=max(wall,-arch);U(wall,0)
 U(cyl(p-vec3(0,.14,-2.7),1.6,.14,.02),1) U(cyl(p-vec3(-.05,.42,-2.9),1.05,.14,.02),1)
 // lamp
 vec3 l=p-vec3(-.12,.56,-2.8);U(cyl(l-vec3(0,.05,0),.42,.05,.02),2) U(cyl(l-vec3(0,.9,0),.035,.85,.01),2)
 float sh=length(l-vec3(0,1.95,0))-.74;U(max(sh,-(l.y-1.72)),3) U(length(l-vec3(0,1.8,0))-.36,4)
 // speaker
 vec3 s=p-vec3(.98,.28,-1.75);s.xz*=rot(.35);U(box(s-vec3(0,.52,0),vec3(.31,.52,.29),.13),5) U(length((s-vec3(0,.7,.29))*vec3(1,1,2.4))-.19,6) U(length((s-vec3(0,.3,.29))*vec3(1,1,2.4))-.11,6)
 // dial
 vec3 k=p-vec3(-1.12,.47,-1.45);k.xz*=rot(-.4);k.yz*=rot(.32);U(cyl(k.xzy,.46,.09,.05),1) U(cyl((k-vec3(0,0,.1)).xzy,.33,.05,.03),2) U(length(k-vec3(.17,.17,.16))-.03,4)
 U(length(p-vec3(.38,.17,-.78))-.17,5)
 return r;}
M mat(int m,vec3 p,vec3 n){if(m==0)return M(vec3(.70,.40,.27),0,0.);if(m==1)return M(vec3(.80,.58,.45),0,0.);if(m==2)return M(vec3(.95,.70,.46),2,.12);if(m==3)return M(vec3(.74,.27,.16),1,.05);if(m==4)return M(vec3(9.,6.2,3.6),4,0.);if(m==5)return M(vec3(.72,.30,.20),1,.12);return M(vec3(.10,.07,.06),1,.1);}`,
main:main('0,2.3,7.4','0,.72,-2.2',2.1,.03,'-5,7.5,5',1.1,'2.1,1.75,1.4')},
lamp:cutout(`vec2 map(vec3 p){vec2 r=vec2(1e3,0);p.y+=1.05;U(cyl(p-vec3(0,.06,0),.5,.06,.03),0) U(cyl(p-vec3(0,.8,0),.045,.75,.01),0) float s=length(p-vec3(0,1.45,0))-.85;U(max(s,-(p.y-1.2)),1) U(length(p-vec3(0,1.25,0))-.36,2) return r;}
M mat(int m,vec3 p,vec3 n){if(m==0)return M(vec3(.95,.70,.46),2,.1);if(m==1)return M(vec3(.74,.27,.16),1,.04);return M(vec3(7.,4.8,2.8),4,0.);}`),
speaker:cutout(`vec2 map(vec3 p){vec2 r=vec2(1e3,0);p.xz*=rot(-.15);U(box(p,vec3(.68,1.,.6),.24),0) U((length((p-vec3(0,.34,.6))*vec3(1,1,2.6))-.4)/2.6,1) U((length((p-vec3(0,.34,.72))*vec3(1,1,2.))-.16)/2.,2) U((length((p-vec3(0,-.52,.6))*vec3(1,1,2.6))-.23)/2.6,1) return r;}
M mat(int m,vec3 p,vec3 n){if(m==0)return M(vec3(.80,.66,.56),1,.1);if(m==1)return M(vec3(.09,.06,.05),1,.15);return M(vec3(.95,.70,.46),2,.1);}`),
dial:cutout(`vec2 map(vec3 p){vec2 r=vec2(1e3,0);p.xz*=rot(-.1);p.yz*=rot(.1);U(cyl(p.xzy,1.08,.2,.12),0) U(cyl((p-vec3(0,0,.22)).xzy,.76,.13,.08),1) U(length(p-vec3(.38,.38,.36))-.07,2) return r;}
M mat(int m,vec3 p,vec3 n){if(m==0)return M(vec3(.86,.74,.65),1,.08);if(m==1)return M(vec3(.95,.70,.46),2,.12);return M(vec3(8.,3.2,1.6),4,0.);}`),
blinds:cutout(`vec2 map(vec3 p){vec2 r=vec2(1e3,0);p.xz*=rot(-.2);U(box(p-vec3(0,1.08,0),vec3(1.05,.12,.16),.06),1) for(int i=-1;i<2;i++){float y=clamp(round(p.y/.27)+float(i),-4.,3.);vec3 q=p-vec3(0,y*.27,0);q.yz*=rot(.6);U(box(q,vec3(.98,.025,.17),.02),0)} U(length(p.xz-vec2(.7,.2))+max(abs(p.y)-1.05,0.)-.014,1) return r;}
M mat(int m,vec3 p,vec3 n){if(m==0)return M(vec3(.74,.30,.19),1,.08);return M(vec3(.95,.70,.46),2,.12);}`,{f:1.9}),
// ---- Halden: glass in the dark
glass:{w:900,h:1950,exposure:.8,glsl:`
vec3 env(vec3 d){vec3 c=vec3(.006,.008,.02);vec3 a=normalize(vec3(-.9,.35,.35)),b=normalize(vec3(.95,.15,-.1)),e=normalize(vec3(.1,.9,.45));
 c+=vec3(.12,.35,2.6)*smoothstep(.62,.95,dot(d,a));c+=vec3(2.6,.42,.12)*smoothstep(.7,.96,dot(d,b));c+=vec3(1.9,1.8,2.2)*smoothstep(.93,.97,dot(d,e));
 c+=vec3(.10,.03,.34)*pow(max(0.,dot(d,normalize(vec3(.05,.03,-1)))),60.);return c;}
vec2 map(vec3 p){vec2 r=vec2(1e3,0);vec3 q=p-vec3(0,.95,0);q.xy*=rot(.5);q.yz*=rot(1.05);U(tor(q,1.02,.36),0)
 vec3 w=p-vec3(.15,1.0,.1);w.yz*=rot(-.4);w.xz*=rot(.5);U(tor(w.xzy,.55,.17),1)
 U(length(p-vec3(-1.02,2.35,.3))-.3,0) U(length(p-vec3(1.18,-.42,.6))-.24,1) U(length(p-vec3(-1.12,-.55,.2))-.13,0) return r;}
M mat(int m,vec3 p,vec3 n){if(m==0)return M(vec3(.90,.94,1.),3,.015);return M(vec3(1.,.72,.52),3,.03);}`,
main:main('0,.35,8.2','0,.12,0',2.15,.02,'0,9,0',0,'0,0,0')},
// ---- Stoa: marble, columns and late sun
stoa:{w:900,h:1950,exposure:.42,glsl:`
vec3 env(vec3 d){float s=max(0.,dot(d,normalize(vec3(-.75,.42,-.5))));vec3 c=mix(vec3(1.05,.78,.55),vec3(.36,.50,.66),smoothstep(-.02,.55,d.y));return c*.9+vec3(1.,.6,.3)*pow(s,8.)*.7;}
float col(vec3 p){float a=atan(p.z,p.x),R=.36-.012*p.y;float f=.024*pow(abs(cos(a*10.)),.7);float c=max((length(p.xz)-R+f)*.7,abs(p.y-1.9)-1.75);c=min(c,tor(p-vec3(0,.12,0),.40,.075));c=min(c,box(p-vec3(0,.0,0),vec3(.52,.06,.52),.01));c=min(c,tor(p-vec3(0,3.66,0),.34,.06));c=min(c,cone(p-vec3(0,3.76,0),.08,.34,.5));c=min(c,box(p-vec3(0,3.9,0),vec3(.54,.07,.54),.01));return c;}
vec2 map(vec3 p){vec2 r=vec2(p.y+.18,1);U(box(p-vec3(0,-.12,-3.2),vec3(3.4,.06,5.6),.01),0)
 vec3 q=p;q.x=abs(q.x)-1.42;float i=clamp(round((q.z+3.6)/1.85),-2.,2.);q.z-=-3.6+i*1.85;U(col(q),0)
 vec3 e=p;e.x=abs(e.x)-1.42;U(box(e-vec3(0,4.22,-3.4),vec3(.5,.25,5.),.02),0) U(box(e-vec3(0,4.55,-3.4),vec3(.62,.08,5.1),.02),0)
 // urn on a plinth
 vec3 v=p-vec3(0,0,-2.5);U(box(v-vec3(0,.32,0),vec3(.42,.38,.42),.015),0) U(box(v-vec3(0,.74,0),vec3(.5,.045,.5),.01),0)
 vec3 w=v-vec3(0,.8,0);float y=w.y;float R=.13+.26*smoothstep(.0,.62,y)*(1.-smoothstep(.62,1.02,y))*1.25+.09*smoothstep(.98,1.16,y)+.12*(1.-smoothstep(0.,.1,y));float u=max((length(w.xz)-R)*.55,abs(y-.58)-.58);U(u,2)
 vec3 g=w;g.x=abs(g.x)-.36;g.y-=.86;U(length(vec2(length(g.xy)-.17,g.z))-.028,2)
 return r;}
M mat(int m,vec3 p,vec3 n){if(m==1)return M(vec3(.62,.52,.42),0,0.);float v=fbm(p*1.6+2.*fbm(p*2.4));float k=smoothstep(.47,.5,v)*(1.-smoothstep(.5,.55,v));if(m==2)return M(mix(vec3(.16,.23,.20),vec3(.6,.62,.5),k*.7),1,.03);return M(mix(vec3(.86,.80,.72),vec3(.60,.53,.47),k*.6),0,0.);}`,
main:main('.0,1.75,7.6','0,1.3,-2.5',1.72,.02,'-9,7.5,1.5',.35,'3.6,2.7,1.8')},
column:cutout(`float col(vec3 p){float a=atan(p.z,p.x);float f=.05*pow(abs(cos(a*8.)),.7);float c=max((length(p.xz)-.5+f)*.7,abs(p.y)-.85);c=min(c,tor(p-vec3(0,-.85,0),.55,.1));c=min(c,box(p-vec3(0,-1.02,0),vec3(.74,.09,.74),.02));c=min(c,tor(p-vec3(0,.82,0),.47,.07));c=min(c,cone(p-vec3(0,.93,0),.08,.46,.66));return min(c,box(p-vec3(0,1.08,0),vec3(.74,.08,.74),.02));}
vec2 map(vec3 p){p.xz*=rot(.35);return vec2(col(p),0);}M mat(int m,vec3 p,vec3 n){float v=fbm(p*1.8+2.*fbm(p*2.4));float k=smoothstep(.46,.5,v)*(1.-smoothstep(.5,.56,v));return M(mix(vec3(.86,.81,.74),vec3(.55,.48,.42),k*.6),0,0.);}`,{f:1.88}),
urn:cutout(`vec2 map(vec3 p){vec2 r=vec2(1e3,0);vec3 w=p+vec3(0,1.12,0);w/=1.9;float y=w.y;float R=.13+.32*smoothstep(.0,.62,y)*(1.-smoothstep(.62,1.02,y))+.09*smoothstep(.98,1.16,y)+.12*(1.-smoothstep(0.,.1,y));U(max((length(w.xz)-R)*.5,abs(y-.58)-.58)*1.9,0) vec3 g=w;g.x=abs(g.x)-.36;g.y-=.86;U((length(vec2(length(g.xy)-.17,g.z))-.03)*1.9,0) U(max(abs(length(w.xz)-R-.004)-.006,abs(y-.62)-.03)*.9,1) return r;}
M mat(int m,vec3 p,vec3 n){float v=fbm(p*1.3+2.*fbm(p*2.));float k=smoothstep(.46,.5,v)*(1.-smoothstep(.5,.56,v));if(m==1)return M(vec3(.9,.68,.36),2,.12);return M(mix(vec3(.10,.19,.16),vec3(.5,.55,.42),k*.7),1,.03);}`,{ro:'0.6,1.0,5.2'}),
book:cutout(`vec2 map(vec3 p){vec2 r=vec2(1e3,0);p.xz*=rot(.5);for(int i=0;i<3;i++){float f=float(i);vec3 q=p-vec3(.05*f,-.62+f*.5,0);q.xz*=rot(.22*f*(i==1?-1.:1.));float b=box(q,vec3(.95-.08*f,.22,.68-.05*f),.05);float in_=box(q-vec3(.1,0,0),vec3(.95-.08*f,.17,.75),.01);U(max(b,-in_),i) U(box(q-vec3(.0,0,0),vec3(.9-.08*f,.17,.63-.05*f),.01),3)}return r;}
M mat(int m,vec3 p,vec3 n){if(m==0)return M(vec3(.10,.19,.16),1,.1);if(m==1)return M(vec3(.45,.12,.09),1,.1);if(m==2)return M(vec3(.66,.48,.26),1,.1);return M(vec3(.88,.82,.70)*(.8+.2*step(.5,fract(p.y*42.))),0,0.);}`),
hourglass:cutout(`vec2 map(vec3 p){vec2 r=vec2(1e3,0);p/=1.05;U(cyl(p-vec3(0,1.02,0),.7,.07,.03),0) U(cyl(p+vec3(0,1.02,0),.7,.07,.03),0) float a=PI*2./3.;vec3 q=p;float t=atan(q.z,q.x);t=mod(t+a*.5+.4,a)-a*.5;q.xz=length(p.xz)*vec2(cos(t),sin(t));U(cyl(q-vec3(.58,0,0),.045,1.,.01),0)
 float R=.07+.4*sqrt(clamp(1.-pow(abs(abs(p.y)-.55)/.55,2.),0.,1.));U(max((length(p.xz)-R)*.6,abs(p.y)-.95),1) float s=max(length(p.xz)-max(.0,.36-.7*(p.y+.92)),-(p.y+.9));s=max(s,p.y+.35);return r;}
M mat(int m,vec3 p,vec3 n){if(m==0)return M(vec3(.9,.68,.36),2,.12);return M(vec3(.80,.62,.40),1,.02);}`,{ro:'1.4,1.1,5',f:1.88}),
// ---- Dewlight: silk and pearls
silk:{w:900,h:1950,exposure:.68,glsl:`
vec3 env(vec3 d){return mix(vec3(1.0,.80,.74),vec3(.80,.78,1.02),d.y*.5+.5)*.8+vec3(1.4,1.2,1.1)*smoothstep(.8,.98,dot(d,normalize(vec3(-.5,.75,.45))));}
float hh(vec2 p){float w=.55*sin(p.x*.55+p.y*.95+.8*sin(p.y*.6));w+=.26*sin(p.x*1.5-p.y*1.1+1.3*sin(p.x*.5+1.));w+=.10*sin(p.x*2.6+p.y*2.3+1.5*sin(p.y*1.2));return w*1.05;}
vec2 map(vec3 p){vec2 r=vec2((p.z-hh(p.xy))*.5,0);
 U(length(p-vec3(-.05,1.25,1.5))-.86,1) U(length(p-vec3(.98,.28,.95))-.27,1) U(length(p-vec3(-1.05,2.55,.85))-.17,1) U(length(p-vec3(1.12,2.35,.9))-.12,1) return r;}
M mat(int m,vec3 p,vec3 n){if(m==0){float t=clamp(p.y*.17+.5+.12*sin(p.x*.8),0.,1.);return M(mix(vec3(.96,.50,.44),vec3(.55,.48,.92),t),1,.45);}
 float f=1.-abs(n.z);vec3 c=.86+.14*cos(6.28*(f*1.1+vec3(0.,.33,.67)));return M(c*vec3(.98,.93,.92),1,.02);}`,
main:main('0,0,9.5','0,0,0',2.0,.05,'-7,5,3.2',1.2,'1.5,1.2,1.1')},

// ---- Farlight: a valley in layers, so words can stand between the mountains
...Object.fromEntries([['valley',0,1950],['ridge',1,800],['pines',2,900]].map(([name,l,h])=>[name,{w:900,h,exposure:.27,glsl:`
float f1(float x){float a=.5,s=0.;for(int i=0;i<7;i++){s+=a*abs(2.*ns(vec3(x,3.7,float(i)))-1.);x=x*2.07+3.1;a*=.48;}return s;}
float ridge(float x,float f,float o,float amp){return amp*(1.-f1(x*f+o))+.012*ns(vec3(x*60.,o,1.));}
float tree(vec2 p,float h){if(p.y<0.||p.y>h)return 0.;float t=1.-p.y/h;float saw=.55+.45*fract(p.y*13./h);float w=.21*h*t*saw*(.82+.36*ns(vec3(p*70.,h*9.)));return step(abs(p.x),w+.004*h);}
vec4 pines(vec2 uv,float H){float k=0.;vec3 c=vec3(0);for(int j=0;j<3;j++){float fj=float(j);float s=.085-.012*fj;for(int i=-1;i<=1;i++){float id=floor(uv.x/s)+float(i);float rn=h1(vec3(id,fj,7.)),rm=h1(vec3(id,fj,3.));float x=(id+.5+.6*(rn-.5))*s;float base=(.50-.17*fj)*H+.09*sin(x*4.+fj*2.)-.04;float h=(.26+.20*rm)*(1.+.25*fj)*(.55+.9*abs(x-.5));if(tree(uv-vec2(x,base),h)>.5){k=1.;c=mix(vec3(.10,.085,.15),vec3(.012,.018,.035),fj/2.);}}
  float bb=(.50-.17*fj)*H+.09*sin(uv.x*4.+fj*2.);if(uv.y<bb){k=1.;c=mix(vec3(.10,.085,.15),vec3(.012,.018,.035),fj/2.);}}return vec4(c,k);}
vec2 map(vec3 p){return vec2(1);}M mat(int m,vec3 p,vec3 n){return M(p,0,0.);}vec3 env(vec3 d){return d;}
`,main:`void main(){seed();vec2 uv=(gl_FragCoord.xy+vec2(rnd(),rnd()))/R.x;float H=R.y/R.x;
#if ${l}==0
 float y=uv.y/H;vec2 sun=vec2(.66,.80*H);vec3 c=mix(vec3(1.75,.62,.34),vec3(.12,.17,.36),smoothstep(.42,1.,y));c=mix(c,vec3(.85,.36,.38),.5*smoothstep(.5,.72,y)*(1.-smoothstep(.72,.95,y)));
 float d=length(uv-sun);c+=vec3(1.7,.75,.25)*exp(-d*6.5)+vec3(9.,6.,3.4)*(1.-smoothstep(.066,.069,d));
 float cl=fbm(vec3(uv*vec2(1.6,7.),2.));c=mix(c,vec3(2.,.9,.6),.35*smoothstep(.52,.75,cl)*smoothstep(.55,.8,y));
 for(int i=0;i<4;i++){float f=float(i);float b=(.665-.06*f)*H;float r=b+ridge(uv.x,1.2+.45*f,7.*f+2.,.42-.05*f)-.16;float k=smoothstep(r+.0015,r-.0015,uv.y);vec3 m=mix(vec3(1.2,.50,.42),vec3(.20,.18,.34),f/3.4);float hz=smoothstep(r-.42,r,uv.y);m=mix(vec3(1.5,.70,.52)*(1.-.2*f),m,.25+.75*hz);c=mix(c,m,k);}
 vec4 pn=pines(uv,H*.40);c=mix(c,pn.rgb,pn.a);O=vec4(c,1);
#elif ${l}==1
 float r=.36*H+ridge(uv.x,1.35,21.3,.62)-.12;float k=step(uv.y,r);float hz=smoothstep(r-.62,r,uv.y);float g=fbm(vec3(uv*vec2(9.,5.),4.));float g2=fbm(vec3(uv.x*14.+uv.y*9.,uv.y*6.-uv.x*5.,8.));float lit=smoothstep(.46,.62,g2)*smoothstep(r-.3,r,uv.y);vec3 m=mix(vec3(.13,.12,.25),vec3(.50,.25,.27),lit*.55)*(.8+.35*g);m=mix(vec3(.45,.27,.36),m,.3+.7*hz);k*=smoothstep(.02,.34,uv.y);O=vec4(m*k,k);
#else
 vec4 pn=pines(uv,H);O=vec4(pn.rgb*pn.a,pn.a);
#endif
}`}])),
};
// ---- The same places at night (or, for the glass, by day), for the other color mode
const variant = (from, exposure, edits) => {
  let { glsl, main: m, ...rest } = SCENES[from];
  for (const [a, b] of edits) { if (!glsl.includes(a) && !m.includes(a)) throw Error(`${from}: ${a}`); glsl = glsl.replace(a, b); m = m.replace(a, b); }
  return { ...rest, exposure, glsl, main: m };
};
SCENES.home_night = variant('home', .5, [['vec3(.50,.43,.40);}', 'vec3(.035,.04,.07);}'], ['vec3(-5,7.5,5),float(1.1),vec3(2.1,1.75,1.4)', 'vec3(-.12,2.36,-2.8),float(-.34),vec3(5.2,2.9,1.35)']]);
SCENES.stoa_night = variant('stoa', .3, [['vec3(1.05,.78,.55),vec3(.36,.50,.66)', 'vec3(.13,.17,.25),vec3(.02,.035,.08)'], ['vec3(1.,.6,.3)*pow(s,8.)*.7', 'vec3(.1,.13,.2)*pow(s,8.)'], ['vec3(3.6,2.7,1.8)', 'vec3(.62,.78,1.05)']]);
SCENES.silk_night = variant('silk', .34, [['vec3(1.0,.80,.74),vec3(.80,.78,1.02)', 'vec3(.22,.12,.22),vec3(.14,.14,.34)'], ['vec3(1.4,1.2,1.1)', 'vec3(.5,.42,.6)'], ['vec3(1.5,1.2,1.1)', 'vec3(.42,.32,.48)']]);
SCENES.glass_day = variant('glass', .5, [['vec3 c=vec3(.006,.008,.02);', 'vec3 c=mix(vec3(1.0,.86,1.35),vec3(1.7,1.66,1.9),smoothstep(-.5,.6,d.y));'], ['c+=vec3(.12,.35,2.6)*smoothstep(.62', 'c*=1.-vec3(.95,.8,.25)*smoothstep(.45'], ['c+=vec3(2.6,.42,.12)*smoothstep(.7', 'c*=1.-vec3(.1,.75,.9)*smoothstep(.5'], ['M(vec3(.90,.94,1.),3', 'M(vec3(.74,.70,.99),3'], ['vec3(.10,.03,.34)*pow', 'vec3(.1,.1,.1)*pow']]);
SCENES.valley_night = variant('valley', .42, [['vec3(1.75,.62,.34),vec3(.12,.17,.36)', 'vec3(.20,.25,.42),vec3(.015,.025,.07)'], ['vec3(.85,.36,.38),.5', 'vec3(.12,.16,.30),.5'], ['vec3(1.7,.75,.25)*exp', 'vec3(.30,.36,.5)*exp'], ['vec3(9.,6.,3.4)*(1.', 'vec3(3.4,3.5,3.4)*(1.'], ['vec3(2.,.9,.6),.35', 'vec3(.22,.27,.42),.35'], ['vec3(1.2,.50,.42),vec3(.20,.18,.34)', 'vec3(.20,.24,.40),vec3(.055,.065,.13)'], ['vec3(1.5,.70,.52)', 'vec3(.24,.29,.46)']]);
SCENES.ridge_night = variant('ridge', .42, [['vec3(.13,.12,.25),vec3(.50,.25,.27)', 'vec3(.045,.05,.11),vec3(.17,.20,.34)'], ['vec3(.45,.27,.36)', 'vec3(.11,.13,.23)']]);
// ---- The valley in three layers of one size, so the sun can move: the sky, the sun with its glow, and the hills
const SUNS = {
  valley: { glow: 'vec3(1.7,.75,.25)*exp(-d*6.5)', disc: 'vec3(9.,6.,3.4)*(1.-smoothstep(.066,.069,d))', colors: 'vec3(2.75,1.35,.62),vec3(10.7,6.9,3.9)' },
  valley_night: { glow: 'vec3(.30,.36,.5)*exp(-d*6.5)', disc: 'vec3(3.4,3.5,3.4)*(1.-smoothstep(.066,.069,d))', colors: 'vec3(.42,.52,.76),vec3(3.9,4.1,4.2)' },
};
for (const [from, { glow, disc, colors }] of Object.entries(SUNS)) {
  const { exposure } = SCENES[from];
  const night = from.replace('valley', '');
  SCENES[`valley_sky${night}`] = variant(from, exposure, [[`c+=${glow}+${disc};`, '']]);
  SCENES[`valley_hills${night}`] = variant(from, exposure, [[' for(int i=0;i<4;i++){', ' float A=0.;for(int i=0;i<4;i++){'], ['c=mix(c,m,k);}', 'c=mix(c,m,k);A=max(A,k);}'], ['c=mix(c,pn.rgb,pn.a);O=vec4(c,1)', 'c=mix(c,pn.rgb,pn.a);A=max(A,pn.a);O=vec4(c*A,A)']]);
  SCENES[`valley_sun${night}`] = { ...SCENES[from], main: `void main(){seed();vec2 uv=(gl_FragCoord.xy+vec2(rnd(),rnd()))/R.x;float d=length(uv-vec2(.66,.80*R.y/R.x));float g=.8*max(0.,exp(-d*6.5)-.1)/.9;float k=1.-smoothstep(.066,.069,d);vec2 c=vec2(max(g,k),k);O=vec4(mix(${colors},c.y)*c.x,c.x);}` };
}
