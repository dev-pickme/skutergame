import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { V, mesh, box, std, basic, paint, createVolumetricBeamMaterial } from './geometry.js'
import { harbor } from './harbor.js'
import { newYorkArena } from './newyork.js'
import { createRider } from './rider.js'
import { defaults, normalizeGraphics } from './session.js'
import { clamp, track, arenaLap, mod, setArena, arenaIds, bend } from './track.js'
import { gifts } from './race.js'

const defaultSunDir = V(-0.36, 0.13, -0.94).normalize()
const presetTable = {
  Hemat: { factor: 0.72, maxDpr: 1.15, shadow: 1024, ao: 0, ssr: 0, godRay: 0, dof: 0, bloom: 0.65 },
  Medium: { factor: 0.86, maxDpr: 1.35, shadow: 1024, ao: 0.45, ssr: 0.35, godRay: 0.45, dof: 0, bloom: 0.85 },
  Auto: { factor: 1.0, maxDpr: 1.35, shadow: 1024, ao: 0.65, ssr: 0.55, godRay: 0.65, dof: 0.4, bloom: 0.95 },
  Tinggi: { factor: 1.0, maxDpr: 1.75, shadow: 2048, ao: 0.85, ssr: 0.82, godRay: 0.85, dof: 0.6, bloom: 1.05 },
  Ultra: { factor: 1.12, maxDpr: 1.9, shadow: 2048, ao: 1.0, ssr: 1.0, godRay: 1.0, dof: 0.82, bloom: 1.12 },
  Cinematic: { factor: 1.22, maxDpr: 2.0, shadow: 4096, ao: 1.1, ssr: 1.1, godRay: 1.15, dof: 1.0, bloom: 1.18 },
}

const timePalettes = {
  Pagi: {
    sunDir: V(-0.72, 0.24, -0.65).normalize(),
    sunCol: [1.0, 0.84, 0.66], sunInt: 2.85,
    hemiSky: [0.76, 0.87, 1.0], hemiGround: [0.46, 0.43, 0.46], hemiInt: 1.22,
    fogCol: [0.85, 0.76, 0.72], fogDensity: 0.0031,
    skyTop: [0.28, 0.50, 0.82], skyHor: [0.95, 0.64, 0.45], sunDisc: [1.0, 0.66, 0.34],
    envInt: 0.52, night: 0.08,
  },
  Siang: {
    sunDir: V(-0.32, 0.72, -0.61).normalize(),
    sunCol: [1.0, 0.97, 0.92], sunInt: 3.35,
    hemiSky: [0.78, 0.90, 1.0], hemiGround: [0.48, 0.49, 0.52], hemiInt: 1.38,
    fogCol: [0.74, 0.83, 0.91], fogDensity: 0.0021,
    skyTop: [0.20, 0.48, 0.86], skyHor: [0.70, 0.82, 0.94], sunDisc: [1.0, 0.95, 0.84],
    envInt: 0.62, night: 0.0,
  },
  Senja: {
    sunDir: V(-0.36, 0.14, -0.92).normalize(),
    sunCol: [1.0, 0.84, 0.68], sunInt: 3.25,
    hemiSky: [0.84, 0.90, 1.0], hemiGround: [0.44, 0.40, 0.46], hemiInt: 1.18,
    fogCol: [0.88, 0.65, 0.53], fogDensity: 0.0031,
    skyTop: [0.34, 0.49, 0.74], skyHor: [0.80, 0.42, 0.25], sunDisc: [1.0, 0.44, 0.14],
    envInt: 0.48, night: 0.12,
  },
  Malam: {
    sunDir: V(0.32, 0.36, -0.87).normalize(),
    sunCol: [0.56, 0.72, 1.0], sunInt: 1.05,
    hemiSky: [0.16, 0.26, 0.46], hemiGround: [0.09, 0.11, 0.16], hemiInt: 0.76,
    fogCol: [0.06, 0.09, 0.16], fogDensity: 0.0039,
    skyTop: [0.03, 0.06, 0.15], skyHor: [0.10, 0.16, 0.29], sunDisc: [0.68, 0.82, 1.0],
    envInt: 0.24, night: 1.0,
  },
  NYC: {
    sunDir: V(0.28, 0.42, -0.86).normalize(),
    sunCol: [0.68, 0.80, 1.0], sunInt: 1.62,
    hemiSky: [0.22, 0.34, 0.56], hemiGround: [0.16, 0.17, 0.22], hemiInt: 1.08,
    fogCol: [0.055, 0.085, 0.155], fogDensity: 0.0029,
    skyTop: [0.02, 0.045, 0.12], skyHor: [0.11, 0.14, 0.26], sunDisc: [0.85, 0.90, 1.0],
    envInt: 0.36, night: 0.95,
  },
}

function computeColorGrade(graphics, env) {
  // Base environment-adaptive Split-Tone Lift / Gain / Shadow-Highlight Palette
  const night = env.night
  const wet = env.wetness
  const fog = clamp((env.fogDensity - 0.002) / 0.005, 0, 1)
  // Shadow split-tone (subtle deep oceanic/indigo cool in shadows) -> Highlight warmth
  let lift = [0.002 - night * 0.004, 0.004, 0.012 + night * 0.014]
  let gain = lerpArr([1.055, 1.008, 0.968], [0.955, 1.01, 1.085], night * 0.85)
  let splitCool = lerpArr([0.04, 0.14, 0.28], [0.02, 0.16, 0.34], night)
  let splitWarm = lerpArr([1.0, 0.72, 0.42], [0.85, 0.78, 1.0], night * 0.72)
  let contrast = 1.08 + night * 0.06 - fog * 0.05
  let splitAmt = 0.22 + (1 - night) * 0.04

  if (wet > 0.3) {
    // Moody storm steel-cyan shadow grade in rain
    splitCool = lerpArr(splitCool, [0.06, 0.20, 0.32], wet * 0.55)
    contrast += 0.03 * wet
  }
  if (graphics.timeOfDay === 'Pagi' && env.night < 0.3) {
    gain = [1.055, 1.015, 0.95]
    splitWarm = [1.0, 0.80, 0.48]
  } else if (graphics.timeOfDay === 'Siang' && env.night < 0.25) {
    gain = [1.02, 1.015, 1.0]
    splitCool = [0.08, 0.16, 0.28]
    splitWarm = [1.0, 0.94, 0.84]
    splitAmt = 0.14
  }

  const profile = graphics.colorGrade || 'Cinematic'
  if (profile === 'Golden') {
    lift = [0.006, 0.003, -0.002]
    gain = [1.10, 1.01, 0.90]
    splitCool = [0.14, 0.12, 0.22]
    splitWarm = [1.0, 0.76, 0.38]
    contrast += 0.04
    splitAmt = 0.28
  } else if (profile === 'Cool') {
    lift = [-0.002, 0.005, 0.018]
    gain = [0.92, 1.01, 1.11]
    splitCool = [0.02, 0.18, 0.36]
    splitWarm = [0.76, 0.90, 1.0]
    contrast += 0.05
    splitAmt = 0.30
  } else if (profile === 'Vivid') {
    contrast += 0.08
    splitAmt = 0.26
    gain = [gain[0] * 1.03, gain[1] * 1.02, gain[2] * 1.03]
  } else if (profile === 'Natural') {
    lift = [0, 0, 0]
    gain = [1, 1, 1]
    contrast = 1.01
    splitAmt = 0.04
  }
  return { lift, gain, splitCool, splitWarm, contrast, splitAmt }
}
const cycleOrder = ['Pagi', 'Siang', 'Senja', 'Malam']
function lerpArr(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}
function computeEnv(graphics, animNow, arenaId = 'A') {
  let base
  const isNycNight = arenaId === 'B' && (graphics.timeOfDay === 'Senja' || graphics.timeOfDay === 'Malam')
  if (isNycNight) {
    const P = timePalettes.NYC
    base = { ...P, sunDir: P.sunDir.clone() }
  } else if (graphics.timeOfDay === 'Dinamis') {
    const phase = ((animNow / 24) % cycleOrder.length + cycleOrder.length) % cycleOrder.length
    const i = Math.floor(phase),
      f = phase - i
    const s = f * f * (3 - 2 * f)
    const A = timePalettes[cycleOrder[i]],
      B = timePalettes[cycleOrder[(i + 1) % cycleOrder.length]]
    base = {
      sunDir: A.sunDir.clone().lerp(B.sunDir, s).normalize(),
      sunCol: lerpArr(A.sunCol, B.sunCol, s),
      sunInt: A.sunInt + (B.sunInt - A.sunInt) * s,
      hemiSky: lerpArr(A.hemiSky, B.hemiSky, s),
      hemiGround: lerpArr(A.hemiGround, B.hemiGround, s),
      hemiInt: A.hemiInt + (B.hemiInt - A.hemiInt) * s,
      fogCol: lerpArr(A.fogCol, B.fogCol, s),
      fogDensity: A.fogDensity + (B.fogDensity - A.fogDensity) * s,
      skyTop: lerpArr(A.skyTop, B.skyTop, s),
      skyHor: lerpArr(A.skyHor, B.skyHor, s),
      sunDisc: lerpArr(A.sunDisc, B.sunDisc, s),
      envInt: A.envInt + (B.envInt - A.envInt) * s,
      night: A.night + (B.night - A.night) * s,
    }
  } else {
    const P = timePalettes[graphics.timeOfDay] || timePalettes.Senja
    base = { ...P, sunDir: P.sunDir.clone() }
  }
  let wetness = 0,
    fogExtra = 0,
    cloudCover = 0.34,
    wind = 1.0,
    rain = 0
  if (graphics.weather === 'Kabut') {
    fogExtra = 0.0044
    wetness = 0.25
    cloudCover = 0.72
    wind = 0.75
  } else if (graphics.weather === 'Hujan') {
    fogExtra = 0.0026
    wetness = 0.92
    rain = 1.0
    cloudCover = 0.88
    wind = 1.95
  } else if (graphics.weather === 'Dinamis') {
    const wWave = Math.sin(animNow * 0.055 - 0.6) * 0.5 + 0.5
    rain = clamp((wWave - 0.58) / 0.42, 0, 1)
    wetness = clamp((wWave - 0.42) / 0.52, 0, 0.9)
    fogExtra = clamp(Math.sin(animNow * 0.038 + 1.1) * 0.5 + 0.5, 0, 1) * 0.0026 + rain * 0.0018
    cloudCover = 0.32 + wetness * 0.52
    wind = 0.9 + rain * 1.1
  }
  const overcast = clamp(rain * 0.48 + (fogExtra / 0.0044) * 0.25, 0, 0.62)
  if (isNycNight) wetness = Math.max(wetness, 0.24)
  return {
    ...base,
    sunInt: base.sunInt * (1 - overcast * 0.52),
    fogDensity: base.fogDensity + fogExtra,
    wetness,
    rain,
    cloudCover,
    wind,
    overcast,
    headlightsOn: base.night > 0.38 || rain > 0.35,
  }
}

function sky(scene, env) {
  env.mapping = T.EquirectangularReflectionMapping
  env.wrapS = T.RepeatWrapping
  // Clamp the solar disc in the light probe, then light geometry with the matching sun.
  for (let i = 0; i < env.image.data.length; i++) env.image.data[i] = Math.min(0x4c00, env.image.data[i])
  scene.environment = env
  scene.environmentIntensity = 0.48
  scene.environmentRotation.y = -2.56
  const u = {
    pano: { value: env },
    sun: { value: defaultSunDir.clone() },
    uSkyTop: { value: new T.Color(0.34, 0.49, 0.74) },
    uSkyHor: { value: new T.Color(0.80, 0.42, 0.25) },
    uSunDisc: { value: new T.Color(1.0, 0.44, 0.14) },
    uNight: { value: 0.12 },
    uCloud: { value: 0.34 },
    uTime: { value: 0 },
  }
  const dome = mesh(
    scene,
    new T.SphereGeometry(860, 44, 24),
    new T.ShaderMaterial({
      uniforms: u,
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform sampler2D pano;
      uniform vec3 sun, uSkyTop, uSkyHor, uSunDisc;
      uniform float uNight, uCloud, uTime;
      varying vec3 v;
      float hash2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float vnoise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash2(i),hash2(i+vec2(1.,0.)),f.x),mix(hash2(i+vec2(0.,1.)),hash2(i+vec2(1.,1.)),f.x),f.y);
      }
      float fbm(vec2 p){
        float a=0.,w=.5;
        for(int i=0;i<4;i++){a+=vnoise(p)*w;p*=2.04;w*=.5;}
        return a;
      }
      void main(){
        vec3 d=normalize(v);
        float dawn=1.-smoothstep(-.05,.46,d.y);
        float a=distance(sun,d);
        float uCoord=atan(d.z,d.x)-atan(sun.z,sun.x);
        vec2 uv=vec2(uCoord/6.283185+.5996,.5+asin(clamp(d.y-.022,-1.,1.))/3.0);
        vec3 panoCol=texture2D(pano,uv).rgb;
        vec3 grad=mix(uSkyTop,uSkyHor,dawn);
        vec3 skyCol=mix(panoCol*grad*.88,grad*1.15,uNight*.72);
        // Mie scattering solar halo + crisp solar/lunar disc
        float mie=.48*exp(-a*3.8)+1.85*exp(-a*17.)+10.5*(1.-smoothstep(.018,.021,a));
        skyCol+=uSunDisc*mie*(1.-uCloud*.58)*(1.-uNight*.78);
        // Procedural volumetric high-altitude clouds lit by sun direction
        if(d.y>.01){
          vec2 cuv=d.xz/(d.y+.18)*1.35+vec2(uTime*.008,uTime*.004);
          float c1=fbm(cuv);
          float c2=fbm(cuv*2.15-vec2(uTime*.012,0.));
          float dens=smoothstep(.64-uCloud*.34,.92-uCloud*.2,c1*.68+c2*.32)*smoothstep(.01,.18,d.y);
          float rim=exp(-a*3.2)*.85+.25;
          vec3 cloudLit=mix(vec3(.24,.28,.36),mix(uSkyHor*1.15,uSunDisc*1.35,rim),1.-uNight*.78);
          skyCol=mix(skyCol,cloudLit,dens*.72);
        }
        // Subtle crisp starfield in dark night zenith
        if(uNight>.35&&d.y>.08){
          vec2 st=floor(d.xz/(d.y+.25)*260.);
          float star=step(.9965,hash2(st))*(.55+.45*sin(uTime*3.5+hash2(st+3.1)*20.));
          skyCol+=vec3(.78,.86,1.)*star*smoothstep(.35,.95,uNight)*smoothstep(.08,.35,d.y)*1.5*(1.-uCloud);
        }
        gl_FragColor=vec4(skyCol,1.);
      }`,
    }),
  )
  dome.renderOrder = -99
  dome.userData.u = u
  return dome
}

const postFX = `
uniform sampler2D frame,depthTex;
uniform mat4 invVP,vp,oldVP;
uniform vec3 eye, uSunTint;
uniform vec3 uGradeLift, uGradeGain, uGradeSplitCool, uGradeSplitWarm;
uniform vec2 pixel, uSunUV;
uniform float motion, brightness, saturation;
uniform float uAo, uSsr, uGodRay, uDof, uBloom, uFocusDist, uWetness, uNosPulse, uSunVis, uPov, uTime;
uniform float uGradeContrast, uGradeSplitAmt;
varying vec2 uv0;
// Interleaved Gradient Noise (Jimenez) for butter-smooth jittered AO, SSR, God-Rays & Dither
float rand(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
vec3 world(vec2 uv,float depth){
  vec4 w=invVP*vec4(vec3(uv,depth)*2.-1.,1.);
  return w.xyz/w.w;
}
vec3 fxaa(vec2 uv){
  vec2 e=pixel*.72;
  vec3 c=texture2D(frame,uv).rgb;
  vec3 nw=texture2D(frame,uv+vec2(-e.x,-e.y)).rgb;
  vec3 ne=texture2D(frame,uv+vec2(e.x,-e.y)).rgb;
  vec3 sw=texture2D(frame,uv+vec2(-e.x,e.y)).rgb;
  vec3 se=texture2D(frame,uv+vec2(e.x,e.y)).rgb;
  vec3 lum=vec3(.299,.587,.114);
  float lc=dot(c,lum),l0=dot(nw,lum),l1=dot(ne,lum),l2=dot(sw,lum),l3=dot(se,lum);
  float mn=min(lc,min(min(l0,l1),min(l2,l3)));
  float mx=max(lc,max(max(l0,l1),max(l2,l3)));
  if(mx-mn<max(.032,mx*.11))return c;
  vec2 dir=vec2(-((l0+l1)-(l2+l3)),(l0+l2)-(l1+l3));
  float rs=1./(min(abs(dir.x),abs(dir.y))+max((l0+l1+l2+l3)*.03125,.0078125));
  dir=clamp(dir*rs,vec2(-4.),vec2(4.))*pixel;
  vec3 a=.5*(texture2D(frame,uv+dir*(1./3.-.5)).rgb+texture2D(frame,uv+dir*(2./3.-.5)).rgb);
  vec3 b=.5*a+.25*(texture2D(frame,uv-dir*.5).rgb+texture2D(frame,uv+dir*.5).rgb);
  float lb=dot(b,lum);
  return(lb<mn||lb>mx)?a:b;
}
void main(){
  vec2 c=uv0-.5;
  float r2=dot(c,c);
  // Strong convex action-cam fisheye distortion (clean HD, zero filter/vignette/pixelation)
  vec2 fishUv=.5+c*(.64+.52*r2+.40*r2*r2);
  vec2 uv=uPov>.01?clamp(mix(uv0,fishUv,uPov),pixel,1.-pixel):uv0;
  vec3 col=fxaa(uv);
  float z=texture2D(depthTex,uv).r;
  vec3 p=world(uv,z);
  float dist=length(p-eye);
  float grain=rand(gl_FragCoord.xy);
  bool isGeom=z<.9997;

  // Edge-preserving world normal reconstruction (closest neighbor depth delta prevents dark silhouette halos!)
  vec3 N=vec3(0.,1.,0.);
  if(isGeom&&(uAo>.01||uSsr>.01)&&dist<120.){
    vec2 uR=min(uv+vec2(pixel.x,0.),1.-pixel);
    vec2 uL=max(uv-vec2(pixel.x,0.),pixel);
    vec2 uU=min(uv+vec2(0.,pixel.y),1.-pixel);
    vec2 uD=max(uv-vec2(0.,pixel.y),pixel);
    float zR=texture2D(depthTex,uR).r, zL=texture2D(depthTex,uL).r;
    float zU=texture2D(depthTex,uU).r, zD=texture2D(depthTex,uD).r;
    vec3 dx=abs(zR-z)<abs(z-zL)?(world(uR,zR)-p):(p-world(uL,zL));
    vec3 dy=abs(zU-z)<abs(z-zD)?(world(uU,zU)-p):(p-world(uD,zD));
    vec3 cr=cross(dx,dy);
    float cl=length(cr);
    if(cl>1e-6)N=cr/cl;
  }

  // 1. Multi-Scale Edge-Preserving GTAO + Multi-Bounce Colored Ambient Occlusion
  if(isGeom&&uAo>.01&&dist<74.){
    float occ=0.;
    float aoFade=1.-smoothstep(28.,74.,dist);
    float maxRad=clamp(19./max(dist,1.9),3.2,17.5);
    float maxD2=dist<12.?1.95:3.3;
    for(int i=0;i<8;i++){
      float ang=float(i)*2.399963+grain*6.283185;
      float ring=mix(2.0,maxRad,pow((float(i)+fract(grain*5.3+float(i)*.29))/8.,1.35));
      vec2 suv=clamp(uv+vec2(cos(ang),sin(ang))*pixel*ring,pixel,1.-pixel);
      float sz=texture2D(depthTex,suv).r;
      if(sz<.9997){
        vec3 sp=world(suv,sz);
        vec3 diff=sp-p;
        float d2=dot(diff,diff);
        if(d2>.0018&&d2<maxD2){
          float nd=dot(N,diff*inversesqrt(d2));
          float rangeFall=1.-smoothstep(maxD2*.15,maxD2,d2);
          occ+=max(0.,nd-.13)*rangeFall;
        }
      }
    }
    float aoVal=1.-clamp(occ*.36*uAo*aoFade,0.,.64);
    vec3 mbA=2.0404*col-.3324;
    vec3 mbB=-4.7951*col+.6417;
    vec3 mbC=2.7552*col+.6903;
    vec3 multiAo=clamp(aoVal*(mbA*aoVal*aoVal+mbB*aoVal+mbC),0.,1.05);
    col*=mix(vec3(1.),multiAo,aoFade);
  }

  // 2. Screen-Space Reflections (SSR) on wet tarmac puddles & harbor water
  if(isGeom&&uSsr>.01&&N.y>.82&&dist<95.){
    float isWater=step(p.y,-.55);
    float isRoad=step(-.2,p.y)*step(p.y,.25);
    float reflStrength=max(isWater*.62,isRoad*uWetness*.52)*uSsr;
    if(reflStrength>.02){
      vec3 Vdir=normalize(p-eye);
      vec3 Rdir=reflect(Vdir,N);
      float fresnel=pow(1.-clamp(dot(-Vdir,N),0.,1.),3.5)*.78+.22;
      vec3 reflCol=vec3(0.);
      float hit=0.;
      float stepLen=mix(.75,2.4,clamp(dist/40.,0.,1.));
      for(int s=1;s<=6;s++){
        vec3 rp=p+Rdir*(float(s)*stepLen*(.75+.35*grain));
        vec4 proj=vp*vec4(rp,1.);
        if(proj.w<=.1)break;
        vec2 ruv=proj.xy/proj.w*.5+.5;
        if(ruv.x<.01||ruv.x>.99||ruv.y<.01||ruv.y>.99)break;
        float rz=texture2D(depthTex,ruv).r;
        float rDepth=proj.z/proj.w*.5+.5;
        float dz=rDepth-rz;
        if(dz>0.&&dz<.015){
          float edgeFade=smoothstep(0.,.1,ruv.x)*smoothstep(1.,.9,ruv.x)*smoothstep(0.,.12,ruv.y)*smoothstep(1.,.88,ruv.y);
          reflCol=texture2D(frame,ruv).rgb;
          hit=edgeFade*(1.-float(s)/7.2);
          break;
        }
      }
      if(hit>.01){
        col=mix(col,reflCol,clamp(hit*fresnel*reflStrength,0.,.58));
      }
    }
  }

  // 3. Cinematic Depth of Field (subtle telephoto bokeh preserving tack-sharp focal scooter)
  if(uDof>.01&&uFocusDist>1.5){
    float coc=smoothstep(16.,72.,abs(dist-uFocusDist))*uDof;
    if(!isGeom)coc=max(coc,.68*uDof);
    if(coc>.08){
      vec3 dofSum=col;
      float wSum=1.;
      float bRad=coc*3.4;
      for(int j=0;j<4;j++){
        float a=float(j)*1.570796+grain*.7;
        vec2 duv=clamp(uv+vec2(cos(a),sin(a))*pixel*bRad,pixel,1.-pixel);
        float dz=texture2D(depthTex,duv).r;
        float ddist=dz<.9997?length(world(duv,dz)-eye):300.;
        float w=smoothstep(6.,24.,abs(ddist-uFocusDist));
        dofSum+=texture2D(frame,duv).rgb*w;
        wSum+=w;
      }
      col=mix(col,dofSum/wSum,coc*.55);
    }
  }

  // 4. Velocity-based Motion Blur
  if(motion>.01&&isGeom){
    vec4 old=oldVP*vec4(p,1.);
    vec2 vel=clamp((old.xy/old.w*.5+.5-uv)*motion,vec2(-.0055),vec2(.0055));
    float mask=smoothstep(.24,.56,length((uv-.5)*vec2(1.5,1.)));
    if(mask>.01){
      vec3 blur=vec3(0.);
      for(int j=0;j<4;j++)blur+=texture2D(frame,clamp(uv+vel*(float(j)+grain)*.25,pixel,1.-pixel)).rgb;
      col=mix(col,blur*.25,.28*mask);
    }
  }

  // 5. Subtle NOS Chromatic Dispersion on screen edges during boost
  if(uNosPulse>.02){
    vec2 off=(uv-.5)*pixel*3.2*uNosPulse;
    float rCh=texture2D(frame,clamp(uv+off,pixel,1.-pixel)).r;
    float bCh=texture2D(frame,clamp(uv-off,pixel,1.-pixel)).b;
    col=mix(col,vec3(rCh,col.g,bCh),.32*uNosPulse);
  }

  // 6. Jittered 14-Sample Volumetric Sun God-Rays / Atmospheric Crepuscular Shafts
  if(uGodRay>.01&&uSunVis>.01){
    vec2 delta=(uSunUV-uv);
    float dLen=length(delta);
    vec2 rayDir=delta/max(dLen,1e-4)*min(dLen,.58);
    vec2 rayStep=rayDir*(1./14.);
    vec2 ruv=uv+rayStep*grain;
    float shaft=0.;
    float decay=1.;
    for(int s=0;s<14;s++){
      ruv=clamp(ruv+rayStep,pixel,1.-pixel);
      float rz=texture2D(depthTex,ruv).r;
      shaft+=step(.9991,rz)*decay;
      decay*=.89;
    }
    float sunProx=exp(-length((uv-uSunUV)*vec2(1.4,1.))*2.0);
    col+=uSunTint*(shaft*.011)*(1.+sunProx*1.35)*uGodRay*uSunVis;
  }

  // 7. Dual-Radius Soft HDR Bloom
  vec3 bloom=vec3(0.);
  for(int j=0;j<6;j++){
    float a=float(j)*2.39996+grain*.45;
    vec2 b1=clamp(uv+vec2(cos(a),sin(a))*pixel*(2.4+float(j)*1.85),pixel,1.-pixel);
    vec2 b2=clamp(uv+vec2(cos(a+.3),sin(a+.3))*pixel*(7.0+float(j)*2.9),pixel,1.-pixel);
    vec3 ring1=texture2D(frame,b1).rgb;
    vec3 ring2=texture2D(frame,b2).rgb;
    bloom+=max(ring1-1.18,0.)*.82+max(ring2-1.45,0.)*.48;
  }
  col+=bloom*(.040+.016*uNosPulse)*uBloom;

  // 8. AgX-Inspired Chroma-Preserving Filmic Tone Mapping + 3-Way Color Grading + Micro-Contrast
  col*=1.-.22*dot(c*1.55,c*1.55);
  col*=uGradeGain*brightness;
  // Soft highlight desaturation inset (prevents oversaturated neon channels clipping to orange/yellow)
  float maxC=max(col.r,max(col.g,col.b));
  float lumPre=dot(col,vec3(.2126,.7152,.0722));
  vec3 insetCol=mix(col,vec3(lumPre),smoothstep(1.2,4.8,maxC)*.22);
  col=(insetCol*(2.51*insetCol+.03))/(insetCol*(2.43*insetCol+.59)+.14);
  col=clamp(col,0.,1.);
  // 3-Way Split-Tone Lift/Shadows/Highlights & S-Curve Contrast Grading
  float lum=dot(col,vec3(.2126,.7152,.0722));
  vec3 splitShade=mix(uGradeSplitCool,uGradeSplitWarm,smoothstep(.14,.86,lum));
  col=mix(col,col*(.55+.90*splitShade),uGradeSplitAmt);
  col=clamp(col+uGradeLift*(1.-lum),0.,1.);
  col=clamp(mix(col,col*col*(3.-2.*col),clamp(uGradeContrast-1.,0.,.35)),0.,1.);
  col=clamp(mix(vec3(dot(col,vec3(.2126,.7152,.0722))),col,1.10*saturation),0.,1.);
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
  gl_FragColor.rgb+=(grain-.5)*.0065;
}`

function fx(renderer) {
  const target = new T.WebGLRenderTarget(1, 1, {
    type: renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
    depthTexture: new T.DepthTexture(1, 1),
    samples: 0,
  })
  const post = new T.Scene(),
    ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const oldVP = [new T.Matrix4(), new T.Matrix4()]
  const cssSize = new T.Vector2(),
    bufSize = new T.Vector2()
  const u = {
    frame: { value: target.texture },
    depthTex: { value: target.depthTexture },
    vp: { value: new T.Matrix4() },
    invVP: { value: new T.Matrix4() },
    oldVP: { value: new T.Matrix4() },
    eye: { value: V() },
    pixel: { value: new T.Vector2() },
    motion: { value: 0 },
    brightness: { value: 1 },
    saturation: { value: 1 },
    uAo: { value: 0.72 },
    uSsr: { value: 0.65 },
    uGodRay: { value: 0.72 },
    uDof: { value: 0.45 },
    uBloom: { value: 1.0 },
    uFocusDist: { value: 6.0 },
    uWetness: { value: 0.0 },
    uNosPulse: { value: 0.0 },
    uSunUV: { value: new T.Vector2(0.5, 0.5) },
    uSunTint: { value: new T.Color(1.0, 0.55, 0.24) },
    uSunVis: { value: 0.0 },
    uPov: { value: 0.0 },
    uTime: { value: 0.0 },
    uGradeLift: { value: new T.Vector3(0.002, 0.004, 0.012) },
    uGradeGain: { value: new T.Vector3(1.055, 1.008, 0.968) },
    uGradeSplitCool: { value: new T.Vector3(0.04, 0.14, 0.28) },
    uGradeSplitWarm: { value: new T.Vector3(1.0, 0.72, 0.42) },
    uGradeContrast: { value: 1.08 },
    uGradeSplitAmt: { value: 0.22 },
  }
  mesh(
    post,
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: u,
      vertexShader: 'varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: postFX,
    }),
  )
  return (scene, cam, opts, motion, graphics, splitRect = null) => {
    u.brightness.value = graphics.brightness / 100
    u.saturation.value = graphics.saturation / 100
    u.uAo.value = opts.ao
    u.uSsr.value = opts.ssr
    u.uGodRay.value = opts.godRay
    u.uDof.value = opts.dof
    u.uBloom.value = opts.bloom
    u.uFocusDist.value = opts.focusDist
    u.uWetness.value = opts.wetness
    u.uNosPulse.value = opts.nosPulse
    u.uSunUV.value.copy(opts.sunUV)
    u.uSunTint.value.copy(opts.sunTint)
    u.uSunVis.value = opts.sunVis
    u.uPov.value = opts.pov || 0
    u.uTime.value = opts.time || 0
    if (opts.grade) {
      u.uGradeLift.value.set(...opts.grade.lift)
      u.uGradeGain.value.set(...opts.grade.gain)
      u.uGradeSplitCool.value.set(...opts.grade.splitCool)
      u.uGradeSplitWarm.value.set(...opts.grade.splitWarm)
      u.uGradeContrast.value = opts.grade.contrast
      u.uGradeSplitAmt.value = opts.grade.splitAmt
    }
    renderer.getSize(cssSize)
    renderer.getDrawingBufferSize(bufSize)
    const cssW = Math.max(1, cssSize.x),
      cssH = Math.max(1, cssSize.y)
    const bufW = Math.max(1, bufSize.x),
      bufH = Math.max(1, bufSize.y)
    const slot = splitRect ? splitRect.slot : 0
    const vpY = splitRect ? splitRect.vpY : 0,
      vpH = splitRect ? splitRect.vpH : cssH
    const rtH = splitRect ? splitRect.rtH : bufH
    opts.onBeforeRender?.(rtH)
    target.setSize(bufW, Math.max(1, rtH))
    u.pixel.value.set(1 / bufW, 1 / Math.max(1, rtH))
    u.oldVP.value.copy(oldVP[slot])
    u.motion.value = motion
    u.vp.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    oldVP[slot].copy(u.vp.value)
    u.invVP.value.copy(u.vp.value).invert()
    u.eye.value.copy(cam.position)
    renderer.setScissorTest(false)
    renderer.setViewport(0, 0, cssW, cssH)
    renderer.setRenderTarget(target)
    renderer.render(scene, cam)
    renderer.setRenderTarget(null)
    if (splitRect) {
      renderer.setViewport(0, vpY, cssW, vpH)
      renderer.setScissor(0, vpY, cssW, vpH)
      renderer.setScissorTest(true)
    } else {
      renderer.setViewport(0, 0, cssW, cssH)
    }
    renderer.render(post, ortho)
    if (splitRect) {
      renderer.setScissorTest(false)
      renderer.setViewport(0, 0, cssW, cssH)
    }
  }
}

function atmosphere(scene) {
  // Camera-anchored 3D slanted rain streaks + golden ambient dust/mist motes
  const rainCount = 720
  const rainPos = new Float32Array(rainCount * 6)
  const rainGeo = new T.BufferGeometry()
  const rainAttr = new T.BufferAttribute(rainPos, 3)
  rainGeo.setAttribute('position', rainAttr)
  const rainMat = new T.LineBasicMaterial({ color: 0xc2d8ee, transparent: true, opacity: 0.44, depthWrite: false })
  const rainLines = new T.LineSegments(rainGeo, rainMat)
  rainLines.frustumCulled = false
  rainLines.visible = false
  scene.add(rainLines)
  const rainSeeds = Array.from({ length: rainCount }, (_, i) => [
    ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 - 0.5,
    ((Math.sin(i * 78.233) * 19341.221) % 1 + 1) % 1,
    ((Math.sin(i * 39.425) * 65421.117) % 1 + 1) % 1 - 0.5,
    0.7 + (i % 5) * 0.14,
  ])

  const dustCount = 240
  const dustPos = new Float32Array(dustCount * 3)
  const dustGeo = new T.BufferGeometry()
  const dustAttr = new T.BufferAttribute(dustPos, 3)
  dustGeo.setAttribute('position', dustAttr)
  const dustTex = paint(32, 32, (c) => {
    const g = c.createRadialGradient(16, 16, 1, 16, 16, 15)
    g.addColorStop(0, 'rgba(255,244,220,0.9)')
    g.addColorStop(1, 'rgba(255,244,220,0)')
    c.fillStyle = g
    c.fillRect(0, 0, 32, 32)
  })
  const dustMat = new T.PointsMaterial({
    size: 0.09,
    map: dustTex,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  const dustPts = new T.Points(dustGeo, dustMat)
  dustPts.frustumCulled = false
  scene.add(dustPts)
  const dustSeeds = Array.from({ length: dustCount }, (_, i) => [
    ((Math.sin(i * 91.1) * 29311.3) % 1 + 1) % 1 - 0.5,
    ((Math.sin(i * 47.7) * 51234.7) % 1 + 1) % 1,
    ((Math.sin(i * 23.3) * 14921.9) % 1 + 1) % 1 - 0.5,
  ])

  return (camPos, now, env) => {
    const rAmt = env.rain || 0
    rainLines.visible = rAmt > 0.05
    if (rainLines.visible) {
      rainMat.opacity = 0.44 * rAmt
      const span = 26,
        height = 14
      for (let i = 0; i < rainCount; i++) {
        const [sx, sy, sz, spd] = rainSeeds[i]
        const y = height - (((now * 16 * spd + sy * height) % height) + height) % height
        const x = camPos.x + sx * span + Math.sin(now * 1.4) * 0.4
        const z = camPos.z + sz * span
        const base = i * 6
        rainPos[base] = x
        rainPos[base + 1] = y
        rainPos[base + 2] = z
        rainPos[base + 3] = x - 0.14 * env.wind
        rainPos[base + 4] = y - 0.62
        rainPos[base + 5] = z - 0.08 * env.wind
      }
      rainAttr.needsUpdate = true
    }
    dustPts.visible = rAmt < 0.6
    if (dustPts.visible) {
      dustMat.opacity = (0.30 + (env.fogDensity > 0.005 ? 0.18 : 0)) * (1 - rAmt) * (1 - env.night * 0.45)
      dustMat.color.setRGB(...env.sunCol)
      for (let i = 0; i < dustCount; i++) {
        const [sx, sy, sz] = dustSeeds[i]
        const b = i * 3
        dustPos[b] = camPos.x + sx * 24 + Math.sin(now * 0.4 + i) * 0.55
        dustPos[b + 1] = 0.4 + sy * 6.5 + Math.cos(now * 0.6 + i * 1.3) * 0.28
        dustPos[b + 2] = camPos.z + sz * 24 + Math.cos(now * 0.35 + i) * 0.55
      }
      dustAttr.needsUpdate = true
    }
  }
}
function spray(scene) {
  const geo = new T.BufferGeometry(),
    n = 16 * 98
  const pos = new T.BufferAttribute(new Float32Array(n * 3), 3)
  const col = new T.BufferAttribute(new Float32Array(n * 3), 3)
  geo.setAttribute('position', pos)
  geo.setAttribute('color', col)
  const drop = paint(64, 64, (c) => {
    c.fillStyle = '#fff'
    c.beginPath()
    c.ellipse(32, 32, 18, 30, 0.4, 0, Math.PI * 2)
    c.fill()
  })
  const dust = new T.Points(
    geo,
    new T.PointsMaterial({
      size: 0.022,
      map: drop,
      transparent: true,
      opacity: 0.34,
      vertexColors: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  dust.frustumCulled = false
  scene.add(dust)
  const hue = new T.Color()
  return (riders, now, wetness = 0) => {
    let c = 0
    for (const p of riders) {
      if (p.speed < 2) continue
      const nosOn = Boolean(p.nos)
      const nosPow = p.nosCorner ? 0.65 : 1
      const wetBoost = Math.round(wetness * 28)
      const amount = nosOn ? (p.nosCorner ? 52 : 84) : Math.min(92, Math.ceil(16 + Math.abs(p.side) * 5) + wetBoost)
      hue.set(nosOn ? gifts[p.nos].color : wetness > 0.3 ? 0xc4ddf2 : 0xa4bcd5)
      for (let i = 0; i < amount; i++) {
        const u = (now * 2.8 + i * 0.61803) % 1,
          v = Math.sin(i * 52.2)
        const t = track(p.d - 1.4 - p.speed * u * (nosOn ? 0.22 * nosPow : 0.102 + wetness * 0.06), p.side + v * (0.08 + u * (0.41 + wetness * 0.14)))
        pos.setXYZ(
          c,
          t.x,
          0.046 + (nosOn ? 0.54 * nosPow : 0.32 + wetness * 0.24) * 4 * u * (1 - u) * (0.64 + 0.34 * Math.cos(i * 17)),
          t.z,
        )
        const bright = (1 - u) * (nosOn ? 3 * nosPow : 0.87 + wetness * 0.42)
        col.setXYZ(c++, hue.r * bright, hue.g * bright, hue.b * bright)
      }
      if (p.rub > 0.08) {
        const dir = p.rubDir || 1
        for (let i = 0; i < 14; i++) {
          const u = (now * 4.9 + i * 0.417) % 1
          const t = track(p.d - 0.68 - u * 0.72, p.side + dir * (0.24 + u * 0.36 * (0.5 + Math.sin(i * 9) * 0.5)))
          pos.setXYZ(c, t.x, 0.18 + Math.sin(u * Math.PI) * (0.28 + 0.14 * Math.cos(i * 13)), t.z)
          const flare = (1 - u) * 3.4 * p.rub
          col.setXYZ(c++, flare, 0.62 * flare, 0.14 * flare)
        }
      }
    }
    geo.setDrawRange(0, c)
    pos.needsUpdate = col.needsUpdate = true
  }
}
function tireSmoke(scene) {
  const MAX = 1400
  const geo = new T.BufferGeometry()
  const posArr = new Float32Array(MAX * 3)
  const colArr = new Float32Array(MAX * 3)
  const sizeArr = new Float32Array(MAX)
  const alphaArr = new Float32Array(MAX)
  const rotArr = new Float32Array(MAX)

  const posAttr = new T.BufferAttribute(posArr, 3)
  const colAttr = new T.BufferAttribute(colArr, 3)
  const sizeAttr = new T.BufferAttribute(sizeArr, 1)
  const alphaAttr = new T.BufferAttribute(alphaArr, 1)
  const rotAttr = new T.BufferAttribute(rotArr, 1)
  for (const attr of [posAttr, colAttr, sizeAttr, alphaAttr, rotAttr]) attr.setUsage(T.DynamicDrawUsage)

  geo.setAttribute('position', posAttr)
  geo.setAttribute('aColor', colAttr)
  geo.setAttribute('aSize', sizeAttr)
  geo.setAttribute('aAlpha', alphaAttr)
  geo.setAttribute('aRot', rotAttr)

  // Multi-lobe elliptical wispy organic smoke puff texture (soft & airy rather than heavy opaque clouds)
  const smokeTex = paint(256, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h)
    const blobs = [
      [126, 128, 84, 0.28],
      [92, 118, 64, 0.21],
      [164, 134, 62, 0.19],
      [114, 92, 52, 0.16],
      [146, 160, 50, 0.15],
      [74, 146, 44, 0.12],
      [182, 108, 42, 0.10],
      [134, 68, 36, 0.08],
    ]
    for (const [bx, by, br, a] of blobs) {
      const g = c.createRadialGradient(bx, by, br * 0.08, bx, by, br)
      g.addColorStop(0, `rgba(255,255,255,${a})`)
      g.addColorStop(0.45, `rgba(244,248,255,${a * 0.46})`)
      g.addColorStop(0.78, `rgba(238,244,252,${a * 0.12})`)
      g.addColorStop(1, 'rgba(238,244,252,0)')
      c.fillStyle = g
      c.beginPath()
      c.arc(bx, by, br, 0, Math.PI * 2)
      c.fill()
    }
  })

  const smokeMat = new T.ShaderMaterial({
    uniforms: {
      uMap: { value: smokeTex },
      uBufH: { value: 720 },
    },
    transparent: true,
    depthWrite: false,
    blending: T.NormalBlending,
    vertexShader: `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      attribute float aRot;
      uniform float uBufH;
      varying vec3 vCol;
      varying float vAlpha;
      varying float vRot;
      void main() {
        vCol = aColor;
        vAlpha = aAlpha;
        vRot = aRot;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        float fovScale = projectionMatrix[1][1] * 0.5 * uBufH;
        gl_PointSize = clamp((aSize * fovScale) / max(0.35, -mvPos.z), 1.5, 220.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying vec3 vCol;
      varying float vAlpha;
      varying float vRot;
      void main() {
        if (vAlpha <= 0.004) discard;
        vec2 p = gl_PointCoord - 0.5;
        float c = cos(vRot), s = sin(vRot);
        vec2 uv = vec2(p.x * c - p.y * s, p.x * s + p.y * c) * vec2(0.88, 1.18) + 0.5;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
        vec4 tex = texture2D(uMap, uv);
        float swirl = 0.84 + 0.16 * sin(uv.x * 16.0 + uv.y * 12.0 + vRot * 2.0);
        float a = tex.a * swirl * vAlpha;
        if (a <= 0.004) discard;
        gl_FragColor = vec4(vCol * tex.rgb, a);
      }
    `,
  })

  const pts = new T.Points(geo, smokeMat)
  pts.frustumCulled = false
  pts.renderOrder = 3
  scene.add(pts)

  const age = new Float32Array(MAX)
  const life = new Float32Array(MAX)
  const vx = new Float32Array(MAX)
  const vy = new Float32Array(MAX)
  const vz = new Float32Array(MAX)
  const vRot = new Float32Array(MAX)
  const s0 = new Float32Array(MAX)
  const s1 = new Float32Array(MAX)
  const baseA = new Float32Array(MAX)
  const active = new Uint8Array(MAX)

  let cursor = 0
  let seed = 31337
  let prevRaceTime = 0
  const emitCarry = new Map()
  const rand = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }

  const spawn = (px, py, pz, velX, velY, velZ, startSz, endSz, maxLife, opacity, r, g, b) => {
    const i = cursor
    cursor = (cursor + 1) % MAX
    active[i] = 1
    age[i] = 0
    life[i] = maxLife
    posArr[i * 3] = px
    posArr[i * 3 + 1] = py
    posArr[i * 3 + 2] = pz
    vx[i] = velX
    vy[i] = velY
    vz[i] = velZ
    s0[i] = startSz
    s1[i] = endSz
    sizeArr[i] = startSz
    baseA[i] = opacity
    alphaArr[i] = opacity * 0.25
    rotArr[i] = rand() * Math.PI * 2
    vRot[i] = (rand() - 0.5) * 2.8
    colArr[i * 3] = r
    colArr[i * 3 + 1] = g
    colArr[i * 3 + 2] = b
  }

  const reset = () => {
    active.fill(0)
    emitCarry.clear()
    geo.setDrawRange(0, 0)
  }

  return {
    setViewportHeight(h) {
      smokeMat.uniforms.uBufH.value = Math.max(1, h)
    },
    step(riders, raceTime, now, dt, env) {
      if (raceTime < prevRaceTime) reset()
      prevRaceTime = raceTime
      const simDt = dt > 0 ? clamp(dt, 0.001, 0.05) : 0
      const windX = (env?.wind || 1) * 0.55

      // 1. Advance active particles with buoyant turbulent drag & cloud expansion
      for (let i = 0; i < MAX; i++) {
        if (!active[i]) continue
        if (simDt > 0) {
          age[i] += simDt
          if (age[i] >= life[i]) {
            active[i] = 0
            alphaArr[i] = 0
            continue
          }
          const t = age[i] / life[i]
          const drag = Math.exp(-2.85 * simDt)
          vx[i] = (vx[i] + windX * 0.28 * simDt) * drag
          vy[i] = vy[i] * Math.exp(-1.9 * simDt) + 0.22 * simDt
          vz[i] = (vz[i] - windX * 0.16 * simDt) * drag
          posArr[i * 3] += vx[i] * simDt
          posArr[i * 3 + 1] = Math.max(0.05, posArr[i * 3 + 1] + vy[i] * simDt)
          posArr[i * 3 + 2] += vz[i] * simDt
          rotArr[i] += vRot[i] * simDt
          // Expand quickly off asphalt, swell into soft turbulent plume
          const grow = 1 - Math.pow(1 - t, 2.1)
          sizeArr[i] = s0[i] + (s1[i] - s0[i]) * grow
          const fadeIn = Math.min(1, t * 6.5)
          const fadeOut = Math.pow(1 - t, 1.45)
          alphaArr[i] = baseA[i] * fadeIn * fadeOut
        }
      }

      // 2. Emit physics-driven tire smoke when accelerating hard OR braking heavily
      if (simDt > 0 && riders.length) {
        const wet = env?.wetness || 0
        const night = env?.night || 0
        const [sr, sg, sb] = env?.sunCol || [1, 0.9, 0.8]
        // Ambient-lit natural rubber smoke tone (warm sunlit white at day/dusk, illuminated silver-slate at night)
        const baseLum = mixNum(0.88, 0.44, night)
        const tintR = clamp(baseLum * (0.72 + sr * 0.28), 0.25, 1.05)
        const tintG = clamp(baseLum * (0.72 + sg * 0.28), 0.26, 1.02)
        const tintB = clamp(baseLum * (0.75 + sb * 0.28) + night * 0.08, 0.30, 1.08)

        const seen = new Set()
        for (const p of riders) {
          seen.add(p.id)
          if (p.finish != null) continue
          const acc = p.acc || 0
          const spd = p.speed || 0
          const wheelie = p.wheelie || 0
          const nos = p.nos && gifts[p.nos]

          // Trigger A: Hard acceleration / launch burnout / wheelie / subtle NOS wisp (steady cruising emits zero smoke)
          const launchSurge = spd < 11 && acc > 3.15 ? clamp((acc - 2.95) / 4.2, 0.16, 0.65) : 0
          const hardAccel = acc > 3.85 ? clamp((acc - 3.85) / 4.2, 0, 0.52) : 0
          const nosPull = nos && !p.nosCorner && acc > 1.7 ? clamp(0.16 + (acc - 1.7) / 7.5, 0.16, 0.48) : 0
          const accelIntensity = clamp(Math.max(launchSurge, hardAccel, nosPull, wheelie * 0.55), 0, 1)

          // Trigger B: Sharp threshold braking lockup
          const brakeIntensity = acc < -2.15 && spd > 5.2 ? clamp((-acc - 2.05) / 3.2, 0.16, 0.68) : 0

          // Trigger C: Heavy corner scrub
          const driftIntensity = Math.abs(p.lean || 0) > 0.74 && spd > 18 ? clamp((Math.abs(p.lean) - 0.74) * 1.1, 0, 0.25) : 0

          const total = Math.max(accelIntensity, brakeIntensity, driftIntensity)
          if (total <= 0.04) continue

          const prev = emitCarry.get(p.id) || 0
          const rate = 34 + total * 56
          let budget = prev + rate * simDt
          const maxPerFrame = 5
          const stepDist = spd * simDt
          let emitted = 0
          const batchCount = Math.min(maxPerFrame, Math.floor(budget))

          while (budget >= 1 && emitted < maxPerFrame) {
            budget -= 1
            emitted++
            const frac = batchCount > 1 ? (emitted - rand() * 0.7) / batchCount : 0
            const trailBack = frac * Math.min(stepDist * 1.15, 0.95)
            const rTrack = track(p.d - 1.41 - trailBack, p.side)
            const fwdX = -Math.sin(rTrack.yaw)
            const fwdZ = -Math.cos(rTrack.yaw)
            const rightX = Math.cos(rTrack.yaw)
            const rightZ = -Math.sin(rTrack.yaw)

            if (brakeIntensity >= accelIntensity && brakeIntensity > 0.05) {
              const useFront = brakeIntensity > 0.34 && rand() < 0.45
              const tirePt = useFront ? track(p.d - 0.14 - trailBack, p.side) : rTrack
              const lateralJitter = (rand() - 0.5) * 0.18
              const wakeBack = -Math.min(2.6, spd * 0.08 + 0.5 + rand() * 0.9)
              const driftSpread = (p.drift || 0) * 0.18 + (rand() - 0.5) * 0.75
              const upVel = 0.28 + brakeIntensity * 0.42 + rand() * 0.24
              const tone = 0.94 + rand() * 0.08 - wet * 0.06
              spawn(
                tirePt.x + rightX * lateralJitter,
                0.05 + rand() * 0.04,
                tirePt.z + rightZ * lateralJitter,
                fwdX * wakeBack + rightX * driftSpread,
                upVel,
                fwdZ * wakeBack + rightZ * driftSpread,
                0.08 + rand() * 0.06,
                0.34 + brakeIntensity * 0.26 + rand() * 0.14,
                0.40 + brakeIntensity * 0.24 + rand() * 0.14,
                (0.11 + brakeIntensity * 0.14) * (1 - wet * 0.25),
                tintR * tone,
                tintG * tone,
                tintB * Math.min(1.08, tone + 0.03),
              )
            } else if (accelIntensity > 0.05 || driftIntensity > 0.05) {
              const lateralJitter = (rand() - 0.5) * 0.18
              const rearJet = -(0.95 + spd * 0.08 + accelIntensity * 1.3 + rand() * 0.8)
              const sideSpread = (rand() - 0.5) * 0.78
              const upVel = 0.26 + accelIntensity * 0.42 + rand() * 0.22
              const tone = 0.88 + rand() * 0.12
              let rC = tintR * tone,
                gC = tintG * tone,
                bC = tintB * tone
              if (nos && rand() < 0.20) {
                const gc = new T.Color(nos.color)
                rC = rC * 0.82 + gc.r * 0.18
                gC = gC * 0.82 + gc.g * 0.18
                bC = bC * 0.82 + gc.b * 0.18
              }
              spawn(
                rTrack.x + rightX * lateralJitter,
                0.05 + rand() * 0.04,
                rTrack.z + rightZ * lateralJitter,
                fwdX * rearJet + rightX * sideSpread,
                upVel,
                fwdZ * rearJet + rightZ * sideSpread,
                0.08 + rand() * 0.06,
                0.36 + accelIntensity * 0.26 + rand() * 0.14,
                0.38 + accelIntensity * 0.22 + rand() * 0.12,
                (0.09 + accelIntensity * 0.13) * (1 - wet * 0.22),
                rC,
                gC,
                bC,
              )
            }
          }
          emitCarry.set(p.id, Math.min(2, budget))
        }
        for (const id of emitCarry.keys()) if (!seen.has(id)) emitCarry.delete(id)
      }

      geo.setDrawRange(0, MAX)
      posAttr.needsUpdate = colAttr.needsUpdate = sizeAttr.needsUpdate = alphaAttr.needsUpdate = rotAttr.needsUpdate = true
    },
    reset,
  }
}
function mixNum(a, b, t) {
  return a + (b - a) * t
}
function skidTracks(scene) {
  const MAX = 1400
  const geo = new T.BufferGeometry()
  const pos = new Float32Array(MAX * 6 * 3)
  const attr = new T.BufferAttribute(pos, 3)
  geo.setAttribute('position', attr)
  const strip = new T.Mesh(
    geo,
    basic(0x0b0e14, {
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  )
  strip.frustumCulled = false
  scene.add(strip)
  let slot = 0,
    prevRaceTime = 0
  const prev = new Map()
  const reset = () => {
    pos.fill(0)
    prev.clear()
    attr.needsUpdate = true
  }
  return (riders, raceTime, paused) => {
    if (raceTime < prevRaceTime) reset()
    prevRaceTime = raceTime
    if (paused) return
    let dirty = false
    const seen = new Set()
    for (const p of riders) {
      seen.add(p.id)
      const braking = p.acc < -0.55 && p.speed > 2.5
      if (!braking) {
        prev.delete(p.id)
        continue
      }
      const pt = track(p.d - 1.356, p.side)
      const last = prev.get(p.id)
      if (last) {
        const dx = pt.x - last.x,
          dz = pt.z - last.z
        const len = Math.hypot(dx, dz)
        if (len > 0.05 && len < 4) {
          const nx = (-dz / len) * 0.045,
            nz = (dx / len) * 0.045
          const base = slot * 18
          pos.set(
            [
              last.x - nx, 0.015, last.z - nz,
              last.x + nx, 0.015, last.z + nz,
              pt.x - nx, 0.015, pt.z - nz,
              pt.x - nx, 0.015, pt.z - nz,
              last.x + nx, 0.015, last.z + nz,
              pt.x + nx, 0.015, pt.z + nz,
            ],
            base,
          )
          slot = (slot + 1) % MAX
          dirty = true
        }
      }
      prev.set(p.id, { x: pt.x, z: pt.z })
    }
    for (const id of prev.keys()) if (!seen.has(id)) prev.delete(id)
    if (dirty) attr.needsUpdate = true
  }
}
function awards(scene) {
  const stage = new T.Group()
  const localAnchors = []
  const center = track(Math.round(arenaLap('A') * 0.09))
  stage.position.set(center.x, 0, center.z)
  stage.rotation.y = center.yaw
  scene.add(stage)

  const carbonDeckMat = new T.MeshPhysicalMaterial({
    color: 0x10141c,
    metalness: 0.58,
    roughness: 0.24,
    clearcoat: 0.92,
    clearcoatRoughness: 0.12,
  })
  const brushedSteel = new T.MeshPhysicalMaterial({
    color: 0x8e99a8,
    metalness: 0.88,
    roughness: 0.26,
    clearcoat: 0.35,
  })
  const goldMat = new T.MeshPhysicalMaterial({
    color: 0xffd23f,
    metalness: 0.96,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  })

  // Two-tier grand championship dais with reflective top plate + dual emerald/violet LED rims
  const lowerDais = mesh(stage, box, std(0x0c0f15, { metalness: 0.45, roughness: 0.42 }), 0, 0.055, 0.12)
  lowerDais.scale.set(5.5, 0.11, 2.75)
  lowerDais.receiveShadow = true
  const lowerRim = mesh(stage, box, basic(new T.Color(0.51, 0.37, 0.91).multiplyScalar(1.5)), 0, 0.09, 1.505)
  lowerRim.scale.set(5.52, 0.026, 0.03)

  const upperDais = mesh(stage, box, carbonDeckMat, 0, 0.145, 0.06)
  upperDais.scale.set(4.95, 0.09, 2.38)
  upperDais.receiveShadow = true
  const upperRim = mesh(stage, box, basic(new T.Color(0.22, 0.74, 0.42).multiplyScalar(1.9)), 0, 0.192, 1.26)
  upperRim.scale.set(4.98, 0.028, 0.035)
  for (const sx of [-2.49, 2.49]) {
    const sideRim = mesh(stage, box, basic(new T.Color(0.22, 0.74, 0.42).multiplyScalar(1.5)), sx, 0.192, 0.06)
    sideRim.scale.set(0.03, 0.028, 2.4)
  }

  // Championship LED Media Backdrop + Steel Arch Truss + Angled Side Wing Panels
  const backWall = mesh(stage, box, std(0x0c1018, { metalness: 0.5, roughness: 0.36 }), 0, 1.76, -0.92)
  backWall.scale.set(4.65, 3.25, 0.16)
  backWall.castShadow = backWall.receiveShadow = true

  const mediaTex = paint(1024, 512, (c, w, h) => {
    const bg = c.createLinearGradient(0, 0, 0, h)
    bg.addColorStop(0, '#090d14')
    bg.addColorStop(0.55, '#0f1724')
    bg.addColorStop(1, '#080b10')
    c.fillStyle = bg
    c.fillRect(0, 0, w, h)
    // Dynamic championship diagonal energy beams
    c.save()
    c.globalAlpha = 0.22
    const g1 = c.createLinearGradient(0, 0, w, h)
    g1.addColorStop(0, '#37BD6B')
    g1.addColorStop(0.5, '#835FE8')
    g1.addColorStop(1, '#FFC529')
    c.fillStyle = g1
    for (let i = -2; i < 8; i++) {
      c.beginPath()
      c.moveTo(i * 170, h)
      c.lineTo(i * 170 + 70, h)
      c.lineTo(i * 170 + 230, 0)
      c.lineTo(i * 170 + 160, 0)
      c.closePath()
      c.fill()
    }
    c.restore()
    // Checkered racing edges left & right
    for (let r = 0; r < 14; r++) {
      for (let col = 0; col < 3; col++) {
        c.fillStyle = (r + col) % 2 ? '#37BD6B' : '#0B0D10'
        c.fillRect(col * 28, r * 38, 28, 38)
        c.fillRect(w - (col + 1) * 28, r * 38, 28, 38)
      }
    }
    // Top gold crown hairline & bottom emerald glow bar
    c.fillStyle = '#FFC529'
    c.fillRect(84, 24, w - 168, 8)
    c.fillStyle = '#37BD6B'
    c.fillRect(84, h - 22, w - 168, 12)
    // Crisp Championship typography
    c.textAlign = 'center'
    c.fillStyle = '#FFC529'
    c.font = 'italic 800 38px Barlow, Arial, sans-serif'
    c.fillText('★  GRAND PODIUM · SKUTERRAN  ★', w / 2, 92)
    c.fillStyle = '#FEFFFF'
    c.font = 'italic 900 132px Barlow, Arial, sans-serif'
    c.fillText('SKUTERRAN', w / 2, 224)
    c.fillStyle = '#37BD6B'
    c.font = 'italic 800 36px Barlow, Arial, sans-serif'
    c.fillText('CHAMPIONS', w / 2, 280)
  })
  mesh(
    stage,
    new T.PlaneGeometry(4.42, 2.28),
    std(0xffffff, {
      map: mediaTex,
      emissiveMap: mediaTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.42,
      roughness: 0.28,
      metalness: 0.12,
    }),
    0,
    2.14,
    -0.83,
  )

  // Overhead steel lighting truss + 5 championship stage floodlights + side vertical neon pillars
  const topTruss = mesh(stage, box, brushedSteel, 0, 3.44, -0.74)
  topTruss.scale.set(5.1, 0.16, 0.44)
  for (const px of [-2.36, 2.36]) {
    const col = mesh(stage, box, brushedSteel, px, 1.76, -0.84)
    col.scale.set(0.16, 3.42, 0.22)
    const neonCol = mesh(stage, box, basic(new T.Color(0.22, 0.74, 0.42).multiplyScalar(2.1)), px * 0.96, 1.78, -0.72)
    neonCol.scale.set(0.04, 3.12, 0.04)
    // Angled side architectural wing panels framing the podium
    const wing = new T.Group()
    wing.position.set(px * 1.13, 1.48, -0.58)
    wing.rotation.y = px < 0 ? 0.36 : -0.36
    const wPanel = mesh(wing, box, std(0x131823, { metalness: 0.55, roughness: 0.32 }), 0, 0, 0)
    wPanel.scale.set(0.82, 2.68, 0.1)
    const wLed = mesh(wing, box, basic(new T.Color(1.0, 0.78, 0.18).multiplyScalar(1.8)), 0, 1.32, 0.055)
    wLed.scale.set(0.76, 0.04, 0.03)
    stage.add(wing)
  }

  // Stage spotlight housings + Fresnel volumetric light cones aimed at winners
  const spotCones = []
  const coneGeo = new T.CylinderGeometry(0.14, 0.95, 3.4, 18, 1, true)
  for (const [idx, lx] of [-1.75, -0.88, 0, 0.88, 1.75].entries()) {
    const housing = mesh(stage, box, std(0x1a1f29, { metalness: 0.7, roughness: 0.3 }), lx, 3.32, -0.56)
    housing.scale.set(0.22, 0.14, 0.24)
    const lampColor = idx === 2 ? new T.Color(1.0, 0.85, 0.32) : idx % 2 === 0 ? new T.Color(0.25, 0.88, 0.52) : new T.Color(0.62, 0.48, 1.0)
    const bulb = mesh(stage, box, basic(lampColor.clone().multiplyScalar(2.8)), lx, 3.24, -0.56)
    bulb.scale.set(0.16, 0.04, 0.16)
    if (idx === 0 || idx === 2 || idx === 4) {
      const coneMat = createVolumetricBeamMaterial({ color: lampColor, intensity: 0.12, softness: 1.5, vertexColors: false })
      const cone = mesh(stage, coneGeo, coneMat, lx * 0.78, 1.72, -0.05)
      cone.rotation.x = 0.22
      cone.rotation.z = lx * 0.09
      spotCones.push({ cone, mat: coneMat, phase: idx * 1.1 })
    }
  }

  // Sculpted Gold Championship Cup Trophy resting proudly beside the 1st-place numeral (never obscuring "1")
  const trophy = new T.Group()
  trophy.position.set(0.52, 0.19, 0.88)
  trophy.scale.setScalar(0.84)
  stage.add(trophy)
  mesh(trophy, new T.CylinderGeometry(0.17, 0.20, 0.12, 16), std(0x121620, { metalness: 0.65, roughness: 0.24 }), 0, 0.06, 0)
  mesh(trophy, new T.CylinderGeometry(0.055, 0.08, 0.22, 14), goldMat, 0, 0.22, 0)
  mesh(trophy, new T.CylinderGeometry(0.18, 0.085, 0.26, 20), goldMat, 0, 0.44, 0)
  const rimTorus = mesh(trophy, new T.TorusGeometry(0.18, 0.018, 10, 24), goldMat, 0, 0.57, 0)
  rimTorus.rotation.x = Math.PI / 2
  for (const s of [-1, 1]) {
    const handle = mesh(trophy, new T.TorusGeometry(0.085, 0.014, 8, 16, Math.PI), goldMat, s * 0.16, 0.44, 0)
    handle.rotation.z = s < 0 ? Math.PI * 0.5 : -Math.PI * 0.5
  }

  // Dedicated stage key light illuminating winners & gold trophy even at Night / Rain
  const stageKey = new T.PointLight(0xffe2b0, 0, 14, 1.5)
  stageKey.position.set(0, 3.2, 1.9)
  stage.add(stageKey)

  // Sculpted 3-tier Championship Podium Pedestals (1st Gold, 2nd Silver, 3rd Bronze)
  const blocks = [0, -1.34, 1.34].map((x, i) => {
    const group = new T.Group(),
      h = [1.06, 0.74, 0.56][i]
    group.position.set(x, 0.19, 0.02)
    stage.add(group)
    const color = [0xffcf29, 0xd4e0f0, 0xe89555][i]
    // Plinth foot collar + main obsidian body + recessed front metallic plate
    const foot = mesh(group, box, std(0x0c0f16, { metalness: 0.65, roughness: 0.3 }), 0, 0.04, 0)
    foot.scale.set(1.26, 0.08, 1.24)
    const base = mesh(group, box, carbonDeckMat, 0, h / 2, 0)
    base.scale.set(1.18, h, 1.14)
    base.castShadow = base.receiveShadow = true
    const cap = mesh(group, box, brushedSteel, 0, h - 0.022, 0)
    cap.scale.set(1.24, 0.044, 1.20)
    const rail = mesh(
      group,
      box,
      std(color, { metalness: 0.82, roughness: 0.18, emissive: color, emissiveIntensity: 0.55 }),
      0,
      h - 0.056,
      0.01,
    )
    rail.scale.set(1.21, 0.048, 1.18)
    const lowGlow = mesh(group, box, basic(new T.Color(color).multiplyScalar(1.35)), 0, 0.095, 0.585)
    lowGlow.scale.set(1.14, 0.024, 0.025)
    const numTex = paint(256, 256, (c) => {
      c.textAlign = 'center'
      if (i === 0) {
        c.fillStyle = '#FFE88A'
        c.font = '900 44px Barlow, Arial, sans-serif'
        c.fillText('★', 128, 56)
      }
      c.fillStyle = '#FFFFFF'
      c.font = 'italic 900 176px Barlow, Arial, sans-serif'
      c.fillText(String(i + 1), 128, i === 0 ? 216 : 196)
    })
    mesh(group, new T.PlaneGeometry(0.46, 0.46), basic(color, { map: numTex, transparent: true }), 0, h * (i === 0 ? 0.56 : 0.48), 0.58)
    localAnchors.push(V(x, 0.19 + h - 0.238, 0.02))
    return group
  })

  // 320-piece 3D Metallic Foil Confetti InstancedMesh (1 draw call!) + twin gold cold-spark fountains
  const CONFETTI_N = 320
  const confettiGeo = new T.PlaneGeometry(0.085, 0.042)
  const confettiMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.22,
    metalness: 0.72,
    side: T.DoubleSide,
    emissive: 0x222222,
    emissiveIntensity: 0.28,
  })
  const confettiMesh = new T.InstancedMesh(confettiGeo, confettiMat, CONFETTI_N)
  confettiMesh.frustumCulled = false
  stage.add(confettiMesh)
  const confettiPalette = [0xffd52e, 0x37bd6b, 0x9d75ff, 0xfeffff, 0x36d8ff, 0xff4762]
  const confettiData = []
  const dummy = new T.Object3D()
  const tmpColor = new T.Color()

  const initConfetti = () => {
    confettiData.length = 0
    for (let i = 0; i < CONFETTI_N; i++) {
      const fromLeft = i % 2 === 0
      const burst = i < 200
      const sx = burst ? (fromLeft ? -2.25 : 2.25) + (Math.random() - 0.5) * 0.25 : (Math.random() - 0.5) * 5.6
      const sy = burst ? 0.35 + Math.random() * 0.25 : 2.8 + Math.random() * 3.4
      const sz = burst ? 0.85 + (Math.random() - 0.5) * 0.3 : (Math.random() - 0.5) * 2.8
      const dirIn = fromLeft ? 1 : -1
      confettiData.push({
        x: sx,
        y: sy,
        z: sz,
        vx: burst ? dirIn * (1.2 + Math.random() * 2.8) : (Math.random() - 0.5) * 0.45,
        vy: burst ? 4.4 + Math.random() * 3.4 : -(0.55 + Math.random() * 0.65),
        vz: burst ? (Math.random() - 0.5) * 2.1 : (Math.random() - 0.5) * 0.45,
        rx: Math.random() * Math.PI * 2,
        ry: Math.random() * Math.PI * 2,
        rz: Math.random() * Math.PI * 2,
        vrx: (Math.random() - 0.5) * 10,
        vry: (Math.random() - 0.5) * 10,
        vrz: (Math.random() - 0.5) * 8,
        scale: 0.72 + Math.random() * 0.78,
        phase: Math.random() * Math.PI * 2,
      })
      tmpColor.setHex(confettiPalette[i % confettiPalette.length])
      confettiMesh.setColorAt(i, tmpColor)
    }
    if (confettiMesh.instanceColor) confettiMesh.instanceColor.needsUpdate = true
  }
  initConfetti()

  // Twin gold cold-spark pyrotechnic fountains at left/right front podium corners
  const SPARK_N = 120
  const sparkPos = new Float32Array(SPARK_N * 3)
  const sparkCol = new Float32Array(SPARK_N * 3)
  const sparkGeo = new T.BufferGeometry()
  const sparkPosAttr = new T.BufferAttribute(sparkPos, 3)
  const sparkColAttr = new T.BufferAttribute(sparkCol, 3)
  sparkGeo.setAttribute('position', sparkPosAttr)
  sparkGeo.setAttribute('color', sparkColAttr)
  const sparkTex = paint(32, 32, (c) => {
    const g = c.createRadialGradient(16, 16, 0, 16, 16, 16)
    g.addColorStop(0, 'rgba(255,255,240,1)')
    g.addColorStop(0.45, 'rgba(255,208,80,0.85)')
    g.addColorStop(1, 'rgba(255,140,20,0)')
    c.fillStyle = g
    c.fillRect(0, 0, 32, 32)
  })
  const sparkPts = new T.Points(
    sparkGeo,
    new T.PointsMaterial({
      size: 0.14,
      map: sparkTex,
      transparent: true,
      opacity: 0.92,
      vertexColors: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  sparkPts.frustumCulled = false
  stage.add(sparkPts)

  let wasActive = false
  let prevAnim = 0
  const worldTmp = V()

  return {
    stage,
    pose(winners, models, now) {
      const dt = wasActive ? clamp(now - prevAnim, 0.001, 0.05) : 0.016
      prevAnim = now
      if (!wasActive) {
        initConfetti()
        wasActive = true
      }
      stageKey.intensity = 4.2
      stage.updateMatrixWorld()
      trophy.rotation.y = Math.sin(now * 1.1) * 0.28
      for (const sc of spotCones) {
        sc.mat.uniforms.uTime.value = now
        sc.mat.uniforms.uIntensity.value = 0.11 + 0.04 * Math.sin(now * 2.4 + sc.phase)
      }
      blocks.forEach((block, i) => {
        block.visible = !!winners[i]
        if (block.visible) {
          worldTmp.copy(localAnchors[i]).applyMatrix4(stage.matrixWorld)
          models.get(winners[i]).celebrate(i, now, worldTmp, stage.rotation.y)
        }
      })
      // Step 3D fluttering confetti physics
      for (let i = 0; i < CONFETTI_N; i++) {
        const p = confettiData[i]
        p.vy = Math.max(-1.35, p.vy - 4.2 * dt)
        p.vx *= Math.exp(-1.55 * dt)
        p.vz *= Math.exp(-1.55 * dt)
        const flutter = Math.sin(now * 5.2 + p.phase) * 0.55
        p.x += (p.vx + flutter) * dt
        p.y += p.vy * dt
        p.z += (p.vz + Math.cos(now * 4.4 + p.phase) * 0.35) * dt
        p.rx += p.vrx * dt
        p.ry += p.vry * dt
        p.rz += p.vrz * dt
        if (p.y < 0.16) {
          // Respawn overhead gently so celebration stays rich throughout the 8s podium window
          p.x = (Math.random() - 0.5) * 5.4
          p.y = 3.8 + Math.random() * 1.8
          p.z = (Math.random() - 0.5) * 2.4
          p.vx = (Math.random() - 0.5) * 0.55
          p.vy = -(0.6 + Math.random() * 0.65)
          p.vz = (Math.random() - 0.5) * 0.45
        }
        dummy.position.set(p.x, p.y, p.z)
        dummy.rotation.set(p.rx, p.ry, p.rz)
        dummy.scale.setScalar(p.scale)
        dummy.updateMatrix()
        confettiMesh.setMatrixAt(i, dummy.matrix)
      }
      confettiMesh.instanceMatrix.needsUpdate = true
      // Update twin gold cold-spark pyrotechnic fountains
      for (let i = 0; i < SPARK_N; i++) {
        const side = i % 2 === 0 ? -2.28 : 2.28
        const u = ((now * 1.35 + i * 0.173) % 1 + 1) % 1
        const spread = Math.sin(i * 19.7) * 0.38 * u
        const zSpread = Math.cos(i * 13.3) * 0.32 * u
        const py = 0.22 + 2.55 * u - 1.25 * u * u
        sparkPos[i * 3] = side + spread
        sparkPos[i * 3 + 1] = Math.max(0.2, py)
        sparkPos[i * 3 + 2] = 0.92 + zSpread
        const glow = (1 - u) * 2.4
        sparkCol[i * 3] = glow * 1.0
        sparkCol[i * 3 + 1] = glow * (0.82 - u * 0.35)
        sparkCol[i * 3 + 2] = glow * (0.28 - u * 0.2)
      }
      sparkPosAttr.needsUpdate = sparkColAttr.needsUpdate = true
    },
    reset() {
      wasActive = false
      stageKey.intensity = 0
    },
  }
}
export async function createView(canvas) {
  const renderer = new T.WebGLRenderer({
    canvas,
    powerPreference: 'high-performance',
    alpha: false,
    antialias: false,
  })
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(48, 1, 0.08, 950),
    cam2 = new T.PerspectiveCamera(48, 1, 0.08, 950),
    pfCam = new T.PerspectiveCamera(34, 16 / 9, 0.1, 450)
  const manager = new T.LoadingManager()
  const bundle = document.getElementById('assets')
  if (bundle) {
    const files = JSON.parse(bundle.textContent)
    globalThis.__assetUrls = files
    manager.setURLModifier((url) => files[url] || url)
    bundle.remove()
  }
  const loader = new T.TextureLoader(manager)
  const [racer, scooter, env, concrete, metal, ...asphalt] = await Promise.all([
    new GLTFLoader(manager).loadAsync('./racer.glb'),
    new GLTFLoader(manager).loadAsync('./scooter.glb'),
    new HDRLoader(manager).loadAsync('./sky.hdr'),
    ...['concrete_wall_009', 'metal_plate_02', 'asphalt_diff', 'asphalt_nor_gl', 'asphalt_arm'].map(
      (s) => loader.loadAsync('./' + s + '.jpg'),
    ),
  ])
  concrete.colorSpace = metal.colorSpace = T.SRGBColorSpace
  for (const tex of asphalt) {
    tex.wrapS = tex.wrapT = T.RepeatWrapping
    tex.anisotropy = 8
  }
  asphalt[0].colorSpace = T.SRGBColorSpace
  const dome = sky(scene, env)
  scene.fog = new T.FogExp2(0xe3ab8e, 0.0033)
  const sun = new T.DirectionalLight(0xffdfba, 3.15)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -14, right: 14, bottom: -14, top: 14, near: 0.5, far: 92 })
  sun.shadow.normalBias = 0.014
  sun.shadow.bias = -0.00015
  sun.shadow.radius = 2.8
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const fill = new T.HemisphereLight(0xe6f0ff, 0x776e78, 1.18)
  const localGlow = new T.PointLight(0x37bd6b, 0, 14, 1.8)
  scene.add(sun, sun.target, fill, localGlow)
  const arenaScenes = new Map()
  const decorations = typeof __ARENA_MODELS__ === 'undefined' ? [] : __ARENA_MODELS__
  for (const id of arenaIds) {
    setArena(id)
    const root = new T.Group()
    scene.add(root)
    const built = id === 'B' ? newYorkArena(root, asphalt, concrete, metal, id) : harbor(root, asphalt, concrete, metal, id)
    arenaScenes.set(id, { root, ...built })
    const model = 'arena-' + id + '.glb'
    if (decorations.includes(model)) {
      new GLTFLoader(manager).loadAsync('./' + model)
        .then(({ scene }) => root.add(scene))
        .catch(error => console.warn('Gagal memuat ' + model, error))
    }
    root.visible = id === 'A'
  }
  setArena('A')
  let activeArena = 'A'
  const composite = fx(renderer),
    particles = spray(scene),
    smoke = tireSmoke(scene),
    skids = skidTracks(scene),
    weatherFx = atmosphere(scene)
  const models = new Map(),
    podium = awards(scene)
  // Pre-compile podium stage, confetti InstancedMesh, trophy & spark shaders during startup loading to prevent first-finish lag spikes
  podium.stage.visible = true
  renderer.compile(scene, cam)
  podium.stage.visible = false
  const envState = { night: 0.12, wetness: 0, rain: 0, wind: 1, fogDensity: 0.0031, headlightsOn: false }
  const sunWorld = V(),
    sunProj = V(),
    sunUV = new T.Vector2(0.5, 0.5),
    sunTint = new T.Color(1, 0.55, 0.24),
    tmpV1 = V(),
    tmpV2 = V(),
    tmpV3 = V(),
    tmpSunR = V(),
    tmpSunU = V(),
    worldUpConst = V(0, 1, 0)
  const sigGreen = new T.Color(0.15, 5.8, 1.1),
    sigRed = new T.Color(6.0, 0.06, 0.06),
    sigYellow = new T.Color(6.0, 4.6, 0.06),
    sigOffGreen = new T.Color(0.012, 0.038, 0.018),
    sigOffRed = new T.Color(0.042, 0.014, 0.012),
    sigOffDim = new T.Color(0.032, 0.014, 0.014)
  let shadowRes = 1024
  let smoothNosPulse = 0
  let fxBudget = 1
  let lowFpsStreak = 0
  let highFpsStreak = 0
  const look = V(),
    desired = V(),
    target = V(),
    camBasePos = V(),
    camBaseLook = V(),
    curUp = V(0, 1, 0),
    desiredUp = V(0, 1, 0),
    camFromPos = V(),
    camFromLook = V(),
    camFromUp = V(0, 1, 0),
    prevAnchor = V(),
    curAnchor = V(),
    anchorDelta = V(),
    look2 = V(),
    desired2 = V(),
    target2 = V(),
    cam2BasePos = V(),
    cam2BaseLook = V(),
    cam2FromPos = V(),
    cam2FromLook = V(),
    prevAnchor2 = V(),
    curAnchor2 = V(),
    anchorDelta2 = V()
  let lastFollowKey = '',
    lastFollow2Key = '',
    lastViewMode = '',
    wasSplit = false,
    wasReplay = false,
    camInit = false,
    camTransT = 1,
    camTransDur = 0.62,
    camFromFov = 48,
    camTransSameRider = true,
    camTransFromView = '',
    cam2Init = false,
    cam2TransT = 1,
    cam2TransDur = 0.56,
    cam2FromFov = 48,
    swing = 1,
    mode = 'Kejar',
    graphics = defaults,
    quality = graphics.quality,
    resolution = 1,
    auto = true,
    lastTime = 0,
    autoView = 'Sisi Arena',
    autoBag = [],
    autoUntil = 0,
    autoMinUntil = 0,
    autoLastSwitch = -99,
    autoEventCool = 0,
    prevAutoNos = null,
    sideStationD = -999,
    sideStationSide = 5.05,
    sideStationY = 3.15,
    sideRigIdx = 0,
    forceNewSideRig = false,
    lockedDuelRivalId = '',
    animNow = 0,
    frameSeq = 0
  function resize() {
    const w = canvas.clientWidth || 1,
      h = canvas.clientHeight || 1
    cam.aspect = w / h
    cam2.aspect = w / Math.max(1, h * 0.5)
    const preset = presetTable[quality] || presetTable.Auto
    const factor = quality === 'Auto' ? resolution : preset.factor
    renderer.setPixelRatio(
      Math.min(devicePixelRatio, preset.maxDpr, Math.sqrt(3200000 / (w * h))) * factor * graphics.scale / 100,
    )
    renderer.setSize(w, h, false)
    cam.updateProjectionMatrix()
    cam2.updateProjectionMatrix()
  }
  new ResizeObserver(resize).observe(canvas)
  resize()
  function draw(race, dt, smoothPoses) {
    frameSeq++
    if (dt > 0) animNow += clamp(dt, 0, 0.06)
    const selectedArena = race.arena || 'A'
    if (selectedArena !== activeArena) {
      activeArena = setArena(selectedArena)
      for (const [id, data] of arenaScenes) data.root.visible = id === activeArena
      const start = track(Math.round(arenaLap(activeArena) * 0.09))
      podium.stage.position.set(start.x, 0, start.z)
      podium.stage.rotation.y = start.yaw
    }
    const lap = arenaLap(activeArena)
    const podD = Math.round(lap * 0.09)
    const arenaScene = arenaScenes.get(activeArena)
    const envNow = computeEnv(graphics, animNow, activeArena)
    const grade = computeColorGrade(graphics, envNow)
    const presetNow = presetTable[quality] || presetTable.Auto
    const aoEnabled = graphics.ao && (quality !== 'Auto' || (resolution > 0.72 && fxBudget > 0.35))
    envNow.volumetric = aoEnabled ? presetNow.godRay : 0
    Object.assign(envState, {
      night: envNow.night,
      wetness: envNow.wetness,
      rain: envNow.rain,
      wind: envNow.wind,
      fogDensity: envNow.fogDensity,
      headlightsOn: envNow.headlightsOn,
    })
    // Synchronize dynamic sky dome, sunlight, hemisphere GI bounce & atmospheric fog
    const skyU = dome.userData.u
    skyU.sun.value.copy(envNow.sunDir)
    skyU.uSkyTop.value.setRGB(...envNow.skyTop)
    skyU.uSkyHor.value.setRGB(...envNow.skyHor)
    skyU.uSunDisc.value.setRGB(...envNow.sunDisc)
    skyU.uNight.value = envNow.night
    skyU.uCloud.value = envNow.cloudCover
    skyU.uTime.value = animNow
    scene.environmentIntensity = envNow.envInt
    sun.color.setRGB(...envNow.sunCol)
    sun.intensity = envNow.sunInt
    fill.color.setRGB(...envNow.hemiSky)
    fill.groundColor.setRGB(...envNow.hemiGround)
    fill.intensity = envNow.hemiInt
    scene.fog.color.setRGB(...envNow.fogCol)
    scene.fog.density = envNow.fogDensity
    arenaScene.update?.(animNow, envNow)
    const replay = race.replay,
      focus = race.focus,
      now = race.now
    const poses =
      replay || smoothPoses ||
      race.riders.map((p) => (p.finish == null ? p : { ...p, nos: null }))
    const leader = poses.find((p) => p.id === race.order[0]?.id)
    const active = poses.find((p) => p.id === focus?.id) || { d: 1, side: 0, lean: 0, speed: 0 }
    let follow = active
    if (focus?.finish != null && race.phase === 'race')
      follow = poses.find((p) => p.id === race.order.find((q) => q.finish == null)?.id) || active
    const loopDist = (a, b) => mod(a - b + lap / 2, lap) - lap / 2
    const pit = race.wait.filter((p) => !race.riders.includes(p)).slice(0, 4)
    const required = new Set([...race.riders, ...pit])
    for (const [p, model] of models) {
      model.root.visible = false
      if (!required.has(p) || model.color !== p.color) {
        model.dispose()
        models.delete(p)
      }
    }
    for (const u of required) if (!models.has(u)) models.set(u, createRider(scene, u, scooter.scene, racer.scene))
    // Weighted heavily toward varied trackside arena camera rigs (Kejar stays admin-only)
    const autoModes = ['Sisi Arena', 'Sisi Arena', 'Udara', 'Sisi Arena', 'POV', 'Duel']
    const popAutoBag = (exclude) => {
      if (!autoBag.length) {
        autoBag = autoModes.filter((m) => race.riders.length >= 2 || m !== 'Duel')
        for (let i = autoBag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1))
          ;[autoBag[i], autoBag[j]] = [autoBag[j], autoBag[i]]
        }
        if (autoBag.length > 1 && autoBag[0] === exclude && exclude !== 'Sisi Arena') autoBag.push(autoBag.shift())
      }
      const pick = autoBag.shift() || 'Sisi Arena'
      if (pick === exclude && pick !== 'Sisi Arena' && autoBag.length) return autoBag.shift()
      return pick
    }
    const useAutoView = (next, dur, eventCool = 0) => {
      if (next === 'Sisi Arena' && autoView === 'Sisi Arena') forceNewSideRig = true
      autoView = next
      if (next !== 'Sisi Arena') autoBag = autoBag.filter((m) => m !== next)
      autoUntil = animNow + dur
      autoMinUntil = animNow + 6.5
      autoLastSwitch = animNow
      if (eventCool) autoEventCool = animNow + eventCool
    }
    const nearbyActive =
      race.phase === 'race'
        ? poses.filter((p) => p.id !== follow.id && p.finish == null && Math.abs(loopDist(p.d, follow.d)) < 5.0)
        : []
    const tight = nearbyActive.find(
      (p) => Math.abs(p.d - follow.d) < 1.35 && Math.abs((p.side || 0) - (follow.side || 0)) < 1.6,
    )
    const riderJustSwitched = camInit && follow.id !== lastFollowKey
    if (riderJustSwitched && auto && race.phase === 'race') {
      // Never stack an angle change right on top of a rider focus switch
      autoMinUntil = Math.max(autoMinUntil, animNow + 5.2)
      autoUntil = Math.max(autoUntil, animNow + 5.8)
    }
    if (race.phase !== 'race') {
      autoView = 'Sisi Arena'
      autoBag = []
      autoUntil = 0
      autoMinUntil = 0
      autoLastSwitch = -99
      autoEventCool = 0
      prevAutoNos = null
    } else if (auto) {
      if (race.time < 5.0) {
        autoView = 'Sisi Arena'
        autoUntil = animNow + 5.0
        autoMinUntil = animNow + 5.0
      } else if (camTransT >= 1) {
        const followInCorner = Math.abs(bend(follow.d || 0)) >= 0.010 || Math.abs(follow.lean || 0) >= 0.22
        const nosBurst = Boolean(follow.nos && prevAutoNos !== follow.nos)
        const rubBurst = (follow.rub || 0) > 0.42
        const canEventSwitch = !followInCorner && animNow >= autoMinUntil && animNow >= autoEventCool
        const canNosSwitch = !followInCorner && animNow >= autoLastSwitch + 5.0
        if (nosBurst && canNosSwitch && autoView !== 'POV') {
          useAutoView('POV', 8.0 + Math.random() * 2.0, 14.0)
        } else if (canEventSwitch && (rubBurst || (tight && autoView !== 'Duel'))) {
          useAutoView('Duel', 7.5 + Math.random() * 2.0, 17.0)
        } else if (!followInCorner && animNow >= autoUntil) {
          useAutoView(popAutoBag(autoView), 8.5 + Math.random() * 3.0)
        }
      }
      prevAutoNos = follow.nos || null
    }
    let view = auto && race.phase === 'race' ? autoView : mode
    if (race.phase === 'idle' || race.phase === 'grid' || race.phase === 'lights' || race.phase === 'arenaVote' || race.phase === 'lapVote') view = 'Grid'
    if (race.phase === 'results') view = replay ? 'Finis' : 'Udara'
    const leaderCrossing =
      leader &&
      (leader.finish == null
        ? leader.d > race.endDistance - 6 && leader.d < race.endDistance + 8
        : race.time - leader.finish < 1.35)
    if (replay || (auto && race.phase === 'race' && leaderCrossing)) {
      view = 'Finis'
      follow = leader
    }
    podium.stage.visible = race.phase === 'podium' && !replay
    if (podium.stage.visible) {
      view = 'Podium'
      follow = { side: 0, d: podD }
    } else {
      podium.reset()
    }
    race.setDuelMode?.(view === 'Duel')
    const split =
      (document.body.classList.contains('broadcast') || document.body.classList.contains('overlay')) &&
      view === 'Duel' &&
      poses.length >= 1
    let follow2 = null
    if (split) {
      const locked =
        lockedDuelRivalId && lockedDuelRivalId !== follow.id
          ? poses.find((p) => p.id === lockedDuelRivalId && p.finish == null && Math.abs(loopDist(p.d, follow.d)) < 16)
          : null
      follow2 =
        locked ||
        race.order
          .filter((q) => q.id !== follow.id && q.finish == null)
          .sort((a, b) => Math.abs(loopDist(a.d, follow.d)) - Math.abs(loopDist(b.d, follow.d)))
          .map((q) => poses.find((p) => p.id === q.id))
          .find(Boolean) ||
        poses.find((p) => p.id !== follow.id) ||
        follow
      lockedDuelRivalId = follow2 && follow2.id !== follow.id ? follow2.id : ''
    } else {
      lockedDuelRivalId = ''
    }
    const visRange = view === 'Udara' ? 210 : 95
    const visible = poses.filter(
      (p) =>
        !follow ||
        Math.abs(loopDist(p.d, follow.d)) < visRange ||
        (follow2 && Math.abs(loopDist(p.d, follow2.d)) < visRange) ||
        p.d > race.endDistance - 24 ||
        replay,
    )
    const cssW = canvas.clientWidth || 1,
      cssH = canvas.clientHeight || 1
    const activeAspect = split ? cssW / Math.max(1, cssH * 0.5) : cssW / cssH
    if (Math.abs(cam.aspect - activeAspect) > 1e-4) cam.aspect = activeAspect
    const portrait = activeAspect < 0.85
    const t = track(follow.d - 0.763, follow.side),
      side = follow.side
    curAnchor.set(t.x, 0, t.z)
    // 4 distinct trackside arena broadcast rigs: Low Curb Apex, TV Tower, High Harbor Crane, Exit Pursuit
    const arenaRigs = [
      { lead: 25, holdPast: 22, sideMag: 4.86, y: 1.48, fovP: 45, fovL: 36 },
      { lead: 34, holdPast: 28, sideMag: 5.05, y: 3.25, fovP: 43, fovL: 35 },
      { lead: 42, holdPast: 34, sideMag: 7.3, y: 6.4, fovP: 47, fovL: 38 },
      { lead: 14, holdPast: 34, sideMag: 4.95, y: 2.2, fovP: 46, fovL: 37 },
    ]
    let sideStationCut = false
    if (view === 'Sisi Arena') {
      const rigCur = arenaRigs[sideRigIdx % arenaRigs.length]
      const relD = sideStationD < -500 ? -999 : loopDist(follow.d, sideStationD)
      const enteringSide = lastViewMode !== 'Sisi Arena'
      if (enteringSide || forceNewSideRig || relD > rigCur.holdPast || relD < -56) {
        if (!enteringSide || forceNewSideRig) sideRigIdx = (sideRigIdx + 1) % arenaRigs.length
        forceNewSideRig = false
        const rig = arenaRigs[sideRigIdx]
        sideStationD = mod(follow.d + rig.lead, lap)
        for (const { d: archD } of arenaScene.arches) {
          if (Math.abs(loopDist(sideStationD, archD)) < 9.5) sideStationD = mod(archD + 11, lap)
        }
        // Step clear of trackside flag/light poles placed every 13m starting at d=3
        const poleStep = activeArena === 'B' ? 16 : 14
        const poleOff = activeArena === 'B' ? 6 : 5
        const poleRem = mod(sideStationD - poleOff, poleStep)
        if (poleRem < 2.6 || poleRem > poleStep - 2.6) sideStationD = mod(sideStationD + 4.0, lap)
        const b = bend(sideStationD) + bend(mod(sideStationD - 15, lap)) * 0.85
        const outerSign = Math.abs(b) > 0.008 ? -Math.sign(b) : (sideRigIdx % 2 ? 1 : -1)
        sideStationSide = outerSign * rig.sideMag
        sideStationY = rig.y
        sideStationCut = true
      }
    } else {
      sideStationD = -999
      forceNewSideRig = false
    }
    const activeRig = arenaRigs[sideRigIdx % arenaRigs.length]
    const sidePos = view === 'Sisi Arena' ? track(sideStationD, sideStationSide) : null
    const sideDist = sidePos ? Math.hypot(sidePos.x - t.x, sidePos.z - t.z) : 12
    const fov =
      view === 'Grid'
        ? (portrait ? 53 : 46) + graphics.fov
        : view === 'POV'
          ? (portrait ? 104 : 92) + graphics.fov + (follow.nos ? 5 : 0)
          : view === 'Sisi Arena'
            ? (portrait ? activeRig.fovP : activeRig.fovL) + graphics.fov + clamp(11 - sideDist * 0.34, -8, 10) + (follow.nos ? 2.5 : 0)
            : (portrait ? 61 : 48) + graphics.fov + (follow.nos ? 4 : 0) + (view === 'Duel' ? 4 : 0)
    const replayNow = Boolean(replay)
    const fixedGrid = view === 'Grid'
    const switched = view !== lastViewMode || (!fixedGrid && follow.id !== lastFollowKey) || split !== wasSplit
    const sign = side > 0 ? -1 : 1
    if (!camInit || (view === 'Duel' && lastViewMode !== 'Duel')) swing = sign
    for (const { d, arch } of arenaScene.arches) {
      const hideUdara = view === 'Udara' && Math.abs(loopDist(follow.d, d)) <= 36
      const hideSide = view === 'Sisi Arena' && Math.abs(loopDist(sideStationD, d)) <= 12
      arch.visible = !hideUdara && !hideSide
    }
    const back = portrait ? 4.85 : 4.54
    const offset = portrait ? 0.68 : 1.34
    const place = (dist, x, height, out, ref = follow) => {
      const p = track(ref.d - 0.763 + dist, x)
      out.set(p.x, height, p.z)
    }
    desiredUp.set(0, 1, 0)
    const followRiderObj = race.riders.find((q) => q.id === follow.id)
    const followModel = followRiderObj ? models.get(followRiderObj) : null
    if (view === 'Podium') {
      const camPoint = track(
        podD - (portrait ? Math.max(7.6, 4.3 / cam.aspect) : 6.75),
        Math.sin(animNow * 0.48) * 0.48,
      )
      desired.set(camPoint.x, portrait ? 1.62 : 1.56, camPoint.z)
      target.copy(podium.stage.position)
      target.y = portrait ? 1.68 : 1.52
    } else if (view === 'Finis') {
      const s = track(race.endDistance, -5.52),
        a = track(race.endDistance, 0)
      desired.set(s.x, 1.11, s.z)
      target.set(a.x, 0.86, a.z)
    } else if (view === 'Udara') {
      // Multi-rider pack-framing helicopter camera: dynamically frames focused rider AND surrounding rivals together
      const activeRiders = poses.filter((p) => p.finish == null)
      let pack = activeRiders.filter((p) => Math.abs(loopDist(p.d, follow.d)) <= 70)
      if (pack.length < 2) {
        pack = [...activeRiders]
          .sort((a, b) => Math.abs(loopDist(a.d, follow.d)) - Math.abs(loopDist(b.d, follow.d)))
          .slice(0, 6)
      }
      let minRel = 0,
        maxRel = 0,
        sideSum = follow.side || 0
      for (const p of pack) {
        const rel = loopDist(p.d, follow.d)
        if (rel < minRel) minRel = rel
        if (rel > maxRel) maxRel = rel
        sideSum += p.side || 0
      }
      const packSpread = clamp(maxRel - minRel, 0, 68)
      const centerShift = clamp((minRel + maxRel) * 0.5, -26, 26) * 0.65
      const centerD = follow.d + centerShift
      const avgSide = sideSum / (pack.length + 1)
      const aerialH = (portrait ? 27.0 : 21.5) + packSpread * (portrait ? 0.36 : 0.28)
      const aerialBack = (portrait ? -20.5 : -17.5) - packSpread * 0.22
      const cp = track(centerD - 0.763 + aerialBack, avgSide * 0.25)
      const tp = track(centerD - 0.763 + 4.0, avgSide * 0.45)
      desired.set(cp.x, aerialH, cp.z)
      target.set(tp.x, 0.6, tp.z)
    } else if (view === 'Sisi Arena') {
      desired.set(sidePos.x, sideStationY + Math.sin(animNow * 1.4) * 0.02, sidePos.z)
      place(0.35, side + (follow.lean || 0) * 0.18, 1.02, target)
    } else if (view === 'POV') {
      if (followModel) {
        followModel.update(follow, animNow, envNow.headlightsOn, dt, true, envNow.wetness, envNow.volumetric)
        followModel._seq = frameSeq
        followModel.povMount(desired, target, follow)
      } else {
        place(-0.22, side, 1.48, desired)
        place(16, side + (follow.lean || 0) * 1.15, 1.04, target)
      }
      tmpV1.subVectors(target, desired).normalize()
      tmpV2.crossVectors(tmpV1, worldUpConst).normalize()
      const camRoll = clamp(-(follow.lean || 0) * 0.14, -0.14, 0.14)
      desiredUp.copy(worldUpConst).addScaledVector(tmpV2, Math.sin(camRoll)).normalize()
    } else if (split) {
      const sx1 = clamp(side + swing * 1.15, -4.65, 4.65)
      place(-4.1, sx1, 1.28, desired, follow)
      place(0.85, side + (follow.lean || 0) * 0.26, 0.98, target, follow)
    } else if (view === 'Duel') {
      place(portrait ? -4.15 : -3.06, clamp(side + swing * 4.15, -5.26, 5.26), 1.12, desired)
      place(0.3, side, 0.96, target)
    } else if (view === 'Grid') {
      // Fixed overhead aerial view showing all 16 starting slots (4 rows x 4 cols) + checkered start line cleanly below HUD banners
      const gp = track(portrait ? -21.8 : -19.2, 0)
      const gl = track(portrait ? -4.1 : -4.6, 0)
      desired.set(gp.x, portrait ? 17.6 : 14.3, gp.z)
      target.set(gl.x, 0.45, gl.z)
    } else {
      const cx = clamp(side + offset, -4.76, 4.82)
      place(-back, cx, 1.31, desired)
      place(0.58, side + 0.04 + (follow.lean || 0) * 0.28, 1.01, target)
    }

    // ALWAYS Cut-to-Cut on EVERY camera switch (including any <-> POV, rider <-> rider, mode <-> mode, station <-> station)
    const hardCut =
      !camInit ||
      lastTime > now ||
      replayNow !== wasReplay ||
      switched ||
      sideStationCut ||
      desired.distanceTo(camBasePos) > 110
    camTransT = 1
    if (hardCut) {
      camBasePos.copy(desired)
      camBaseLook.copy(target)
      curUp.copy(desiredUp)
      cam.fov = fov
      camInit = true
    } else {
      anchorDelta.subVectors(curAnchor, prevAnchor)
      const validDrift = anchorDelta.lengthSq() < 25
      // Anchor-locked steady tracking: shift camera 1:1 with rider forward motion first, then smoothly damp lateral/angle offset
      const isChase = view === 'Kejar' || view === 'Duel' || view === 'Udara' || split
      if (isChase && validDrift) {
        camBasePos.add(anchorDelta)
        camBaseLook.add(anchorDelta)
      }
      const posLerp = view === 'POV' || fixedGrid ? 1 : 1 - Math.exp((view === 'Sisi Arena' ? -10 : view === 'Udara' ? -6.5 : -11) * dt)
      const aimLerp = fixedGrid ? 1 : 1 - Math.exp((view === 'POV' ? -24 : view === 'Sisi Arena' ? -11 : view === 'Udara' ? -8 : -14) * dt)
      camBasePos.lerp(desired, posLerp)
      camBaseLook.lerp(target, aimLerp)
      curUp.lerp(desiredUp, 1 - Math.exp(-8 * dt)).normalize()
      cam.fov += (fov - cam.fov) * (1 - Math.exp((view === 'Sisi Arena' ? -5.5 : -5.0) * dt))
    }
    cam.position.copy(camBasePos)
    look.copy(camBaseLook)
    // Transient physical feedback ONLY on curb strikes or fairing rubbing (never fed back into camBasePos!)
    if (!hardCut && race.phase === 'race' && (view === 'Kejar' || view === 'POV' || view === 'Duel')) {
      const spdFrac = clamp((follow.speed || 0) / 36, 0, 1)
      const onCurb = Math.abs(follow.side || 0) > 4.62 ? 1 : 0
      const rubShake = clamp(follow.rub || 0, 0, 1)
      const amp = (0.011 * onCurb * spdFrac + 0.018 * rubShake) * (view === 'POV' ? 0.5 : 1)
      if (amp > 0.0005) {
        cam.position.y += Math.sin(animNow * 32) * amp
        cam.position.x += Math.cos(animNow * 24) * amp * 0.45
      }
    }
    cam.up.copy(curUp)
    cam.updateProjectionMatrix()
    cam.lookAt(look)
    cam.updateMatrixWorld()

    if (split) {
      const t2Anchor = track(follow2.d - 0.763, follow2.side)
      curAnchor2.set(t2Anchor.x, 0, t2Anchor.z)
      const solo = follow2.id === follow.id
      const fov2 = (portrait ? 61 : 48) + graphics.fov + (follow2.nos ? 4 : 0) + 4
      cam2.aspect = activeAspect
      if (solo) {
        place(4.35, clamp(side - swing * 1.45, -4.65, 4.65), 1.34, desired2, follow2)
        place(-0.25, side, 0.98, target2, follow2)
      } else {
        const s2 = follow2.side || 0
        place(-4.1, clamp(s2 - swing * 1.15, -4.65, 4.65), 1.28, desired2, follow2)
        place(0.85, s2 + (follow2.lean || 0) * 0.26, 0.98, target2, follow2)
      }
      const hardCut2 =
        hardCut ||
        !wasSplit ||
        !cam2Init ||
        follow2.id !== lastFollow2Key ||
        desired2.distanceTo(cam2BasePos) > 110
      cam2TransT = 1
      if (hardCut2) {
        cam2BasePos.copy(desired2)
        cam2BaseLook.copy(target2)
        cam2.fov = fov2
        cam2Init = true
      } else {
        anchorDelta2.subVectors(curAnchor2, prevAnchor2)
        if (anchorDelta2.lengthSq() < 25) {
          cam2BasePos.add(anchorDelta2)
          cam2BaseLook.add(anchorDelta2)
        }
        const lerp2 = 1 - Math.exp(-12 * dt)
        cam2BasePos.lerp(desired2, lerp2)
        cam2BaseLook.lerp(target2, lerp2)
        cam2.fov += (fov2 - cam2.fov) * (1 - Math.exp(-6.5 * dt))
      }
      cam2.position.copy(cam2BasePos)
      look2.copy(cam2BaseLook)
      cam2.updateProjectionMatrix()
      cam2.lookAt(look2)
      cam2.updateMatrixWorld()
      prevAnchor2.copy(curAnchor2)
      lastFollow2Key = follow2.id
    } else {
      cam2Init = false
      lastFollow2Key = ''
    }

    const hideOwnRider = Boolean(followModel && view === 'POV')
    if (followModel) followModel.setPovHide(hideOwnRider)

    prevAnchor.copy(curAnchor)
    lastFollowKey = follow.id
    lastViewMode = view
    wasSplit = split
    wasReplay = replayNow
    lastTime = now
    const cut = hardCut || camTransT < 1
    dome.position.copy(cam.position)
    // Texel-snap directional sun shadow frustum to eliminate shadow crawling/shimmering on riders
    const snapSun = (sx, sz) => {
      const texel = 28 / Math.max(512, shadowRes)
      tmpSunR.crossVectors(worldUpConst, envNow.sunDir).normalize()
      tmpSunU.crossVectors(envNow.sunDir, tmpSunR).normalize()
      tmpV3.set(sx, 0, sz)
      const uS = Math.round(tmpV3.dot(tmpSunR) / texel) * texel
      const vS = Math.round(tmpV3.dot(tmpSunU) / texel) * texel
      const dS = tmpV3.dot(envNow.sunDir)
      sun.target.position
        .copy(tmpSunR).multiplyScalar(uS)
        .addScaledVector(tmpSunU, vS)
        .addScaledVector(envNow.sunDir, dS)
      sun.position.copy(sun.target.position).addScaledVector(envNow.sunDir, 44)
    }
    if (fixedGrid) {
      const gl = track(-5.6, 0)
      snapSun(gl.x, gl.z)
    } else {
      snapSun(t.x, t.z)
    }
    // Dynamic local under-deck bounce light illuminating tarmac puddles cleanly without washing out rider leather
    const nosGlow = Boolean(follow.nos && race.phase === 'race')
    if (nosGlow || envNow.headlightsOn) {
      localGlow.position.set(t.x, 0.38, t.z)
      localGlow.color.set(nosGlow ? gifts[follow.nos].color : '#c4e0ff')
      localGlow.intensity = nosGlow ? 1.85 : 0.55 * (envNow.night + envNow.wetness * 0.28)
    } else {
      localGlow.intensity = 0
    }
    const applyCamVis = (activeCam, ref) => {
      if (view === 'Podium') return podium.pose(race.order.filter((p) => p.finish != null).slice(0, 3), models, animNow)
      for (const p of visible) {
        const m = models.get(race.riders.find((q) => q.id === p.id))
        if (!m) continue
        const pos = track(p.d - 0.76, p.side)
        const depth = tmpV1.set(pos.x, 1, pos.z).applyMatrix4(activeCam.matrixWorldInverse).z
        const ahead = loopDist(p.d, ref.d)
        const isSelfPov = activeCam === cam && p.id === ref.id && hideOwnRider
        const nearPov =
          view === 'POV' &&
          p.id !== ref.id &&
          (depth > -0.55 || activeCam.position.distanceTo(tmpV2.set(pos.x, 1.25, pos.z)) < 0.62)
        const blocks =
          (view === 'Duel' && !split && depth > -2.5) ||
          ((view === 'Kejar' || split) && ahead < -1.65 && ahead > -7 && Math.abs(p.side - (ref.side || 0)) < 2.25) ||
          nearPov
        m.root.visible = (view === 'POV' || isSelfPov) && p.id === ref.id ? true : depth < -0.94 && !(blocks && p.id !== ref.id)
        if (m.root.visible && m._seq !== frameSeq) {
          m.update(p, animNow, envNow.headlightsOn, dt, isSelfPov, envNow.wetness, envNow.volumetric)
          m._seq = frameSeq
        } else if (m.root.visible && p.id === ref.id && activeCam === cam) {
          m.setPovHide(isSelfPov)
        }
      }
    }
    pit.forEach((p, i) => {
      const m = models.get(p)
      m.root.visible = true
      m.update(
        { d: 10 + i * 2, side: 7.3, speed: 0, lean: 0, acc: 0, drift: 0 },
        animNow,
        envNow.headlightsOn,
        dt,
        false,
        envNow.wetness,
        envNow.volumetric * 0.45,
      )
    })
    for (const [i, s] of arenaScene.signals.entries()) {
      const goGreen = race.phase === 'race' && race.elapsed < 1.8 && race.time < 2.2
      if (goGreen) {
        s.material.color.copy(i === 3 ? sigGreen : sigOffDim)
      } else if (race.phase === 'lights' && i < 3 && race.elapsed >= i) {
        s.material.color.copy(i === 2 ? sigYellow : sigRed)
      } else {
        s.material.color.copy(i === 3 ? sigOffGreen : sigOffRed)
      }
    }
    skids(view === 'Podium' || race.phase !== 'race' ? [] : visible, race.time, dt <= 0)
    particles(view === 'Podium' ? [] : visible, animNow, envNow.wetness)
    smoke.step(view === 'Podium' || race.phase !== 'race' ? [] : visible, race.time, animNow, dt, envNow)
    weatherFx(cam.position, animNow, envNow)
    const preset = presetTable[quality] || presetTable.Auto
    const adaptiveOk = quality !== 'Auto' || resolution > 0.72
    const autoScale = quality === 'Auto' ? fxBudget : 1
    smoothNosPulse += ((follow.nos && !follow.nosCorner ? 1 : 0) - smoothNosPulse) * (1 - Math.exp(-6 * Math.max(dt, 0.016)))
    const speedBlur = clamp(((follow.speed || 0) - 24) / 14, 0, 1)
    const blurAmt =
      !graphics.blur || cut || dt <= 0 || Math.abs(follow.lean || 0) > 0.24 || (view !== 'Kejar' && view !== 'POV' && !split)
        ? 0
        : speedBlur * 0.14
    const makePostOpts = (activeCam, refPos) => {
      sunWorld.copy(activeCam.position).addScaledVector(envNow.sunDir, 500)
      sunProj.copy(sunWorld).project(activeCam)
      const inFront = sunProj.z < 1 && sunProj.z > -1
      sunUV.set(sunProj.x * 0.5 + 0.5, sunProj.y * 0.5 + 0.5)
      const sunOnScreen = inFront ? clamp(1.48 - Math.hypot(sunProj.x, sunProj.y) * 0.52, 0, 1) : 0
      sunTint.setRGB(...envNow.sunDisc)
      const dofAllowed = graphics.dof && adaptiveOk && autoScale > 0.55 && view !== 'Udara' && view !== 'POV' && view !== 'Grid'
      return {
        ao: graphics.ao && adaptiveOk && autoScale > 0.35 ? preset.ao * autoScale : 0,
        ssr: graphics.reflections && adaptiveOk && autoScale > 0.45 ? preset.ssr * autoScale : 0,
        godRay: graphics.ao && adaptiveOk ? preset.godRay * (1 - envNow.night * 0.72) * (1 - envNow.overcast * 0.45) : 0,
        dof: dofAllowed ? preset.dof * (view === 'Podium' ? 1.25 : view === 'Sisi Arena' ? 0.58 : 0.72) : 0,
        bloom: preset.bloom,
        focusDist: clamp(activeCam.position.distanceTo(refPos), 2.5, 45),
        wetness: envNow.wetness,
        nosPulse: smoothNosPulse,
        sunUV,
        sunTint,
        sunVis: sunOnScreen,
        pov: view === 'POV' ? 1 : 0,
        time: animNow,
        grade,
        onBeforeRender: (rtH) => smoke.setViewportHeight(rtH),
      }
    }
    if (split) {
      const botH = Math.floor(cssH * 0.5),
        topH = Math.max(1, cssH - botH)
      const bufH = canvas.height || cssH,
        rtBot = Math.floor(bufH * 0.5),
        rtTop = Math.max(1, bufH - rtBot)
      applyCamVis(cam, follow)
      composite(scene, cam, makePostOpts(cam, tmpV1.set(t.x, 1.0, t.z)), blurAmt, graphics, { slot: 0, vpY: botH, vpH: topH, rtH: rtTop })
      applyCamVis(cam2, follow2)
      const t2 = track(follow2.d - 0.763, follow2.side)
      dome.position.copy(cam2.position)
      snapSun(t2.x, t2.z)
      composite(scene, cam2, makePostOpts(cam2, tmpV1.set(t2.x, 1.0, t2.z)), blurAmt, graphics, { slot: 1, vpY: 0, vpH: botH, rtH: rtBot })
      // Ensure all nearby visible riders are updated once and unhidden before projecting tags across both viewports
      for (const p of visible) {
        const m = models.get(race.riders.find((q) => q.id === p.id))
        if (!m) continue
        m.root.visible = true
        if (m._seq !== frameSeq) {
          m.update(p, animNow, envNow.headlightsOn, dt, false, envNow.wetness, envNow.volumetric)
          m._seq = frameSeq
        }
      }
    } else {
      applyCamVis(cam, follow)
      composite(scene, cam, makePostOpts(cam, tmpV1.set(t.x, 1.0, t.z)), blurAmt, graphics)
    }
    return { view, models, cam, cam2: split ? cam2 : null, follow, follow2, split }
  }
  function capturePhotoFinish(race, pf) {
    if (!pf?.poses?.length) return null
    try {
      const prevPodiumVis = podium.stage.visible
      podium.stage.visible = false
      const lap = arenaLap(race.arena || activeArena)
      const envNow = computeEnv(graphics, animNow)
      const finishD = race.endDistance
      // Position photo-finish slit camera cleanly INSIDE the -6.11m catch-fence & -6.6m gantry truss pillar
      const camSpot = track(finishD, -5.28)
      const lookSpot = track(finishD, 0.25)
      const cssW = canvas.clientWidth || 1,
        cssH = canvas.clientHeight || 1
      pfCam.aspect = cssW / cssH
      pfCam.fov = cssW / cssH < 0.85 ? 50 : 38
      pfCam.position.set(camSpot.x, 1.02, camSpot.z)
      pfCam.up.set(0, 1, 0)
      pfCam.updateProjectionMatrix()
      pfCam.lookAt(lookSpot.x, 0.82, lookSpot.z)
      pfCam.updateMatrixWorld()
      for (const u of race.riders) if (!models.has(u)) models.set(u, createRider(scene, u, scooter.scene, racer.scene))
      for (const [, m] of models) m.root.visible = false
      for (const p of pf.poses) {
        const riderObj = race.riders.find((q) => q.id === p.id)
        const m = riderObj ? models.get(riderObj) : null
        if (!m) continue
        if (Math.abs(mod(p.d - finishD + lap / 2, lap) - lap / 2) > 22) continue
        m.root.visible = true
        m.update(p, animNow, envNow.headlightsOn, 1 / 60, false, envNow.wetness)
        m._seq = 0
      }
      dome.position.copy(pfCam.position)
      sun.target.position.set(lookSpot.x, 0, lookSpot.z)
      sun.position.copy(sun.target.position).addScaledVector(envNow.sunDir, 44)
      sunWorld.copy(pfCam.position).addScaledVector(envNow.sunDir, 500)
      sunProj.copy(sunWorld).project(pfCam)
      sunUV.set(sunProj.x * 0.5 + 0.5, sunProj.y * 0.5 + 0.5)
      sunTint.setRGB(...envNow.sunDisc)
      const preset = presetTable[quality] || presetTable.Auto
      composite(
        scene,
        pfCam,
        {
          ao: graphics.ao ? preset.ao * 0.7 : 0,
          ssr: graphics.reflections ? preset.ssr * 0.6 : 0,
          godRay: 0,
          dof: 0,
          bloom: preset.bloom * 0.85,
          focusDist: 6.5,
          wetness: envNow.wetness,
          nosPulse: 0,
          sunUV,
          sunTint,
          sunVis: 0,
          pov: 0,
          time: animNow,
          grade: computeColorGrade(graphics, envNow),
        },
        0,
        graphics,
      )
      // Crop a clean 2:1 broadcast photo-finish frame centered on the finish line & front tires
      const outW = 720,
        outH = 360
      const snap = document.createElement('canvas')
      snap.width = outW
      snap.height = outH
      const ctx = snap.getContext('2d')
      const bw = canvas.width || outW,
        bh = canvas.height || outH
      const targetAspect = outW / outH
      const srcAspect = bw / bh
      let sx = 0,
        sy = 0,
        sw = bw,
        sh = bh
      if (srcAspect > targetAspect) {
        sw = bh * targetAspect
        sx = (bw - sw) * 0.5
      } else {
        sh = bw / targetAspect
        sy = (bh - sh) * 0.52
      }
      ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, outW, outH)
      const dataUrl = snap.toDataURL('image/jpeg', 0.88)
      podium.stage.visible = prevPodiumVis
      return dataUrl
    } catch {
      return null
    }
  }
  return {
    draw,
    capturePhotoFinish,
    resize,
    envState,
    setMode(v) {
      mode = v
      auto = v === 'Otomatis'
      if (auto) {
        mode = 'Sisi Arena'
        autoView = 'Sisi Arena'
        autoBag = []
        autoUntil = animNow + 8.5
        autoMinUntil = animNow + 6.5
        autoEventCool = animNow + 10.0
      }
    },
    setGraphics(next) {
      const merged = normalizeGraphics(next)
      const resizeNeeded = quality !== merged.quality || graphics.scale !== merged.scale
      graphics = merged
      quality = merged.quality
      renderer.shadowMap.enabled = merged.shadows
      const nextShadow = (presetTable[quality] || presetTable.Auto).shadow
      if (nextShadow !== shadowRes) {
        shadowRes = nextShadow
        sun.shadow.mapSize.set(shadowRes, shadowRes)
        if (sun.shadow.map) {
          sun.shadow.map.dispose()
          sun.shadow.map = null
        }
      }
      if (resizeNeeded) resize()
    },
    adapt(fps) {
      if (quality !== 'Auto') return
      // Throttle heavy post-FX uniforms first (zero GPU stall), and only step render resolution across 3 stable tiers with hysteresis
      if (fps < 48) {
        fxBudget = clamp(fxBudget - 0.25, 0.25, 1)
        highFpsStreak = 0
        if (fps < 36) lowFpsStreak++
        else lowFpsStreak = 0
      } else if (fps > 56) {
        fxBudget = clamp(fxBudget + 0.15, 0.25, 1)
        lowFpsStreak = 0
        highFpsStreak++
      } else {
        lowFpsStreak = 0
        highFpsStreak = 0
      }
      const prior = resolution
      if (lowFpsStreak >= 2 && fxBudget <= 0.4) {
        resolution = prior > 0.9 ? 0.85 : 0.72
        lowFpsStreak = 0
      } else if (highFpsStreak >= 3 && fxBudget >= 0.95) {
        resolution = prior < 0.8 ? 0.85 : 1
        highFpsStreak = 0
      }
      if (prior !== resolution) resize()
    },
  }
}
