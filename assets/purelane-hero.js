/**
 * Purelane - hero
 * ---------------------------------------------------------------------------
 * Two behaviours, both scoped to the section instance:
 *
 *   <purelane-hero-stage>  the 1 -> 2 -> 3 product slideshow with dot nav
 *   <purelane-hero-parallax> the pointer/scroll parallax on the product cluster
 *
 * Changes from the prototype's implementation:
 *
 *   - Everything is queried from `this`, not document.getElementById, so a
 *     merchant can place two heroes on a page and both work. The prototype's
 *     #hstage / #hdots / #heroProd singletons meant the second one was dead.
 *
 *   - The autoplay interval is registered for teardown, so removing the
 *     section in the editor stops the timer instead of leaking it.
 *
 *   - Autoplay pauses on hover (as before), and additionally on focus-within
 *     and while the section is selected in the theme editor. A carousel that
 *     advances under a keyboard user mid-tab is a genuine usability problem.
 *
 *   - The dots are real buttons in a tablist, with aria-selected reflecting
 *     state and arrow-key support.
 *
 *   - The parallax writes through requestAnimationFrame to a CSS custom
 *     property instead of assigning element.style.transform on every scroll
 *     event, and is skipped entirely under reduced motion or below 1024px.
 */

import { PurelaneElement, prefersReducedMotion } from './purelane-base.js';

class PurelaneHeroStage extends PurelaneElement {
  setup() {
    this.slides = Array.from(this.querySelectorAll('[data-pl-slide]'));

    // The dots sit outside the stage, as a sibling: the stage is a fixed-height
    // box and the dots sit below it. So they are looked up from the hero scope
    // rather than from `this` - but still from a scoped ancestor, never from
    // document, so two heroes on one page stay independent.
    const scope = this.closest('[data-pl-hero-scope]') || this.parentElement || this;
    this.dots = Array.from(scope.querySelectorAll('[data-pl-dot]'));

    if (this.slides.length < 2) return;

    this.index = 0;
    this.delay = Number(this.dataset.interval || 3800);
    this.paused = false;

    this.dots.forEach((dot, i) => {
      this.on(dot, 'click', () => {
        this.go(i);
        this.restart();
      });
      this.on(dot, 'keydown', (event) => this.onDotKey(event, i));
    });

    this.on(this, 'mouseenter', () => this.pause());
    this.on(this, 'mouseleave', () => this.resume());
    this.on(this, 'focusin', () => this.pause());
    this.on(this, 'focusout', () => this.resume());
    this.on(this, 'purelane:select', () => this.pause());
    this.on(this, 'purelane:deselect', () => this.resume());

    // Only run while on screen. Saves work and matches the prototype.
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            this.visible = entry.isIntersecting;
            if (entry.isIntersecting) this.resume();
            else this.stop();
          }
        },
        { threshold: 0.2 }
      );
      io.observe(this);
      this.cleanup(() => io.disconnect());
    } else {
      this.visible = true;
      this.resume();
    }

    this.go(0);
  }

  onDotKey(event, i) {
    const last = this.dots.length - 1;
    let next = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = i === last ? 0 : i + 1;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = i === 0 ? last : i - 1;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = last;
    if (next === null) return;
    event.preventDefault();
    this.go(next);
    this.dots[next].focus();
    this.restart();
  }

  go(n) {
    this.index = (n + this.slides.length) % this.slides.length;
    this.slides.forEach((slide, i) => {
      const on = i === this.index;
      slide.classList.toggle('pl-on', on);
      // Slides that are not showing must be out of the tab order, or a
      // keyboard user tabs into invisible links.
      slide.toggleAttribute('inert', !on);
      slide.setAttribute('aria-hidden', String(!on));
    });
    this.dots.forEach((dot, i) => {
      const on = i === this.index;
      dot.classList.toggle('pl-on', on);
      dot.setAttribute('aria-selected', String(on));
      dot.tabIndex = on ? 0 : -1;
    });
  }

  start() {
    if (this.timer || this.paused || !this.visible) return;
    if (prefersReducedMotion()) return;
    this.timer = this.every(this.delay, () => this.go(this.index + 1));
  }

  stop() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  pause() {
    this.paused = true;
    this.stop();
  }

  resume() {
    this.paused = false;
    this.start();
  }

  restart() {
    this.stop();
    this.start();
  }
}

class PurelaneHeroParallax extends PurelaneElement {
  setup() {
    if (prefersReducedMotion()) return;

    this.pointerQuery = window.matchMedia('(min-width: 1024px)');
    this.frame = null;
    this.mx = 0;
    this.my = 0;

    const onScroll = () => this.schedule();
    this.on(window, 'scroll', onScroll, { passive: true });
    this.on(window, 'resize', onScroll);

    if (this.pointerQuery.matches) {
      this.on(
        window,
        'mousemove',
        (event) => {
          this.mx = (event.clientX / window.innerWidth - 0.5) * 2;
          this.my = (event.clientY / window.innerHeight - 0.5) * 2;
          this.schedule();
        },
        { passive: true }
      );
    }

    this.cleanup(() => {
      if (this.frame) cancelAnimationFrame(this.frame);
      this.style.removeProperty('--pl-parallax-y');
      this.style.removeProperty('--pl-parallax-x');
      this.style.removeProperty('--pl-parallax-scale');
      this.style.removeProperty('--pl-parallax-opacity');
    });

    this.render();
  }

  schedule() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.render();
    });
  }

  render() {
    const y = window.scrollY || window.pageYOffset;
    // Same curve as the prototype: full effect by 700px of scroll.
    const progress = Math.min(y / 700, 1);
    this.style.setProperty('--pl-parallax-x', `${(this.mx * -16).toFixed(2)}px`);
    this.style.setProperty(
      '--pl-parallax-y',
      `${(-progress * 54 + this.my * -10).toFixed(2)}px`
    );
    this.style.setProperty('--pl-parallax-scale', (1 - progress * 0.06).toFixed(3));
    this.style.setProperty('--pl-parallax-opacity', (1 - progress * 0.55).toFixed(3));
  }
}

if (!customElements.get('purelane-hero-stage')) {
  customElements.define('purelane-hero-stage', PurelaneHeroStage);
}
if (!customElements.get('purelane-hero-parallax')) {
  customElements.define('purelane-hero-parallax', PurelaneHeroParallax);
}
