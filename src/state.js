/* Small independently testable navigation state, shared by all input methods. */
(function (root) {
  'use strict';
  class SlideState {
    constructor(count, initial = 0) {
      this.count = count;
      this.current = this.clamp(initial);
      this.requested = this.current;
    }
    clamp(value) { return Math.min(this.count - 1, Math.max(0, Number.isFinite(value) ? Math.trunc(value) : 0)); }
    request(index) { this.requested = this.clamp(index); return this.requested; }
    step(direction) { return this.request(this.requested + direction); }
    commit(index) { this.current = this.clamp(index); }
    get pending() { return this.current !== this.requested; }
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = SlideState;
  else root.SlideState = SlideState;
})(typeof window === 'undefined' ? globalThis : window);
