import * as THREE from 'three';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { thockSynth } from './audio/thockSynth';
import { CHAPTERS, MOBILE_BREAKPOINT } from './config/product';
import { KeyInteraction } from './core/KeyInteraction';
import { ScrollEngine } from './core/ScrollEngine';
import { BagDrawer } from './components/BagDrawer';
import { bindBuild } from './components/buildBindings';
import { ChapterRail, renderChapterRail } from './components/ChapterRail';
import { InfoDrawer } from './components/InfoDrawer';
import { LayerLabels } from './components/LayerLabels';
import { Navbar, renderNavbar } from './components/Navbar';
import { Preloader } from './components/Preloader';
import { bindConfigurator, renderConfigurator } from './components/sections/Configurator';
import { bindFooter, renderFooter } from './components/sections/Footer';
import { renderHero } from './components/sections/Hero';
import { bindLayers, renderLayers } from './components/sections/Layers';
import { bindReserve, renderReserve } from './components/sections/Reserve';
import { bindSpecs, renderSpecs } from './components/sections/Specs';
import { Toaster } from './components/Toast';
import type { InfoTab, UiContext } from './components/types';
import { bagStore } from './store/bagStore';
import { buildStore } from './store/buildStore';
import { AcousticWave, BokehDust } from './webgl/Atmosphere';
import { KeyboardModel } from './webgl/KeyboardModel';
import { detectQuality } from './webgl/quality';
import { SceneManager } from './webgl/SceneManager';
import { ScrollChoreographer } from './webgl/ScrollChoreographer';
import { CODE_TO_KEY } from './webgl/keyLayout';

gsap.registerPlugin(ScrollTrigger);

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * Boot: DOM → preloader → fonts → procedural scene → shader pre-compilation →
 * render loop → curtain lift with a rim-light sweep → scroll unlocked.
 * One GSAP ticker drives Lenis, the choreographer, key physics and the renderer,
 * and one activeChapter value feeds both the navbar and the chapter rail.
 */
export class App {
  private readonly html = document.documentElement;
  private readonly reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  private reducedMotion = this.reducedQuery.matches;
  private readonly cleanups: (() => void)[] = [];
  private readonly timer = new THREE.Timer();

  private sm: SceneManager | null = null;
  private model: KeyboardModel | null = null;
  private wave: AcousticWave | null = null;
  private bokeh: BokehDust | null = null;
  private choreo: ScrollChoreographer | null = null;
  private keys: KeyInteraction | null = null;
  private scroll!: ScrollEngine;
  private preloader: Preloader | null = null;
  private navbar!: Navbar;
  private rail!: ChapterRail;
  private bag!: BagDrawer;
  private info!: InfoDrawer;
  private toaster!: Toaster;
  private labels!: LayerLabels;
  private sections: HTMLElement[] = [];
  private mobile = window.innerWidth < MOBILE_BREAKPOINT;
  private shaderTime = 0;
  private lastRawTime = 0;
  private timeOffset = 0;
  private activeChapter = -1;
  private resizeRaf = 0;
  private refreshTimer = 0;
  private destroyed = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
  ) {}

  async start(): Promise<void> {
    this.html.classList.add('is-loading');
    this.html.classList.toggle('reduced-motion', this.reducedMotion);
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.scrollTo(0, 0);
    this.renderDom();
    this.preloader = new Preloader(document.body);
    this.scroll = new ScrollEngine(this.reducedMotion);
    this.scroll.stop();

    this.toaster = new Toaster(document.body);
    this.bag = new BagDrawer(document.body, this.scroll, (count, bump) => this.navbar?.setBagCount(count, bump));
    this.info = new InfoDrawer(document.body, this.scroll);
    this.navbar = new Navbar(this.root, this.scroll, document.body);
    this.navbar.setBagCount(bagStore.snapshot().count, false);
    this.rail = new ChapterRail(this.root, (i) => this.goToChapter(i));
    this.labels = new LayerLabels(document.body);
    this.cleanups.push(bindBuild(document.body));
    this.preloader.advance(18, 0);

    await Promise.race([document.fonts.ready, wait(2500)]);
    if (this.destroyed) return;
    this.preloader.advance(42, 1);

    // Legend atlas and PCB silkscreen are drawn with the web fonts, so the scene is built after them.
    this.initWebGL();
    const ctx = this.uiContext();
    this.cleanups.push(bindLayers(this.root, this.model, (layer) => this.labels.setActive(layer)));
    this.cleanups.push(bindConfigurator(this.root, ctx, () => this.playSoundTest()));
    this.cleanups.push(bindSpecs(this.root, () => this.reducedMotion));
    this.cleanups.push(bindReserve(this.root, ctx));
    this.cleanups.push(bindFooter(this.root, ctx));
    this.bindGlobalActions();
    this.preloader.advance(68, 2);

    this.measure();
    if (this.sm && this.choreo) {
      this.choreo.update(1 / 60, 0, 0, 0);
      await this.sm.precompile();
    }
    if (this.destroyed) return;
    this.preloader.advance(92, 3);

    this.timer.connect(document);
    gsap.ticker.lagSmoothing(0);
    gsap.ticker.add(this.frame);
    this.listen();
    this.setupReveals();
    this.setupHeroExit();

    await this.preloader.reveal(this.reducedMotion, () => this.playIntro());
    this.preloader = null;
    if (this.destroyed) return;

    this.html.classList.remove('is-loading');
    document.body.removeAttribute('aria-busy');
    this.scroll.start();
    ScrollTrigger.refresh();
    this.measure();
    if (import.meta.env.DEV || new URLSearchParams(location.search).has('qa')) this.exposeDebug();
  }

  /* ------------------------------------------------------------------ */

  private renderDom(): void {
    this.root.innerHTML = `
      <a class="skip-link" href="#configure" data-nav="configure">Skip to the configurator</a>
      ${renderNavbar()}
      ${renderChapterRail()}
      <main id="content">
        ${renderHero()}
        ${renderLayers()}
        ${renderConfigurator()}
        ${renderSpecs()}
        ${renderReserve()}
      </main>
      ${renderFooter()}`;
    this.sections = CHAPTERS.map((c) => this.root.querySelector<HTMLElement>(`#${c.id}`)!);
  }

  private initWebGL(): void {
    try {
      const quality = detectQuality();
      this.sm = new SceneManager(this.canvas, quality);
      this.model = new KeyboardModel(this.sm.fogDensity, buildStore.get());
      this.wave = new AcousticWave(quality, this.sm.pixelRatio, this.sm.fogDensity);
      this.bokeh = new BokehDust(quality, this.sm.pixelRatio, this.sm.fogDensity);
      this.sm.scene.add(this.model.object, this.wave.points, this.bokeh.points);
      this.sm.floor.excludeFromReflection(this.wave.points, this.bokeh.points);
      this.choreo = new ScrollChoreographer(this.sm, this.model, this.wave, this.bokeh, {
        reducedMotion: this.reducedMotion,
        mobile: this.mobile,
      });
      this.keys = new KeyInteraction(this.model, this.choreo);
      this.model.setSweep(-40, 0);
      this.cleanups.push(buildStore.subscribe((build) => this.model?.applyBuild(build), false));
      this.html.dataset.quality = `${quality.tier}${quality.bloom ? '+bloom' : ''}`;
    } catch (error) {
      console.warn('[monolith] WebGL unavailable, continuing without the 3D layer.', error);
      this.keys?.dispose();
      this.model?.dispose();
      this.sm?.dispose();
      this.keys = null;
      this.model = null;
      this.wave = null;
      this.bokeh = null;
      this.sm = null;
      this.choreo = null;
      this.html.classList.add('no-webgl');
    }
  }

  private uiContext(): UiContext {
    return {
      scroll: this.scroll,
      reducedMotion: () => this.reducedMotion,
      goTo: (id) => this.goToId(id),
      openBag: () => this.bag.open(),
      openInfo: (tab: InfoTab) => this.info.open(tab),
      toast: (message, action) => this.toaster.show(message, action),
      onDestroy: (fn) => this.cleanups.push(fn),
    };
  }

  /** Document-level delegation: works for the page, drawers and the mobile menu alike. */
  private bindGlobalActions(): void {
    const onClick = (e: MouseEvent): void => {
      const target = e.target as HTMLElement;
      const nav = target.closest<HTMLElement>('[data-nav]');
      if (nav) {
        e.preventDefault();
        this.goToId(nav.dataset.nav!);
        return;
      }
      if (target.closest('[data-open-bag]')) {
        this.bag.open();
        return;
      }
      if (target.closest('[data-sound-toggle]')) void thockSynth.toggle();
    };
    document.addEventListener('click', onClick);
    this.cleanups.push(() => document.removeEventListener('click', onClick));
    this.cleanups.push(thockSynth.onChange((on) => this.navbar.setSound(on)));
  }

  private async playSoundTest(): Promise<void> {
    if (!this.keys) {
      await thockSynth.enable();
      return;
    }
    await this.keys.playSoundTest();
  }

  /* ------------------------------------------------------------------ */

  private playIntro(): void {
    const model = this.model;
    const choreo = this.choreo;
    const reduced = this.reducedMotion;
    if (choreo) gsap.to(choreo, { intro: 0, duration: reduced ? 0.01 : 2.6, ease: 'expo.out' });
    if (model && !reduced) {
      const sweep = { x: -16, s: 0 };
      gsap
        .timeline()
        .to(sweep, { s: 1, duration: 0.35, ease: 'power2.out' }, 0)
        .to(sweep, { x: 16, duration: 1.7, ease: 'power2.inOut', onUpdate: () => model.setSweep(sweep.x, sweep.s) }, 0)
        .to(sweep, { s: 0, duration: 0.5, ease: 'power2.in', onUpdate: () => model.setSweep(sweep.x, sweep.s) }, 1.25);
    }
    const heroBits = this.root.querySelectorAll<HTMLElement>('.hero__top > *, .hero__copy > *, .hero__buy > *, .scroll-cue');
    if (!reduced) {
      gsap.from(heroBits, { y: 22, opacity: 0, duration: 1.1, ease: 'expo.out', stagger: 0.06, delay: 0.2, clearProps: 'transform,opacity' });
    }
  }

  /** The hero copy fades and rises as the board starts its move to the
   * exploded stack, so text never slides across the model mid-transition. */
  private setupHeroExit(): void {
    const frame = this.root.querySelector<HTMLElement>('.hero__frame');
    if (!frame) return;
    const tween = gsap.to(frame, {
      opacity: 0,
      y: this.reducedMotion ? 0 : -56,
      ease: 'power1.in',
      scrollTrigger: { trigger: frame, start: 'top top', end: '+=34%', scrub: true },
    });
    this.cleanups.push(() => {
      tween.scrollTrigger?.kill();
      tween.kill();
      gsap.set(frame, { clearProps: 'opacity,transform' });
    });
  }

  private setupReveals(): void {
    if (this.reducedMotion) return;
    const targets = gsap.utils.toArray<HTMLElement>(
      '.layers__head, .eng-card, .config, .specs__head, .stat, .rating, .quote, .reserve__card, .trust li',
    );
    gsap.set(targets, { opacity: 0, y: 26 });
    const batch = ScrollTrigger.batch(targets, {
      start: 'top 90%',
      onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, duration: 0.9, ease: 'expo.out', stagger: 0.07, overwrite: true }),
    });
    this.cleanups.push(() => {
      batch.forEach((t) => t.kill());
      gsap.set(targets, { clearProps: 'opacity,transform' });
    });
  }

  private listen(): void {
    const onResize = (): void => {
      cancelAnimationFrame(this.resizeRaf);
      this.resizeRaf = requestAnimationFrame(() => this.handleResize());
    };
    window.addEventListener('resize', onResize);
    this.cleanups.push(() => window.removeEventListener('resize', onResize));
    const ro = new ResizeObserver(onResize);
    ro.observe(this.root);
    this.cleanups.push(() => ro.disconnect());

    const onPointer = (e: PointerEvent): void => {
      const x = (e.clientX / window.innerWidth) * 2 - 1;
      const y = -(e.clientY / window.innerHeight) * 2 + 1;
      this.choreo?.setPointer(x, y, performance.now() / 1000);
    };
    window.addEventListener('pointermove', onPointer, { passive: true });
    this.cleanups.push(() => window.removeEventListener('pointermove', onPointer));

    const onMotion = (e: MediaQueryListEvent): void => {
      this.reducedMotion = e.matches;
      this.html.classList.toggle('reduced-motion', e.matches);
      this.choreo?.setReducedMotion(e.matches);
    };
    this.reducedQuery.addEventListener('change', onMotion);
    this.cleanups.push(() => this.reducedQuery.removeEventListener('change', onMotion));
  }

  private handleResize(): void {
    const mobile = window.innerWidth < MOBILE_BREAKPOINT;
    if (mobile !== this.mobile) {
      this.mobile = mobile;
      this.choreo?.setLayout(mobile);
    }
    this.sm?.resize();
    this.scroll.resize();
    this.measure();
    window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => {
      ScrollTrigger.refresh();
      this.measure();
    }, 200);
  }

  private measure(): void {
    this.choreo?.measure(this.sections, this.scroll.limit, window.innerHeight, this.scroll.y);
    // Configurator framing keeps the board left of the panel. offsetLeft
    // ignores reveal transforms, so the edge is read mid-animation safely.
    const panel = this.root.querySelector<HTMLElement>('.config');
    if (this.choreo && panel) {
      let x = 0;
      for (let n: HTMLElement | null = panel; n; n = n.offsetParent as HTMLElement | null) x += n.offsetLeft;
      const gap = 24;
      this.choreo.setPanelEdge(this.mobile ? 1 : ((x - gap) / window.innerWidth) * 2 - 1);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Navigation: one code path for navbar, rail, CTAs, footer, menu      */
  /* ------------------------------------------------------------------ */

  private goToId(id: string): void {
    const index = CHAPTERS.findIndex((c) => c.id === id);
    if (index >= 0) {
      this.goToChapter(index);
      return;
    }
    const target = document.getElementById(id);
    if (target) this.scroll.scrollTo(target.getBoundingClientRect().top + this.scroll.y - this.navbar.height);
  }

  /** Header-offset jump to a chapter; the scene follows from scroll alone. */
  private goToChapter(index: number, immediate = false): void {
    const section = this.sections[index];
    if (!section) return;
    const top = index === 0 ? 0 : section.getBoundingClientRect().top + this.scroll.y - this.navbar.height;
    this.scroll.scrollTo(top, immediate);
    const heading = section.querySelector<HTMLElement>('h1, h2');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  }

  /* ------------------------------------------------------------------ */

  private frame = (rawTime: number): void => {
    // timeOffset is only ever non-zero after the QA advance() hook has stepped
    // frames on a synthetic clock; adding it keeps every clock monotonic.
    this.lastRawTime = rawTime;
    const time = rawTime + this.timeOffset;
    this.timer.update(time * 1000);
    const dt = Math.min(this.timer.getDelta(), 1 / 20);
    this.scroll.raf(time * 1000);
    this.shaderTime += dt * (this.reducedMotion ? 0.2 : 1);

    const y = this.scroll.y;
    let progress: number;
    if (this.sm && this.choreo && this.model && !this.sm.isContextLost) {
      this.choreo.update(dt, this.shaderTime, time, y);
      progress = this.choreo.progress;
      const chapter = this.choreo.chapterAt(progress);
      this.keys?.setHoverEnabled((chapter === 0 || chapter === 2) && this.choreo.live.explode < 0.12);
      this.keys?.update();
      this.labels.update(
        this.model,
        this.sm.camera,
        this.choreo.live.labels,
        this.sm.viewportWidth,
        this.sm.viewportHeight,
        window.innerWidth >= 1100,
      );
      this.sm.render(dt);
      const change = this.sm.sampleFrame(dt, document.visibilityState === 'visible');
      if (change) {
        this.html.dataset.quality = `${this.html.dataset.quality ?? ''} (${change})`;
        console.info(`[monolith] adaptive quality: ${change}`);
      }
    } else {
      progress = this.scroll.limit > 0 ? y / this.scroll.limit : 0;
    }
    this.setActiveChapter(this.choreo ? this.choreo.chapterAt(progress) : this.chapterFromProgress(progress));
    this.rail.setProgress(progress);
    this.navbar.setScrolled(y > 24);
  };

  private chapterFromProgress(progress: number): number {
    const i = CHAPTERS.findIndex((c) => progress < c.range[1] + 1e-4);
    return i < 0 ? CHAPTERS.length - 1 : i;
  }

  /** The single source of truth for the navbar dot and the chapter rail. */
  private setActiveChapter(index: number): void {
    if (index === this.activeChapter) return;
    this.activeChapter = index;
    this.navbar.setActive(index);
    this.rail.setActive(index);
    this.html.dataset.chapter = CHAPTERS[index].id;
  }

  /** QA hook (dev server or ?qa): jump anywhere and read the live, damped state. */
  private exposeDebug(): void {
    (window as unknown as Record<string, unknown>).__monolith = {
      goTo: (i: number, immediate = false) => this.goToChapter(i, immediate),
      goToProgress: (p: number) => this.choreo && this.scroll.scrollTo(this.choreo.progressToScroll(p), true),
      state: () => ({
        y: Math.round(this.scroll.y),
        progress: this.choreo ? +this.choreo.progress.toFixed(4) : null,
        activeChapter: this.activeChapter,
        navActive: this.root.querySelector('.nav__links a.is-active')?.textContent?.trim() ?? null,
        railActive: Number(this.root.querySelector<HTMLElement>('.rail__item.is-active')?.dataset.rail ?? -1),
        explode: this.model ? +this.model.explode.toFixed(4) : null,
        live: this.choreo?.snapshot(),
        quality: this.html.dataset.quality,
      }),
      target: (p: number) => this.choreo?.targetSnapshot(p),
      settled: () => {
        if (!this.choreo) return null;
        const live = this.choreo.snapshot();
        const target = this.choreo.targetSnapshot(this.choreo.progress);
        let maxDiff = 0;
        for (const k of Object.keys(target)) {
          const a = ([] as number[]).concat(live[k] as number | number[]);
          const b = ([] as number[]).concat(target[k] as number | number[]);
          a.forEach((v, i) => (maxDiff = Math.max(maxDiff, Math.abs(v - b[i]))));
        }
        return +maxDiff.toFixed(5);
      },
      /** Steps the real frame loop on a fixed 60 Hz clock (QA in throttled or hidden tabs). */
      advance: (seconds: number) => {
        const steps = Math.max(1, Math.round(seconds * 60));
        for (let i = 0; i < steps; i++) {
          this.timeOffset += 1 / 60;
          this.frame(this.lastRawTime);
        }
        return steps;
      },
      /** Immediate scroll to a pixel offset (scripted camera moves for recordings). */
      scrollTo: (y: number) => this.scroll.scrollTo(y, true),
      /** Scroll offset goTo(i) would land on. */
      chapterY: (i: number) => {
        const section = this.sections[i];
        if (!section || i === 0) return 0;
        return section.getBoundingClientRect().top + this.scroll.y - this.navbar.height;
      },
      press: (code: string) => {
        const i = CODE_TO_KEY.get(code);
        if (i !== undefined) this.model?.tapKey(i, 0.2, 1);
        return i;
      },
      audio: () => ({ enabled: thockSynth.enabled, voices: thockSynth.activeVoices, context: thockSynth.contextState }),
      soundTest: () => this.playSoundTest(),
      bag: () => bagStore.snapshot(),
      build: () => buildStore.get(),
      sm: this.sm,
      model: this.model,
      choreo: this.choreo,
    };
  }

  destroy(): void {
    this.destroyed = true;
    gsap.ticker.remove(this.frame);
    cancelAnimationFrame(this.resizeRaf);
    window.clearTimeout(this.refreshTimer);
    this.cleanups.splice(0).forEach((fn) => fn());
    ScrollTrigger.getAll().forEach((t) => t.kill());
    this.preloader?.dispose();
    this.keys?.dispose();
    this.bag?.dispose();
    this.info?.dispose();
    this.navbar?.dispose();
    this.labels?.dispose();
    this.toaster?.dispose();
    this.scroll?.destroy();
    this.timer.disconnect();
    this.wave?.dispose();
    this.bokeh?.dispose();
    this.model?.dispose();
    this.sm?.dispose();
    void thockSynth.dispose();
    this.keys = null;
    this.model = null;
    this.wave = null;
    this.bokeh = null;
    this.sm = null;
    this.choreo = null;
    this.root.innerHTML = '';
  }
}
