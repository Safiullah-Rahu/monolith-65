"""Frame-exact 1080p60 recording of the MONOLITH // 65 landing page.

usage: python tools/record_video.py OUT_DIR            (every frame)
       STRIDE=12 python tools/record_video.py OUT_DIR  (quick look: every 12th frame)

Needs `pip install playwright`, Microsoft Edge, and `npm run dev` running on
port 4327. Encode the JPEG frames with ffmpeg, for example:
  ffmpeg -framerate 60 -i OUT_DIR/frames/%05d.jpg
    -vf "zscale=rangein=full:range=limited:matrixin=470bg:matrix=709,format=yuv420p"
    -c:v libx264 -preset slow -crf 18 -movflags +faststart tour.mp4
(one command, split over three lines here). JPEG frames are full-range BT.601;
zscale converts them exactly, while swscale's default conversion darkens them.

The page clock is virtual: an init script replaces performance.now, Date.now,
requestAnimationFrame and timers, and steps CSS/Web animations by hand. Each
captured frame advances the page by exactly 1/60 s, so WebGL, Lenis, GSAP and
CSS stay in sync however long a screenshot takes. The browser is parked
off-screen and never focused.
"""
import math
import os
import pathlib
import sys
import time

from playwright.sync_api import sync_playwright

OUT = pathlib.Path(sys.argv[1])
FRAMES = OUT / 'frames'
FRAMES.mkdir(parents=True, exist_ok=True)
STRIDE = int(os.environ.get('STRIDE', '1'))
W, H, FPS = 1920, 1080, 60
DT = 1000.0 / FPS
URL = 'http://localhost:4327/?quality=high'

VIRTUAL_TIME = r"""
(() => {
  let now = 0;
  const dateBase = Date.now();
  const raf = [];
  let rafId = 0;
  const timers = new Map();
  let timerId = 1;
  performance.now = () => now;
  Date.now = () => dateBase + now;
  window.requestAnimationFrame = (cb) => { const id = ++rafId; raf.push({ id, cb }); return id; };
  window.cancelAnimationFrame = (id) => { const i = raf.findIndex((r) => r.id === id); if (i >= 0) raf.splice(i, 1); };
  window.setTimeout = (cb, ms, ...args) => { const id = ++timerId; timers.set(id, { at: now + Math.max(0, +ms || 0), cb, args, every: 0 }); return id; };
  window.setInterval = (cb, ms, ...args) => { const id = ++timerId; const every = Math.max(1, +ms || 0); timers.set(id, { at: now + every, cb, args, every }); return id; };
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  const runTimers = () => {
    for (let guard = 0; guard < 2000; guard++) {
      let next = null;
      for (const entry of timers) if (entry[1].at <= now && (!next || entry[1].at < next[1].at)) next = entry;
      if (!next) break;
      const [id, t] = next;
      if (t.every) t.at += t.every; else timers.delete(id);
      try { if (typeof t.cb === 'function') t.cb(...t.args); } catch (e) { console.error(e); }
    }
  };
  const stepAnimations = (ms) => {
    for (const a of document.getAnimations()) {
      try {
        if (a.playState === 'finished') continue;
        if (a.playState !== 'paused') a.pause();
        a.currentTime = (a.currentTime || 0) + ms;
        const end = a.effect ? a.effect.getComputedTiming().endTime : Infinity;
        if (Number.isFinite(end) && a.currentTime >= end) a.finish();
      } catch (e) { /* ignore */ }
    }
  };
  window.__vt = {
    step(ms) {
      now += ms;
      runTimers();
      stepAnimations(ms);
      const queue = raf.splice(0);
      for (const r of queue) { try { r.cb(now); } catch (e) { console.error(e); } }
    },
    get now() { return now; },
  };
})();
"""

OVERLAY = r"""
(() => {
  const cursor = document.createElement('div');
  cursor.id = 'vt-cursor';
  cursor.style.cssText = 'position:fixed;left:0;top:0;width:24px;height:24px;margin:-12px 0 0 -12px;border-radius:50%;border:1.5px solid rgba(255,255,255,.92);background:rgba(255,255,255,.14);box-shadow:0 0 0 1px rgba(0,0,0,.35),0 6px 18px rgba(0,0,0,.5);pointer-events:none;z-index:2147483647;opacity:0';
  const ripple = document.createElement('div');
  ripple.id = 'vt-ripple';
  ripple.style.cssText = 'position:fixed;left:0;top:0;width:24px;height:24px;margin:-12px 0 0 -12px;border-radius:50%;border:1.5px solid rgba(255,255,255,.85);pointer-events:none;z-index:2147483646;opacity:0';
  const end = document.createElement('div');
  end.id = 'vt-end';
  end.style.cssText = 'position:fixed;inset:0;z-index:2147483645;background:radial-gradient(120% 90% at 50% 45%,#0B0C11 0%,#050507 70%);opacity:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;pointer-events:none';
  const line = (id, css, html) => `<div id="${id}" style="opacity:0;${css}">${html}</div>`;
  end.innerHTML =
    line('vt-a', "font-family:'Space Grotesk Variable',sans-serif;font-weight:600;font-size:76px;letter-spacing:.16em;color:#F4F4F6", 'MONOLITH <span style="color:#7C7C86;letter-spacing:.06em">// 65</span>') +
    line('vt-b', "font-family:'Inter Variable',sans-serif;font-size:28px;color:#B4B4BC", 'Built entirely in code with Claude Opus 5.5') +
    line('vt-c', "font-family:'JetBrains Mono Variable',monospace;font-size:16px;letter-spacing:.22em;text-transform:uppercase;color:#6E6E78", 'three.js &middot; procedural geometry &middot; no model, texture or image files');
  // Recording only: hide the browser scrollbar so frames read as a film, not a screen capture.
  const style = document.createElement('style');
  style.textContent = 'html{scrollbar-width:none}html::-webkit-scrollbar{display:none}';
  document.head.append(style);
  document.body.append(end, ripple, cursor);
})();
"""

FRAME_JS = r"""
(a) => {
  if (a.scroll !== null) window.__monolith.scrollTo(a.scroll);
  const c = document.getElementById('vt-cursor');
  if (c) { c.style.transform = `translate(${a.x}px,${a.y}px) scale(${a.press})`; c.style.opacity = a.o; }
  const r = document.getElementById('vt-ripple');
  if (r) {
    const live = a.rip > 0 && a.rip < 1;
    r.style.transform = `translate(${a.x}px,${a.y}px) scale(${1 + a.rip * 2.4})`;
    r.style.opacity = live ? (1 - a.rip) * 0.85 * a.o : 0;
  }
  const e = document.getElementById('vt-end');
  if (e) {
    e.style.opacity = a.end[0];
    ['vt-a', 'vt-b', 'vt-c'].forEach((id, i) => {
      const el = document.getElementById(id);
      el.style.opacity = a.end[i + 1];
      el.style.transform = `translateY(${(1 - a.end[i + 1]) * 14}px)`;
    });
  }
  window.__vt.step(a.dt);
}
"""


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * t * (t * (t * 6 - 15) + 10)


def ease_out(t):
    t = min(1.0, max(0.0, t))
    return 1 - (1 - t) ** 3


class Recorder:
    def __init__(self, page):
        self.page = page
        self.frame = 0
        self.saved = 0
        self.cursor = [W - 140.0, H * 0.62]
        self.cursor_o = 0.0
        self.press = 1.0
        self.rip = 0.0
        self.end = [0.0, 0.0, 0.0, 0.0]
        self.scroll = None
        self.t0 = time.time()

    def shot(self):
        self.page.evaluate(FRAME_JS, {
            'scroll': self.scroll, 'x': self.cursor[0], 'y': self.cursor[1], 'o': self.cursor_o,
            'press': self.press, 'rip': self.rip, 'end': self.end, 'dt': DT,
        })
        if self.frame % STRIDE == 0:
            self.page.screenshot(path=str(FRAMES / f'{self.frame:05d}.jpg'), type='jpeg', quality=95)
            self.saved += 1
        self.frame += 1
        if self.frame % 300 == 0:
            print(f'frame {self.frame}  {time.time() - self.t0:.0f}s', flush=True)

    # --- primitives, each consuming frames ------------------------------
    def hold(self, seconds):
        for _ in range(round(seconds * FPS)):
            self.shot()

    def scroll_to(self, y1, seconds):
        y0 = self.page.evaluate('window.__monolith.state().y')
        n = round(seconds * FPS)
        for i in range(1, n + 1):
            self.scroll = y0 + (y1 - y0) * smooth(i / n)
            self.shot()
        self.scroll = None

    def cursor_fade(self, target, seconds):
        start = self.cursor_o
        n = round(seconds * FPS)
        for i in range(1, n + 1):
            self.cursor_o = start + (target - start) * smooth(i / n)
            self.shot()

    def move_to(self, x, y, seconds):
        x0, y0 = self.cursor
        n = round(seconds * FPS)
        # Gentle arc so the path reads as a hand, not a robot.
        bow = 0.08 * math.hypot(x - x0, y - y0)
        for i in range(1, n + 1):
            t = smooth(i / n)
            nx, ny = -(y - y0), (x - x0)
            norm = math.hypot(nx, ny) or 1
            off = math.sin(math.pi * t) * bow
            self.cursor = [x0 + (x - x0) * t + nx / norm * off, y0 + (y - y0) * t + ny / norm * off]
            self.page.mouse.move(self.cursor[0], self.cursor[1])
            self.shot()

    def click(self):
        self.page.mouse.down()
        for i in range(6):
            self.press = 1 - 0.18 * math.sin(math.pi * (i + 1) / 6)
            self.rip = (i + 1) / 30
            self.shot()
        self.page.mouse.up()
        self.press = 1.0
        for i in range(6, 30):
            self.rip = (i + 1) / 30
            self.shot()
        self.rip = 0.0

    def type_keys(self, codes, gap=0.15, hold=0.09):
        for code in codes:
            self.page.keyboard.down(code)
            self.hold(hold)
            self.page.keyboard.up(code)
            self.hold(max(0.0, gap - hold))

    def centre(self, selector):
        box = self.page.locator(selector).first.bounding_box()
        return box['x'] + box['width'] / 2, box['y'] + box['height'] / 2

    def end_card(self, seconds):
        n = round(seconds * FPS)
        for i in range(1, n + 1):
            t = i / FPS
            self.end = [smooth(t / 0.9), ease_out((t - 0.55) / 0.8), ease_out((t - 0.85) / 0.8), ease_out((t - 1.15) / 0.8)]
            self.shot()


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=False, channel='msedge',
            args=['--window-position=-6000,0', '--disable-backgrounding-occluded-windows',
                  '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
                  '--use-angle=d3d11', '--ignore-gpu-blocklist'],
        )
        ctx = browser.new_context(viewport={'width': W, 'height': H}, device_scale_factor=1)
        ctx.add_init_script(VIRTUAL_TIME)
        page = ctx.new_page()
        errors = []
        page.on('console', lambda m: errors.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
        page.goto(URL, wait_until='domcontentloaded')
        page.wait_for_function('document.querySelector(".preloader")', timeout=60000)
        page.evaluate(OVERLAY)
        rec = Recorder(page)

        # 1. Preloader and intro: run until the app exposes its hook.
        while not page.evaluate('!!window.__monolith'):
            rec.shot()
            if rec.frame > 60 * 20:
                raise SystemExit('app never became ready')
        print('ready at frame', rec.frame, flush=True)
        ys = [page.evaluate(f'window.__monolith.chapterY({i})') for i in range(5)]
        print('chapter y', ys, flush=True)

        # 2. Hero: let the dolly settle, then type the name on the board.
        rec.hold(1.4)
        rec.type_keys(['KeyM', 'KeyO', 'KeyN', 'KeyO', 'KeyL', 'KeyI', 'KeyT', 'KeyH'], gap=0.16)
        rec.hold(1.2)

        # 3. Layers: exploded stack, hover two cards.
        rec.scroll_to(ys[1], 2.6)
        rec.hold(0.6)
        page.mouse.move(*rec.cursor)
        rec.cursor_fade(1, 0.35)
        x, y = rec.centre('.eng-card:nth-child(2) .eng-card__hit')
        rec.move_to(x - 120, y, 0.9)
        rec.hold(1.4)
        x, y = rec.centre('.eng-card:nth-child(1) .eng-card__hit')
        rec.move_to(x - 160, y, 0.7)
        rec.hold(1.3)
        rec.move_to(W - 140, H * 0.78, 0.6)
        rec.cursor_fade(0, 0.3)

        # 4. Configurator: cycle the four finishes.
        rec.scroll_to(ys[2], 2.6)
        rec.hold(0.5)
        rec.cursor = [W - 120.0, H * 0.7]
        page.mouse.move(*rec.cursor)
        rec.cursor_fade(1, 0.3)
        for k in (2, 3, 4, 1):
            x, y = rec.centre(f'.swatch:nth-child({k})')
            rec.move_to(x, y, 0.65)
            rec.click()
            rec.hold(0.75)
        rec.move_to(W - 120, H * 0.82, 0.6)
        rec.cursor_fade(0, 0.3)

        # 5. Measured: every keystroke sends a ripple through the field.
        rec.scroll_to(ys[3], 2.6)
        rec.hold(0.5)
        rec.type_keys(['KeyO', 'KeyP', 'KeyU', 'KeyS', 'Space', 'KeyF', 'KeyI', 'KeyV', 'KeyE', 'Period', 'KeyF', 'KeyI', 'KeyV', 'KeyE'], gap=0.2)
        rec.hold(1.0)

        # 6. Reserve: add the build, the bag slides in.
        rec.scroll_to(ys[4], 2.6)
        rec.hold(0.7)
        rec.cursor = [W * 0.55, H * 0.85]
        page.mouse.move(*rec.cursor)
        rec.cursor_fade(1, 0.3)
        x, y = rec.centre('[data-reserve-add]')
        rec.move_to(x, y, 0.8)
        rec.click()
        rec.cursor_fade(0, 0.4)
        rec.hold(2.2)

        # 7. End card.
        rec.end_card(3.4)

        print(f'done: {rec.frame} frames, {rec.saved} saved, {time.time() - rec.t0:.0f}s', flush=True)
        for line in errors[:10]:
            print(line)
        browser.close()


if __name__ == '__main__':
    main()
