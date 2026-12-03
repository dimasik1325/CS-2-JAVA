// «Графика 2026»: HDR-конвейер пост-обработки + атмосфера.
//  • HDR-буфер (HalfFloat) с MSAA → корректное свечение ярких источников (фонари, вспышки, Кровавая Луна)
//  • GTAO (ambient occlusion) — контактные тени в углах, под машинами и у стен (только «Ультра»)
//  • Bloom в половинном разрешении (дёшево)
//  • кинематографичный грейдинг одним проходом: тон-кривая, баланс теней/светов, насыщенность,
//    адаптивная резкость (компенсирует динамическое разрешение), лёгкая хроматическая аберрация, виньетка и зерно
//  • высотный туман (у земли плотнее, на высоте прозрачнее) — патч шейдерных чанков three.js
// Всё отключаемо из настроек; на «Низком» пресете конвейер не создаётся вовсе (прямой рендер, как раньше).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ---------------- высотный туман ----------------
let _fogPatched = false;
export function installHeightFog() {
  if (_fogPatched) return;
  _fogPatched = true;
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\n\tvarying float vFogDepth;\n\tvarying float vFogWorldY;\n#endif';
  // мировая высота из view-space: world = Rᵀ·(v − t) (у камеры нет масштаба) — работает для любых мешей, спрайтов и инстансов
  C.fog_vertex = '#ifdef USE_FOG\n\tvFogDepth = - mvPosition.z;\n\tvFogWorldY = ( transpose( mat3( viewMatrix ) ) * ( mvPosition.xyz - viewMatrix[ 3 ].xyz ) ).y;\n#endif';
  C.fog_pars_fragment = '#ifdef USE_FOG\n\tuniform vec3 fogColor;\n\tvarying float vFogDepth;\n\tvarying float vFogWorldY;\n\t#ifdef FOG_EXP2\n\t\tuniform float fogDensity;\n\t#else\n\t\tuniform float fogNear;\n\t\tuniform float fogFar;\n\t#endif\n#endif';
  C.fog_fragment = [
    '#ifdef USE_FOG',
    '\t#ifdef FOG_EXP2',
    '\t\tfloat fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );',
    '\t#else',
    '\t\tfloat fogFactor = smoothstep( fogNear, fogFar, vFogDepth );',
    '\t#endif',
    // плотная дымка стелется по улицам, верхние этажи и крыши проступают силуэтами
    '\tfloat fogH = exp( - max( vFogWorldY - 1.5, 0.0 ) * 0.05 );',
    '\tfogFactor *= mix( 0.55, 1.0, fogH );',
    '\tgl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );',
    '#endif',
  ].join('\n');
}

// ---------------- финальный грейдинг (в sRGB, после тон-маппинга) ----------------
const GradeShader = {
  name: 'ZS_GradeShader',
  uniforms: {
    tDiffuse: { value: null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uTime: { value: 0 },
    uSharp: { value: 0.35 },
    uCA: { value: 0.0012 },
    uVignette: { value: 0.32 },
    uGrain: { value: 0.022 },
    uSat: { value: 1.1 },
    uContrast: { value: 1.08 },
    uShadowTint: { value: new THREE.Vector3(0.985, 1.0, 1.035) }, // прохладные тени
    uHighTint: { value: new THREE.Vector3(1.035, 1.0, 0.965) }, // тёплые света
    uHurt: { value: 0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform vec2 uRes;
    uniform float uTime, uSharp, uCA, uVignette, uGrain, uSat, uContrast, uHurt;
    uniform vec3 uShadowTint, uHighTint;
    varying vec2 vUv;
    float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
    void main() {
      vec2 px = 1.0 / uRes;
      vec2 d = vUv - 0.5;
      float r2 = dot( d, d );
      // хроматическая аберрация только к краям кадра
      vec2 ca = d * uCA * r2 * 4.0;
      vec3 c = vec3( texture2D( tDiffuse, vUv + ca ).r, texture2D( tDiffuse, vUv ).g, texture2D( tDiffuse, vUv - ca ).b );
      // адаптивная резкость (CAS-подобная): 4 соседа, ограничение по локальному контрасту → без ореолов
      vec3 n = texture2D( tDiffuse, vUv + vec2( 0.0, px.y ) ).rgb;
      vec3 s = texture2D( tDiffuse, vUv - vec2( 0.0, px.y ) ).rgb;
      vec3 e = texture2D( tDiffuse, vUv + vec2( px.x, 0.0 ) ).rgb;
      vec3 w = texture2D( tDiffuse, vUv - vec2( px.x, 0.0 ) ).rgb;
      vec3 mn = min( c, min( min( n, s ), min( e, w ) ) ), mx = max( c, max( max( n, s ), max( e, w ) ) );
      float amp = clamp( min( min( mn.g, 1.0 - mx.g ), 0.25 ) / max( mx.g, 1e-3 ), 0.0, 1.0 );
      c = clamp( c + ( 4.0 * c - n - s - e - w ) * uSharp * sqrt( amp ) * 0.25, 0.0, 1.0 );
      // тон-кривая (мягкая S) + сплит-тонирование
      float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
      c = mix( c * uShadowTint, c * uHighTint, smoothstep( 0.15, 0.75, l ) );
      c = clamp( ( c - 0.5 ) * uContrast + 0.5, 0.0, 1.0 );
      l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
      c = mix( vec3( l ), c, uSat );
      // виньетка + красная пульсация краёв при ранении
      float vig = smoothstep( 0.85, 0.2, r2 * ( 1.0 + uVignette ) * 1.6 );
      c *= mix( 1.0 - uVignette, 1.0, vig );
      c = mix( c, c * vec3( 1.25, 0.55, 0.55 ), uHurt * ( 1.0 - vig ) );
      // плёночное зерно (сильнее в тенях, как на настоящей матрице)
      float g = hash( vUv * uRes + fract( uTime * 7.31 ) * 91.7 ) - 0.5;
      c += g * uGrain * ( 1.0 - l * 0.7 );
      gl_FragColor = vec4( clamp( c, 0.0, 1.0 ), 1.0 );
    }`,
};

// ---------------- окружение ночного города для отражений ----------------
// Вместо «комнатной» студии (RoomEnvironment): тёмный зенит, багровое зарево города у горизонта,
// пятна уличных фонарей и диск луны. Даёт правдоподобные отражения на мокром асфальте, машинах и стёклах.
export function buildCityEnvironment(renderer) {
  const scene = new THREE.Scene();
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  // почти нейтральные тона: окружение даёт отражения, а не перекрашивает город
  gr.addColorStop(0.0, '#5a6070');
  gr.addColorStop(0.3, '#7c8290');
  gr.addColorStop(0.46, '#a49e98');
  gr.addColorStop(0.5, '#c8b8a6'); // мягкое тёплое зарево у горизонта
  gr.addColorStop(0.54, '#7a7470');
  gr.addColorStop(0.62, '#4a4846');
  gr.addColorStop(1.0, '#2a2928');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
  // огни города (окна, фонари, вывески) полосой по горизонту
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * 512, y = 112 + Math.random() * 20;
    const warm = Math.random() < 0.75;
    g.fillStyle = warm ? `rgba(255,${170 + Math.random() * 60 | 0},${90 + Math.random() * 60 | 0},${0.35 + Math.random() * 0.5})` : `rgba(140,190,255,${0.3 + Math.random() * 0.4})`;
    g.fillRect(x, y, 1 + Math.random() * 3, 1 + Math.random() * 4);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide }));
  scene.add(dome);
  // луна (яркое HDR-пятно → блик на глянце)
  const moon = new THREE.Mesh(new THREE.SphereGeometry(2.4, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.7, 1.5) }));
  moon.position.set(-22, 26, -30);
  scene.add(moon);
  // несколько «фонарей» над улицей — светлые пятна в верхней полусфере
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3;
    const l = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.6, 1.35), side: THREE.DoubleSide }));
    l.position.set(Math.cos(a) * 30, 14 + (i % 3) * 4, Math.sin(a) * 30);
    l.lookAt(0, 0, 0);
    scene.add(l);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0.02);
  pm.dispose();
  tex.dispose();
  scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return rt.texture;
}

// ---------------- конвейер ----------------
export class PostFX {
  constructor(renderer, scene, camera, viewScene, viewCamera, opts = {}) {
    this.renderer = renderer;
    this.opts = opts;
    const gl = renderer.getContext();
    const hdr = !!(gl.getExtension && (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')));
    const size = renderer.getSize(new THREE.Vector2());
    const pr = renderer.getPixelRatio();
    const rt = new THREE.WebGLRenderTarget(Math.max(1, size.x * pr), Math.max(1, size.y * pr), {
      type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: opts.msaa ? 4 : 0,
    });
    this.hdr = hdr;
    const composer = this.composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(pr);
    composer.setSize(size.x, size.y);

    this.worldPass = new RenderPass(scene, camera);
    composer.addPass(this.worldPass);

    this.aoPass = null;
    if (opts.ao) this._aoArgs = [scene, camera];

    // оружие/руки от 1-го лица поверх мира (свой Z-буфер)
    this.viewPass = new RenderPass(viewScene, viewCamera);
    this.viewPass.clear = false;
    this.viewPass.clearDepth = true;
    composer.addPass(this.viewPass);

    this.bloomPass = null;
    if (opts.bloom) {
      const b = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.26, 0.32, hdr ? 1.05 : 0.85);
      // половинное разрешение: свечение мягкое, а стоит в 4 раза дешевле
      const ss = b.setSize.bind(b);
      b.setSize = (w, h) => ss(Math.max(2, Math.round(w / 2)), Math.max(2, Math.round(h / 2)));
      b.setSize(size.x * pr, size.y * pr);
      this.bloomPass = b;
      composer.addPass(b);
    }
    composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    composer.addPass(this.grade);
    this._syncRes();
  }

  // GTAO подключаем лениво (тяжёлый модуль грузится только на «Ультра»)
  async enableAO() {
    if (this.aoPass || !this._aoArgs) return;
    try {
      const { GTAOPass } = await import('three/addons/postprocessing/GTAOPass.js');
      const size = this.renderer.getSize(new THREE.Vector2());
      const pr = this.renderer.getPixelRatio();
      const ao = new GTAOPass(this._aoArgs[0], this._aoArgs[1], size.x * pr, size.y * pr);
      ao.output = GTAOPass.OUTPUT.Default;
      ao.blendIntensity = 0.85;
      ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12, distanceFallOff: 1.0, screenSpaceRadius: false });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      this.composer.insertPass(ao, 1);
      this.aoPass = ao;
    } catch (e) { console.warn('[postfx] GTAO:', e); }
  }

  _syncRes() {
    const size = this.renderer.getSize(new THREE.Vector2());
    const pr = this.renderer.getPixelRatio();
    this.grade.uniforms.uRes.value.set(size.x * pr, size.y * pr);
    // чем ниже внутреннее разрешение (динамическое/масштаб), тем сильнее резкость
    this.grade.uniforms.uSharp.value = THREE.MathUtils.clamp(0.25 + (1 - Math.min(1, pr)) * 0.9, 0.25, 0.75);
  }
  setSize(w, h) { this.composer.setSize(w, h); this._syncRes(); }
  setPixelRatio(pr) { this.composer.setPixelRatio(pr); this._syncRes(); }

  render(dt, { drawView = true, hurt = 0 } = {}) {
    this.viewPass.enabled = drawView;
    const u = this.grade.uniforms;
    u.uTime.value = (u.uTime.value + dt) % 1000;
    u.uHurt.value = hurt;
    this.composer.render(dt);
  }

  dispose() {
    for (const p of this.composer.passes) p.dispose?.();
    this.composer.renderTarget1.dispose();
    this.composer.renderTarget2.dispose();
  }
}
