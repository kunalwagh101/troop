/**
 * Purelane - shared behaviour base
 * ---------------------------------------------------------------------------
 * Everything interactive in these sections extends PurelaneElement.
 *
 * WHY CUSTOM ELEMENTS RATHER THAN shopify:section:load LISTENERS
 *
 * The prototype ran one IIFE on page load. It called frame() once, bound
 * listeners to window, and started setIntervals it never cleared. In the theme
 * editor that breaks in three separate ways:
 *
 *   - Add a section after load and its animations never initialise, because
 *     nothing re-runs the setup.
 *   - Remove a section and its setInterval keeps firing against detached
 *     nodes, leaking a timer per edit.
 *   - Add the same section twice and the second copy is dead, because the
 *     prototype reaches for singletons via getElementById.
 *
 * Custom elements fix all three structurally. connectedCallback fires whenever
 * the editor injects markup, disconnectedCallback fires whenever it removes it,
 * and every query is rooted at `this` rather than at document. There is no
 * lifecycle event left to forget to wire up.
 *
 * Teardown is centralised: register anything disposable through this.cleanup()
 * and it is torn down automatically on disconnect.
 */

/** Single shared observer for scroll reveals across every section. */
let revealObserver = null;

/** Elements waiting on the observer, so we can unobserve precisely. */
const revealed = new WeakSet();

export const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function getRevealObserver() {
  if (revealObserver) return revealObserver;
  revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('pl-in');
        revealed.add(entry.target);
        revealObserver.unobserve(entry.target);
      }
    },
    // Matches the prototype's thresholds so elements reveal at the same point.
    { rootMargin: '0px 0px -12% 0px', threshold: 0.12 }
  );
  return revealObserver;
}

export class PurelaneElement extends HTMLElement {
  constructor() {
    super();
    /** @type {Array<() => void>} */
    this._disposers = [];
    this._connected = false;
  }

  connectedCallback() {
    if (this._connected) return;
    this._connected = true;
    this.initReveal();
    // Subclasses do their own setup here.
    if (typeof this.setup === 'function') this.setup();
  }

  disconnectedCallback() {
    this._connected = false;
    for (const dispose of this._disposers.splice(0)) {
      try {
        dispose();
      } catch (error) {
        // A failing disposer must not prevent the others from running.
        console.error('[purelane] teardown failed', error);
      }
    }
    if (typeof this.teardown === 'function') this.teardown();
  }

  /** Register a teardown callback. Runs on disconnect. */
  cleanup(dispose) {
    this._disposers.push(dispose);
    return dispose;
  }

  /** addEventListener that unbinds itself on disconnect. */
  on(target, type, handler, options) {
    target.addEventListener(type, handler, options);
    this.cleanup(() => target.removeEventListener(type, handler, options));
  }

  /** setInterval that clears itself on disconnect. */
  every(ms, handler) {
    const id = setInterval(handler, ms);
    this.cleanup(() => clearInterval(id));
    return id;
  }

  /**
   * Observe this section's `.pl-rv` elements for the scroll reveal.
   *
   * With reduced motion the elements are revealed immediately - the CSS also
   * neutralises the transition, but doing it here too means an element added
   * by the editor while reduced motion is on is never left invisible.
   */
  initReveal() {
    const targets = this.querySelectorAll('.pl-rv:not(.pl-in)');
    if (!targets.length) return;

    if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
      targets.forEach((el) => el.classList.add('pl-in'));
      return;
    }

    const observer = getRevealObserver();
    targets.forEach((el) => observer.observe(el));
    this.cleanup(() => {
      targets.forEach((el) => {
        if (!revealed.has(el)) observer.unobserve(el);
      });
    });
  }

  /**
   * True while the theme editor has this section selected. Used to hold
   * autoplay so a merchant editing a slide is not fighting a timer.
   */
  get isEditorSelected() {
    return this.hasAttribute('data-editor-selected');
  }
}

/**
 * The theme editor's select/deselect events are the one part of the lifecycle
 * custom elements do not cover, because no DOM is added or removed. Reflect
 * them onto the section element as an attribute so components can react.
 */
if (typeof document !== 'undefined' && typeof Shopify !== 'undefined' && Shopify.designMode) {
  const mark = (event, on) => {
    const section = document.getElementById(`shopify-section-${event.detail.sectionId}`);
    const host = section?.querySelector('[data-purelane-section]');
    if (!host) return;
    host.toggleAttribute('data-editor-selected', on);
    host.dispatchEvent(new CustomEvent(on ? 'purelane:select' : 'purelane:deselect'));
  };
  document.addEventListener('shopify:section:select', (e) => mark(e, true));
  document.addEventListener('shopify:section:deselect', (e) => mark(e, false));
  document.addEventListener('shopify:block:select', (e) => mark(e, true));
  document.addEventListener('shopify:block:deselect', (e) => mark(e, false));
}
