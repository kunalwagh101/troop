/**
 * Behaviour tests, in jsdom.
 *
 * These exist to prove the specific claims made about the theme editor. The
 * prototype's JavaScript failed in three ways that only show up once a
 * merchant starts editing, and each has a test here:
 *
 *   1. a second copy of a section was dead, because setup reached for
 *      singletons via document.getElementById
 *   2. a removed section leaked its setInterval forever
 *   3. a section added after page load never initialised at all
 *
 * Nothing here mocks the component. Real elements are constructed, connected
 * and disconnected, and the assertions are on observable DOM state.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { THEME_ROOT } from './support/shopify.mjs';

let dom;
let window;
let intervalsCreated;
let intervalsCleared;
let observers;
let reducedMotion = false;

/**
 * One jsdom window for the whole file.
 *
 * Custom element registries are per-window and a class can only be registered
 * once, so spinning up a fresh window per test would mean re-importing the
 * modules - and ES module caching would hand back classes bound to the
 * previous window's HTMLElement. One window, reset between tests, is both
 * simpler and closer to how a real page behaves.
 */
async function bootOnce() {
  dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://purelane.test/',
    pretendToBeVisual: true,
  });
  window = dom.window;

  // Read at call time, so a test can flip it before mounting markup.
  window.matchMedia = (query) => ({
    matches: query.includes('prefers-reduced-motion') ? reducedMotion : true,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  });

  window.IntersectionObserver = class {
    constructor(callback, options) {
      this.callback = callback;
      this.options = options;
      this.targets = new Set();
      observers.push(this);
    }
    observe(el) { this.targets.add(el); }
    unobserve(el) { this.targets.delete(el); }
    disconnect() { this.targets.clear(); this.disconnected = true; }
    /** Test helper: fire the callback for a target. */
    trigger(el, isIntersecting = true) {
      this.callback([{ target: el, isIntersecting }], this);
    }
  };

  window.MutationObserver = class {
    observe() {}
    disconnect() {}
  };

  // Count timers so a leak is observable.
  const realSetInterval = window.setInterval.bind(window);
  const realClearInterval = window.clearInterval.bind(window);
  window.setInterval = (...args) => {
    intervalsCreated += 1;
    return realSetInterval(...args);
  };
  window.clearInterval = (id) => {
    if (id) intervalsCleared += 1;
    return realClearInterval(id);
  };

  Object.assign(globalThis, {
    window,
    document: window.document,
    HTMLElement: window.HTMLElement,
    customElements: window.customElements,
    CustomEvent: window.CustomEvent,
    Event: window.Event,
    KeyboardEvent: window.KeyboardEvent,
    IntersectionObserver: window.IntersectionObserver,
    MutationObserver: window.MutationObserver,
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    setInterval: window.setInterval,
    clearInterval: window.clearInterval,
  });

  await import(pathToUrl('purelane-base.js'));
  await import(pathToUrl('purelane-hero.js'));
  await import(pathToUrl('purelane-section.js'));
  await import(pathToUrl('purelane-backdrop.js'));
}

/** Mount markup and let the elements upgrade. */
function mount(html) {
  window.document.body.innerHTML = html;
  return window.document;
}

beforeAll(async () => {
  observers = [];
  intervalsCreated = 0;
  intervalsCleared = 0;
  await bootOnce();
});

beforeEach(() => {
  // observers is deliberately NOT cleared: the reveal observer is shared
  // page-wide and created once, by design, so clearing this array would hide
  // it from later tests. Lookups are by target, so a stale observer can never
  // match the wrong element.
  intervalsCreated = 0;
  intervalsCleared = 0;
  reducedMotion = false;
  if (window) window.document.body.innerHTML = '';
});

afterAll(() => dom?.window?.close());

function pathToUrl(file) {
  return new URL(`file://${path.join(THEME_ROOT, 'assets', file)}`).href;
}

/**
 * Mirrors the real section markup: the dots are a SIBLING of the stage inside
 * the hero scope, not a child. Getting this wrong is what the first run of
 * these tests caught - the component was querying dots from `this` and
 * therefore finding none on a real page.
 */
function heroMarkup(id, slides = 3) {
  const dots = Array.from(
    { length: slides },
    (_, i) =>
      `<button type="button" role="tab" data-pl-dot class="${i === 0 ? 'pl-on' : ''}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}"></button>`
  ).join('');
  const slideEls = Array.from(
    { length: slides },
    (_, i) =>
      `<div class="pl-hslide ${i === 0 ? 'pl-on' : ''}" data-pl-slide ${i === 0 ? '' : 'inert aria-hidden="true"'}><span class="pl-hp"></span></div>`
  ).join('');
  return `
    <section id="${id}" data-purelane-section>
      <purelane-hero-parallax data-pl-hero-scope>
        <purelane-hero-stage data-interval="1000">${slideEls}</purelane-hero-stage>
        <div class="pl-hdots">${dots}</div>
      </purelane-hero-parallax>
    </section>`;
}

const dotsOf = (stage) =>
  [...stage.closest('[data-pl-hero-scope]').querySelectorAll('[data-pl-dot]')];
const slidesOf = (stage) => [...stage.querySelectorAll('[data-pl-slide]')];
const onScreen = (el) => observers.find((o) => o.targets.has(el))?.trigger(el, true);

describe('hero stage', () => {
  it('initialises two independent copies on the same page', async () => {
    mount(heroMarkup('a') + heroMarkup('b'));
    const stages = [...window.document.querySelectorAll('purelane-hero-stage')];
    expect(stages.length).toBe(2);

    // Advance only the second one; the first must not move.
    dotsOf(stages[1])[2].click();

    expect(slidesOf(stages[1])[2].classList.contains('pl-on')).toBe(true);
    expect(slidesOf(stages[0])[0].classList.contains('pl-on')).toBe(true);
    expect(slidesOf(stages[0])[2].classList.contains('pl-on')).toBe(false);
  });

  it('finds its dots even though they sit outside the stage element', async () => {
    mount(heroMarkup('a'));
    const stage = window.document.querySelector('purelane-hero-stage');
    expect(stage.querySelectorAll('[data-pl-dot]').length).toBe(0); // not children
    expect(stage.dots.length).toBe(3); // but the component found them
  });

  it('clears its autoplay interval when removed from the document', async () => {
    mount(heroMarkup('a'));
    const stage = window.document.querySelector('purelane-hero-stage');
    onScreen(stage);
    expect(intervalsCreated).toBeGreaterThan(0);

    const before = intervalsCleared;
    stage.closest('section').remove();
    expect(intervalsCleared).toBeGreaterThan(before);
  });

  it('initialises a section injected after load, the way the editor does it', async () => {
    expect(window.document.querySelector('purelane-hero-stage')).toBeNull();

    const wrapper = window.document.createElement('div');
    wrapper.innerHTML = heroMarkup('late');
    window.document.body.append(wrapper);

    const stage = window.document.querySelector('purelane-hero-stage');
    dotsOf(stage)[1].click();
    expect(slidesOf(stage)[1].classList.contains('pl-on')).toBe(true);
  });

  it('keeps inactive slides out of the tab order', async () => {
    mount(heroMarkup('a'));
    const stage = window.document.querySelector('purelane-hero-stage');
    const slides = slidesOf(stage);

    dotsOf(stage)[1].click();

    expect(slides[1].hasAttribute('inert')).toBe(false);
    expect(slides[1].getAttribute('aria-hidden')).toBe('false');
    expect(slides[0].hasAttribute('inert')).toBe(true);
    expect(slides[0].getAttribute('aria-hidden')).toBe('true');
  });

  it('moves the roving tabindex with the selected dot', async () => {
    mount(heroMarkup('a'));
    const stage = window.document.querySelector('purelane-hero-stage');
    const dots = dotsOf(stage);

    dots[2].click();

    expect(dots[2].getAttribute('aria-selected')).toBe('true');
    expect(dots[2].tabIndex).toBe(0);
    expect(dots[0].getAttribute('aria-selected')).toBe('false');
    expect(dots[0].tabIndex).toBe(-1);
  });

  it('supports arrow keys and wraps at both ends', async () => {
    mount(heroMarkup('a'));
    const stage = window.document.querySelector('purelane-hero-stage');
    const dots = dotsOf(stage);
    const press = (el, key) =>
      el.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true }));

    press(dots[0], 'ArrowLeft'); // wraps backwards to the last
    expect(dots[2].getAttribute('aria-selected')).toBe('true');

    press(dots[2], 'ArrowRight'); // wraps forwards to the first
    expect(dots[0].getAttribute('aria-selected')).toBe('true');

    press(dots[0], 'End');
    expect(dots[2].getAttribute('aria-selected')).toBe('true');
  });

  it('does not autoplay under reduced motion', async () => {
    reducedMotion = true;
    mount(heroMarkup('a'));
    onScreen(window.document.querySelector('purelane-hero-stage'));
    expect(intervalsCreated).toBe(0);
  });

  it('pauses autoplay on keyboard focus and resumes on blur', async () => {
    mount(heroMarkup('a'));
    const stage = window.document.querySelector('purelane-hero-stage');
    onScreen(stage);

    const clearedBefore = intervalsCleared;
    stage.dispatchEvent(new window.Event('focusin', { bubbles: true }));
    expect(intervalsCleared).toBeGreaterThan(clearedBefore);

    const createdBefore = intervalsCreated;
    stage.dispatchEvent(new window.Event('focusout', { bubbles: true }));
    expect(intervalsCreated).toBeGreaterThan(createdBefore);
  });

  it('does nothing at all with a single slide', async () => {
    mount(heroMarkup('a', 1));
    onScreen(window.document.querySelector('purelane-hero-stage'));
    expect(intervalsCreated).toBe(0);
  });
});

describe('scroll reveal', () => {
  const revealMarkup =
    '<section data-purelane-section><purelane-section><div class="pl-rv" id="x"></div></purelane-section></section>';

  it('reveals an element once it intersects', async () => {
    mount(revealMarkup);
    const target = window.document.getElementById('x');
    expect(target.classList.contains('pl-in')).toBe(false);

    observers.find((o) => o.targets.has(target)).trigger(target, true);
    expect(target.classList.contains('pl-in')).toBe(true);
  });

  it('reveals immediately under reduced motion, without an observer', async () => {
    reducedMotion = true;
    mount(revealMarkup);
    expect(window.document.getElementById('x').classList.contains('pl-in')).toBe(true);
  });

  it('reveals content in a section added after load', async () => {
    const wrapper = window.document.createElement('div');
    wrapper.innerHTML = revealMarkup.replace('id="x"', 'id="late"');
    window.document.body.append(wrapper);

    const target = window.document.getElementById('late');
    const io = observers.find((o) => o.targets.has(target));
    expect(io, 'a section added after load was never observed').toBeTruthy();
    io.trigger(target, true);
    expect(target.classList.contains('pl-in')).toBe(true);
  });
});

describe('backdrop', () => {
  const backdropMarkup = `
    <purelane-backdrop data-purelane-section>
      <div class="pl-scenes" data-pl-stage data-d="1">
        <div class="pl-scene pl-on" data-pl-scene-layer></div>
        <div class="pl-scene" data-pl-scene-layer></div>
        <div class="pl-scene" data-pl-scene-layer></div>
        <div class="pl-scene" data-pl-scene-layer></div>
      </div>
    </purelane-backdrop>`;

  it('switches scene from the zone that crosses the viewport midline', async () => {
    mount(`${backdropMarkup}
      <section data-pl-scene="1" id="z1"></section>
      <section data-pl-scene="3" id="z3"></section>`);

    const stage = window.document.querySelector('[data-pl-stage]');
    const zone3 = window.document.getElementById('z3');
    observers.find((o) => o.targets.has(zone3)).trigger(zone3, true);

    expect(stage.getAttribute('data-d')).toBe('3');
    const layers = window.document.querySelectorAll('[data-pl-scene-layer]');
    expect(layers[2].classList.contains('pl-on')).toBe(true);
    expect(layers[0].classList.contains('pl-on')).toBe(false);
  });

  it('reads depth from the section, not from document order', async () => {
    // Deliberately out of numeric order: the second element wants depth 2.
    mount(`${backdropMarkup}
      <section data-pl-scene="4" id="first"></section>
      <section data-pl-scene="2" id="second"></section>`);

    const stage = window.document.querySelector('[data-pl-stage]');
    const second = window.document.getElementById('second');
    observers.find((o) => o.targets.has(second)).trigger(second, true);

    expect(stage.getAttribute('data-d')).toBe('2');
  });

  it('tears down its zone observer when removed', async () => {
    mount(`${backdropMarkup}<section data-pl-scene="1" id="z"></section>`);
    const el = window.document.querySelector('purelane-backdrop');
    const zoneObserver = observers.find((o) =>
      o.targets.has(window.document.getElementById('z'))
    );

    el.remove();
    expect(zoneObserver.disconnected).toBe(true);
  });
});
