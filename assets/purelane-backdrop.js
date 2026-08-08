/**
 * Purelane - scene backdrop
 * ---------------------------------------------------------------------------
 * The fixed water stage behind the page, and the crossfade between its four
 * depth scenes as you scroll.
 *
 * THE PROBLEM WITH THE PROTOTYPE'S VERSION
 *
 * The prototype hardcoded data-scene="1".."4" onto every <section> and then,
 * on every scroll frame, ran:
 *
 *     for each zone: walk offsetTop/offsetParent to get its page offset
 *
 * That is broken twice over. First, it is a forced synchronous layout per zone
 * per frame - the single most expensive thing you can do in a scroll handler,
 * and it is why the prototype janks on mobile. Second, the scene numbers are
 * positional: they only make sense if the sections appear in the exact order
 * the designer wrote them. Reorder them in the theme editor, delete one, or
 * add one, and the backdrop desynchronises from the page.
 *
 * THIS VERSION
 *
 * Each section declares which scene it wants via a section setting, rendered
 * as data-pl-scene. The backdrop discovers them at runtime rather than being
 * told about them, so order is whatever the merchant has arranged.
 *
 * The scroll maths is replaced by a single IntersectionObserver with a
 * rootMargin that collapses the viewport to a thin band across its middle.
 * A zone entering that band is the zone under the midpoint - the same test the
 * prototype was computing by hand, but resolved by the compositor with no
 * layout reads and no scroll listener at all.
 *
 * Sections come and go in the theme editor while this element stays mounted,
 * so it re-scans on shopify:section:load/unload and, as a backstop for
 * anything that does not emit those, on a debounced MutationObserver.
 */

import { PurelaneElement, prefersReducedMotion } from './purelane-base.js';

const SCENE_ATTR = 'data-pl-scene';
const MIDLINE_BAND = '-50% 0px -49.9% 0px';

class PurelaneBackdrop extends PurelaneElement {
  setup() {
    this.stage = this.querySelector('[data-pl-stage]');
    this.scenes = Array.from(this.querySelectorAll('[data-pl-scene-layer]'));
    this.current = 0;
    this.zones = new Map();

    this.scan();

    // Sections are added and removed around us; re-scan when that happens.
    const rescan = () => this.scan();
    this.on(document, 'shopify:section:load', rescan);
    this.on(document, 'shopify:section:unload', rescan);
    this.on(document, 'shopify:section:reorder', rescan);

    let pending = null;
    const observer = new MutationObserver(() => {
      if (pending) clearTimeout(pending);
      pending = setTimeout(rescan, 120);
    });
    observer.observe(document.body, { childList: true, subtree: false });
    this.cleanup(() => {
      observer.disconnect();
      if (pending) clearTimeout(pending);
    });

    this.setupWaterParallax();
  }

  teardown() {
    this.zoneObserver?.disconnect();
    this.zoneObserver = null;
  }

  /**
   * Find every scene-declaring element on the page and observe it. Cheap
   * enough to redo wholesale rather than diffing.
   */
  scan() {
    this.zoneObserver?.disconnect();
    this.zones.clear();

    const elements = document.querySelectorAll(`[${SCENE_ATTR}]`);
    if (!elements.length) {
      this.applyScene(1);
      return;
    }

    this.zoneObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const scene = Number(entry.target.getAttribute(SCENE_ATTR)) || 1;
          this.applyScene(scene);
        }
      },
      { rootMargin: MIDLINE_BAND, threshold: 0 }
    );

    elements.forEach((el) => {
      this.zones.set(el, Number(el.getAttribute(SCENE_ATTR)) || 1);
      this.zoneObserver.observe(el);
    });

    this.resolveInitialScene(elements);
  }

  /**
   * On first paint nothing has crossed the midline yet, so pick the zone that
   * already contains it. One layout read, once - not one per frame.
   */
  resolveInitialScene(elements) {
    const midpoint = window.innerHeight / 2;
    let scene = Number(elements[0].getAttribute(SCENE_ATTR)) || 1;
    for (const el of elements) {
      const rect = el.getBoundingClientRect();
      if (rect.top <= midpoint) scene = Number(el.getAttribute(SCENE_ATTR)) || scene;
    }
    this.applyScene(scene);
  }

  applyScene(n) {
    if (n === this.current) return;
    this.current = n;
    this.scenes.forEach((layer, i) => layer.classList.toggle('pl-on', i + 1 === n));
    this.stage?.setAttribute('data-d', String(n));
  }

  /**
   * The water layers drift with scroll. Same coefficients as the prototype,
   * but written to custom properties inside one rAF rather than assigning
   * transforms directly from the scroll event.
   */
  setupWaterParallax() {
    if (prefersReducedMotion()) return;
    const layers = Array.from(this.querySelectorAll('[data-pl-water-layer]'));
    if (!layers.length) return;

    const depths = [0.05, 0.09, 0.03, 0.02];
    let frame = null;

    const render = () => {
      frame = null;
      const y = window.scrollY || window.pageYOffset;
      layers.forEach((layer, i) => {
        const depth = depths[i] ?? 0.05;
        layer.style.setProperty('--pl-py', `${(-y * depth).toFixed(1)}px`);
      });
    };

    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(render);
    };

    this.on(window, 'scroll', schedule, { passive: true });
    this.on(window, 'resize', schedule);
    this.cleanup(() => {
      if (frame) cancelAnimationFrame(frame);
    });
    render();
  }
}

if (!customElements.get('purelane-backdrop')) {
  customElements.define('purelane-backdrop', PurelaneBackdrop);
}
