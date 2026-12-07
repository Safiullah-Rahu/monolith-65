import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { PALETTE } from '../config/product';
import type { Quality } from './quality';
import { buildStudioEnvironment } from './studioEnvironment';
import { StudioFloor } from './StudioFloor';
import { FLOOR_Y } from './KeyboardModel';
import { backdropFragment, backdropVertex, gradeShader } from './shaders/backdrop';

/**
 * Owns the renderer, camera, studio lightbox environment, shadowed light rig,
 * the backdrop, the post stack (RenderPass → UnrealBloom → OutputPass → film
 * grade) and the lifecycle around them: resize, shader pre-compilation,
 * adaptive quality, context loss, disposal.
 */
export class SceneManager {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.5, 400);
  readonly fog = new THREE.FogExp2(PALETTE.obsidian, 0.0085);
  /** Shared uniforms: every custom shader reads these objects directly. */
  readonly pixelRatio = { value: 1 };
  readonly fogDensity = { value: 0.0085 };

  readonly keyLight = new THREE.DirectionalLight('#FFF4E6', 2.6);
  readonly rimLight = new THREE.DirectionalLight('#38BDF8', 3.2);
  readonly underLight = new THREE.DirectionalLight('#FFE2B8', 0);
  readonly fillLight = new THREE.HemisphereLight('#C9D3E2', '#07070A', 0.12);

  /** Backdrop uniforms, driven per frame by the choreographer. */
  readonly backdrop = {
    uBase: { value: new THREE.Color() },
    // Neutral, faintly warm studio grey: a saturated blue backdrop is the
    // quickest way to make a product shot read as CG.
    uPool: { value: new THREE.Color('#3B3936') },
    uPoolCenter: { value: new THREE.Vector2() },
    uPoolStrength: { value: 1 },
    uRim: { value: new THREE.Color() },
    uRimStrength: { value: 0.05 },
    uAspect: { value: 1 },
    uTime: { value: 0 },
    uTitleTex: { value: null as THREE.Texture | null },
    uTitle: { value: 0 },
    uTitleRect: { value: new THREE.Vector4(0, 0.3, 0.9, 0.25) },
  };
  private readonly backdropMesh: THREE.Mesh;
  /** Black acrylic surface the board rests on in the hero. */
  readonly floor: StudioFloor;
  private titleTexture: THREE.CanvasTexture | null = null;
  /** Wordmark texture height / width, once built. */
  private titleRatio = 0.2;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private readonly pmrem: THREE.PMREMGenerator;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  /** The same lightbox without the light table, for the floor chapters. */
  private floorEnvTarget: THREE.WebGLRenderTarget | null = null;
  private floorEnvActive = false;
  private readonly lens = new THREE.Vector2();
  private width = 1;
  private height = 1;
  private dprScale = 1;
  private contextLost = false;

  private frameSamples = 0;
  private frameTotal = 0;
  private settleTime = 0;
  private degradeLevel = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly quality: Quality,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !quality.bloom,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    // The backdrop covers every pixel; the clear is only a fallback.
    this.renderer.setClearColor('#000000', 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = quality.shadowMap > 0;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene.fog = this.fog;
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.buildEnvironment();
    this.buildLights();
    this.backdropMesh = this.buildBackdrop();
    this.floor = new StudioFloor(quality, FLOOR_Y);
    this.floor.excludeFromReflection(this.backdropMesh);
    this.floor.dimInReflection(this.keyLight, 0.12);
    this.floor.dimInReflection(this.rimLight, 0.25);
    this.scene.add(this.floor.mesh);
    void this.buildTitle();
    if (quality.bloom) this.buildComposer();

    canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);
    this.resize();
  }

  get bloomEnabled(): boolean {
    return this.composer !== null;
  }

  get isContextLost(): boolean {
    return this.contextLost;
  }

  /** Image-based lighting from a procedural studio lightbox: no HDR download. */
  private buildEnvironment(): void {
    const studio = buildStudioEnvironment();
    this.envTarget?.dispose();
    this.envTarget = this.pmrem.fromScene(studio, 0.025, 0.1, 200);
    (studio.userData.dispose as () => void)();
    const floored = buildStudioEnvironment({ lightTable: false });
    this.floorEnvTarget?.dispose();
    this.floorEnvTarget = this.pmrem.fromScene(floored, 0.025, 0.1, 200);
    (floored.userData.dispose as () => void)();
    this.scene.environment = (this.floorEnvActive ? this.floorEnvTarget : this.envTarget).texture;
  }

  /**
   * Swaps to the lightbox without the light table while the floor is up. The
   * table only reaches downward faces, which the hero camera never sees
   * directly, so the swap is invisible; only the floor reflection changes.
   */
  setFloorEnvironment(on: boolean): void {
    if (on === this.floorEnvActive || !this.envTarget || !this.floorEnvTarget) return;
    this.floorEnvActive = on;
    this.scene.environment = (on ? this.floorEnvTarget : this.envTarget).texture;
  }

  private buildLights(): void {
    for (const light of [this.keyLight, this.rimLight, this.underLight]) {
      this.scene.add(light, light.target);
    }
    this.scene.add(this.fillLight);
    const size = this.quality.shadowMap;
    if (size > 0) {
      const key = this.keyLight;
      key.castShadow = true;
      key.shadow.mapSize.set(size, size);
      // Tight orthographic frustum around the board (assembled or exploded).
      const cam = key.shadow.camera;
      cam.left = -12;
      cam.right = 12;
      cam.top = 12;
      cam.bottom = -12;
      cam.near = 20;
      cam.far = 90;
      cam.updateProjectionMatrix();
      key.shadow.bias = -0.00035;
      key.shadow.normalBias = 0.025;
      key.shadow.radius = 4;
    }
  }

  private buildBackdrop(): THREE.Mesh {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const mat = new THREE.ShaderMaterial({
      vertexShader: backdropVertex,
      fragmentShader: backdropFragment,
      uniforms: this.backdrop,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'studioBackdrop';
    mesh.frustumCulled = false;
    mesh.renderOrder = -1000;
    this.scene.add(mesh);
    return mesh;
  }

  /**
   * The hero's giant wordmark, drawn once into a texture after the display
   * font has loaded and sampled by the backdrop shader, so the board and the
   * floor occlude it like a word painted on the studio's back wall.
   */
  private async buildTitle(): Promise<void> {
    const family = '"Space Grotesk Variable", "Inter Variable", system-ui, sans-serif';
    try {
      await document.fonts.load(`700 200px ${family}`);
    } catch {
      /* fall back to whatever face is available */
    }
    const text = 'MONOLITH';
    const W = 2048;
    const c = document.createElement('canvas');
    c.width = W;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const setFont = (px: number): void => {
      ctx.font = `700 ${px}px ${family}`;
      (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${-0.035 * px}px`;
    };
    setFont(400);
    let m = ctx.measureText(text);
    const px = 400 * ((W * 0.97) / m.width);
    setFont(px);
    m = ctx.measureText(text);
    const H = Math.ceil((m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) * 1.06);
    c.height = H;
    setFont(px);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, W / 2, H / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.NoColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = 4;
    this.titleTexture?.dispose();
    this.titleTexture = tex;
    this.titleRatio = H / W;
    this.backdrop.uTitleTex.value = tex;
  }

  /** Places the wordmark: opacity, centre height (NDC) and half-width (fraction of the viewport). */
  setTitle(opacity: number, centerY: number, halfWidth: number): void {
    const ready = this.titleTexture !== null;
    this.backdrop.uTitle.value = ready ? opacity : 0;
    const halfH = halfWidth * this.titleRatio * this.aspect;
    this.backdrop.uTitleRect.value.set(0, centerY, halfWidth, halfH);
  }

  private buildComposer(): void {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.quality.msaa });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // High threshold: only specular glints, emissive glow and the hottest
    // underglow bloom, so the board stays crisp.
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.55, 0.95);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    this.gradePass = new ShaderPass(gradeShader);
    this.composer.addPass(this.gradePass);
  }

  private dropComposer(): void {
    if (!this.composer) return;
    this.composer.passes.forEach((pass) => pass.dispose());
    this.composer.dispose();
    this.composer = null;
    this.bloomPass = null;
    this.gradePass = null;
  }

  resize(): void {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality.maxDpr, 2) * this.dprScale;
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.pixelRatio.value = dpr;
    this.camera.aspect = w / h;
    this.backdrop.uAspect.value = w / h;
    this.applyCamera();
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
    }
    if (this.gradePass) this.gradePass.uniforms.uResolution.value = [w * dpr, h * dpr];
    this.floor.setSize(w, h, dpr);
  }

  get aspect(): number {
    return this.width / this.height;
  }

  get viewportHeight(): number {
    return this.height;
  }

  get viewportWidth(): number {
    return this.width;
  }

  /** Lens shift in NDC units: frames the subject off-centre without changing perspective. */
  setLensShift(x: number, y: number): void {
    this.lens.set(x, y);
  }

  /** Rebuilds the projection (FOV may change every frame), then applies the lens shift. */
  applyCamera(): void {
    const cam = this.camera;
    cam.updateProjectionMatrix();
    const e = cam.projectionMatrix.elements;
    e[8] = -this.lens.x;
    e[9] = -this.lens.y;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }

  setExposure(value: number): void {
    this.renderer.toneMappingExposure = value;
  }

  setBloomStrength(value: number): void {
    if (this.bloomPass) this.bloomPass.strength = value;
  }

  /**
   * Compiles every program behind the preloader so the first scroll never
   * stalls, then renders one warm-up frame through the full post stack.
   */
  async precompile(): Promise<void> {
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((obj) => {
      if (!obj.visible) {
        hidden.push(obj);
        obj.visible = true;
      }
    });
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
    } catch {
      this.renderer.compile(this.scene, this.camera);
    }
    this.render(1 / 60);
    hidden.forEach((obj) => (obj.visible = false));
  }

  render(dt: number): void {
    if (this.contextLost) return;
    this.backdrop.uTime.value += dt;
    if (this.gradePass) this.gradePass.uniforms.uTime.value = this.backdrop.uTime.value;
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }

  /**
   * Steps quality down when frames are consistently slow: first the pixel
   * ratio and shadow resolution, then the post stack. Never steps back up, so
   * it cannot oscillate.
   */
  sampleFrame(dt: number, visible: boolean): string | null {
    if (!this.quality.adaptive || !visible || dt > 0.25) return null;
    this.settleTime += dt;
    if (this.settleTime < 3 || this.degradeLevel >= 2) return null;
    this.frameTotal += dt;
    this.frameSamples++;
    if (this.frameSamples < 90) return null;
    const avg = this.frameTotal / this.frameSamples;
    this.frameTotal = 0;
    this.frameSamples = 0;
    if (avg < 1 / 42) return null;
    this.degradeLevel++;
    this.settleTime = 0;
    if (this.degradeLevel === 1) {
      this.dprScale = 0.75;
      this.floor.setReflectionAllowed(false);
      if (this.keyLight.castShadow && this.keyLight.shadow.mapSize.x > 1024) {
        this.keyLight.shadow.mapSize.set(1024, 1024);
        this.keyLight.shadow.map?.dispose();
        this.keyLight.shadow.map = null;
      }
      this.resize();
      return 'reduced pixel ratio';
    }
    this.dropComposer();
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.resize();
    return 'disabled bloom';
  }

  private onContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    document.documentElement.classList.add('webgl-lost');
  };

  private onContextRestored = (): void => {
    this.contextLost = false;
    document.documentElement.classList.remove('webgl-lost');
    this.buildEnvironment();
    this.resize();
  };

  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      const list = Array.isArray(material) ? material : material ? [material] : [];
      for (const m of list) {
        for (const value of Object.values(m)) {
          if (value instanceof THREE.Texture) value.dispose();
        }
        m.dispose();
      }
    });
    for (const light of [this.keyLight, this.rimLight, this.underLight]) light.dispose();
    this.fillLight.dispose();
    this.backdropMesh.removeFromParent();
    this.floor.dispose();
    this.titleTexture?.dispose();
    this.dropComposer();
    this.envTarget?.dispose();
    this.floorEnvTarget?.dispose();
    this.pmrem.dispose();
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
