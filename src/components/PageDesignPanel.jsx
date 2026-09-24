import { useState } from 'react'
import { Check, Layout, Palette, RotateCcw, Sparkles, SquareStack, Type, X } from 'lucide-react'
import { DENSITIES, PAGE_THEMES, RADIUS_RANGE, THEME_FONTS, THEME_MOODS, pageThemeOf, themeTweaks } from '../lib/pageThemes'
import {
  DEFAULT_DESIGN,
  GAP_MAX,
  GAP_MIN,
  SCALE_MAX,
  SCALE_MIN,
  clampDesign,
  isDefaultDesign,
} from '../lib/pageDesign'
import { WIDGET_THEMES } from '../lib/widgetStyle'
import TypographyFields, { MarkTextFields } from './TypographyFields.jsx'
import ChartVisualFields from './ChartVisualFields.jsx'

/**
 * A page's whole appearance, edited on the page.
 *
 * The admin panel is where a page is BUILT. It is the wrong place to decide
 * how one LOOKS, because looking at it is the only way to tell -- and a form
 * on another screen means changing a number, saving, navigating back,
 * squinting, and going round again.
 *
 * So this floats over the canvas it is changing, and every control takes
 * effect on the spot: the gaps, the column count, the text size, the card
 * surface, the backdrop. Nothing is applied on a Save that has to be
 * imagined first.
 *
 * Nothing is written until Save, though. A design being fiddled with is not
 * a design the other forty people looking at this page should be watching
 * change under them.
 */
const SWATCHES = [
  { label: 'None', value: null },
  { label: 'Paper', value: '#FFFDF7' },
  { label: 'Mist', value: '#F8FAFC' },
  { label: 'Sky', value: '#F0F7FF' },
  { label: 'Sage', value: '#F3F8F4' },
  { label: 'Sand', value: '#FBF7F0' },
  { label: 'Slate', value: '#EEF2F7' },
]

export default function PageDesignPanel({
  design,
  theme,
  onChange,
  onThemeChange,
  onSave,
  onClose,
  saving,
  dirty,
  // The page theme: what is chosen, and the two ways to change it. See
  // lib/pageThemes.js.
  look = null,
  onTryTheme = null,
  onTweakLook = null,
}) {
  const d = clampDesign(design)
  // The theme first: it is the one-press answer, and every other tab is for
  // adjusting what it set.
  const [tab, setTab] = useState(onTryTheme ? 'theme' : 'layout')
  const set = (patch) => onChange({ ...d, ...patch })

  return (
    // theme-exempt: the panel that CHANGES the theme must not be dressed in
    // it -- a gold-on-black editor is unreadable in all the wrong places.
    <div className="theme-exempt page-chrome fixed bottom-3 right-3 z-50 w-[19rem] rounded-2xl border border-slate-200 bg-white/97 shadow-2xl backdrop-blur">
      <div className="flex items-center gap-1 border-b border-slate-100 px-2 py-1.5">
        <Palette size={13} className="text-indigo-500" />
        <span className="text-xs font-semibold text-slate-700">Design this page</span>
        {dirty && <span className="rounded-full bg-amber-50 px-1.5 text-[10px] text-amber-700">unsaved</span>}
        <button onClick={onClose} className="ml-auto text-slate-300 hover:text-rose-500" title="Close">
          <X size={13} />
        </button>
      </div>

      <div className="flex gap-1 px-2 pt-2">
        {[
          ...(onTryTheme ? [{ key: 'theme', label: 'Theme', icon: Sparkles }] : []),
          { key: 'layout', label: 'Layout', icon: Layout },
          { key: 'surface', label: 'Cards', icon: SquareStack },
          { key: 'text', label: 'Text', icon: Type },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium ${
              tab === t.key ? 'bg-indigo-50 text-indigo-600' : 'text-slate-500 hover:bg-slate-50'
            }`}
          >
            <t.icon size={11} /> {t.label}
          </button>
        ))}
      </div>

      <div className="max-h-[54vh] space-y-2.5 overflow-y-auto p-2.5">
        {tab === 'theme' && onTryTheme && (
          <ThemeTab look={look} onTry={onTryTheme} onTweak={onTweakLook} design={d} setDesign={set} />
        )}

        {tab === 'layout' && (
          <>
            <p className="rounded-lg bg-slate-50 px-2 py-1.5 text-[10px] leading-relaxed text-slate-500">
              There are no columns. Every widget takes exactly the width you type into its{' '}
              <strong>W</strong> box, they sit side by side in your order, and a row wraps when the next one
              will not fit — so the page adapts to any screen without a widget ever being rounded up to a
              column it does not need.
            </p>

            <Slider
              label="Gap across"
              hint="Between widgets, left to right"
              value={d.gapX}
              min={GAP_MIN}
              max={GAP_MAX}
              onChange={(v) => set({ gapX: v })}
              unit="px"
            />
            <Slider
              label="Gap down"
              hint="Between rows. Not the same decision as across."
              value={d.gapY}
              min={GAP_MIN}
              max={GAP_MAX}
              onChange={(v) => set({ gapY: v })}
              unit="px"
            />

            <Slider
              label="Canvas width"
              hint="0 means all of the screen."
              value={d.maxWidth}
              min={0}
              max={2400}
              step={40}
              onChange={(v) => set({ maxWidth: v })}
              unit={d.maxWidth === 0 ? '' : 'px'}
              format={(v) => (v === 0 ? 'full' : v)}
            />
          </>
        )}

        {tab === 'surface' && (
          <>
            <Row label="Card look" hint="A starting point. A widget that sets its own still wins.">
              <select
                value={theme || ''}
                onChange={(e) => onThemeChange(e.target.value)}
                className="w-full rounded border border-slate-200 px-1.5 py-1 text-[11px] text-slate-600"
              >
                {WIDGET_THEMES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Row>

            <Slider
              label="Corner radius"
              value={d.cardRadius ?? 16}
              min={0}
              max={40}
              onChange={(v) => set({ cardRadius: v })}
              unit="px"
              onClear={d.cardRadius === null ? undefined : () => set({ cardRadius: null })}
            />
            <Slider
              label="Card padding"
              value={d.cardPadding ?? 16}
              min={0}
              max={40}
              onChange={(v) => set({ cardPadding: v })}
              unit="px"
              onClear={d.cardPadding === null ? undefined : () => set({ cardPadding: null })}
            />

            <Row label="Card colour">
              <div className="flex flex-wrap gap-1">
                {SWATCHES.map((s) => (
                  <button
                    key={s.label}
                    onClick={() => set({ cardBg: s.value })}
                    className={`h-6 w-6 rounded border ${
                      (d.cardBg || null) === s.value ? 'border-indigo-500 ring-1 ring-indigo-300' : 'border-slate-200'
                    }`}
                    style={{ backgroundColor: s.value || 'transparent' }}
                    title={s.label}
                  >
                    {s.value === null && <span className="text-[9px] text-slate-400">—</span>}
                  </button>
                ))}
                <input
                  type="color"
                  value={d.cardBg || '#ffffff'}
                  onChange={(e) => set({ cardBg: e.target.value })}
                  className="h-6 w-6 cursor-pointer rounded border border-slate-200 bg-white p-0"
                  title="Any colour"
                />
              </div>
            </Row>

            <Row label="Card border">
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={d.cardBorder || '#e2e8f0'}
                  onChange={(e) => set({ cardBorder: e.target.value })}
                  className="h-6 w-6 cursor-pointer rounded border border-slate-200 bg-white p-0"
                />
                {d.cardBorder && (
                  <button onClick={() => set({ cardBorder: null })} className="text-[10px] text-slate-400 underline">
                    clear
                  </button>
                )}
              </div>
            </Row>
          </>
        )}

        {tab === 'text' && (
          <>
            <Slider
              label="Text size"
              hint="Everything scales together — the same design, bigger."
              value={Math.round(d.fontScale * 100)}
              min={Math.round(SCALE_MIN * 100)}
              max={Math.round(SCALE_MAX * 100)}
              step={5}
              onChange={(v) => set({ fontScale: v / 100 })}
              unit="%"
            />

            {/* The page's own typography: the widgets AND the controls,
                since both sit inside the canvas this is set on. A widget
                that sets its own still wins -- this is a default, not an
                override, the same way the card surface is. */}
            <div className="border-t border-slate-100 pt-2">
              <TypographyFields value={d} onChange={set} showSize={false} title="Text on this page" />
              <p className="mt-1 text-[10px] leading-relaxed text-slate-400">
                Applies to every widget and every control on the page. A widget you styled by hand keeps its own.
                Only the neutral greys are re-coloured — an error stays red and a KPI keeps its accent.
              </p>
            </div>

            {/* Inside a chart is a different problem: an axis is glanced at
                while reading a value off it, a legend is read once and
                deliberately, and the legend is what is too small on a screen
                across the room. */}
            <div className="space-y-2 border-t border-slate-100 pt-2">
              <MarkTextFields
                label="Chart text"
                hint="Axis ticks and titles, on every chart on this page."
                value={d.chartText}
                onChange={(v) => set({ chartText: v })}
              />
              <MarkTextFields
                label="Legends"
                hint="The keys, on their own — usually the thing worth enlarging."
                value={d.legendText}
                onChange={(v) => set({ legendText: v })}
              />
            </div>

            {/* And how every chart on the page is DRAWN. A widget that sets
                its own still wins, field by field -- a page that chose a
                grid colour and a widget that chose a bar radius end up with
                both, which is what the cascade would do anyway. */}
            <div className="border-t border-slate-100 pt-2">
              <ChartVisualFields
                value={d.chartVisuals}
                onChange={(v) => set({ chartVisuals: v })}
                title="Every chart on this page"
              />
            </div>
          </>
        )}
      </div>

      <div className="flex items-center gap-1.5 border-t border-slate-100 px-2 py-1.5">
        <button
          onClick={() => onChange({ ...DEFAULT_DESIGN })}
          disabled={isDefaultDesign(d)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-1.5 py-1 text-[10px] text-slate-500 hover:bg-slate-50 disabled:opacity-30"
          title="Back to the stock design"
        >
          <RotateCcw size={11} /> Reset
        </button>
        <span className="ml-auto" />
        <button
          onClick={onSave}
          disabled={!dirty || saving}
          className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
        >
          {saving ? 'Saving…' : 'Save for everyone'}
        </button>
      </div>
    </div>
  )
}

function Row({ label, hint, children }) {
  return (
    <div>
      <p className="text-[11px] font-medium text-slate-600">{label}</p>
      {hint && <p className="mb-1 text-[10px] text-slate-400">{hint}</p>}
      {children}
    </div>
  )
}

function Slider({ label, hint, value, min, max, step = 1, unit = '', onChange, onClear, format }) {
  return (
    <div>
      <div className="flex items-baseline gap-1.5">
        <p className="text-[11px] font-medium text-slate-600">{label}</p>
        <span className="ml-auto text-[11px] font-semibold tabular-nums text-slate-700">
          {format ? format(value) : value}
          {unit}
        </span>
        {onClear && (
          <button onClick={onClear} className="text-[10px] text-slate-400 underline" title="Back to inherited">
            auto
          </button>
        )}
      </div>
      {hint && <p className="text-[10px] text-slate-400">{hint}</p>}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-0.5 w-full accent-indigo-600"
        aria-label={label}
      />
    </div>
  )
}

/**
 * The page's theme: finished looks -- a light one in every colour among them --
 * and a few things to adjust on top.
 *
 * SIMPLE first -- a press on a card and the whole page turns, the ground,
 * every card, the type and the chart colours, while this panel stays open
 * to try the next. Nothing is written until Save.
 *
 * FINE-TUNE is folded away until a theme is chosen, and holds only the
 * decisions a business actually wants to make on top of one: its own
 * accent, its typeface, how round the corners are, how dense the page is,
 * and whether hand-styled widgets keep their own look.
 */
function ThemeTab({ look, onTry, onTweak, design, setDesign }) {
  const current = pageThemeOf(look?.pageTheme)
  const t = themeTweaks(look?.themeTweaks)
  const tweak = (patch) => onTweak?.({ themeTweaks: { ...t, ...patch } })
  const gap = design.gapX
  return (
    <>
      <p className="text-[10px] leading-relaxed text-slate-500">
        One press turns the whole page — the ground, every card, the type and the chart colours.
      </p>

      {THEME_MOODS.map((mood) => (
        <div key={mood}>
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{mood}</p>
          <div className="grid grid-cols-2 gap-1.5">
            {PAGE_THEMES.filter((th) => th.mood === mood).map((th) => {
              const on = current?.value === th.value
              const [ground, card, accent] = th.swatch
              return (
                <button
                  key={th.value}
                  onClick={() => onTry(th.value)}
                  title={th.hint}
                  aria-pressed={on}
                  className={`overflow-hidden rounded-lg border text-left transition-all ${
                    on ? 'border-indigo-500 ring-2 ring-indigo-200' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {/* The page, small: its ground, two of its cards, a chart
                      bar in its accent -- the choice is made by looking. */}
                  <span className="relative flex h-12 items-end gap-1 p-1.5" style={{ background: `linear-gradient(160deg, ${ground}, ${th.background.gradientTo})` }}>
                    <span className="flex h-full flex-1 items-end rounded-[4px] p-1" style={{ background: card }}>
                      <span className="h-2/3 w-1.5 rounded-sm" style={{ background: accent }} />
                      <span className="ml-0.5 h-1/3 w-1.5 rounded-sm" style={{ background: th.palette[1] }} />
                      <span className="ml-0.5 h-1/2 w-1.5 rounded-sm" style={{ background: th.palette[2] }} />
                    </span>
                    <span className="h-3/4 w-1/3 rounded-[4px]" style={{ background: card }} />
                    {on && (
                      <span className="absolute right-1 top-1 rounded-full bg-indigo-600 p-0.5 text-white">
                        <Check size={9} />
                      </span>
                    )}
                  </span>
                  <span className="block truncate px-1.5 py-1 text-[10px] font-medium text-slate-600">{th.label}</span>
                </button>
              )
            })}
          </div>
        </div>
      ))}

      <button
        onClick={() => onTry('')}
        disabled={!current}
        className="w-full rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-50 disabled:opacity-40"
      >
        {current ? 'No theme — back to the page’s own look' : 'No theme chosen'}
      </button>

      {current && (
        <details className="rounded-lg border border-slate-100 bg-slate-50/60 p-2" open>
          <summary className="cursor-pointer text-[11px] font-semibold text-slate-600">Fine-tune {current.label}</summary>
          <div className="mt-2 space-y-2">
            <Row label="Accent" hint="Leads the chart colours too.">
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={t.accent || current.style.accent || '#4F46E5'}
                  onChange={(e) => tweak({ accent: e.target.value })}
                  className="h-6 w-9 cursor-pointer rounded border border-slate-200"
                  aria-label="Accent colour"
                />
                <button
                  onClick={() => tweak({ accent: null })}
                  disabled={!t.accent}
                  className="text-[10px] text-slate-500 underline disabled:opacity-40"
                >
                  Theme’s own
                </button>
              </div>
            </Row>

            <Row label="Typeface">
              <select
                value={t.font || ''}
                onChange={(e) => tweak({ font: e.target.value || null })}
                className="w-full rounded border border-slate-200 px-1.5 py-1 text-[11px] text-slate-600"
              >
                <option value="">Theme’s own</option>
                {THEME_FONTS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </Row>

            <Row label={`Corners${t.radius !== null ? ` — ${t.radius}px` : ''}`}>
              <div className="flex items-center gap-1.5">
                <input
                  type="range"
                  min={RADIUS_RANGE[0]}
                  max={RADIUS_RANGE[1]}
                  value={t.radius ?? current.style.radius ?? 14}
                  onChange={(e) => tweak({ radius: Number(e.target.value) })}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-indigo-600"
                  aria-label="Corner roundness"
                />
                <button
                  onClick={() => tweak({ radius: null })}
                  disabled={t.radius === null}
                  className="shrink-0 text-[10px] text-slate-500 underline disabled:opacity-40"
                >
                  Auto
                </button>
              </div>
            </Row>

            <Row label="Density">
              <div className="inline-flex overflow-hidden rounded-lg border border-slate-200">
                {DENSITIES.map((dn) => (
                  <button
                    key={dn.value}
                    onClick={() => setDesign({ gapX: dn.gap, gapY: dn.gap })}
                    aria-pressed={gap === dn.gap}
                    className={`px-2 py-0.5 text-[10px] ${
                      gap === dn.gap ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {dn.label}
                  </button>
                ))}
              </div>
            </Row>

            <label className="flex cursor-pointer items-start gap-1.5 text-[11px] text-slate-600">
              <input
                type="checkbox"
                checked={look?.themeForce === true}
                onChange={(e) => onTweak?.({ themeForce: e.target.checked })}
                className="mt-0.5"
              />
              <span>
                <strong>Apply to every widget</strong>
                <span className="block text-[10px] text-slate-400">
                  Off: a widget you styled by hand keeps its own look. On: the whole page wears the theme, no
                  exceptions — switch it off again and their own looks come back.
                </span>
              </span>
            </label>
          </div>
        </details>
      )}
    </>
  )
}
