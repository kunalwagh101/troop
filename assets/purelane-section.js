/**
 * Purelane - generic section wrapper
 * ---------------------------------------------------------------------------
 * <purelane-section> for the sections whose only behaviour is the scroll
 * reveal: the product grid, bundles, and the combos rail.
 *
 * All the work is in PurelaneElement.initReveal, which the base class runs on
 * connect. Having an element here rather than a document-level script is the
 * point: when the theme editor re-renders a section, this element is destroyed
 * and rebuilt, so its reveals re-observe automatically. The prototype's
 * page-load IIFE left editor-added sections permanently invisible, because
 * .rv starts at opacity:0 and nothing ever added .in to it.
 */

import { PurelaneElement } from './purelane-base.js';

class PurelaneSection extends PurelaneElement {}

if (!customElements.get('purelane-section')) {
  customElements.define('purelane-section', PurelaneSection);
}
