// jsdom lacks these browser APIs
class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as any).ResizeObserver ??= RO;
(globalThis as any).CSS ??= { escape: (s: string) => s };
if (!(globalThis as any).CSS.escape) (globalThis as any).CSS.escape = (s: string) => s;
if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = function () {};
