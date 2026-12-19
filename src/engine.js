/* Mobile presentation lifecycle. All navigation uses one bounded state machine. */
(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const content = window.PresentationContent;
  const fa = (value) => String(value).replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[digit]);
  const number = (value) => fa(String(value).padStart(2, '0'));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const commonsURL = (asset) => `https://commons.wikimedia.org/wiki/${encodeURIComponent(asset.source.replaceAll(' ', '_'))}`;

  class PresentationEngine {
    constructor(root) {
      this.root = root;
      this.slides = $$('.slide', root);
      this.state = new window.SlideState(this.slides.length);
      this.context = null;
      this.busy = false;
      this.playing = false;
      this.timer = null;
      this.panel = null;
      this.tab = 'scenes';
      this.sourcePage = 0;
      this.trigger = null;
      this.pointer = null;
      this.suppressClickUntil = 0;
      this.presenterWindow = null;
      this.channelID = `amir-kabir-${Date.now()}`;
      this.channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(this.channelID) : null;
      this.channel?.addEventListener('message', (event) => this.receivePresenter(event.data));
      this.slides.forEach((slide, index) => {
        slide.classList.toggle('is-active', index === 0);
        slide.setAttribute('aria-hidden', String(index !== 0));
        slide.inert = index !== 0;
      });
      this.buildOverview();
      this.bind();
      this.hydrate(0);
      this.hydrate(1);
      this.enter(0);
      this.update();
      this.showHint();
    }

    hydrate(index) {
      if (!this.slides[index]) return;
      $$('img', this.slides[index]).forEach((image) => {
        image.decoding = 'async';
        image.draggable = false;
        if (image.dataset.src) { image.src = image.dataset.src; delete image.dataset.src; }
        image.loading = 'eager';
        image.addEventListener('error', () => this.notify('بارگذاری یکی از تصاویر کامل نشد؛ اتصال یا فایل‌های محلی را بررسی کنید.'), { once: true });
      });
    }

    enter(index) {
      const slide = this.slides[index];
      if (!window.gsap) {
        const architecture = $('.dar-image', slide);
        if (architecture) architecture.style.clipPath = 'inset(0%)';
        return;
      }
      this.context = gsap.context(() => {
        const text = $$('.scene-content > :not(.reform-grid):not(.career-steps):not(.legacy-list)', slide);
        const images = $$('.image-frame img', slide);
        const mode = content.slides[index].transition;
        if (reduced.matches) {
          if (mode === 'architecture') gsap.set('.dar-image', { clipPath: 'inset(0%)' });
          return;
        }
        const timeline = gsap.timeline({ defaults: { ease: 'power2.out' } });
        timeline.fromTo(text, { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: .46, stagger: { amount: .17 } }, .05);
        // Each entrance keeps its own GSAP context, including its slow image motion.
        gsap.fromTo(images, { scale: mode === 'closing' ? 1.12 : 1.035 }, { scale: mode === 'closing' ? 1.01 : 1.105, duration: content.slides[index].duration, ease: 'none' });
        if (mode === 'portrait') timeline.fromTo('.opening-image', { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: .68, ease: 'power3.inOut' }, 0);
        if (mode === 'landscape') {
          const route = $('.map-route');
          const length = route.getTotalLength();
          timeline.fromTo(route, { strokeDasharray: length, strokeDashoffset: length }, { strokeDashoffset: 0, duration: .7 }, .1);
          timeline.fromTo('.route-map circle', { opacity: 0 }, { opacity: 1, duration: .3, stagger: .1 }, .25);
        }
        if (mode === 'document') {
          timeline.fromTo('.document-image', { rotation: -7, xPercent: -5, clipPath: 'inset(0 0 88% 0)' }, { rotation: -3, xPercent: 0, clipPath: 'inset(0 0 0% 0)', duration: .69, ease: 'power3.inOut' }, 0);
          timeline.fromTo('.career-steps > div', { opacity: 0, x: 14 }, { opacity: 1, x: 0, stagger: .11, duration: .4 }, .12);
        }
        if (mode === 'horizontal') timeline.fromTo('.court-image', { xPercent: -5, opacity: 0 }, { xPercent: 0, opacity: 1, duration: .65 }, 0);
        if (mode === 'reforms') timeline.fromTo('.reform-item', { y: 20, opacity: 0 }, { y: 0, opacity: 1, stagger: .11, duration: .37 }, .06);
        if (mode === 'architecture') {
          timeline.fromTo('.dar-image', { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', duration: .7, ease: 'power3.inOut' }, 0);
          timeline.fromTo('.dar-frame', { scaleY: .8, opacity: 0 }, { scaleY: 1, opacity: 1, duration: .65 }, .05);
        }
        if (mode === 'shadow') timeline.fromTo('.opposition-image', { opacity: 0 }, { opacity: 1, duration: .65 }, .05);
        if (mode === 'black') timeline.fromTo('.fin-bath-image', { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: .62 }, .12);
        if (mode === 'light') {
          timeline.fromTo('.legacy-light', { opacity: 0 }, { opacity: 1, duration: .7 }, 0);
          timeline.fromTo('.legacy-list span', { y: 9, opacity: 0 }, { y: 0, opacity: 1, duration: .38, stagger: .1 }, .15);
        }
        if (mode === 'closing') {
          gsap.to('.closing-image', { opacity: .06, delay: 20, duration: 5, ease: 'power1.inOut' });
          timeline.fromTo('.closing-rule', { scaleX: 0, transformOrigin: 'right' }, { scaleX: 1, duration: .65 }, 0);
        }
      }, slide);
    }

    request(index) {
      this.state.request(index);
      this.drain();
    }

    step(direction) {
      this.state.step(direction);
      this.drain();
    }

    drain() {
      if (this.busy || !this.state.pending) return;
      this.busy = true;
      clearTimeout(this.timer);
      const target = this.state.requested;
      const previous = this.slides[this.state.current];
      const upcoming = this.slides[target];
      this.hydrate(target);
      const swap = () => {
        previous.classList.remove('is-active');
        previous.setAttribute('aria-hidden', 'true');
        previous.inert = true;
        this.context?.revert();
        previous.style.removeProperty('opacity');
        upcoming.classList.add('is-active');
        upcoming.setAttribute('aria-hidden', 'false');
        upcoming.inert = false;
        this.state.commit(target);
        this.enter(target);
        this.update();
        this.hydrate(target + 1);
        this.hydrate(target - 1);
      };
      const complete = () => {
        this.busy = false;
        this.schedule();
        if (this.state.pending) this.drain();
      };
      if (!window.gsap || reduced.matches) { swap(); complete(); return; }
      // One active scene at every instant. A short dip to black bridges scenes.
      gsap.timeline({ onComplete: complete })
        .to(previous, { opacity: 0, duration: .2, ease: 'power1.in' })
        .call(swap)
        .fromTo(upcoming, { opacity: 0 }, { opacity: 1, duration: .62, ease: 'power2.out' });
    }

    update() {
      const index = this.state.current;
      $('#current-slide').textContent = number(index + 1);
      const percentage = (index + 1) / this.slides.length;
      if (window.gsap) gsap.to('#progress-bar', { scaleX: percentage, duration: reduced.matches ? 0 : .65, ease: 'power2.out', overwrite: true });
      else $('#progress-bar').style.transform = `scaleX(${percentage})`;
      $$('.overview-item').forEach((button, i) => {
        button.classList.toggle('is-current', i === index);
        if (i === index) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current');
      });
      $('#notes-slide-label').textContent = `صحنهٔ ${fa(index + 1)} · ${content.slides[index].title}`;
      $('#notes-body').textContent = content.slides[index].narration;
      $('#notes-time').textContent = `حدود ${fa(content.slides[index].duration)} ثانیه`;
      $('#notes-previous').disabled = index === 0;
      $('#notes-next').disabled = index === this.slides.length - 1;
      $('.tap-zone--back').disabled = index === 0;
      $('.tap-zone--next').disabled = index === this.slides.length - 1;
      this.sendPresenter();
    }

    buildOverview() {
      $('#overview-list').innerHTML = content.slides.map((slide, index) => `<button class="overview-item" type="button" data-go-to="${index}"><small>${number(index + 1)}</small><span>${slide.title}</span><i>${fa(slide.duration)} ثانیه</i></button>`).join('');
      $$('.overview-item').forEach((button) => button.addEventListener('click', () => { this.closePanel(); this.request(Number(button.dataset.goTo)); }));
    }

    renderTab(name, page = 0) {
      this.tab = name;
      this.sourcePage = page;
      const tabs = { scenes: '#overview-list', research: '#references-list', images: '#image-credit' };
      Object.entries(tabs).forEach(([key, selector]) => { $(selector).hidden = key !== name; });
      $$('[data-panel-tab]').forEach((button) => {
        const active = button.dataset.panelTab === name;
        button.setAttribute('aria-selected', String(active));
        button.tabIndex = active ? 0 : -1;
      });
      $('#source-pager').hidden = name === 'scenes';
      if (name === 'scenes') return;
      const items = name === 'research' ? content.references : content.assets;
      this.sourcePage = Math.max(0, Math.min(items.length - 1, page));
      const item = items[this.sourcePage];
      if (name === 'research') {
        $('#references-list').innerHTML = `<article class="reference-item"><p class="eyebrow">پژوهش تاریخی</p><h3>${item.title}</h3><p>${item.author}</p><p class="reference-description">${item.text}</p><a class="text-button" href="${item.url}" target="_blank" rel="noopener noreferrer">خواندن مدخل اصلی ↗</a><p class="source-note">این منابع مستقیماً مطالعه شده‌اند. عبارت‌های تأملی ارائه، روایت معاصرند؛ نه نقل‌قول تاریخی.</p></article>`;
      } else {
        $('#image-credit').innerHTML = `<p class="eyebrow">شناسنامهٔ تصویر</p><h3>${item.title}</h3><p class="credit-author">${item.author}</p><p>${item.kind}</p><p>صحنهٔ ${item.slides.map(fa).join(' و ')}</p><a class="text-button" href="${commonsURL(item)}" target="_blank" rel="noopener noreferrer">صفحهٔ اصلی تصویر ↗</a><a class="text-button" href="${item.licenseURL}" target="_blank" rel="noopener noreferrer">${item.license} ↗</a><p class="source-note">نسخهٔ محلی برای موبایل کوچک و فشرده شده است. برش، تیرگی و رنگ‌پردازی در نمایش اعمال می‌شود؛ اصل اثر تغییری در محتوای تاریخی نکرده است.</p>`;
      }
      $('#source-page').textContent = `${fa(this.sourcePage + 1)} از ${fa(items.length)}`;
      $('#source-previous').disabled = this.sourcePage === 0;
      $('#source-next').disabled = this.sourcePage === items.length - 1;
    }

    openPanel(id) {
      this.setPlaying(false);
      if (!this.panel) this.trigger = document.activeElement;
      $$('.panel').forEach((panel) => { panel.classList.remove('is-open'); panel.inert = true; panel.setAttribute('aria-hidden', 'true'); });
      this.panel = document.getElementById(id);
      this.panel.inert = false;
      this.panel.classList.add('is-open');
      this.panel.setAttribute('aria-hidden', 'false');
      $('.slides').inert = true;
      $('.topbar').inert = true;
      $('#panel-backdrop').classList.add('is-visible');
      $('#overview-button').setAttribute('aria-expanded', 'true');
      this.panel.querySelector('button').focus({ preventScroll: true });
    }

    closePanel() {
      if (!this.panel) return;
      this.panel.classList.remove('is-open');
      this.panel.inert = true;
      this.panel.setAttribute('aria-hidden', 'true');
      this.panel = null;
      $('.slides').inert = false;
      $('.topbar').inert = false;
      $('#panel-backdrop').classList.remove('is-visible');
      $('#overview-button').setAttribute('aria-expanded', 'false');
      this.trigger?.focus({ preventScroll: true });
    }

    setPlaying(playing) {
      clearTimeout(this.timer);
      this.playing = playing;
      $('#play-button').setAttribute('aria-pressed', String(playing));
      $('#play-button').setAttribute('aria-label', playing ? 'توقف پخش خودکار' : 'پخش خودکار پنج‌دقیقه‌ای، بدون صدا');
      $('#play-icon').setAttribute('d', playing ? 'M8 5v14M16 5v14' : 'm9 5 10 7-10 7Z');
      if (playing) {
        if (this.state.current === this.slides.length - 1) this.request(0);
        this.schedule();
      }
      this.sendPresenter();
    }

    schedule() {
      clearTimeout(this.timer);
      if (!this.playing) return;
      this.timer = setTimeout(() => {
        if (this.state.current === this.slides.length - 1) this.setPlaying(false);
        else this.step(1);
      }, content.slides[this.state.current].duration * 1000);
    }

    openPresenter() {
      if (this.presenterWindow && !this.presenterWindow.closed) { this.presenterWindow.focus(); this.sendPresenter(); return; }
      const url = new URL('presenter.html', location.href);
      url.searchParams.set('channel', this.channelID);
      url.searchParams.set('slide', this.state.current);
      this.presenterWindow = window.open(url.href, this.channelID, 'popup,width=430,height=850');
      if (!this.presenterWindow) { this.openPanel('notes-panel'); this.notify('پنجرهٔ مستقل مسدود شد؛ اجازهٔ باز کردن پنجره را فعال کنید.'); }
    }

    sendPresenter() {
      this.channel?.postMessage({ type: 'state', index: this.state.current, playing: this.playing });
    }

    receivePresenter(message) {
      if (message?.type === 'ready') this.sendPresenter();
      if (message?.type === 'navigate' && Number.isInteger(message.index)) this.request(message.index);
      if (message?.type === 'play') this.setPlaying(!this.playing);
    }

    notify(text) {
      const toast = $('#toast');
      toast.textContent = text;
      toast.classList.add('is-visible');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3600);
    }

    showHint() {
      const hint = $('#gesture-hint');
      hint.textContent = 'نیمهٔ راست: ادامه · نیمهٔ چپ: بازگشت';
      setTimeout(() => hint.classList.add('is-visible'), 900);
      setTimeout(() => hint.classList.remove('is-visible'), 6500);
    }

    bind() {
      $('#overview-button').addEventListener('click', () => { this.renderTab('scenes'); this.openPanel('overview-panel'); });
      $('#closing-sources').addEventListener('click', () => { this.renderTab('research'); this.openPanel('overview-panel'); });
      $('#presenter-button').addEventListener('click', () => this.openPresenter());
      $('#notes-popup').addEventListener('click', () => this.openPresenter());
      $('#open-notes-preview').addEventListener('click', () => this.openPanel('notes-panel'));
      $('#notes-previous').addEventListener('click', () => this.step(-1));
      $('#notes-next').addEventListener('click', () => this.step(1));
      $('#play-button').addEventListener('click', () => { this.setPlaying(!this.playing); this.notify(this.playing ? 'پخش خودکار فعال شد؛ این ارائه صدای ضبط‌شده ندارد.' : 'پخش خودکار متوقف شد.'); });
      $('#restart-button').addEventListener('click', () => { this.closePanel(); this.request(0); });
      $$('[data-close-panel]').forEach((button) => button.addEventListener('click', () => this.closePanel()));
      $('#panel-backdrop').addEventListener('click', () => this.closePanel());
      $$('[data-panel-tab]').forEach((button) => button.addEventListener('click', () => this.renderTab(button.dataset.panelTab)));
      $('#source-previous').addEventListener('click', () => this.renderTab(this.tab, this.sourcePage - 1));
      $('#source-next').addEventListener('click', () => this.renderTab(this.tab, this.sourcePage + 1));
      $$('.tap-zone').forEach((zone) => zone.addEventListener('click', () => {
        if (this.panel || performance.now() < this.suppressClickUntil) return;
        this.step(zone.dataset.direction === 'next' ? 1 : -1);
      }));
      this.root.addEventListener('pointerdown', (event) => {
        if (this.panel || !event.target.closest('.tap-zone') || !event.isPrimary) return;
        this.pointer = { x: event.clientX, y: event.clientY, id: event.pointerId, time: performance.now() };
        event.target.setPointerCapture?.(event.pointerId);
      });
      this.root.addEventListener('pointerup', (event) => {
        if (!this.pointer || event.pointerId !== this.pointer.id) return;
        const { x, y, time } = this.pointer;
        this.pointer = null;
        const dx = event.clientX - x;
        const dy = event.clientY - y;
        if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.3 && performance.now() - time < 1300) {
          this.suppressClickUntil = performance.now() + 500;
          this.step(dx < 0 ? 1 : -1);
        } else if (Math.abs(dx) > 12 || Math.abs(dy) > 12) this.suppressClickUntil = performance.now() + 500;
      });
      this.root.addEventListener('pointercancel', () => { this.pointer = null; });
      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') { this.closePanel(); return; }
        if (this.panel) { this.handlePanelKey(event); return; }
        if (event.key === ' ' && event.target.closest('button,a')) return;
        if (event.key === 'ArrowRight' || event.key === ' ') { event.preventDefault(); this.step(1); }
        if (event.key === 'ArrowLeft') { event.preventDefault(); this.step(-1); }
        if (event.key === 'Home') { event.preventDefault(); this.request(0); }
        if (event.key === 'End') { event.preventDefault(); this.request(this.slides.length - 1); }
      });
      $('#fullscreen-button').addEventListener('click', async () => {
        try {
          if (document.fullscreenElement) await document.exitFullscreen();
          else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
          else this.notify('تمام‌صفحه در این مرورگر پشتیبانی نمی‌شود؛ از افزودن به صفحهٔ اصلی استفاده کنید.');
        } catch { this.notify('این مرورگر اجازهٔ نمایش تمام‌صفحه نداد.'); }
      });
      document.addEventListener('visibilitychange', () => { if (document.hidden) this.setPlaying(false); });
      window.addEventListener('pagehide', () => { clearTimeout(this.timer); this.context?.revert(); this.channel?.close(); }, { once: true });
      window.addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });
    }

    handlePanelKey(event) {
      const active = document.activeElement;
      if (active.matches('[role="tab"]') && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
        event.preventDefault();
        const tabs = $$('[role="tab"]');
        const index = (tabs.indexOf(active) + (event.key === 'ArrowLeft' ? 1 : -1) + tabs.length) % tabs.length;
        this.renderTab(tabs[index].dataset.panelTab);
        tabs[index].focus();
      }
      if (event.key !== 'Tab') return;
      const focusable = $$('button:not(:disabled),a[href]', this.panel).filter((node) => node.getClientRects().length && !node.closest('[hidden]'));
      if (event.shiftKey && active === focusable[0]) { event.preventDefault(); focusable.at(-1).focus(); }
      if (!event.shiftKey && active === focusable.at(-1)) { event.preventDefault(); focusable[0].focus(); }
    }
  }

  new PresentationEngine($('#presentation'));
})();
