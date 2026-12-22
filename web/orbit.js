// O prisma é composto por duas coroas hexagonais assimétricas e duas pontas.
const coreVertex=`#version 300 es
precision highp float;
uniform vec2 size;
uniform vec3 origin;
uniform vec4 spin;
out vec3 point;
out vec3 normal;
out vec3 bary;
out vec3 local;
mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
vec3 rotate(vec3 p){
  p.xz=turn(spin.x)*p.xz;
  p.yz=turn(spin.y*.72)*p.yz;
  p.xy=turn(-.15+.045*sin(spin.z*.62))*p.xy;
  return p;
}
vec3 vertex(int id){
  if(id==12)return vec3(.015,1.,.08);
  if(id==13)return vec3(-.055,-1.,-.07);
  int i=id%6;
  float a=1.04719755*float(i)+(id<6?.18:.62);
  float d=id<6?.685:.616;
  float y=id<6?.29+.102*sin(2.*a):-.294+.051*cos(3.*a);
  return vec3(cos(a)*d,y,sin(a)*d);
}
void main(){
  int face=gl_VertexID/3;
  int j=face%6,k=(j+1)%6;
  ivec3 tri=face<6?ivec3(12,k,j):face<12?ivec3(j,k,j+6):face<18?ivec3(k,k+6,j+6):ivec3(j+6,k+6,13);
  vec3 a=vertex(tri.x),b=vertex(tri.y),c=vertex(tri.z);
  int index=gl_VertexID%3;
  bary=vec3(index==0,index==1,index==2);
  local=vertex(tri[index]);
  point=rotate(local);
  normal=rotate(normalize(cross(b-a,c-a)));
  vec2 pos=vec2(origin.x,size.y-origin.y)+point.xy*origin.z;
  gl_Position=vec4(pos/size*2.-1.,-point.z*.5,1.);
}`

const coreFragment=`#version 300 es
precision highp float;
uniform vec4 spin;
in vec3 point;
in vec3 normal;
in vec3 bary;
in vec3 local;
out vec4 color;
float strip(float x,float w){return 1.-smoothstep(0.,w,abs(x));}
vec3 studio(vec3 r){
  float a=dot(r,vec3(.41,.72,-.57));
  float b=dot(r,vec3(.87,-.45,.23));
  vec3 c=vec3(.009,.038,.145)+vec3(.02,.16,.45)*max(0.,r.y);
  c+=vec3(.36,.84,1.)*(strip(a-.21,.19)*.6+strip(a-.25,.025)*.55);
  c+=vec3(.4,.8,1.)*(strip(b+.52,.055)+.35*strip(b+.37,.14));
  c+=vec3(.23,.41,1.)*(strip(a+.83,.1)+strip(a+.71,.02));
  return c;
}
void main(){
  vec3 eye=normalize(vec3(-point.xy*.26,1.));
  vec3 n=normalize(normal);
  if(dot(eye,n)<0.)n=-n;
  float edge=pow(1.-max(0.,dot(n,eye)),3.);
  vec3 refracted=refract(-eye,n,1./1.53);
  vec3 reflected=reflect(-eye,n);
  vec3 q=point+refracted*(.43+.39*point.z);
  vec2 plane=q.xy*.84+point.xy*.16;
  vec3 folds=abs(fract(q*2.25+vec3(.17,.37,.45))-.5);
  float cut=folds.x+folds.y*.55+folds.z*.47;
  float bands=strip(cut-.52,.028)+strip(cut-.26,.019);
  vec3 interior=studio(normalize(refracted+sign(q)*(.25+.65*step(.51,cut))));
  float light=.5+.5*sin(spin.z*1.85);
  float boost=spin.w;
  float d=length(plane*vec2(1.,.94));
  float core=length(point.xy*vec2(1.13,.94));
  float r=mix(core,d,.34);
  float phase=atan(plane.y,plane.x);
  float caustic=pow(abs(sin(phase*3.+.6*sin(phase*8.+spin.z*.3))),8.);
  float flame=exp(-r*5.5)*(.75+light*.4+boost*.9);
  vec3 blue=vec3(.012,.178,1.);
  vec3 ice=vec3(.26,.84,1.);
  vec3 c=vec3(.008,.037,.14)+blue*(.12+cut*.21);
  c+=interior*(.55+.46*abs(n.x))+.13*ice*bands;
  c+=blue*flame*2.5+ice*flame*(.58+caustic*1.75);
  c+=ice*pow(max(0.,1.-r*3.9),3.)*2.6;
  c+=vec3(.9,.98,1.)*exp(-core*core*145.)*(1.8+light+boost);
  c+=studio(reflected)*(.27+edge*.75)+ice*edge*.69;
  c+=ice*strip(dot(point.xy,vec2(.77,-.65))-.09,.014)*exp(-r*2.)*.6;
  c+=vec3(.29,.68,1.)*strip(r-.16-.02*light,.013)*.65;
  vec3 widths=max(fwidth(bary),vec3(.0001));
  float distanceToEdge=min(min(bary.x/widths.x,bary.y/widths.y),bary.z/widths.z);
  float seam=(1.-smoothstep(.0,1.1,distanceToEdge))*.8+.22*exp(-distanceToEdge*.32);
  c+=vec3(.49,.89,1.)*seam*(.56+.5*abs(n.y));
  c+=vec3(.08,.37,1.)*pow(abs(local.y),4.);
  color=vec4(c,.91+.09*min(1.,flame+seam));
}`

// Os anéis são tiras de metal e filamentos no mesmo espaço de profundidade do cristal.
const wireVertex=`#version 300 es
precision highp float;
uniform vec2 size;
uniform vec3 origin;
uniform vec4 spin;
out vec3 band;
mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
void main(){
  int id=gl_InstanceID;
  bool arc=id>=2;
  float t=spin.z;
  float u=float(gl_VertexID/2)/192.;
  float a=u*6.2831853;
  float side=gl_VertexID%2==0?-1.:1.;
  float jitter=sin(a*21.+t*1.9)*.014+sin(a*61.-t*2.7)*.011+sin(a*87.+t*1.3)*.007;
  float radius=id==0?1.28:id==1?1.07:id==2?1.16:.93;
  float width=arc?.026:id==0?.012:.008;
  float angle=id==0?.34:id==1?-.51:id==2?.33:-.55;
  float h=id==0?.265:id==1?.42:id==2?.35:.54;
  a+=spin.x*.31;
  vec3 p=vec3(cos(a),h*sin(a),sin(a)*sqrt(1.-h*h));
  p*=radius+(arc?jitter:0.)+side*width;
  p.xy=turn(angle+sin(t*.35)*.061)*p.xy;
  p.yz=turn((spin.y-.24)*.25)*p.yz;
  band=vec3(side,a+float(id)*1.72,arc?1.:0.);
  vec2 pos=vec2(origin.x,size.y-origin.y)+p.xy*origin.z;
  gl_Position=vec4(pos/size*2.-1.,-p.z*.5,1.);
}`
const wireFragment=`#version 300 es
precision highp float;
uniform vec4 spin;
in vec3 band;
out vec4 color;
void main(){
  float u=band.x,a=band.y;
  float l=.5+.5*cos(3.*a+spin.z*.52);
  float aa=1.-smoothstep(.78,1.,abs(u));
  if(band.z>.5){
    float energy=pow(.5+.5*sin(a*3.-spin.z*1.7),3.)+.52*spin.w;
    color=vec4(mix(vec3(.015,.27,1.),vec3(.71,1.,1.),exp(-u*u*18.)),aa*energy);
  }else{
    float glint=pow(l,14.)*.76+pow(.5+.5*sin(a*8.),18.)*.33;
    vec3 tint=mix(vec3(.06,.15,.29),vec3(.7,.87,1.),.22+.42*l+.3*u);
    color=vec4(tint+glint+vec3(.18,.36,.52)*pow(abs(u),4.),.97*aa);
  }
}`


const crystalVertex=`#version 300 es
precision highp float;
uniform vec2 size;
uniform vec3 origin;
uniform vec3 motion;
out vec3 facet;
float rand(float a){return fract(sin(a*73.341)*14375.93);}
vec3 point(int j){
  if(j>3)return vec3(.17,j==4?1.:-.9,.03);
  float a=float(j)*1.570796;
  return vec3(cos(a)*.44,-.14,sin(a)*.34);
}
mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
void main(){
  float id=float(gl_InstanceID)+1.;
  float depth=gl_InstanceID<5?.91:rand(id+.4);
  float t=motion.x*(.11+.175*depth)+id*3.;
  int face=gl_VertexID/3;
  vec3 a=point(face%4),b=point((face+1)%4),c=point(4+face/4);
  vec3 v=gl_VertexID%3==0?a:gl_VertexID%3==1?b:c;
  vec3 n=normalize(cross(b-a,c-a));
  mat2 twist=turn(t),tilt=turn(id*24.+sin(t)*.48);
  v.xz=twist*v.xz;
  v.xy=tilt*v.xy;
  n.xz=twist*n.xz;
  n.xy=tilt*n.xy;
  float scale=3.+pow(depth,3.)*min(29.,size.x*.026);
  float spread=size.x<=900.?.42:.55;
  vec2 center=vec2(.5+(gl_InstanceID%2==0?-1.:1.)*(.18+.29*rand(id)),.16+spread*rand(id+7.1))*size;
  center+=motion.yz*(4.+depth*28.)+vec2(sin(t),cos(t))*(4.+depth*9.);
  if(distance(center,origin.xy)<origin.z+scale+5.)center.x+=sign(center.x-size.x*.5)*origin.z*.57;
  vec2 margin=vec2(scale+2.);
  center=clamp(center,margin,size-margin);
  vec2 xy=(center+v.xy*scale)/size*2.-1.;
  gl_Position=vec4(xy*vec2(1,-1),v.z*.5,1.);
  facet=vec3(abs(dot(n,normalize(vec3(-.4,.78,.42)))),depth,abs(n.z));
}`
const crystalFragment=`#version 300 es
precision mediump float;
in vec3 facet;
out vec4 color;
void main(){
  float f=facet.x;
  vec3 blue=mix(vec3(.04,.22,.61),vec3(.43,.85,1.),f);
  color=vec4(blue+pow(f,6.)*.62,.34+facet.y*.48);
}`

export function createOrbit(gl){
  const programs=[]
  function dispose(){
    for(const program of programs)gl.deleteProgram(program)
  }
  function compile(vertex,fragment,uniforms){
    const program=gl.createProgram()
    programs.push(program)
    for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const shader=gl.createShader(type)
      gl.shaderSource(shader,source)
      gl.compileShader(shader)
      gl.attachShader(program,shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error('Cena indisponível')
    const locations=Object.fromEntries(uniforms.map(key=>[key,gl.getUniformLocation(program,key)]))
    return {...locations,program}
  }
  try{
    const core=compile(coreVertex,coreFragment,['size','origin','spin'])
    const rings=compile(wireVertex,wireFragment,['size','origin','spin'])
    const crystals=compile(crystalVertex,crystalFragment,['size','origin','motion'])
    gl.enable(gl.BLEND)
    gl.enable(gl.DEPTH_TEST)
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
    function draw({width,height,x,y,radius,yaw=-.68,pitch=.25,time=0,power=0,dx=0,dy=0,count=0}){
      gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight)
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
      const bind=target=>{
        gl.useProgram(target.program)
        gl.uniform2f(target.size,width,height)
        gl.uniform3f(target.origin,x,y,radius)
      }
      bind(core)
      gl.uniform4f(core.spin,yaw,pitch,time,power)
      gl.drawArrays(gl.TRIANGLES,0,72)
      bind(rings)
      gl.uniform4f(rings.spin,yaw,pitch,time,power)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,386,4)
      if(count){
        gl.clear(gl.DEPTH_BUFFER_BIT)
        bind(crystals)
        gl.uniform3f(crystals.motion,time,dx,dy)
        gl.drawArraysInstanced(gl.TRIANGLES,0,24,count)
      }
    }
    return {draw,dispose}
  }catch(error){dispose();throw error}
}
