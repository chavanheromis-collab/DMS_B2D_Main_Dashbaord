// ---------------------------------------------------------------------
// Every decision visual, in one list
// ---------------------------------------------------------------------
// lib/moreVisuals.js and lib/extraVisuals.js each hold twenty; this is
// where the rest of the app asks about them -- the add bar, the factory,
// the canvas's first-guess heights, the editor. One merge, so a widget
// added to either file is everywhere at once.

import { MORE_VISUALS, moreVisualDefaults } from './moreVisuals.js'
import { EXTRA_VISUALS } from './extraVisuals.js'

export const VISUALS = { ...MORE_VISUALS, ...EXTRA_VISUALS }
export const VISUAL_TYPES = Object.keys(VISUALS)

/** A new one, from the columns it can see. */
export function visualDefaults(type, cols, opts = {}) {
  return moreVisualDefaults(type, cols, { ...opts, spec: VISUALS[type] })
}
