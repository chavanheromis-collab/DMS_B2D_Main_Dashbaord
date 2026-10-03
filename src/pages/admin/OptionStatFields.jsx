import { NUMBER_FORMATS } from '../../lib/config'
import { OPTION_STAT_KINDS, OPTION_STAT_SORTS } from '../../lib/optionStats'
import { Field, Select } from './ui.jsx'

/**
 * "Show beside each value" for a dropdown, chips or filter list -- the count
 * of rows, a share, or a total of another column. See lib/optionStats.js.
 *
 * One component for the page's controls and a widget's own, so the two
 * offer the same choices and cannot drift apart.
 */
export default function OptionStatFields({ value, onChange, columns = [], compact = false }) {
  const stat = value || {}
  const kind = OPTION_STAT_KINDS.find((k) => k.value === (stat.kind || '')) || OPTION_STAT_KINDS[0]
  const set = (patch) => {
    const next = { ...stat, ...patch }
    // Nothing shown is nothing stored: a control nobody set this on keeps
    // no trace of it.
    onChange(next.kind ? next : null)
  }
  const wrap = (label, node, width, hint) =>
    compact ? (
      <span title={hint || label} className={width}>
        {node}
      </span>
    ) : (
      <Field label={label} className={width} hint={hint}>
        {node}
      </Field>
    )

  return (
    <>
      {wrap(
        'Show beside each value',
        <Select value={stat.kind || ''} onChange={(v) => set({ kind: v })} options={OPTION_STAT_KINDS} />,
        'w-56',
        'Counted over what the page currently shows, so the number is what picking that value leaves.'
      )}
      {kind.needsColumn &&
        wrap(
          'Of column',
          <Select value={stat.column || ''} onChange={(v) => set({ column: v })} options={columns} placeholder="— column —" />,
          'w-44'
        )}
      {(kind.value === 'sum' || kind.value === 'avg' || kind.value === 'max') &&
        wrap(
          'Written as',
          <Select value={stat.format || 'compact'} onChange={(v) => set({ format: v })} options={NUMBER_FORMATS} />,
          'w-48'
        )}
      {kind.value &&
        wrap(
          'Order by it',
          <Select value={stat.sort || ''} onChange={(v) => set({ sort: v })} options={OPTION_STAT_SORTS} />,
          'w-44',
          'Puts the biggest (or smallest) first — over the order chosen above.'
        )}
    </>
  )
}
