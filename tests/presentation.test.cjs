const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseHTML } = require('linkedom');
const content = require('../src/content.js');
const SlideState = require('../src/state.js');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function environment({ animated = false } = {}) {
  const { document } = parseHTML(html);
  const window = {};
  const timers = new Map();
  let timerID = 0;
  const windowEvents = {};
  const contexts = [];
  const timelines = [];
  let activeScope;
  const gsap = animated ? {
    context(callback, scope) {
      const previous = activeScope;
      activeScope = scope;
      const context = { reverted: false, revert() { this.reverted = true; } };
      contexts.push(context);
      callback();
      activeScope = previous;
      return context;
    },
    timeline(options = {}) {
      const operations = [];
      const api = {
        fromTo() { return api; },
        to() { return api; },
        call(callback) { operations.push(callback); return api; },
        flush() { operations.forEach((callback) => callback()); options.onComplete?.(); },
      };
      if (options.onComplete) timelines.push(api);
      return api;
    },
    fromTo() {}, to() {}, set() {},
  } : undefined;
  const dollar = document.querySelector.bind(document);
  document.querySelector = (selector) => activeScope?.querySelector(selector) || dollar(selector);
  document.querySelector('.map-route').getTotalLength = () => 240;
  const listeners = {};
  const globals = {
    window, document, console, URL, URLSearchParams,
    location: { href: 'http://localhost:4173/' },
    performance: { now: () => 1000 },
    matchMedia: () => ({ matches: !animated }),
    setTimeout(callback) { const id = ++timerID; timers.set(id, callback); return id; },
    clearTimeout(id) { timers.delete(id); },
    BroadcastChannel: undefined,
    gsap,
  };
  window.gsap = gsap;
  window.SlideState = SlideState;
  window.PresentationContent = content;
  window.addEventListener = (name, callback) => { windowEvents[name] = callback; };
  window.open = () => null;
  document.addEventListener = (name, callback) => { listeners[name] = callback; };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'src/engine.js'), 'utf8'), globals, { filename: 'engine.js' });
  const click = (selector) => document.querySelector(selector).click();
  const key = (value) => listeners.keydown({ key: value, target: document.body, preventDefault() {} });
  const flush = () => { while (timelines.length) timelines.shift().flush(); };
  return { document, window, click, key, flush, timers, contexts, current: () => document.querySelector('#current-slide').textContent };
}

test('navigation clamps bounds and retains the latest requested scene', () => {
  const state = new SlideState(10);
  assert.equal(state.step(-1), 0);
  assert.equal(state.request(50), 9);
  state.commit(9);
  assert.equal(state.pending, false);
  state.step(-1); state.step(-1);
  assert.equal(state.requested, 7);
  assert.equal(state.current, 9);
  assert.equal(state.pending, true);
});

test('ten scenes, complete Persian narration and exactly 300 seconds of cues', () => {
  const { document } = parseHTML(html);
  assert.equal(document.querySelectorAll('.slide').length, 10);
  assert.equal(content.slides.length, 10);
  assert.equal(content.totalDuration, 300);
  for (const slide of content.slides) {
    assert.ok(slide.narration.length > 200);
    assert.doesNotMatch(slide.title + slide.narration, /[A-Za-z0-9]/);
  }
  const words = content.slides.reduce((sum, slide) => sum + slide.narration.split(/\s+/).length, 0);
  assert.ok(words >= 550 && words <= 720);
});

test('local scripts, fonts and every slide image exist; every image has attribution', () => {
  const { document } = parseHTML(html);
  const known = new Set(content.assets.map((asset) => asset.file));
  for (const node of document.querySelectorAll('script[src],link[href],img')) {
    const value = node.getAttribute('src') || node.getAttribute('href') || node.getAttribute('data-src');
    assert.ok(value && !value.startsWith('http'), `Nonlocal or missing asset ${value}`);
    assert.ok(fs.statSync(path.join(root, value)).size > 0, value);
    if (node.localName === 'img') assert.ok(known.has(path.basename(value)), `Uncredited image: ${value}`);
  }
  const files = fs.readdirSync(path.join(root, 'public/assets/history'));
  assert.equal(files.length, content.assets.length);
  for (const asset of content.assets) {
    assert.ok(asset.author && asset.source && asset.license && asset.licenseURL && asset.slides.length);
    const buffer = fs.readFileSync(path.join(root, 'public/assets/history', asset.file));
    assert.equal(buffer.toString('ascii', 0, 4), 'RIFF');
    assert.equal(buffer.toString('ascii', 8, 12), 'WEBP');
  }
});

test('opening photograph has zero inset; mobile no-scroll and safe-area rules exist', () => {
  const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
  assert.match(css, /\.opening-image\{inset:0;/);
  assert.match(css, /width:100dvw/);
  assert.match(css, /height:100dvh/);
  assert.match(css, /overscroll-behavior:none/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /env\(safe-area-inset-bottom/);
});

test('requested slide polish and the shared centered presenter credit are present', () => {
  const { document } = parseHTML(html);
  const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
  assert.equal(document.querySelector('.slide--opposition .pressure-lines'), null);
  assert.match(css, /\.slide--opposition \.opposition-content\{justify-content:flex-end;/);
  assert.match(css, /\.slide--opposition \.compact-list li\{border-bottom:0;/);
  assert.match(css, /\.slide--closing \.closing-image\{inset:0\}/);
  assert.equal(document.querySelector('.bottombar .presenter-credit').textContent, 'ارائه دهنده لیلا کرمانی');
  assert.match(css, /\.presenter-credit\{[^}]*text-align:center/);
  assert.match(css, /\.presenter-credit\{grid-column:1 \/ -1;grid-row:2;/);
  assert.equal(document.querySelector('.bottombar').lastElementChild.className, 'presenter-credit');
});

test('engine initializes without GSAP and keeps exactly one scene active', () => {
  const env = environment();
  assert.equal(env.current(), '۰۱');
  env.click('.tap-zone--next');
  assert.equal(env.current(), '۰۲');
  env.key('ArrowRight'); env.key(' ');
  assert.equal(env.current(), '۰۴');
  env.key('ArrowLeft');
  assert.equal(env.current(), '۰۳');
  env.key('End');
  assert.equal(env.current(), '۱۰');
  env.key('ArrowRight');
  assert.equal(env.current(), '۱۰');
  env.key('Home');
  assert.equal(env.current(), '۰۱');
  assert.equal(env.document.querySelectorAll('.slide.is-active').length, 1);
  assert.equal(env.document.querySelectorAll('.slide[aria-hidden="false"]').length, 1);
});

test('overview tabs, source paging and direct navigation operate without browser rendering', () => {
  const env = environment();
  env.click('#overview-button');
  assert.equal(env.document.querySelector('#overview-panel').getAttribute('aria-hidden'), 'false');
  env.click('#tab-research');
  assert.match(env.document.querySelector('#references-list').textContent, /حمید الگار/);
  env.click('#source-next');
  assert.match(env.document.querySelector('#references-list').textContent, /نگین نبوی/);
  env.click('#tab-images');
  assert.match(env.document.querySelector('#image-credit').textContent, /صنیع/);
  env.click('#tab-scenes');
  env.click('[data-go-to="5"]');
  assert.equal(env.current(), '۰۶');
  assert.equal(env.document.querySelector('#overview-panel').getAttribute('aria-hidden'), 'true');
  assert.equal(env.document.querySelectorAll('.slide.is-active').length, 1);
});

test('blocked presenter popup opens an explicitly labelled same-screen fallback', () => {
  const env = environment();
  env.click('#presenter-button');
  assert.equal(env.document.querySelector('#notes-panel').getAttribute('aria-hidden'), 'false');
  assert.match(env.document.querySelector('.notes-warning').textContent, /همین نمایشگر/);
  env.click('#notes-next');
  assert.equal(env.current(), '۰۲');
  assert.match(env.document.querySelector('#notes-body').textContent, /هزاوه/);
  env.click('[data-close-panel="notes-panel"]');
  assert.equal(env.document.querySelector('#notes-panel').getAttribute('aria-hidden'), 'true');
});

test('animated lifecycle queues rapid requests and reverts every previous scene context', () => {
  const env = environment({ animated: true });
  env.click('.tap-zone--next');
  env.click('.tap-zone--next');
  env.click('.tap-zone--next');
  env.flush();
  assert.equal(env.current(), '۰۴');
  env.key('ArrowLeft'); env.flush();
  env.key('ArrowRight'); env.flush();
  assert.equal(env.current(), '۰۴');
  assert.ok(env.contexts.slice(0, -1).every((context) => context.reverted));
  assert.equal(env.document.querySelectorAll('.slide.is-active').length, 1);
  for (let index = 0; index < 10; index++) {
    env.click('#overview-button'); env.click(`[data-go-to="${index}"]`); env.flush();
    assert.equal(env.current(), String(index + 1).padStart(2, '0').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]));
  }
});

test('autoplay toggles off when opening the overview', () => {
  const env = environment();
  env.click('#play-button');
  assert.equal(env.document.querySelector('#play-button').getAttribute('aria-pressed'), 'true');
  env.click('#overview-button');
  assert.equal(env.document.querySelector('#play-button').getAttribute('aria-pressed'), 'false');
});

test('a left swipe advances once and its synthetic click is suppressed', () => {
  const env = environment();
  const zone = env.document.querySelector('.tap-zone--next');
  function pointer(type, x, y) {
    const event = new env.document.defaultView.Event(type, { bubbles: true });
    Object.assign(event, { clientX: x, clientY: y, pointerId: 1, isPrimary: true });
    zone.dispatchEvent(event);
  }
  pointer('pointerdown', 300, 350);
  pointer('pointerup', 120, 352);
  assert.equal(env.current(), '۰۲');
  env.click('.tap-zone--next');
  assert.equal(env.current(), '۰۲');
});

test('all audience-facing literal HTML text is Persian or neutral punctuation', () => {
  const { document } = parseHTML(html);
  for (const script of document.querySelectorAll('script')) script.remove();
  assert.doesNotMatch(document.body.textContent, /[A-Za-z0-9]/);
  for (const node of document.querySelectorAll('[aria-label],[title],[alt]')) {
    for (const attr of ['aria-label', 'title', 'alt']) assert.doesNotMatch(node.getAttribute(attr) || '', /[A-Za-z0-9]/);
  }
});

test('independent presenter page and font license are shipped locally', () => {
  const { document } = parseHTML(fs.readFileSync(path.join(root, 'presenter.html'), 'utf8'));
  for (const node of document.querySelectorAll('script[src],link[href]')) {
    assert.ok(fs.existsSync(path.join(root, node.getAttribute('src') || node.getAttribute('href'))));
  }
  assert.match(fs.readFileSync(path.join(root, 'public/vendor/Vazirmatn-OFL.txt'), 'utf8'), /SIL OPEN FONT LICENSE/);
});
