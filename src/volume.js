import * as T from 'three';

const vertexShader = `
out vec2 ndc;
void main() {
  ndc = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const atmosphereShader = `
precision highp float;
precision mediump sampler3D;
in vec2 ndc;
out vec4 color;
uniform mat4 invProjection, cameraTransform;
uniform sampler3D noiseTex;
uniform sampler2D stormAtlas;
const vec3 boxMin=vec3(-16.,-14.,0.);
const vec3 boxMax=vec3(40.,27.,18.);
const vec2 atlasTile=vec2(128.,96.);
const vec2 atlasGrid=vec2(8.,6.);
const float atlasDepth=48.;
uniform vec4 phase, tornado, appearance, evolution;
uniform vec3 options, sun, sunlight, skyZenith, skyHorizon, shade;
uniform vec4 flanks;
uniform vec2 clipPlane;
uniform float atlasAge;
uniform int environment, morphology, shadowSteps;
uniform sampler2D overlayColor, overlayDepth;
uniform bool overlayEnabled;

vec3 displayRGB(vec3 linear) {
  return mix(linear*12.92,1.055*pow(max(linear,0.),vec3(1./2.4))-.055,step(vec3(.0031308),linear));
}
void compositeLayer(vec4 layer,inout vec3 accum,inout float trans) {
  accum+=trans*layer.a*displayRGB(layer.rgb/max(.0001,layer.a));
  trans*=1.-layer.a;
}

// ENU coordinates and all distances in this shader are in kilometers.
vec3 enu(vec3 p) { return vec3(p.x, -p.z, p.y); }
float tex(vec3 q) {
  vec3 cell=floor(q), f=fract(q);
  return texture(noiseTex,(cell+f*f*(3.-2.*f)+.5)/32.).r;
}
float lobe(vec3 p, vec3 c, vec3 r) {
  return (1.-length((p-c)/r))*min(r.x,min(r.y,r.z));
}
float blend(float a,float b,float k) {
  return max(a,b)+pow(max(k-abs(a-b),0.)/k,2.)*k*.25;
}
vec2 interval(vec3 o, vec3 d, vec3 lower, vec3 upper) {
  vec3 safe=mix(d,vec3(1.e-6),lessThan(abs(d),vec3(1.e-6)));
  vec3 a=(lower-o)/safe,b=(upper-o)/safe;
  vec3 lo=min(a,b),hi=max(a,b);
  return vec2(max(max(lo.x,lo.y),lo.z),min(min(hi.x,hi.y),hi.z));
}

float cloudShape(vec3 p) {
  float top=phase.y, growth=phase.x;
  float cycle=evolution.x*.0091;
  float feederPulse=.5+.5*sin(cycle+.54);
  float risingPulse=.5+.5*sin(cycle-1.83);
  float upperPulse=.5+.5*sin(cycle-3.53);
  // Vary the base gently across the inflow sector, then define a local lowering.
  vec2 baseUV=p.xy*vec2(.29,.44);
  float base=1.43+.12*clamp(p.x*.16,-1.,1.)+.17*(tex(vec3(baseUV,4.1))-.52);
  float h=max(0.,p.z-base);
  vec2 axis=h*vec2(.27,.22)+vec2(.36*sin(h*.63),.42*sin(h*.48));
  vec3 q=vec3(p.xy-axis,p.z);
  float main=lobe(q,vec3(-.15,.0,(base+top)*.5),vec3(1.1+2.35*growth,.92+2.48*growth,max(.22,(top-base)*.56)));
  // Broad lobes on the rising flank give the tower a different silhouette
  // from the thin, downshear ice shield.
  float front=lobe(q,vec3(2.30,1.30,top*.57),vec3(2.67,2.65,max(.25,top*.27)))-2.3*(1.-growth);
  float feeder=lobe(q,vec3(.58+.32*feederPulse,-1.55-.31*feederPulse,base+top*(.145+.052*feederPulse)),vec3(2.35,2.15,max(.22,top*.23)))-1.18*(1.-growth);
  float rising=lobe(q,vec3(-1.9-.42*risingPulse,-1.05-.36*risingPulse,top*(.702+.067*risingPulse)),vec3(2.85,2.83,max(.24,top*.226)))-1.75*(1.-growth);
  float lowerTurret=lobe(q,vec3(-2.50,-.38,base+top*.24),vec3(2.71,2.49,max(.25,top*.202)))-1.93*(1.-growth);
  float tallTurret=lobe(q,vec3(1.07+.38*upperPulse,-.67-.31*upperPulse,top*(.795+.075*upperPulse)),vec3(2.44,1.99,max(.25,top*.202)))-2.19*(1.-growth);
  float tower=blend(blend(main,front,.8),blend(feeder,rising,.80),.67);
  tower=blend(tower,max(lowerTurret,tallTurret),.37);
  // Successive, southwestward feeder towers: smaller and younger away
  // from the main updraft. Their tops are distinct, not a horizontal slab.
  float flankA=lobe(p,vec3(-3.55,-2.1,base+top*.22),vec3(2.05,1.72,max(.22,top*.215)));
  float flankB=lobe(p,vec3(-6.05,-3.55,base+top*.155),vec3(1.72,1.38,max(.20,top*.155)));
  float flankC=lobe(p,vec3(-8.2,-4.65,base+top*.09),vec3(1.43,1.19,max(.18,top*.102)));
  float flanking=max(flankA,max(flankB,flankC))-2.65*(1.-growth);
  tower=min(blend(tower,flanking,.43),(p.z-base)*2.65);

  // A broad, tilted low-level cloud collar, centered on the prescribed
  // circulation. Helical relief is visual morphology, not a wind diagnostic.
  float organized=smoothstep(.48,.94,growth)*smoothstep(.12,.78,appearance.w);
  vec2 m=p.xy-tornado.xy-h*vec2(.21,.17);
  float az=atan(m.y,m.x+.00001);
  float radial=length(m*vec2(.88,1.0));
  float lower=base+.13*sin(az+.9);
  float collar=lobe(vec3(m,p.z),vec3(0.,0.,base+2.05),
    vec3(3.65,3.05,2.85));
  float helix=az*1.0-p.z*2.1+.48*radial;
  float relief=.22*sin(helix)+.10*sin(2.*helix+1.2);
  collar=min(collar+relief*organized,(p.z-lower)*3.15)-2.85*(1.-organized);
  tower=blend(tower,collar,.63);
  vec2 shear=vec2(.855,.519), across=vec2(-shear.y,shear.x);
  vec3 a=vec3(dot(p.xy,shear),dot(p.xy,across),p.z);
  float stream=clamp((a.x-3.)/28.,0.,1.);
  float spread=tex(vec3(a.xy*vec2(.15,.34),5.8));
  float shield=top-.42-1.65*stream*stream+.028*a.y+.34*(spread-.5);
  float anvil=lobe(a,vec3(14.0,1.18,shield),vec3(19.3,7.85,.26+1.55*pow(1.-stream,1.7)))-3.05*(1.-growth);
  anvil-=.73*smoothstep(23.,35.,a.x)*(1.30-spread);
  float back=lobe(a,vec3(-.80,-.35,top-.58),vec3(5.45,4.1,1.23))-3.05*(1.-growth);
  float dome=lobe(q,vec3(-.75,-.45,top+.83),vec3(1.60,1.67,2.05))-3.1*(1.-growth);
  float skirt=lobe(p,vec3(flanks.xy+vec2(-2.05,-.70),5.55),vec3(6.15,3.95,3.76))-3.3*(1.-phase.w);
  skirt=min(skirt,(p.z-(1.78+.18*sin(p.x*.71)))*2.2);
  float shoulder=lobe(p,vec3(6.85,3.9,top*.65),vec3(5.4,3.39,3.73))-3.6*(1.-growth);
  skirt=blend(skirt,shoulder,.94);
  float outflowShelf=lobe(p,vec3(7.3,5.2,2.85),vec3(7.75,3.2,.82))-1.37*(1.-phase.w);
  skirt=blend(skirt,outflowShelf,.49);
  vec2 wallShift=vec2(sin(cycle*1.93),cos(cycle*1.93))*.16*appearance.w;
  vec2 wallCenter=tornado.xy+vec2(.20,.22)+wallShift;
  float wall=lobe(p,vec3(wallCenter,1.25-.25*appearance.w),
    vec3(1.28+.12*feederPulse,.99,.65))-.87*(1.-appearance.w);
  float wallTail=lobe(p,vec3(wallCenter+vec2(.63,.86),1.31),vec3(1.05,.95,.32))-.79*(1.-appearance.w);
  float wallFloor=.59+.16*tex(vec3((p.xy-wallCenter)*1.65,6.25));
  wall=min(blend(wall,wallTail,.31),(p.z-wallFloor)*3.6);
  float band=lobe(p,vec3(3.45,-2.0,1.26),vec3(3.82,.85,.27))-.82*(1.-appearance.w);
  float fragments=lobe(p,vec3(3.18,-1.68,.88),vec3(1.78,.69,.16))-.50*(1.-appearance.w);
  band=max(band,fragments-.10);
  float storm=blend(blend(tower,skirt,.67),blend(blend(anvil,back,.59),dome,.45),.75);
  vec2 cut=(p.xy-flanks.zw-vec2(.65,-1.35))/vec2(2.70,1.45);
  float slot=exp(-dot(cut,cut))*phase.w*(1.-smoothstep(1.4,3.35,p.z));
  return blend(storm-slot*(.74+1.05*tornado.w),max(wall,band),.26);
}

float cloudDensity(vec3 p,float shape) {
  float top=phase.y;
  if(shape < -1.45 || p.z<.55) return 0.;
  float height=clamp(p.z/top,0.,1.);
  // This is a regenerating cloud texture, not a conserved passive tracer.
  // Accumulating the differential drift for an entire hour shears the
  // noise into horizontal ribbons. Bound deformation while retaining
  // continuous deterministic translation and a downshear canopy texture.
  float deformationAge=78.*(1.-exp(-evolution.x/78.));
  vec3 advected=p-evolution.x*vec3(.012,.027,.028);
  advected-=deformationAge*vec3(mix(-.033,.032,height),0.,
    mix(-.016,.034,height)-.052*smoothstep(.70,1.04,height));
  vec3 warp=vec3(tex(advected*.49),tex(advected*.49+vec3(7.3,1.2,12.)),
    tex(advected*.54+vec3(1.8,13.,5.1)))-.50;
  vec3 q=advected+warp*1.28;
  float canopy=smoothstep(.76,.96,height)*smoothstep(7.,19.,dot(p.xy,vec2(.855,.519)));
  vec3 detail=mix(q,vec3(q.x*.37,q.y*.91,q.z*1.3),canopy);
  // Isotropic, rounded billows on the convective tower; stretched ice
  // texture only in the canopy. Avoid smearing the whole storm into bands.
  float coarse=tex(detail*.72);
  float billows=tex(detail*1.83+vec3(5.2,9.1,.41));
  float base=smoothstep(.7,2.9,p.z);
  float edge=shape+(coarse-.49)*mix(.65,1.54,base)*(1.-.67*canopy)
    +(billows-.51)*mix(.76,.36,canopy);
  if(edge>-.65 && edge<1.35) edge+=(tex(detail*4.8)-.52)*.34;
  // Leave the underside of the tower at the lifting condensation level.
  edge=min(edge,(p.z-.58)*1.65);
  return phase.z*2.40*smoothstep(-.27,.48,edge);
}
float sunTransmission(vec3 p,float cloud) {
  float tau=.14*cloud;
  for(int k=0;k<4;k++){
    if(k>=shadowSteps) break;
    float distanceToSun=.35+.82*float(k)+.44*float(k*k);
    vec3 samplePoint=p+sun*distanceToSun;
    float envelope=cloudShape(samplePoint);
    float cover=smoothstep(-.22,.83,envelope+(tex(samplePoint*.57-evolution.x*.027)-.5)*.64);
    tau+=cover*phase.z*(1.48+1.15*float(k));
    if(tau>5.20) break;
  }
  return exp(-tau);
}

`;

const atlasShader = atmosphereShader + `
void main() {
  vec2 tile=floor(gl_FragCoord.xy/atlasTile);
  float layer=tile.y*atlasGrid.x+tile.x;
  vec2 xy=(mod(gl_FragCoord.xy,atlasTile)-.5)/(atlasTile-1.);
  vec3 p=mix(boxMin,boxMax,vec3(xy,layer/(atlasDepth-1.)));
  float shape=cloudShape(p);
  float density=cloudDensity(p,shape);
  float shadow=density>.003 ? sunTransmission(p,density) : 0.;
  color=vec4(density*.40,shadow,clamp(-shape*.18,0.,1.),1.);
}
`;

const fragmentShader = atmosphereShader + `
vec3 atlasLayer(vec2 xy,float layer) {
  vec2 tile=vec2(mod(layer,atlasGrid.x),floor(layer/atlasGrid.x));
  vec2 texel=tile*atlasTile+xy*(atlasTile-1.)+.5;
  return texture(stormAtlas,texel/(atlasTile*atlasGrid)).rgb;
}
vec3 lookupCloud(vec3 p) {
  float h=clamp(p.z/phase.y,0.,1.);
  vec3 drift=vec3(mix(-.021,.044,h),.027,mix(.012,.062,h)-.052*smoothstep(.70,1.04,h));
  vec3 q=(p-drift*atlasAge-boxMin)/(boxMax-boxMin);
  if(any(lessThan(q,vec3(0.))) || any(greaterThan(q,vec3(1.)))) return vec3(0.,0.,1.);
  float layer=q.z*(atlasDepth-1.);
  return mix(atlasLayer(q.xy,floor(layer)),atlasLayer(q.xy,min(atlasDepth-1.,floor(layer)+1.)),fract(layer));
}

vec2 vortexCenter(float z) {
  float rope=evolution.z;
  return tornado.xy+vec2(.075,.05)*z
    +rope*z*vec2(.16*sin(2.1*z+.60),.13*sin(2.8*z+.28));
}
float funnelRadius(float z) {
  float h=clamp(z/1.36,0.,1.);
  if(morphology==1) return mix(.082,.39,h);
  if(morphology==2) return .123+.24*pow(h,4.7);
  if(morphology==3) return .205+.27*pow(h,1.65);
  if(morphology==4) return .036+.28*pow(h,4.6);
  float waist=.066+.025*appearance.x;
  return (waist+.30*pow(h,3.25))*mix(1.,.38,evolution.z);
}
float funnelBottom() {
  return (1.-smoothstep(.02,.84,appearance.x))*1.24;
}
vec2 vortexDensity(vec3 p) {
  float z=p.z;
  vec2 q=p.xy-vortexCenter(z);
  float r=length(q);
  float radius=funnelRadius(z);
  float spread=.18+.30*sqrt(max(z,0.))+.09*(1.-evolution.y);
  bool hasFunnel=appearance.x>.002 && r<radius*1.92 && z>funnelBottom()-.16;
  bool hasDust=appearance.y>.002 && z<.44 && r<spread*2.35;
  if(!hasFunnel && !hasDust) return vec2(0.);
  // Use a bounded radial phase offset so older frames do not produce tighter
  // stripes solely because more turns have elapsed.
  float a=atan(q.y,q.x)-tornado.z*.58+2.1*r;
  vec3 wrapped=vec3(vec2(cos(a),sin(a))*r,z);
  float layers=tex(wrapped*vec3(19.,19.,9.)+vec3(0.,0.,-evolution.x*.12));
  float wisps=tex(wrapped*vec3(43.,43.,27.)+vec3(6.,0.,-evolution.x*.31));
  float rim=.94+.22*sin(a+4.7*z)+.13*sin(2.*a-9.*z);
  float edge=radius*(rim+.38*(layers-.5)+.14*(wisps-.5));
  float bottom=funnelBottom()+.079*(layers-.5)+.046*sin(2.*a+3.*z);
  float retraction=smoothstep(bottom-.08,bottom+.12,z);
  float funnel=hasFunnel ? appearance.x*33.*(1.-smoothstep(edge*.56,edge*1.26,r))
    *retraction*(1.-smoothstep(1.31,1.67,z))*(.55+.70*layers+.24*wisps) : 0.;
  float dust=0.;
  if(hasDust){
    float puff=tex(wrapped*vec3(13.,13.,15.)+vec3(5.5,7.4,-evolution.x*.044));
    float arc=.60+.40*sin(a+8.0*z+.8);
    float spreadAtPuff=r/(spread*(.76+.58*puff));
    float skirt=exp(-2.65*spreadAtPuff*spreadAtPuff)*(1.-smoothstep(2.,2.35,r/spread));
    float lift=.047+.20*puff*puff+.084*arc;
    dust=appearance.y*15.8*skirt*exp(-z/lift)
      *(1.-smoothstep(.19,.44,z))*(.19+.74*puff+.28*arc+.20*wisps);
  }
  return vec2(funnel,dust);
}
bool visibleAt(float z) {
  return clipPlane.y==0. || (clipPlane.y>0. ? z<=clipPlane.x : z>=clipPlane.x);
}
vec3 terrain(vec2 p,float distanceToEye) {
  vec2 q=vec2(dot(p,vec2(.92,.392)),dot(p,vec2(-.392,.92)));
  float regional=tex(vec3(p*.20,1.31));
  float patchwork=smoothstep(.28,.62,regional);
  vec2 parcel=q*vec2(.98,1.29);
  float bank=tex(vec3(p*.33,8.1));
  parcel+=vec2(.51,.33)*smoothstep(.30,.68,bank);
  vec2 cell=floor(parcel), f=fract(parcel);
  // Occasionally join adjacent fields and vary parcel colors well away from the grid spacing.
  vec2 group=mix(cell,floor(cell*.50)*2.,step(.54,bank));
  float parcelTone=tex(vec3(group*.68,9.14));
  float groundTexture=tex(vec3(p*3.2,1.52));
  vec3 grass=mix(vec3(.236,.294,.170),vec3(.363,.403,.232),groundTexture);
  vec3 crop=mix(vec3(.275,.331,.177),vec3(.456,.419,.257),smoothstep(.12,.95,parcelTone));
  float rows=sin(dot(q,normalize(vec2(1.,.32)))*375.);
  crop*=1.+.051*rows*exp(-distanceToEye*1.8);
  vec3 soil=mix(grass,crop,patchwork*.72*exp(-distanceToEye*.009));
  float road=1.-smoothstep(.006,.011+distanceToEye*.00018,abs(q.y-1.75-.044*sin(q.x*.61)));
  float drainage=q.x+.96*sin(q.y*.31)+.39*sin(q.y*.86)-3.05;
  float creek=1.-smoothstep(.014,.073,abs(drainage));
  float thicket=smoothstep(.48,.78,tex(vec3(p*23.,7.)));
  soil=mix(soil,vec3(.166,.239,.135),max(creek*.79,thicket*.42*(1.-patchwork))*exp(-distanceToEye*.058));
  soil=mix(soil,vec3(.40,.372,.319),road*exp(-distanceToEye*.044));
  soil*=.90+.19*tex(vec3(p*96.,8.76))*exp(-distanceToEye*.65);
  if(appearance.z>0. && phase.z>.01) {
    float cover=0.;
    for(int i=0;i<4;i++){
      float h=2.35+float(i)*3.27;
      vec3 shadowPoint=vec3(p+sun.xy*h/max(sun.z,.26),h);
      cover+=smoothstep(.04,.65,lookupCloud(shadowPoint).r);
    }
    soil*=mix(1.,.54,clamp(cover*.45*appearance.z*phase.z,0.,1.));
  }
  vec2 grid=abs(fract(p/5.+.5)-.5)*5.;
  if(options.y>.5) soil=mix(soil,vec3(.45,.68,.67),
    (1.-smoothstep(.01,.036+distanceToEye*.0012,min(grid.x,grid.y)))*.55/(1.+distanceToEye*.034));
  return soil;
}

void main() {
  vec3 o=enu(cameraTransform[3].xyz);
  vec4 view=invProjection*vec4(ndc,1.,1.);
  vec3 d=normalize(enu((cameraTransform*vec4(view.xyz/view.w,0.)).xyz));
  float groundT=d.z<-.00001 ? -o.z/d.z : 1000.;
  float glare=max(0.,dot(d,sun));
  vec3 horizon=skyHorizon+sunlight*.072*pow(glare,6.);
  vec3 bg=mix(horizon,skyZenith,pow(max(d.z,0.),.38));
  bg+=sunlight*(.11*pow(glare,32.)+.25*pow(glare,160.));
  if(groundT<525. && visibleAt(0.)) {
    vec3 land=terrain(o.xy+d.xy*groundT,groundT);
    bg=mix(land,horizon,1.-exp(-groundT*(.009+.013*exp(-o.z*.73))));
  }
  vec2 range=interval(o,d,boxMin,boxMax);
  float vortexMin=appearance.y>.002 ? 0. : max(0.,funnelBottom()-.15);
  float vortexMax=appearance.x>.002 ? 1.68 : .44;
  vec2 funnelBox=interval(o,d,vec3(tornado.xy-vec2(.73),vortexMin),vec3(tornado.xy+vec2(.73),vortexMax));
  bool cloudOn=appearance.z>.001 && phase.z>.001;
  bool vortexOn=(appearance.x>.002 || appearance.y>.002) && funnelBox.x<funnelBox.y;
  bool rainOn=options.z>0. && phase.w>.01;
  float end=cloudOn || rainOn || vortexOn ? min(range.y,groundT) : 0.;
  float t=max(range.x,0.);
  float trans=1.;
  vec3 accum=vec3(0.);
  vec4 layer=vec4(0.);
  float layerT=1.e5;
  if(overlayEnabled) {
    vec2 uv=ndc*.5+.5;
    layer=texture(overlayColor,uv);
    if(layer.a>.001){
      float depth=texture(overlayDepth,uv).r;
      vec4 pos=invProjection*vec4(ndc,depth*2.-1.,1.);
      layerT=length(pos.xyz/pos.w);
      if(layerT>groundT+.003) layerT=1.e5;
    }
  }
  float mu=dot(d,sun);
  float forward=.77+.27*pow(max(mu,0.),4.);
  float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  // Ultra uses 240 m storm steps. The compact vortex can take 10 m steps.
  for(int i=0;i<768;i++){
    if(t>=end || trans<.014) break;
    if(layerT<=t+.0001){
      compositeLayer(layer,accum,trans);
      layerT=1.e5;
    }
    vec3 start=o+d*t;
    vec3 startVapor=cloudOn ? lookupCloud(start) : vec3(0.,0.,.54);
    float gapToCloud=startVapor.b*5.55;
    float dt=clamp(gapToCloud*.64,options.x,rainOn && start.z<9. ? 1.65 : 2.8);
    // Subdivide the compact vortex separately. At 30 m the step is about 7 m.
    if(vortexOn && t<funnelBox.y && t+dt>funnelBox.x) {
      if(t<funnelBox.x-.0001) dt=funnelBox.x-t;
      else {
        float gap=length(start.xy-vortexCenter(start.z))-1.43*funnelRadius(start.z);
        if(appearance.y>.002 && start.z<.48) gap=min(gap,length(start.xy-tornado.xy)-.55);
        dt=min(max(clamp(.010+t*.016,.010,.065),gap*.47),funnelBox.y-t);
      }
    }
    dt=min(min(end-t,layerT-t),max(dt,.001));
    float jitterAmount=smoothstep(.015,.23,dt)*.65;
    vec3 p=start+d*dt*mix(.50,jitter,jitterAmount);
    float distanceToEye=t+dt*.5;
    t+=dt;
    if(!visibleAt(p.z)) continue;
    float cloud=0.,rain=0.;
    vec3 light=shade;
    if(cloudOn && gapToCloud<2.4) {
      // Fine vortex steps are much smaller than the atlas spacing.
      vec3 vapor=dt<.064 ? startVapor : lookupCloud(p);
      cloud=appearance.z*vapor.r*2.5;
      float edge=smoothstep(.01,.35,cloud)*(1.-smoothstep(.64,1.8,cloud));
      float fine=0.;
      // Recover sub-atlas edge detail at survey distances too. Only
      // sample transition pixels, and keep the ray count unchanged.
      if(edge>.02 && distanceToEye<64.) {
        float detailFade=1.-smoothstep(27.,64.,distanceToEye);
        vec3 texturePoint=p*vec3(3.4,3.4,3.8)-evolution.x*vec3(-.047,.066,.117);
        float billow=tex(texturePoint)-.50;
        float grain=tex(texturePoint*2.6+vec3(6.1,2.3,4.5))-.50;
        fine=(billow+.30*grain)*edge*detailFade;
        cloud=max(0.,cloud*(1.+fine*1.95)+fine*.15);
      }
      if(cloud>.001) {
        float sunT=pow(clamp(vapor.g+.30*fine,.012,1.),appearance.z);
        float upper=smoothstep(1.2,10.5,p.z);
        // Deep optically thick bases are dark; upper sun-facing towers
        // are much brighter. A small diffuse floor retains interior relief.
        float scatter=.105*(1.-exp(-cloud*1.6))*mix(.34,1.30,upper);
        float ambient=mix(.46,1.12,upper);
        light=shade*ambient+sunlight*(forward*(.79+.24*upper)*sunT+scatter);
        light=light/(1.+.23*max(light-vec3(.72),vec3(0.)));
        light=mix(light,max(light,vec3(.29,.36,.42)),float(environment==3)*.34);
      }
    }
    if(rainOn && p.z<8.2){
      float flank=lobe(p,vec3(flanks.xy+vec2(.14,.15)*p.z,2.95),vec3(7.3,4.8,5.09));
      vec2 q=p.xy-flanks.zw-vec2(-.12,.08)*p.z;
      float rear=lobe(p,vec3(flanks.zw+vec2(-.12,.08)*p.z,1.62),vec3(2.57,1.64,3.60));
      vec2 hook=p.xy-tornado.xy;
      float wrap=.65-abs(length(hook*vec2(.83,1.))-2.15);
      wrap=min(wrap,min(-hook.y+.32,4.2-p.z))-.95*(1.-tornado.w);
      float slot=exp(-dot(q-vec2(1.1,-1.05),q-vec2(1.1,-1.05))*.63);
      float mask=max(flank,max(rear-slot*1.17,wrap));
      if(mask>-.40) {
        vec2 shaft=p.xy-p.z*vec2(.27,.15)-evolution.x*vec2(.012,.009);
        float curtain=tex(vec3(shaft*vec2(.91,1.65),p.z*.078));
        float streaks=tex(vec3(shaft*vec2(4.1,6.1),p.z*.21));
        float strands=smoothstep(.30,.82,curtain)*(.45+.85*streaks);
        rain=.84*options.z*phase.w*smoothstep(-.13,.89,mask)*(.12+1.53*strands)
          *(1.-smoothstep(6.35,8.2,p.z));
      }
    }
    vec2 vortex=vec2(0.);
    vec3 funnelLight=shade;
    if(vortexOn && t>=funnelBox.x && t-dt<=funnelBox.y && p.z<vortexMax){
      vortex=vortexDensity(p);
      if(vortex.x>.001) {
        vec2 q=p.xy-vortexCenter(p.z);
        float side=dot(normalize(q+vec2(.00001)),sun.xy);
        float opticalPath=funnelRadius(p.z)*clamp(1.05-1.25*side,.18,1.85);
        float direct=exp(-opticalPath*(3.+.47*vortex.x));
        float underWall=appearance.z*appearance.w*smoothstep(.57,1.37,p.z);
        funnelLight=shade*1.12+sunlight*(.09+.39*direct)*(1.-.76*underWall);
      }
    }
    float den=cloud+rain+vortex.x+vortex.y;
    if(den>.0001) {
      vec3 rainLight=mix(shade,skyHorizon,.33)*mix(.72,1.06,smoothstep(0.,7.,p.z));
      vec3 dustLight=mix(vec3(.235,.195,.145),vec3(.47,.386,.290),sun.z);
      dustLight*=.74+.38*smoothstep(.0,.30,p.z);
      vec3 lit=(cloud*light+rain*rainLight+vortex.x*funnelLight+vortex.y*dustLight)/den;
      lit=mix(lit,horizon,1.-exp(-distanceToEye*(.0035+.007*exp(-p.z*.62))));
      float alpha=1.-exp(-den*dt);
      accum+=trans*alpha*lit;
      trans*=1.-alpha;
    }
  }
  if(layerT<1.e5 && trans>.014) compositeLayer(layer,accum,trans);
  color=vec4(accum+bg*trans,1.);
}`;

export const lighting = {
  afternoon: [[-.56,-.43,.71],[1.07,1.02,.94],[.12,.33,.62],[.57,.70,.79],[.145,.174,.215],0],
  evening: [[-.82,-.54,.18],[1.18,.80,.48],[.18,.32,.55],[.76,.63,.48],[.15,.18,.25],1],
  overcast: [[-.39,-.54,.75],[.50,.57,.63],[.35,.44,.54],[.60,.66,.70],[.248,.29,.35],2],
  scientific: [[-.49,-.51,.70],[.81,.88,.97],[.20,.29,.40],[.40,.47,.53],[.26,.32,.38],3],
};
export const morphologies = ['Lifecycle shape', 'Cone', 'Stovepipe', 'Wedge', 'Rope'];

export function createVolume(renderer) {
  const size = 32;
  const data = new Uint8Array(size ** 3);
  let seed = 129031;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  const noiseTex = new T.Data3DTexture(data, size, size, size);
  noiseTex.format = T.RedFormat;
  noiseTex.minFilter = noiseTex.magFilter = T.LinearFilter;
  noiseTex.wrapS = noiseTex.wrapT = noiseTex.wrapR = T.RepeatWrapping;
  noiseTex.needsUpdate = true;
  const uniforms = {
    invProjection: { value: new T.Matrix4() }, cameraTransform: { value: new T.Matrix4() },
    noiseTex: { value: noiseTex }, phase: { value: new T.Vector4() },
    tornado: { value: new T.Vector4() }, appearance: { value: new T.Vector4() },
    evolution: { value: new T.Vector4() }, flanks: { value: new T.Vector4() },
    sun: { value: new T.Vector3() }, sunlight: { value: new T.Vector3() },
    skyZenith: { value: new T.Vector3() }, skyHorizon: { value: new T.Vector3() },
    shade: { value: new T.Vector3() }, environment: { value: 0 },
    morphology: { value: 0 }, shadowSteps: { value: 2 },
    stormAtlas: { value: null }, atlasAge: { value: 0 },
    overlayColor: { value: null }, overlayDepth: { value: null }, overlayEnabled: { value: false },
    options: { value: new T.Vector3() }, clipPlane: { value: new T.Vector2() },
  };
  const material = new T.ShaderMaterial({
    vertexShader, fragmentShader, uniforms, glslVersion: T.GLSL3, depthTest: false, depthWrite: false,
  });
  const atlas = new T.WebGLRenderTarget(1024, 576, {
    minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false,
  });
  uniforms.stormAtlas.value = atlas.texture;
  const atlasMaterial = new T.ShaderMaterial({
    vertexShader, fragmentShader: atlasShader, uniforms, glslVersion: T.GLSL3, depthTest: false, depthWrite: false,
  });
  const atlasScene = new T.Scene();
  const atlasQuad = new T.Mesh(new T.PlaneGeometry(2, 2), atlasMaterial);
  atlasQuad.frustumCulled = false;
  atlasScene.add(atlasQuad);
  const scene = new T.Scene();
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);
  let atlasTime = -Infinity, atlasLighting, atlasSamples;
  return {
    scene,
    update(camera, state, config, overlay, exactFrame) {
      uniforms.overlayColor.value = overlay?.texture ?? null;
      uniforms.overlayDepth.value = overlay?.depthTexture ?? null;
      uniforms.overlayEnabled.value = Boolean(overlay);
      uniforms.invProjection.value.copy(camera.projectionMatrixInverse);
      uniforms.cameraTransform.value.copy(camera.matrixWorld);
      uniforms.phase.value.set(state.convection, state.top, state.cloud, state.outflow);
      uniforms.tornado.value.set(state.x / 1000, state.y / 1000, state.vortexPhase, state.occlusion);
      uniforms.appearance.value.set(config.funnel ? state.funnel : 0, config.dust ? state.dust : 0,
        config.clouds ? config.cloudOpacity : 0, state.low);
      const forward = state.drafts[1], rear = state.drafts[2];
      uniforms.flanks.value.set(forward[0] / 1000, forward[1] / 1000, rear[0] / 1000, rear[1] / 1000);
      uniforms.evolution.value.set(state.seconds, state.vortex,
        state.occlusion * Math.min(1, (1 - state.vortex) * 1.65), state.radius / 1000);
      const [sun, direct, zenith, horizon, shade, environment] = lighting[config.lighting];
      uniforms.sun.value.set(...sun).normalize();
      uniforms.sunlight.value.set(...direct);
      uniforms.skyZenith.value.set(...zenith);
      uniforms.skyHorizon.value.set(...horizon);
      uniforms.shade.value.set(...shade);
      uniforms.environment.value = environment;
      uniforms.morphology.value = config.morphology;
      uniforms.shadowSteps.value = config.shadowSteps;
      uniforms.options.value.set(config.marchStep, Number(config.grid), config.rain ? config.rainOpacity : 0);
      uniforms.clipPlane.value.set(config.altitude / 1000, config.clip);
      if (uniforms.appearance.value.z > 0 && state.cloud > .001 &&
          (atlasLighting !== config.lighting || atlasSamples !== config.shadowSteps
          || Math.abs(state.seconds - atlasTime) >= 5 || (exactFrame && state.seconds !== atlasTime))) {
        atlasTime = state.seconds;
        atlasLighting = config.lighting;
        atlasSamples = config.shadowSteps;
        renderer.setRenderTarget(atlas);
        renderer.render(atlasScene, camera);
        renderer.setRenderTarget(null);
      }
      uniforms.atlasAge.value = Number.isFinite(atlasTime) ? state.seconds - atlasTime : 0;
    },
  };
}
