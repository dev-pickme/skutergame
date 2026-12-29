import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { V, mesh, box, std, basic, paint } from './geometry.js'
import { harbor } from './harbor.js'
import { createRider } from './rider.js'
import { defaults } from './session.js'
import { clamp, track, LAP, mod, setArena, arenaIds } from './track.js'
import { gifts } from './race.js'

const sunDir = V(-0.36, 0.13, -0.94).normalize()
function sky(scene, env) {
  env.mapping = T.EquirectangularReflectionMapping
  env.wrapS = T.RepeatWrapping
  // Clamp the solar disc in the light probe, then light geometry with the matching sun.
  for (let i = 0; i < env.image.data.length; i++) env.image.data[i] = Math.min(0x4c00, env.image.data[i])
  scene.environment = env
  scene.environmentIntensity = 0.27
  scene.environmentRotation.y = -2.56
  const dome = mesh(
    scene,
    new T.SphereGeometry(510, 40, 20),
    new T.ShaderMaterial({
      uniforms: { pano: { value: env }, sun: { value: sunDir }, cityNight: { value: false } },
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform sampler2D pano;uniform vec3 sun;uniform bool cityNight;varying vec3 v;
    void main(){
      vec3 d=normalize(v);
      float dawn=1.-smoothstep(-.05,.45,d.y);
      float a=distance(sun,d);
      float u=atan(d.z,d.x)-atan(sun.z,sun.x);
      vec2 uv=vec2(u/6.283185+.5996,.5+asin(clamp(d.y-.022,-1.,1.))/.3e1);
      vec3 sky=texture2D(pano,uv).rgb;
      sky*=mix(vec3(.36,.51,.74),vec3(.72,.4,.24),dawn)*.8;
      sky+=vec3(1.,.43,.14)*(.48*exp(-a*4.)+1.9*exp(-a*18.)+11.*(1.-smoothstep(.019,.021,a)));
      if(cityNight) sky=mix(vec3(.012,.017,.08),vec3(.29,.09,.33),dawn)+sky*vec3(.018,.035,.14);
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
void main(){
  vec4 base=texture2D(frame,uv0);
  vec3 col=base.rgb;
  float z=texture2D(depthTex,uv0).r;
  vec3 p=world(uv0,z);
  float grain=rand(gl_FragCoord.xy);
  // Reproject actual wet-road pixels. Unresolved rays retain the HDR environment.
  if(high && base.a<.96 && abs(p.y)<.05){
    vec3 ray=reflect(normalize(p-eye),vec3(0.,1.,0.));
    float rough=base.a;
    ray.xz+=(vec2(grain,rand(gl_FragCoord.yx))-.5)*.026*rough;
    float t=.045+grain*.075, prev=0.;
    for(int j=0;j<17;j++){
      t=t*1.31+.07;
      vec4 screen=vp*vec4(p+ray*t,1.);
      vec2 st=screen.xy/screen.w*.5+.5;
      if(any(greaterThan(abs(st-.5),vec2(.499))))break;
      float gap=screen.z/screen.w*.5+.5-texture2D(depthTex,st).r;
      if(gap>0.){
        if(gap<.2*(t-prev+.55)/(screen.w*screen.w)){
          vec3 hit=texture2D(frame,st).rgb;
          col=mix(col,min(hit,vec3(3.)),(.64-.56*rough)*smoothstep(0.,.065,min(st.x,1.-st.x)));
        }
        break;
      }
      prev=t;
    }
  }
  if(motion>.01&&z<.9999){
    vec4 old=oldVP*vec4(p,1.);
    vec2 vel=clamp((old.xy/old.w*.5+.5-uv0)*motion,vec2(-.019),vec2(.019));
    float mask=smoothstep(.12,.46,length((uv0-.5)*vec2(1.65,1.)));
    if(mask>.01){
      vec3 blur=vec3(0.);
      for(int j=0;j<4;j++)blur+=texture2D(frame,uv0+vel*(float(j)+grain)*.25).rgb;
      col=mix(col,blur*.25,.73*mask);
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
  gl_FragColor.rgb+=(grain-.5)*.012;
}`
function fx(renderer) {
  const target = new T.WebGLRenderTarget(1, 1, {
    type: renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
    depthTexture: new T.DepthTexture(1, 1),
    samples: 0,
  })
  const post = new T.Scene(),
    ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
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
  return (scene, cam, high, motion, graphics) => {
    u.brightness.value = graphics.brightness / 100
    u.saturation.value = graphics.saturation / 100
    const { width: w, height: h } = renderer.domElement
    target.setSize(w, h)
    u.pixel.value.set(1 / w, 1 / h)
    u.high.value = high
    u.oldVP.value.copy(u.vp.value)
    u.motion.value = motion
    u.vp.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    u.invVP.value.copy(u.vp.value).invert()
    u.eye.value.copy(cam.position)
    renderer.setRenderTarget(target)
    renderer.render(scene, cam)
    renderer.setRenderTarget(null)
    renderer.render(post, ortho)
  }
}
function spray(scene) {
  const geo = new T.BufferGeometry(),
    n = 16 * 84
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
      const amount = p.nos ? 84 : Math.ceil(16 + Math.abs(p.side) * 5)
      const hue = new T.Color(p.nos ? gifts[p.nos].color : 0xa4bcd5)
      for (let i = 0; i < amount; i++) {
        const u = (now * 2.8 + i * 0.61803) % 1,
          v = Math.sin(i * 52.2)
        const t = track(p.d - 1.4 - p.speed * u * (p.nos ? 0.22 : 0.102), p.side + v * (0.08 + u * 0.41))
        pos.setXYZ(
          c,
          t.x,
          0.046 + (p.nos ? 0.54 : 0.32) * 4 * u * (1 - u) * (0.64 + 0.34 * Math.cos(i * 17)),
          t.z,
        )
        const bright = (1 - u) * (p.nos ? 3 : 0.87)
        col.setXYZ(c++, hue.r * bright, hue.g * bright, hue.b * bright)
      }
    }
    geo.setDrawRange(0, c)
    pos.needsUpdate = col.needsUpdate = true
  }
}
function awards(scene) {
  const stage = new T.Group(),
    positions = []
  const center = track(49)
  stage.position.set(center.x, 0, center.z)
  stage.rotation.y = center.yaw
  scene.add(stage)
  const blocks = [0, -1.19, 1.19].map((x, i) => {
    const group = new T.Group(),
      h = [0.94, 0.64, 0.47][i]
    group.position.x = x
    stage.add(group)
    const base = mesh(group, box, std(0x161921, { metalness: 0.35 }), 0, h / 2, 0)
    base.scale.set(1.18, h, 1.19)
    base.castShadow = true
    const color = [0xffdf12, 0xc3cee0, 0xe89555][i]
    const rail = mesh(group, box, basic(color), 0, h - 0.042, 0)
    rail.scale.set(1.18, 0.054, 1.2)
    const map = paint(128, 128, (c) => {
      c.fillStyle = 'white'
      c.font = 'italic 900 135px Barlow'
      c.textAlign = 'center'
      c.fillText(i + 1, 64, 110)
    })
    mesh(group, new T.PlaneGeometry(0.39, 0.39), basic(color, { map, transparent: true }), 0, h * 0.46, 0.6)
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
    cam = new T.PerspectiveCamera(48, 1, 0.095, 590)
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
  scene.fog = new T.FogExp2(0xe7ab8d, 0.0053)
  const sun = new T.DirectionalLight(0xffdbac, 3.45)
  sun.castShadow = true
  sun.shadow.mapSize.set(1536, 1536)
  Object.assign(sun.shadow.camera, { left: -18, right: 18, bottom: -18, top: 18, near: 0.1, far: 103 })
  sun.shadow.normalBias = 0.025
  sun.shadow.bias = -0.00025
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const fill = new T.HemisphereLight(0xe6f0ff, 0x776e78, 1.03)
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
    particles = spray(scene)
  const models = new Map(),
    podium = awards(scene)
  const look = V(),
    desired = V(),
    target = V()
  let lastCamera = '',
    swing = 1,
    mode = 'Kejar',
    graphics = defaults,
    quality = graphics.quality,
    resolution = 1,
    auto = true,
    lastTime = 0,
    cutUntil = 0,
    duelEnd = 0
  function resize() {
    const w = canvas.clientWidth || 1,
      h = canvas.clientHeight || 1
    cam.aspect = w / h
    const factor = quality === 'Hemat' ? 0.72 : quality === 'Tinggi' ? 1 : resolution
    renderer.setPixelRatio(
      Math.min(devicePixelRatio, quality === 'Tinggi' ? 1.65 : 1.3, Math.sqrt(2200000 / (w * h))) * factor * graphics.scale / 100,
    )
    renderer.setSize(w, h, false)
    cam.updateProjectionMatrix()
  }
  new ResizeObserver(resize).observe(canvas)
  resize()
  function draw(race, dt, smoothPoses) {
    const selectedArena = race.arena || 'A'
    if (selectedArena !== activeArena) {
      activeArena = setArena(selectedArena)
      const night = activeArena === 'B'
      dome.material.uniforms.cityNight.value = night
      scene.fog.color.set(night ? 0x463469 : 0xe7ab8d)
      scene.fog.density = night ? .007 : .0053
      scene.environmentIntensity = night ? .15 : .27
      sun.color.set(night ? 0x89aeff : 0xffdbac)
      sun.intensity = night ? 1.65 : 3.45
      fill.color.set(night ? 0x9bcaff : 0xe6f0ff)
      fill.groundColor.set(night ? 0xc075ac : 0x776e78)
      for (const [id, data] of arenaScenes) data.root.visible = id === activeArena
      const start = track(49)
      podium.stage.position.set(start.x, 0, start.z)
      podium.stage.rotation.y = start.yaw
    }
    const arenaScene = arenaScenes.get(activeArena)
    const replay = race.replay,
      focus = race.focus,
      now = race.now
    const poses =
      replay || smoothPoses ||
      race.riders.map((p) =>
        p.finish == null ? p : { ...p, d: p.d + Math.min(38, (race.time - p.finish) * p.speed), nos: null },
      )
    const visible = poses.filter((p) => !focus || Math.abs(p.d - focus.d) < 70 || p.d > race.endDistance - 24 || replay)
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
    const leader = poses.find((p) => p.id === race.order[0]?.id)
    const active = poses.find((p) => p.id === focus?.id) || { d: 1, side: 0, lean: 0, speed: 0 }
    let follow = active
    if (focus?.finish != null && race.phase === 'race')
      follow = poses.find((p) => p.id === race.order.find((q) => q.finish == null)?.id) || active
    const tight =
      race.phase === 'race' &&
      race.riders.find(
        (p) =>
          p !== focus &&
          p.finish == null &&
          Math.abs(p.d - follow.d) < 1.1 &&
          Math.abs(p.side - follow.side) > 1,
      )
    if (auto && now > cutUntil && tight && mode === 'Kejar' && race.time > 13) {
      duelEnd = now + 3.3
      cutUntil = now + 18
    }
    let view = mode
    if ((now < duelEnd && auto && race.phase === 'race') || mode === 'Duel') view = 'Duel'
    if (race.phase === 'idle' || race.phase === 'grid' || race.phase === 'lights' || race.phase === 'arenaVote' || race.phase === 'lapVote') view = 'Grid'
    if (replay || (auto && leader && leader.d > race.endDistance - 6 && leader.d < race.endDistance + 8 && race.phase === 'race')) {
      view = 'Finis'
      follow = leader
    }
    podium.stage.visible = race.phase === 'podium' && !replay
    if (podium.stage.visible) {
      view = 'Podium'
      follow = { side: 0, d: 49 }
    }
    const portrait = cam.aspect < 0.85
    const t = track(follow.d - 0.763, follow.side),
      side = follow.side
    const fov = (portrait ? 61 : 48) + graphics.fov + (follow.nos ? 4 : 0) + (view === 'Duel' ? 6 : 0)
    const key = view + ':' + follow.id
    const cut = lastCamera !== key || lastTime > now
    lastCamera = key
    lastTime = now
    const sign = side > 0 ? -1 : 1
    if (cut) swing = sign
    for (const { d, arch } of arenaScene.arches)
      arch.visible = view !== 'Udara' || Math.abs(mod(follow.d - d + LAP / 2, LAP) - LAP / 2) > 12
    cam.fov = cut ? fov : cam.fov + (fov - cam.fov) * (1 - Math.exp(-5.6 * dt))
    cam.updateProjectionMatrix()
    const back = portrait ? 4.85 : 4.54
    const offset = portrait ? 0.68 : 1.34
    const place = (dist, x, height, out) => {
      const p = track(follow.d - 0.763 + dist, x)
      out.set(p.x, height, p.z)
    }
    if (view === 'Podium') {
      const camPoint = track(
        49 - (portrait ? Math.max(7.4, 4.05 / cam.aspect) : 6.28),
        Math.sin(now * 0.6) * 0.36,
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
    } else if (view === 'Duel') {
      place(portrait ? -4.15 : -3.06, clamp(side + swing * 4.15, -5.26, 5.26), 1.12, desired)
      place(0.3, side, 0.96, target)
    } else if (view === 'Grid') {
      place(-4.24, clamp(side + 1.34, -4.5, 4.5), 1.67, desired)
      place(1, portrait ? side - 0.12 : side * 0.69, 1.01, target)
    } else {
      const cx = clamp(side + offset, -4.76, 4.82)
      place(-back, cx, 1.31 + Math.sin(now * 4) * 0.012, desired)
      place(0.58, side + 0.04 + follow.lean * 0.45, 1.01, target)
    }
    cam.position.lerp(desired, cut ? 1 : 1 - Math.exp(-22 * dt))
    look.lerp(target, cut ? 1 : 1 - Math.exp(-22 * dt))
    cam.lookAt(look)
    cam.updateMatrixWorld()
    dome.position.copy(cam.position)
    sun.target.position.set(t.x, 0, t.z)
    sun.position.copy(sun.target.position).add(V(-17, 20, -32))
    if (view === 'Podium') podium.pose(race.order.filter((p) => p.finish != null).slice(0, 3), models, now)
    else
      for (const p of visible) {
        const m = models.get(race.riders.find((q) => q.id === p.id))
        const pos = track(p.d - 0.76, p.side)
        const depth = V(pos.x, 1, pos.z).applyMatrix4(cam.matrixWorldInverse).z
        const blocks =
          (view === 'Duel' && depth > -2.5) ||
          (view === 'Grid' && depth > -2.4) ||
          (view === 'Kejar' && p.d < follow.d - 1.65 && Math.abs(p.side - side) < 2.25)
        m.root.visible = depth < -0.94 && !(blocks && p.id !== follow.id)
        if (m.root.visible) m.update(p, now)
      }
    pit.forEach((p, i) => {
      const m = models.get(p)
      m.root.visible = true
      m.update({ d: 10 + i * 2, side: 7.3, speed: 0, lean: 0, acc: 0, drift: 0 }, now)
    })
    for (const [i, s] of arenaScene.signals.entries())
      s.material.color.copy(
        race.phase === 'lights' && race.elapsed >= i
          ? new T.Color(6, 0.008, 0.002)
          : new T.Color(0.042, 0.008, 0.006),
      )
    particles(view === 'Podium' ? [] : visible, now)
    composite(
      scene,
      cam,
      graphics.reflections && ((quality !== 'Hemat' && resolution > 0.68) || quality === 'Tinggi'),
      !graphics.blur || cut || dt <= 0 || view !== 'Kejar' ? 0 : Math.min(0.55, 0.009 / dt),
      graphics,
    )
    return { view, models, cam }
  }
  return {
    draw,
    resize,
    setMode(v) {
      mode = v
      auto = v === 'Otomatis'
      if (auto) mode = 'Kejar'
      duelEnd = 0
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
