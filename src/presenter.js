(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const fa = (value) => String(value).replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[digit]);
  const query = new URLSearchParams(location.search);
  const content = window.PresentationContent;
  const channelName = query.get('channel');
  let index = Math.max(0, Math.min(9, Number(query.get('slide')) || 0));
  let playing = false;
  let changedAt = Date.now();
  let connected = false;
  const channel = channelName && typeof BroadcastChannel === 'function' ? new BroadcastChannel(channelName) : null;
  function render() {
    const slide = content.slides[index];
    $('presenter-title').textContent = slide.title;
    $('presenter-counter').textContent = `صحنهٔ ${fa(index + 1)} از ۱۰ · ${slide.act}`;
    $('presenter-script').textContent = slide.narration;
    $('presenter-editorial').textContent = slide.note || '';
    $('presenter-duration').textContent = `زمان پیشنهادی: ${fa(slide.duration)} ثانیه`;
    $('presenter-previous').disabled = index === 0;
    $('presenter-next').disabled = index === 9;
    $('presenter-play').textContent = playing ? 'توقف خودکار' : 'پخش خودکار';
    $('presenter-connection').textContent = connected ? 'همگام با پنجرهٔ ارائه' : 'حالت مطالعهٔ مستقل؛ برای همگام‌سازی از دکمهٔ راوی در ارائه وارد شوید.';
  }
  function navigate(next) {
    next = Math.max(0, Math.min(9, next));
    if (next === index) return;
    // Update the presenter window immediately. The main deck may be asleep,
    // backgrounded or running in a browser without BroadcastChannel support.
    index = next;
    changedAt = Date.now();
    render();
    if (connected) channel.postMessage({ type: 'navigate', index: next });
  }
  channel?.addEventListener('message', ({ data }) => {
    if (data?.type !== 'state' || !Number.isInteger(data.index) || data.index < 0 || data.index > 9) return;
    if (data.index !== index) changedAt = Date.now();
    index = data.index;
    playing = Boolean(data.playing);
    connected = true;
    render();
  });
  $('presenter-next').addEventListener('click', () => navigate(index + 1));
  $('presenter-previous').addEventListener('click', () => navigate(index - 1));
  $('presenter-play').addEventListener('click', () => {
    playing = !playing;
    render();
    if (connected) channel.postMessage({ type: 'play' });
    else $('presenter-connection').textContent = 'برای همگام‌سازی پخش خودکار، پنجرهٔ اصلی ارائه را باز نگه دارید.';
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === ' ' && event.target.closest('button,a')) return;
    if (event.key === 'ArrowRight' || event.key === ' ') { event.preventDefault(); navigate(index + 1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); navigate(index - 1); }
  });
  const clock = setInterval(() => {
    const seconds = Math.floor((Date.now() - changedAt) / 1000);
    $('presenter-clock').textContent = `${fa(String(Math.floor(seconds / 60)).padStart(2, '0'))}:${fa(String(seconds % 60).padStart(2, '0'))}`;
  }, 1000);
  window.addEventListener('pagehide', () => { clearInterval(clock); channel?.close(); }, { once: true });
  render();
  channel?.postMessage({ type: 'ready' });
})();
