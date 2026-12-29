import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { V, mesh, box, std, basic, paint } from './geometry.js'
import { harbor } from './harbor.js'
import { createRider } from './rider.js'
import { defaults } from './session.js'
import { clamp, track, arenaLap, mod, setArena, arenaIds, bend } from './track.js'
import { gifts } from './race.js'

const sunDir = V(-0.36, 0.13, -0.94).normalize()
function sky(scene, env) {
  env.mapping = T.EquirectangularReflectionMapping
  env.wrapS = T.RepeatWrapping
  // Clamp the solar disc in the light probe, then light geometry with the matching sun.
  for (let i = 0; i < env.image.data.length; i++) env.image.data[i] = Math.min(0x4c00, env.image.data[i])
  scene.environment = env
  scene.environmentIntensity = 0.44
  scene.environmentRotation.y = -2.56
  const dome = mesh(
    scene,
    new T.SphereGeometry(860, 40, 20),
    new T.ShaderMaterial({
      uniforms: { pano: { value: env }, sun: { value: sunDir } },
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform sampler2D pano;uniform vec3 sun;varying vec3 v;
    void main(){
      vec3 d=normalize(v);
      float dawn=1.-smoothstep(-.05,.45,d.y);
      float a=distance(sun,d);
      float u=atan(d.z,d.x)-atan(sun.z,sun.x);
      vec2 uv=vec2(u/6.283185+.5996,.5+asin(clamp(d.y-.022,-1.,1.))/.3e1);
      vec3 sky=texture2D(pano,uv).rgb;
      sky*=mix(vec3(.36,.51,.74),vec3(.72,.4,.24),dawn)*.8;
      sky+=vec3(1.,.43,.14)*(.48*exp(-a*4.)+1.9*exp(-a*18.)+11.*(1.-smoothstep(.019,.021,a)));
      gl_FragColor=vec4(sky,1.);
    }`,
    }),
  )
  dome.renderOrder = -99
  return dome
}
const postFX = `
uniform sampler2D frame,depthTex;
uniform mat4 invVP,vp,oldVP;
uniform vec3 eye;
uniform vec2 pixel;
uniform float motion;
uniform bool high;
uniform float brightness, saturation;
varying vec2 uv0;
float rand(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711,.005837))));}
vec3 world(vec2 uv,float depth){
  vec4 w=invVP*vec4(vec3(uv,depth)*2.-1.,1.);
  return w.xyz/w.w;
}
vec3 fxaa(vec2 uv){
  vec2 e=pixel*.75;
  vec3 c=texture2D(frame,uv).rgb;
  vec3 nw=texture2D(frame,uv+vec2(-e.x,-e.y)).rgb;
  vec3 ne=texture2D(frame,uv+vec2(e.x,-e.y)).rgb;
  vec3 sw=texture2D(frame,uv+vec2(-e.x,e.y)).rgb;
  vec3 se=texture2D(frame,uv+vec2(e.x,e.y)).rgb;
  vec3 lum=vec3(.299,.587,.114);
  float lc=dot(c,lum),l0=dot(nw,lum),l1=dot(ne,lum),l2=dot(sw,lum),l3=dot(se,lum);
  float mn=min(lc,min(min(l0,l1),min(l2,l3)));
  float mx=max(lc,max(max(l0,l1),max(l2,l3)));
  if(mx-mn<max(.035,mx*.12))return c;
  vec2 dir=vec2(-((l0+l1)-(l2+l3)),(l0+l2)-(l1+l3));
  float rs=1./(min(abs(dir.x),abs(dir.y))+max((l0+l1+l2+l3)*.03125,.0078125));
  dir=clamp(dir*rs,vec2(-3.5),vec2(3.5))*pixel;
  vec3 a=.5*(texture2D(frame,uv+dir*(1./3.-.5)).rgb+texture2D(frame,uv+dir*(2./3.-.5)).rgb);
  vec3 b=.5*a+.25*(texture2D(frame,uv-dir*.5).rgb+texture2D(frame,uv+dir*.5).rgb);
  float lb=dot(b,lum);
  return(lb<mn||lb>mx)?a:b;
}
void main(){
  vec3 col=fxaa(uv0);
  float z=texture2D(depthTex,uv0).r;
  vec3 p=world(uv0,z);
  float grain=rand(gl_FragCoord.xy);
  if(motion>.01&&z<.9999){
    vec4 old=oldVP*vec4(p,1.);
    vec2 vel=clamp((old.xy/old.w*.5+.5-uv0)*motion,vec2(-.0055),vec2(.0055));
    float mask=smoothstep(.24,.56,length((uv0-.5)*vec2(1.5,1.)));
    if(mask>.01){
      vec3 blur=vec3(0.);
      for(int j=0;j<4;j++)blur+=texture2D(frame,uv0+vel*(float(j)+grain)*.25).rgb;
      col=mix(col,blur*.25,.28*mask);
    }
  }
  vec3 bloom=vec3(0.);
  for(int j=0;j<8;j++){
    float a=float(j)*2.39996+grain*.45;
    vec3 ring=texture2D(frame,uv0+vec2(cos(a),sin(a))*pixel*(2.+float(j)*1.65)).rgb;
    bloom+=max(ring-1.24,0.);
  }
  col+=bloom*.034;
  col*=1.-.3*dot((uv0-.5)*1.65,(uv0-.5)*1.65);
  col*=vec3(1.065,1.016,.995)*brightness;
  col=clamp((col*(2.51*col+.03))/(col*(2.43*col+.59)+.14),0.,1.);
  col+=vec3(.001,.005,.014)*(1.-col);
  col=mix(vec3(dot(col,vec3(.2126,.7152,.0722))),col,1.1*saturation);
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
    high: { value: true },
    brightness: { value: 1 },
    saturation: { value: 1 },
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
  return (scene, cam, high, motion, graphics, splitRect = null) => {
    u.brightness.value = graphics.brightness / 100
    u.saturation.value = graphics.saturation / 100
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
    target.setSize(bufW, Math.max(1, rtH))
    u.pixel.value.set(1 / bufW, 1 / Math.max(1, rtH))
    u.high.value = high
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
      size: 0.024,
      map: drop,
      transparent: true,
      opacity: 0.48,
      vertexColors: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  dust.frustumCulled = false
  scene.add(dust)
  return (riders, now) => {
    let c = 0
    for (const p of riders) {
      if (p.speed < 2) continue
      const nosOn = Boolean(p.nos)
      const nosPow = p.nosCorner ? 0.65 : 1
      const amount = nosOn ? (p.nosCorner ? 52 : 84) : Math.ceil(16 + Math.abs(p.side) * 5)
      const hue = new T.Color(nosOn ? gifts[p.nos].color : 0xa4bcd5)
      for (let i = 0; i < amount; i++) {
        const u = (now * 2.8 + i * 0.61803) % 1,
          v = Math.sin(i * 52.2)
        const t = track(p.d - 1.4 - p.speed * u * (nosOn ? 0.22 * nosPow : 0.102), p.side + v * (0.08 + u * 0.41))
        pos.setXYZ(
          c,
          t.x,
          0.046 + (nosOn ? 0.54 * nosPow : 0.32) * 4 * u * (1 - u) * (0.64 + 0.34 * Math.cos(i * 17)),
          t.z,
        )
        const bright = (1 - u) * (nosOn ? 3 * nosPow : 0.87)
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
  const stage = new T.Group(),
    positions = []
  const center = track(Math.round(arenaLap('A') * 0.09))
  stage.position.set(center.x, 0, center.z)
  stage.rotation.y = center.yaw
  scene.add(stage)

  // Stepped wide brushed-steel victory dais floor + LED rim strip + truss championship backdrop wall
  const dais = mesh(stage, box, std(0x141821, { metalness: 0.55, roughness: 0.34 }), 0, 0.08, 0.05)
  dais.scale.set(4.5, 0.16, 2.2)
  dais.receiveShadow = true
  const trim = mesh(stage, box, basic(new T.Color(0.22, 0.74, 0.42).multiplyScalar(1.6)), 0, 0.165, 1.15)
  trim.scale.set(4.52, 0.03, 0.04)

  const wallMat = std(0x10141c, { metalness: 0.45, roughness: 0.38 })
  const backWall = mesh(stage, box, wallMat, 0, 1.62, -0.82)
  backWall.scale.set(4.2, 3.05, 0.14)
  backWall.castShadow = backWall.receiveShadow = true
  for (const px of [-2.05, 2.05]) {
    const col = mesh(stage, box, std(0x7c8694, { metalness: 0.8, roughness: 0.28 }), px, 1.62, -0.78)
    col.scale.set(0.14, 3.15, 0.18)
  }
  const backLogo = paint(512, 128, (c, w, h) => {
    c.fillStyle = '#0B0D10'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#37BD6B'
    c.fillRect(0, h - 10, w, 10)
    c.font = 'italic 900 72px Barlow'
    c.fillStyle = '#FEFFFF'
    c.textAlign = 'center'
    c.fillText('SKUTERRAN', w / 2, 76)
  })
  mesh(
    stage,
    new T.PlaneGeometry(3.6, 0.72),
    std(0xffffff, { map: backLogo, emissiveMap: backLogo, emissive: 0x37bd6b, emissiveIntensity: 0.28, roughness: 0.35 }),
    0,
    2.56,
    -0.74,
  )

  const blocks = [0, -1.24, 1.24].map((x, i) => {
    const group = new T.Group(),
      h = [0.96, 0.66, 0.49][i]
    group.position.x = x
    stage.add(group)
    const base = mesh(group, box, std(0x161a23, { metalness: 0.48, roughness: 0.32 }), 0, h / 2, 0)
    base.scale.set(1.18, h, 1.18)
    base.castShadow = base.receiveShadow = true
    const color = [0xffdf12, 0xc3cee0, 0xe89555][i]
    const cap = mesh(group, box, std(0x222834, { metalness: 0.62, roughness: 0.28 }), 0, h - 0.02, 0)
    cap.scale.set(1.24, 0.04, 1.24)
    const rail = mesh(group, box, std(color, { metalness: 0.75, roughness: 0.22, emissive: color, emissiveIntensity: 0.35 }), 0, h - 0.045, 0)
    rail.scale.set(1.20, 0.045, 1.22)
    const map = paint(128, 128, (c) => {
      c.fillStyle = 'white'
      c.font = 'italic 900 132px Barlow'
      c.textAlign = 'center'
      c.fillText(i + 1, 64, 108)
    })
    mesh(group, new T.PlaneGeometry(0.40, 0.40), basic(color, { map, transparent: true }), 0, h * 0.46, 0.595)
    positions.push(stage.localToWorld(V(x, h - 0.238, 0)))
    return group
  })
  return {
    stage,
    pose(winners, models, now) {
      blocks.forEach((block, i) => {
        block.visible = !!winners[i]
        if (block.visible) models.get(winners[i]).celebrate(i, now, positions[i], center.yaw)
      })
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
    cam2 = new T.PerspectiveCamera(48, 1, 0.08, 950)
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
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -12, right: 12, bottom: -12, top: 12, near: 0.5, far: 85 })
  sun.shadow.normalBias = 0.015
  sun.shadow.bias = -0.00015
  sun.shadow.radius = 3.2
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const fill = new T.HemisphereLight(0xe6f0ff, 0x776e78, 1.18)
  scene.add(sun, sun.target, fill)
  const arenaScenes = new Map()
  const decorations = typeof __ARENA_MODELS__ === 'undefined' ? [] : __ARENA_MODELS__
  for (const id of arenaIds) {
    setArena(id)
    const root = new T.Group()
    scene.add(root)
    arenaScenes.set(id, { root, ...harbor(root, asphalt, concrete, metal, id) })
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
    skids = skidTracks(scene)
  const models = new Map(),
    podium = awards(scene)
  const look = V(),
    desired = V(),
    target = V(),
    look2 = V(),
    desired2 = V(),
    target2 = V()
  let lastCamera = '',
    lastFollowKey = '',
    lastViewMode = '',
    wasSplit = false,
    swing = 1,
    mode = 'Kejar',
    graphics = defaults,
    quality = graphics.quality,
    resolution = 1,
    auto = true,
    lastTime = 0,
    autoView = 'Kejar',
    autoBag = [],
    autoUntil = 0,
    autoEventCool = 0,
    prevAutoNos = null,
    animNow = 0,
    frameSeq = 0
  function resize() {
    const w = canvas.clientWidth || 1,
      h = canvas.clientHeight || 1
    cam.aspect = w / h
    cam2.aspect = w / Math.max(1, h * 0.5)
    const factor = quality === 'Hemat' ? 0.72 : quality === 'Tinggi' ? 1 : resolution
    renderer.setPixelRatio(
      Math.min(devicePixelRatio, quality === 'Tinggi' ? 1.85 : 1.45, Math.sqrt(2600000 / (w * h))) * factor * graphics.scale / 100,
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
    arenaScene.update?.(animNow)
    const replay = race.replay,
      focus = race.focus,
      now = race.now
    const poses =
      replay || smoothPoses ||
      race.riders.map((p) =>
        p.finish == null ? p : { ...p, d: p.d + Math.min(38, (race.time - p.finish) * p.speed), nos: null },
      )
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
    const autoModes = ['Kejar', 'Udara', 'POV', 'Duel']
    const popAutoBag = (exclude) => {
      if (!autoBag.length) {
        autoBag = autoModes.filter((m) => race.riders.length >= 2 || m !== 'Duel')
        for (let i = autoBag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1))
          ;[autoBag[i], autoBag[j]] = [autoBag[j], autoBag[i]]
        }
        if (autoBag.length > 1 && autoBag[0] === exclude) autoBag.push(autoBag.shift())
      }
      const pick = autoBag.shift() || 'Kejar'
      return pick === exclude && autoBag.length ? autoBag.shift() : pick
    }
    const useAutoView = (next, dur, eventCool = 0) => {
      autoView = next
      autoBag = autoBag.filter((m) => m !== next)
      autoUntil = animNow + dur
      if (eventCool) autoEventCool = animNow + eventCool
    }
    const nearbyActive =
      race.phase === 'race'
        ? poses.filter((p) => p.id !== follow.id && p.finish == null && Math.abs(loopDist(p.d, follow.d)) < 5.5)
        : []
    const tight = nearbyActive.find((p) => Math.abs(p.d - follow.d) < 2.2)
    if (race.phase !== 'race') {
      autoView = 'Kejar'
      autoBag = []
      autoUntil = 0
      autoEventCool = 0
      prevAutoNos = null
    } else if (auto) {
      if (race.time < 2.6) {
        autoView = 'Kejar'
        autoUntil = animNow + 1.4
      } else {
        const nosBurst = Boolean(follow.nos && prevAutoNos !== follow.nos)
        const rubBurst = (follow.rub || 0) > 0.25
        const packCurve = Math.abs(bend(follow.d || 0)) > 0.016 && nearbyActive.length >= 2
        if (animNow > autoEventCool && (rubBurst || (tight && autoView !== 'Duel'))) {
          useAutoView('Duel', 3.6 + Math.random() * 1.2, 8.5)
        } else if (animNow > autoEventCool && nosBurst) {
          useAutoView(autoView !== 'POV' ? 'POV' : 'Kejar', 3.8 + Math.random() * 1.2, 7.5)
        } else if (animNow > autoEventCool && packCurve && autoView !== 'Udara') {
          useAutoView('Udara', 3.5 + Math.random() * 1.2, 8.5)
        } else if (animNow >= autoUntil) {
          useAutoView(popAutoBag(autoView), 3.6 + Math.random() * 1.8)
        }
      }
      prevAutoNos = follow.nos || null
    }
    let view = auto && race.phase === 'race' ? autoView : mode
    if (race.phase === 'idle' || race.phase === 'grid' || race.phase === 'lights' || race.phase === 'lapVote') view = 'Grid'
    if (replay || (auto && leader && leader.d > race.endDistance - 6 && leader.d < race.endDistance + 8 && race.phase === 'race')) {
      view = 'Finis'
      follow = leader
    }
    podium.stage.visible = race.phase === 'podium' && !replay
    if (podium.stage.visible) {
      view = 'Podium'
      follow = { side: 0, d: podD }
    }
    const split =
      (document.body.classList.contains('broadcast') || document.body.classList.contains('overlay')) &&
      view === 'Duel' &&
      poses.length >= 1
    const follow2 = split
      ? race.order
          .filter((q) => q.id !== follow.id && q.finish == null)
          .sort((a, b) => Math.abs(loopDist(a.d, follow.d)) - Math.abs(loopDist(b.d, follow.d)))
          .map((q) => poses.find((p) => p.id === q.id))
          .find(Boolean) ||
        poses.find((p) => p.id !== follow.id) ||
        follow
      : null
    const visible = poses.filter(
      (p) =>
        !follow ||
        Math.abs(loopDist(p.d, follow.d)) < 95 ||
        (follow2 && Math.abs(loopDist(p.d, follow2.d)) < 95) ||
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
    const fov = (portrait ? 61 : 48) + graphics.fov + (follow.nos ? 4 : 0) + (view === 'Duel' ? 4 : 0) + (view === 'POV' ? 20 : 0)
    const key = view + ':' + follow.id + (split ? ':2:' + (follow2?.id || '') : '')
    const focusChanged = lastFollowKey !== follow.id || lastTime > now
    const sameRiderSwitch = lastCamera !== key && !focusChanged && view !== 'POV' && lastViewMode !== 'POV' && split === wasSplit
    const cut = (lastCamera !== key && !sameRiderSwitch) || lastTime > now
    const cut2 = cut || !wasSplit
    lastCamera = key
    lastFollowKey = follow.id
    lastViewMode = view
    wasSplit = split
    lastTime = now
    const sign = side > 0 ? -1 : 1
    if (cut) swing = sign
    for (const { d, arch } of arenaScene.arches)
      arch.visible = view !== 'Udara' || Math.abs(mod(follow.d - d + lap / 2, lap) - lap / 2) > 12
    cam.fov = cut ? fov : cam.fov + (fov - cam.fov) * (1 - Math.exp(-5.6 * dt))
    cam.updateProjectionMatrix()
    const back = portrait ? 4.85 : 4.54
    const offset = portrait ? 0.68 : 1.34
    const place = (dist, x, height, out, ref = follow) => {
      const p = track(ref.d - 0.763 + dist, x)
      out.set(p.x, height, p.z)
    }
    cam.up.set(0, 1, 0)
    if (view === 'Podium') {
      const camPoint = track(
        podD - (portrait ? Math.max(7.4, 4.05 / cam.aspect) : 6.28),
        Math.sin(animNow * 0.6) * 0.36,
      )
      desired.set(camPoint.x, 1.35, camPoint.z)
      target.copy(podium.stage.position)
      target.y = portrait ? 1.39 : 1.11
    } else if (view === 'Finis') {
      const s = track(race.endDistance, -5.52),
        a = track(race.endDistance, 0)
      desired.set(s.x, 1.11, s.z)
      target.set(a.x, 0.86, a.z)
    } else if (view === 'Udara') {
      place(-6.2, 0, portrait ? 11 : 8, desired)
      place(2, 0, 0, target)
    } else if (view === 'POV') {
      const followModel = models.get(race.riders.find((q) => q.id === follow.id))
      if (followModel) {
        followModel.update(follow, animNow, false, dt, true)
        followModel._seq = frameSeq
        followModel.povMount(desired, target, follow)
      } else {
        place(-0.22, side, 1.48, desired)
        place(16, side + (follow.lean || 0) * 1.15, 1.04, target)
      }
      const fwd = V().subVectors(target, desired).normalize()
      const worldUp = V(0, 1, 0)
      const rightAxis = V().crossVectors(fwd, worldUp).normalize()
      const camRoll = clamp(-(follow.lean || 0) * 0.22, -0.22, 0.22)
      cam.up.copy(worldUp).addScaledVector(rightAxis, Math.sin(camRoll)).normalize()
    } else if (split) {
      const sx1 = clamp(side + swing * 1.15, -4.65, 4.65)
      place(-4.1, sx1, 1.28, desired, follow)
      place(0.85, side + (follow.lean || 0) * 0.26, 0.98, target, follow)
      const solo = follow2.id === follow.id
      const fov2 = (portrait ? 61 : 48) + graphics.fov + (follow2.nos ? 4 : 0) + 4
      cam2.aspect = activeAspect
      cam2.fov = cut ? fov2 : cam2.fov + (fov2 - cam2.fov) * (1 - Math.exp(-5.6 * dt))
      cam2.updateProjectionMatrix()
      if (solo) {
        place(4.35, clamp(side - swing * 1.45, -4.65, 4.65), 1.34, desired2, follow2)
        place(-0.25, side, 0.98, target2, follow2)
      } else {
        const s2 = follow2.side || 0
        place(-4.1, clamp(s2 - swing * 1.15, -4.65, 4.65), 1.28, desired2, follow2)
        place(0.85, s2 + (follow2.lean || 0) * 0.26, 0.98, target2, follow2)
      }
      look2.lerp(target2, cut2 ? 1 : 1 - Math.exp(-20 * dt))
      cam2.position.lerp(desired2, cut2 ? 1 : 1 - Math.exp(-20 * dt))
      cam2.lookAt(look2)
      cam2.updateMatrixWorld()
    } else if (view === 'Duel') {
      place(portrait ? -4.15 : -3.06, clamp(side + swing * 4.15, -5.26, 5.26), 1.12, desired)
      place(0.3, side, 0.96, target)
    } else if (view === 'Grid') {
      place(-4.24, clamp(side + 1.34, -4.5, 4.5), 1.67, desired)
      place(1, portrait ? side - 0.12 : side * 0.69, 1.01, target)
    } else {
      const cx = clamp(side + offset, -4.76, 4.82)
      place(-back, cx, 1.31 + Math.sin(animNow * 3.5) * 0.008, desired)
      place(0.58, side + 0.04 + (follow.lean || 0) * 0.28, 1.01, target)
    }
    const camLerp = cut || view === 'POV' ? 1 : 1 - Math.exp((sameRiderSwitch ? -8.5 : -24) * dt)
    const lookLerp = cut ? 1 : 1 - Math.exp(view === 'POV' ? -28 * dt : (sameRiderSwitch ? -9.5 : -24) * dt)
    cam.position.lerp(desired, camLerp)
    look.lerp(target, lookLerp)
    cam.lookAt(look)
    cam.updateMatrixWorld()
    dome.position.copy(cam.position)
    sun.target.position.set(t.x, 0, t.z)
    sun.position.copy(sun.target.position).add(V(-17, 20, -32))
    const applyCamVis = (activeCam, ref) => {
      if (view === 'Podium') return podium.pose(race.order.filter((p) => p.finish != null).slice(0, 3), models, animNow)
      for (const p of visible) {
        const m = models.get(race.riders.find((q) => q.id === p.id))
        if (!m) continue
        const pos = track(p.d - 0.76, p.side)
        const depth = V(pos.x, 1, pos.z).applyMatrix4(activeCam.matrixWorldInverse).z
        const ahead = loopDist(p.d, ref.d)
        const nearPov =
          view === 'POV' &&
          p.id !== ref.id &&
          (depth > -0.55 || activeCam.position.distanceTo(V(pos.x, 1.25, pos.z)) < 0.62)
        const blocks =
          (view === 'Duel' && !split && depth > -2.5) ||
          (view === 'Grid' && depth > -2.4) ||
          ((view === 'Kejar' || split) && ahead < -1.65 && ahead > -7 && Math.abs(p.side - (ref.side || 0)) < 2.25) ||
          nearPov
        m.root.visible = view === 'POV' && p.id === ref.id ? true : depth < -0.94 && !(blocks && p.id !== ref.id)
        if (m.root.visible && m._seq !== frameSeq) {
          m.update(p, animNow, false, dt, view === 'POV' && p.id === ref.id)
          m._seq = frameSeq
        }
      }
    }
    pit.forEach((p, i) => {
      const m = models.get(p)
      m.root.visible = true
      m.update({ d: 10 + i * 2, side: 7.3, speed: 0, lean: 0, acc: 0, drift: 0 }, animNow, false, dt, false)
    })
    for (const [i, s] of arenaScene.signals.entries())
      s.material.color.copy(
        race.phase === 'lights' && race.elapsed >= i
          ? new T.Color(6, 0.008, 0.002)
          : new T.Color(0.042, 0.008, 0.006),
      )
    skids(view === 'Podium' || race.phase !== 'race' ? [] : visible, race.time, dt <= 0)
    particles(view === 'Podium' ? [] : visible, animNow)
    const highFx = graphics.reflections && ((quality !== 'Hemat' && resolution > 0.68) || quality === 'Tinggi')
    const speedBlur = clamp(((follow.speed || 0) - 24) / 14, 0, 1)
    const blurAmt =
      !graphics.blur || cut || dt <= 0 || Math.abs(follow.lean || 0) > 0.24 || (view !== 'Kejar' && view !== 'POV' && !split)
        ? 0
        : speedBlur * 0.14
    if (split) {
      const botH = Math.floor(cssH * 0.5),
        topH = Math.max(1, cssH - botH)
      const bufH = canvas.height || cssH,
        rtBot = Math.floor(bufH * 0.5),
        rtTop = Math.max(1, bufH - rtBot)
      applyCamVis(cam, follow)
      composite(scene, cam, highFx, blurAmt, graphics, { slot: 0, vpY: botH, vpH: topH, rtH: rtTop })
      applyCamVis(cam2, follow2)
      const t2 = track(follow2.d - 0.763, follow2.side)
      dome.position.copy(cam2.position)
      sun.target.position.set(t2.x, 0, t2.z)
      sun.position.copy(sun.target.position).add(V(-17, 20, -32))
      composite(scene, cam2, highFx, blurAmt, graphics, { slot: 1, vpY: 0, vpH: botH, rtH: rtBot })
      // Ensure all nearby visible riders are updated once and unhidden before projecting tags across both viewports
      for (const p of visible) {
        const m = models.get(race.riders.find((q) => q.id === p.id))
        if (!m) continue
        m.root.visible = true
        if (m._seq !== frameSeq) {
          m.update(p, animNow, false, dt, false)
          m._seq = frameSeq
        }
      }
    } else {
      applyCamVis(cam, follow)
      composite(scene, cam, highFx, blurAmt, graphics)
    }
    return { view, models, cam, cam2: split ? cam2 : null, follow, follow2, split }
  }
  return {
    draw,
    resize,
    setMode(v) {
      mode = v
      auto = v === 'Otomatis'
      if (auto) {
        mode = 'Kejar'
        autoView = 'Kejar'
        autoBag = []
        autoUntil = 0
        autoEventCool = 0
      }
      lastCamera = ''
    },
    setGraphics(next) {
      const resizeNeeded = quality !== next.quality || graphics.scale !== next.scale
      graphics = next
      quality = next.quality
      renderer.shadowMap.enabled = next.shadows
      if (resizeNeeded) resize()
    },
    adapt(fps) {
      if (quality !== 'Auto') return
      const prior = resolution
      resolution = clamp(prior + (fps < 33 ? -0.13 : fps > 56 ? 0.045 : 0), 0.64, 1)
      if (prior !== resolution) resize()
    },
  }
}
