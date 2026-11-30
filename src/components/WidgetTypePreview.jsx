/**
 * What a widget type actually looks like, before you add one.
 *
 * A list of thirty names tells you nothing about the difference between a
 * combo chart and a stacked one, and the way anybody finds out is by adding
 * both and deleting one. A sketch answers it in the time it takes to move
 * the mouse.
 *
 * Deliberately a SKETCH and not a live render. A real one would need a tab,
 * columns, an aggregation and rows -- none of which exist before the widget
 * does -- so it would either be empty or be a lie about your data. Shapes
 * and proportions are the honest thing to promise: this one is bars, that
 * one is bars with a line through them.
 *
 * Plain divs rather than SVG: at this size a rounded rectangle IS the
 * drawing, and it inherits the theme without a single fill attribute.
 *
 * A `type` of `family:shape` is one of a type's VARIANTS -- "chart:donut",
 * "stacked:grouped" -- which is how the palette draws the twenty-one things
 * hiding behind the word Chart. See lib/widgetVariants.js.
 */

const BAR = 'rounded-sm bg-indigo-400/70'
const FAINT = 'rounded-sm bg-slate-200'

function Frame({ children, className = '' }) {
  return (
    <div className={`flex h-20 w-36 flex-col gap-1 rounded-lg border border-slate-200 bg-white p-2 ${className}`}>
      {children}
    </div>
  )
}

/** Bars of the given heights, as percentages of the frame. */
function Bars({ heights, className = BAR }) {
  return (
    <div className="flex h-full items-end gap-1">
      {heights.map((h, i) => (
        <div key={i} className={`flex-1 ${className}`} style={{ height: `${h}%` }} />
      ))}
    </div>
  )
}

function Rows({ count = 4, widths = [90, 70, 80, 60] }) {
  return (
    <div className="flex h-full flex-col justify-between py-0.5">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`h-1.5 ${FAINT}`} style={{ width: `${widths[i % widths.length]}%` }} />
      ))}
    </div>
  )
}

const SKETCHES = {
  kpi: () => (
    <Frame className="items-start justify-center">
      <div className={`h-1.5 w-10 ${FAINT}`} />
      <div className="text-xl font-bold leading-none text-indigo-500">1,284</div>
      <div className={`h-1 w-14 ${FAINT}`} />
    </Frame>
  ),
  dumbbell: () => (
    <Frame>
      <div className="flex h-full flex-col justify-around">
        {[[10, 70], [30, 55], [15, 90]].map((pair, i) => (
          <div key={i} className="relative h-2">
            <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-slate-200" />
            <span
              className="absolute top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-indigo-300"
              style={{ left: `${pair[0]}%`, width: `${pair[1] - pair[0]}%` }}
            />
            <span
              className="absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-indigo-500"
              style={{ left: `${pair[0]}%` }}
            />
            <span
              className="absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-sky-400"
              style={{ left: `${pair[1]}%` }}
            />
          </div>
        ))}
      </div>
    </Frame>
  ),
  sunburst: () => (
    <Frame className="items-center justify-center">
      <div className="relative h-14 w-14">
        <span
          className="absolute inset-0 rounded-full"
          style={{ background: 'conic-gradient(rgb(99 102 241 / .8) 0 55%, rgb(129 140 248 / .7) 55% 80%, rgb(165 180 252) 80% 100%)' }}
        />
        <span
          className="absolute inset-[22%] rounded-full"
          style={{ background: 'conic-gradient(rgb(79 70 229) 0 30%, rgb(99 102 241) 30% 55%, rgb(129 140 248) 55% 100%)' }}
        />
        <span className="absolute inset-[46%] rounded-full bg-white" />
      </div>
    </Frame>
  ),
  chart: () => (
    <Frame>
      <Bars heights={[40, 75, 55, 95, 30, 60]} />
    </Frame>
  ),
  table: () => (
    <Frame>
      <div className="flex gap-1">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-1.5 flex-1 rounded-sm bg-indigo-300" />
        ))}
      </div>
      <Rows count={4} />
    </Frame>
  ),
  trend: () => (
    <Frame>
      <svg viewBox="0 0 100 40" className="h-full w-full" preserveAspectRatio="none">
        <polyline points="0,32 20,20 40,26 60,10 80,16 100,4" fill="none" stroke="#818cf8" strokeWidth="3" />
      </svg>
    </Frame>
  ),
  leaderboard: () => (
    <Frame>
      {[95, 72, 55, 38].map((w, i) => (
        <div key={i} className="flex items-center gap-1">
          <div className={`h-1.5 w-3 ${FAINT}`} />
          <div className={`h-2 ${BAR}`} style={{ width: `${w}%` }} />
        </div>
      ))}
    </Frame>
  ),
  pivot: () => (
    <Frame>
      <div className="grid h-full grid-cols-4 grid-rows-4 gap-0.5">
        {Array.from({ length: 16 }, (_, i) => (
          <div key={i} className={i % 5 === 0 ? 'rounded-sm bg-indigo-300' : FAINT} />
        ))}
      </div>
    </Frame>
  ),
  heatmap: () => (
    <Frame>
      <div className="grid h-full grid-cols-5 grid-rows-3 gap-0.5">
        {[20, 60, 90, 40, 10, 70, 30, 50, 95, 25, 15, 80, 45, 65, 35].map((v, i) => (
          <div key={i} className="rounded-sm" style={{ backgroundColor: `rgba(79,70,229,${v / 120})` }} />
        ))}
      </div>
    </Frame>
  ),
  stacked: () => (
    <Frame>
      <div className="flex h-full items-end gap-1">
        {[
          [30, 40],
          [50, 25],
          [20, 55],
          [45, 35],
        ].map((pair, i) => (
          <div key={i} className="flex flex-1 flex-col justify-end">
            <div className="rounded-t-sm bg-sky-300" style={{ height: `${pair[1]}%` }} />
            <div className="bg-indigo-400/70" style={{ height: `${pair[0]}%` }} />
          </div>
        ))}
      </div>
    </Frame>
  ),
  combo: () => (
    <Frame className="relative">
      <Bars heights={[40, 65, 50, 85, 45]} />
      <svg viewBox="0 0 100 40" className="pointer-events-none absolute inset-2 h-[calc(100%-1rem)] w-[calc(100%-1rem)]" preserveAspectRatio="none">
        <polyline points="0,26 25,12 50,20 75,6 100,18" fill="none" stroke="#f59e0b" strokeWidth="3" />
      </svg>
    </Frame>
  ),
  scatter: () => (
    <Frame>
      <div className="relative h-full w-full">
        {[
          [10, 70],
          [30, 40],
          [45, 55],
          [60, 20],
          [72, 45],
          [85, 15],
          [25, 80],
        ].map(([x, y], i) => (
          <span
            key={i}
            className="absolute h-2 w-2 rounded-full bg-indigo-400/70"
            style={{ left: `${x}%`, top: `${y}%` }}
          />
        ))}
      </div>
    </Frame>
  ),
  gauge: () => (
    <Frame className="items-center justify-center">
      <svg viewBox="0 0 100 55" className="h-full w-24">
        <path d="M10 50 A40 40 0 0 1 90 50" fill="none" stroke="#e2e8f0" strokeWidth="10" strokeLinecap="round" />
        <path d="M10 50 A40 40 0 0 1 72 19" fill="none" stroke="#4f46e5" strokeWidth="10" strokeLinecap="round" />
      </svg>
    </Frame>
  ),
  scorecard: () => (
    <Frame>
      <div className="flex h-full gap-1.5">
        {['bg-indigo-400/70', 'bg-slate-300'].map((c, i) => (
          <div key={i} className="flex flex-1 flex-col items-center justify-center gap-1 rounded-md bg-slate-50">
            <div className={`h-6 w-6 rounded-full ${c}`} />
            <div className={`h-1 w-8 ${FAINT}`} />
          </div>
        ))}
      </div>
    </Frame>
  ),
  activity: () => (
    <Frame>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-400" />
          <div className={`h-1.5 ${FAINT}`} style={{ width: `${80 - i * 12}%` }} />
        </div>
      ))}
    </Frame>
  ),
  pipeline: () => (
    <Frame className="justify-center">
      <div className="flex items-center gap-1">
        {[100, 78, 54, 32].map((h, i) => (
          <div key={i} className="flex-1 rounded-sm bg-indigo-400/70" style={{ height: `${h * 0.36}px` }} />
        ))}
      </div>
    </Frame>
  ),
  flow: () => (
    <Frame className="items-center justify-center">
      <div className="h-3 w-10 rounded-sm bg-indigo-400/70" />
      <div className="h-2 w-px bg-slate-300" />
      <div className="flex gap-1.5">
        <div className="h-3 w-7 rounded-sm bg-sky-300" />
        <div className="h-3 w-7 rounded-sm bg-sky-300" />
        <div className="h-3 w-7 rounded-sm bg-sky-300" />
      </div>
    </Frame>
  ),
  filters: () => (
    <Frame>
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex gap-1">
          <div className={`h-2.5 flex-1 rounded-md ${i === 0 ? 'bg-indigo-400/70' : 'border border-slate-200'}`} />
          <div className="h-2.5 flex-1 rounded-md border border-slate-200" />
        </div>
      ))}
    </Frame>
  ),

  // -------------------------------------------------------------------
  // The later additions. Same rule as the sketches above: shapes and
  // proportions only. A stat grid is "four small numbers in a grid" and a
  // bullet chart is "a bar with a tick on it", and those two sentences are
  // the entire difference somebody needs before they pick one.
  // -------------------------------------------------------------------
  stat: () => (
    <Frame>
      <div className="grid h-full grid-cols-3 grid-rows-2 gap-1">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex flex-col justify-center gap-0.5 rounded bg-slate-50 px-1">
            <div className={`h-1 w-4 ${FAINT}`} />
            <div className="text-[8px] font-bold leading-none text-indigo-500">
              {['482', '91%', '1.2K', '38', '7.4', '12'][i]}
            </div>
          </div>
        ))}
      </div>
    </Frame>
  ),
  bullet: () => (
    <Frame className="justify-center gap-2">
      {[68, 92, 45].map((v, i) => (
        <div key={i} className="relative h-2.5 w-full overflow-hidden rounded-sm">
          <div className="absolute inset-0 flex">
            <div className="w-[55%] bg-rose-100" />
            <div className="w-[30%] bg-amber-100" />
            <div className="flex-1 bg-emerald-100" />
          </div>
          <div className="absolute inset-y-[30%] left-0 rounded-sm bg-indigo-500" style={{ width: `${v}%` }} />
          <div className="absolute inset-y-0 w-[1.5px] bg-slate-800" style={{ left: '78%' }} />
        </div>
      ))}
    </Frame>
  ),
  movers: () => (
    <Frame>
      <div className="flex h-full gap-1.5">
        {[
          { color: 'bg-emerald-400', widths: [80, 55, 34] },
          { color: 'bg-rose-400', widths: [70, 44, 26] },
        ].map((side, i) => (
          <div key={i} className="flex flex-1 flex-col justify-center gap-1">
            {side.widths.map((w, j) => (
              <div key={j} className="flex items-center gap-1">
                <div className={`h-1 flex-1 ${FAINT}`} />
                <div className={`h-1.5 rounded-sm ${side.color}`} style={{ width: `${w * 0.3}%` }} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </Frame>
  ),
  waffle: () => (
    <Frame className="items-center justify-center">
      <div className="grid grid-cols-10 gap-[2px]">
        {Array.from({ length: 50 }, (_, i) => (
          <span
            key={i}
            className="h-[5px] w-[5px] rounded-[1px]"
            style={{
              backgroundColor: i < 19 ? '#6366f1' : i < 33 ? '#38bdf8' : i < 42 ? '#34d399' : '#e2e8f0',
            }}
          />
        ))}
      </div>
    </Frame>
  ),
  calendar: () => (
    <Frame className="justify-center">
      <div className="flex gap-[2px]">
        {Array.from({ length: 17 }, (_, w) => (
          <div key={w} className="flex flex-col gap-[2px]">
            {Array.from({ length: 7 }, (_, d) => {
              // A fixed pseudo-random pattern -- deliberately not random,
              // so the sketch is the same picture every time it is opened.
              const v = ((w * 7 + d) * 37) % 11
              return (
                <span
                  key={d}
                  className="h-[5px] w-[5px] rounded-[1px]"
                  style={{ backgroundColor: v < 3 ? '#eef2ff' : v < 6 ? '#c7d2fe' : v < 9 ? '#818cf8' : '#4338ca' }}
                />
              )
            })}
          </div>
        ))}
      </div>
    </Frame>
  ),
  gantt: () => (
    <Frame className="justify-center">
      {[
        [0, 45],
        [20, 40],
        [15, 70],
        [55, 40],
      ].map(([left, width], i) => (
        <div key={i} className="relative h-2">
          <div
            className="absolute h-full rounded-sm bg-indigo-400/70"
            style={{ left: `${left}%`, width: `${width}%` }}
          />
        </div>
      ))}
    </Frame>
  ),
  cohort: () => (
    <Frame>
      <div className="grid h-full grid-cols-5 grid-rows-4 gap-[2px]">
        {Array.from({ length: 20 }, (_, i) => {
          const row = Math.floor(i / 5)
          const col = i % 5
          // The empty triangle IS the sketch -- it is what tells a cohort
          // grid apart from a heat map at a glance.
          if (col > 4 - row) return <span key={i} className="rounded-[1px] border border-dashed border-slate-200" />
          const strength = Math.max(0.12, 1 - col * 0.24)
          return <span key={i} className="rounded-[1px]" style={{ backgroundColor: `rgba(79,70,229,${strength})` }} />
        })}
      </div>
    </Frame>
  ),
  boxplot: () => (
    <Frame>
      <div className="flex h-full items-stretch gap-2 px-1">
        {[
          [25, 45, 60],
          [40, 55, 75],
          [15, 30, 50],
          [50, 70, 85],
        ].map(([q1, med, q3], i) => (
          <div key={i} className="relative flex-1">
            <span className="absolute left-1/2 w-px -translate-x-1/2 bg-slate-400" style={{ bottom: `${q1 - 15}%`, height: `${q3 - q1 + 30}%` }} />
            <span
              className="absolute left-1/2 w-full -translate-x-1/2 rounded-sm border border-indigo-500 bg-indigo-400/30"
              style={{ bottom: `${q1}%`, height: `${q3 - q1}%` }}
            />
            <span className="absolute left-1/2 h-[2px] w-full -translate-x-1/2 bg-indigo-600" style={{ bottom: `${med}%` }} />
          </div>
        ))}
      </div>
    </Frame>
  ),
  sankey: () => (
    <Frame className="justify-center">
      <svg viewBox="0 0 100 50" className="h-full w-full" preserveAspectRatio="none">
        <path d="M6,4 C50,4 50,6 94,6 L94,22 C50,22 50,26 6,26 Z" fill="#818cf8" opacity="0.55" />
        <path d="M6,28 C50,28 50,26 94,26 L94,36 C50,36 50,42 6,42 Z" fill="#38bdf8" opacity="0.55" />
        <path d="M6,44 C50,44 50,40 94,40 L94,48 C50,48 50,48 6,48 Z" fill="#34d399" opacity="0.55" />
        <rect x="0" y="2" width="6" height="26" fill="#6366f1" rx="1" />
        <rect x="0" y="30" width="6" height="18" fill="#0ea5e9" rx="1" />
        <rect x="94" y="4" width="6" height="34" fill="#6366f1" rx="1" />
        <rect x="94" y="40" width="6" height="8" fill="#10b981" rx="1" />
      </svg>
    </Frame>
  ),
  wordcloud: () => (
    <Frame className="items-center justify-center">
      <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 leading-none">
        {[
          ['delay', 9],
          ['finance', 14],
          ['approval', 8],
          ['colour', 11],
          ['stock', 7],
          ['delivery', 10],
        ].map(([word, size]) => (
          <span key={word} style={{ fontSize: size, color: '#6366f1', opacity: 0.4 + size / 24 }}>
            {word}
          </span>
        ))}
      </div>
    </Frame>
  ),
  profile: () => (
    <Frame>
      {[
        [96, 'bg-emerald-400'],
        [72, 'bg-amber-400'],
        [41, 'bg-rose-400'],
        [88, 'bg-emerald-400'],
      ].map(([w, color], i) => (
        <div key={i} className="flex items-center gap-1">
          <div className={`h-1.5 w-6 ${FAINT}`} />
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
            <div className={`h-full rounded-full ${color}`} style={{ width: `${w}%` }} />
          </div>
        </div>
      ))}
    </Frame>
  ),
  rings: () => (
    <Frame className="items-center justify-center">
      <div className="flex items-center gap-2">
        {[
          [0.72, '#6366f1'],
          [0.45, '#38bdf8'],
          [0.9, '#34d399'],
        ].map(([fill, color], i) => (
          <div key={i} className="flex flex-col items-center gap-1">
            <svg width="26" height="26" viewBox="0 0 26 26" style={{ transform: 'rotate(-90deg)' }}>
              <circle cx="13" cy="13" r="10" fill="none" stroke="#e2e8f0" strokeWidth="4" />
              <circle
                cx="13"
                cy="13"
                r="10"
                fill="none"
                stroke={color}
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 10}
                strokeDashoffset={2 * Math.PI * 10 * (1 - fill)}
              />
            </svg>
            <div className={`h-1 w-5 ${FAINT}`} />
          </div>
        ))}
      </div>
    </Frame>
  ),
  process: () => (
    <Frame className="justify-center">
      <div className="flex items-stretch gap-[2px]">
        {['#6366f1', '#818cf8', '#a5b4fc', '#c7d2fe'].map((color, i) => (
          <div
            key={i}
            className="h-6 flex-1"
            style={{
              backgroundColor: color,
              clipPath:
                i === 0
                  ? 'polygon(0 0, calc(100% - 5px) 0, 100% 50%, calc(100% - 5px) 100%, 0 100%)'
                  : 'polygon(0 0, calc(100% - 5px) 0, 100% 50%, calc(100% - 5px) 100%, 0 100%, 5px 50%)',
            }}
          />
        ))}
      </div>
      <div className={`mx-auto h-1 w-16 ${FAINT}`} />
    </Frame>
  ),
  flipcard: () => (
    <Frame className="justify-center">
      <div className="relative mx-auto h-14 w-24">
        <div className="absolute right-0 top-0 h-11 w-16 rounded-md bg-indigo-200" />
        <div className="absolute bottom-0 left-0 flex h-11 w-[4.5rem] flex-col justify-center gap-1 rounded-md border border-slate-200 bg-white px-1.5">
          <div className="h-2 w-3/5 rounded-sm bg-indigo-500" />
          <div className={`h-1 w-full ${FAINT}`} />
          <div className="h-1.5 w-5 rounded-full bg-emerald-400" />
        </div>
      </div>
    </Frame>
  ),
  ageing: () => (
    <Frame className="justify-center gap-1.5">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full">
        {[
          [30, '#16a34a'],
          [25, '#65a30d'],
          [20, '#ca8a04'],
          [15, '#ea580c'],
          [10, '#dc2626'],
        ].map(([w, c], i) => (
          <div key={i} style={{ width: `${w}%`, backgroundColor: c }} />
        ))}
      </div>
      <div className="flex gap-[3px]">
        {['#16a34a', '#65a30d', '#ca8a04', '#ea580c', '#dc2626'].map((c, i) => (
          <div key={i} className="h-5 flex-1 rounded-[3px] border border-slate-200" style={{ borderTopColor: c, borderTopWidth: 3 }} />
        ))}
      </div>
    </Frame>
  ),
  pace: () => (
    <Frame className="justify-center gap-1">
      <div className="relative h-1.5 w-full rounded-full bg-slate-100">
        <div className="h-full w-3/5 rounded-full bg-indigo-500" />
        <div className="absolute -top-0.5 left-[66%] h-2.5 w-0.5 bg-slate-700" />
      </div>
      <svg viewBox="0 0 60 24" className="h-7 w-full" preserveAspectRatio="none">
        <path d="M0,24 L60,2" stroke="#94a3b8" strokeWidth="1" strokeDasharray="3 2" fill="none" />
        <path d="M0,24 L10,21 L20,17 L30,14 L36,11" stroke="#6366f1" strokeWidth="2" fill="none" />
        <path d="M36,11 L60,4" stroke="#6366f1" strokeWidth="1.2" strokeDasharray="2 2" fill="none" />
      </svg>
    </Frame>
  ),
  tiles: () => (
    <Frame className="justify-center">
      <div className="grid grid-cols-3 gap-[3px]">
        {['#16a34a', '#cbd5e1', '#cbd5e1', '#cbd5e1', '#cbd5e1', '#dc2626'].map((c, i) => (
          <div key={i} className="h-4 rounded-[3px] border border-slate-200 bg-white" style={{ borderLeftColor: c, borderLeftWidth: 3 }} />
        ))}
      </div>
    </Frame>
  ),
  today: () => (
    <Frame className="justify-center gap-1">
      <div className="flex items-end gap-2">
        <div className="h-4 w-7 rounded-sm bg-indigo-500" />
        <div className="h-2.5 w-5 rounded-sm bg-slate-300" />
        <div className="h-2.5 w-5 rounded-sm bg-slate-200" />
      </div>
      <svg viewBox="0 0 60 12" className="h-3 w-full" preserveAspectRatio="none">
        <path d="M0,9 L10,7 L20,8 L30,4 L40,6 L50,3 L60,2" stroke="#6366f1" strokeWidth="1.5" fill="none" />
      </svg>
    </Frame>
  ),
  weekday: () => (
    <Frame className="justify-end">
      <div className="flex h-full items-end gap-[3px]">
        {[50, 70, 60, 90, 75, 40, 25].map((h, i) => (
          <div key={i} className="flex-1 rounded-t-sm" style={{ height: `${h}%`, background: i === 3 ? '#16a34a' : i === 6 ? '#f97316' : '#a5b4fc' }} />
        ))}
      </div>
    </Frame>
  ),
  clock24: () => (
    <Frame className="items-center justify-center">
      <svg viewBox="0 0 40 40" className="h-10 w-10">
        <circle cx="20" cy="20" r="17" fill="none" stroke="#e2e8f0" />
        {[0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22].map((h) => {
          const a = ((h / 24) * 360 - 90) * (Math.PI / 180)
          const l = h >= 10 && h <= 18 ? 9 : 3
          return <line key={h} x1={20 + Math.cos(a) * 7} y1={20 + Math.sin(a) * 7} x2={20 + Math.cos(a) * (7 + l)} y2={20 + Math.sin(a) * (7 + l)} stroke={h === 12 ? '#16a34a' : '#818cf8'} strokeWidth="2.5" strokeLinecap="round" />
        })}
      </svg>
    </Frame>
  ),
  streak: () => (
    <Frame className="justify-center gap-1">
      <div className="text-[11px] font-bold leading-none text-orange-500">12🔥</div>
      <div className="flex flex-wrap gap-[2px]">
        {'hhhmhhhrhhhhhhm'.split('').map((c, i) => (
          <div key={i} className="h-2 w-2 rounded-[1px]" style={{ background: c === 'h' ? '#16a34a' : c === 'm' ? '#fca5a5' : '#e2e8f0' }} />
        ))}
      </div>
    </Frame>
  ),
  mixshift: () => (
    <Frame className="justify-center gap-1.5">
      {[[40, 30, 20, 10], [30, 35, 22, 13]].map((parts, r) => (
        <div key={r} className="flex h-3 w-full overflow-hidden rounded-sm">
          {parts.map((w, i) => (
            <div key={i} style={{ width: `${w}%`, background: ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b'][i] }} />
          ))}
        </div>
      ))}
    </Frame>
  ),
  milestones: () => (
    <Frame className="justify-center gap-[3px]">
      {[['#e2e8f0', 0], ['#c7d2fe', 60], ['#bbf7d0', 100], ['#bbf7d0', 100]].map(([c, fill], i) => (
        <div key={i} className="relative h-2.5 w-full overflow-hidden rounded-sm border border-slate-200 bg-white">
          <div className="absolute inset-y-0 left-0" style={{ width: `${fill}%`, background: c }} />
        </div>
      ))}
    </Frame>
  ),
  sla: () => (
    <Frame className="justify-end">
      <div className="flex h-full items-end gap-[3px]">
        {[30, 80, 60, 35, 15].map((h, i) => (
          <div key={i} className="flex-1 rounded-t-sm" style={{ height: `${h}%`, background: i < 3 ? '#10b981' : '#f97316' }} />
        ))}
      </div>
    </Frame>
  ),
  diverging: () => (
    <Frame className="justify-center gap-[3px]">
      {[[0, 70], [0, 40], [30, 0], [60, 0]].map(([l, r], i) => (
        <div key={i} className="relative h-2 w-full">
          <div className="absolute inset-y-0 left-1/2 w-px bg-slate-300" />
          {r > 0 && <div className="absolute inset-y-0 left-1/2 rounded-sm bg-emerald-500" style={{ width: `${r / 2}%` }} />}
          {l > 0 && <div className="absolute inset-y-0 right-1/2 rounded-sm bg-rose-400" style={{ width: `${l / 2}%` }} />}
        </div>
      ))}
    </Frame>
  ),
  rankshift: () => (
    <Frame className="justify-center gap-[3px]">
      {[['▲2', '#16a34a'], ['▼1', '#e11d48'], ['—', '#cbd5e1'], ['▲1', '#16a34a']].map(([t, c], i) => (
        <div key={i} className="flex items-center gap-1">
          <div className="h-1.5 w-2 rounded-sm bg-slate-300" />
          <div className={`h-1.5 flex-1 ${FAINT}`} />
          <div className="text-[7px] font-bold leading-none" style={{ color: c }}>{t}</div>
        </div>
      ))}
    </Frame>
  ),
  quadrant: () => (
    <Frame className="items-center justify-center">
      <div className="relative grid h-full w-full grid-cols-2 grid-rows-2 gap-px bg-slate-200">
        <div className="bg-sky-50" />
        <div className="bg-emerald-50" />
        <div className="bg-rose-50" />
        <div className="bg-amber-50" />
        {[[25, 70, '#ef4444'], [70, 25, '#10b981'], [80, 40, '#10b981'], [30, 30, '#0ea5e9'], [65, 75, '#f59e0b']].map(([x, y, c], i) => (
          <div key={i} className="absolute h-1.5 w-1.5 rounded-full" style={{ left: `${x}%`, top: `${y}%`, background: c }} />
        ))}
      </div>
    </Frame>
  ),
  concentration: () => (
    <Frame className="items-center justify-center">
      <svg viewBox="0 0 60 30" className="h-full w-full" preserveAspectRatio="none">
        <path d="M0,30 L60,0" stroke="#cbd5e1" strokeDasharray="2 2" fill="none" />
        <path d="M0,30 L8,12 L18,6 L30,3 L60,0 L60,30 Z" fill="#c7d2fe" />
        <path d="M0,30 L8,12 L18,6 L30,3 L60,0" stroke="#6366f1" strokeWidth="1.5" fill="none" />
      </svg>
    </Frame>
  ),
  freshness: () => (
    <Frame className="justify-center gap-[3px]">
      {['#16a34a', '#16a34a', '#f59e0b', '#dc2626'].map((c, i) => (
        <div key={i} className="flex items-center gap-1">
          <div className="h-2 w-2 rounded-full" style={{ background: c }} />
          <div className={`h-1.5 flex-1 ${FAINT}`} />
        </div>
      ))}
    </Frame>
  ),
  grouptargets: () => (
    <Frame className="justify-center gap-[4px]">
      {[[100, '#16a34a'], [80, '#f59e0b'], [55, '#ef4444']].map(([w, c], i) => (
        <div key={i} className="h-1.5 w-full rounded-full bg-slate-100">
          <div className="h-full rounded-full" style={{ width: `${w}%`, background: c }} />
        </div>
      ))}
    </Frame>
  ),
  mtd: () => (
    <Frame className="items-center justify-center">
      <svg viewBox="0 0 60 30" className="h-full w-full" preserveAspectRatio="none">
        <path d="M0,29 L15,22 L30,15 L45,9 L60,3" stroke="#94a3b8" strokeWidth="1.2" strokeDasharray="3 2" fill="none" />
        <path d="M0,29 L10,22 L20,14 L30,8" stroke="#6366f1" strokeWidth="2" fill="none" />
      </svg>
    </Frame>
  ),
  repeat: () => (
    <Frame className="justify-end">
      <div className="flex h-full items-end gap-[3px]">
        {[90, 45, 20, 10].map((h, i) => (
          <div key={i} className="flex-1 rounded-t-sm" style={{ height: `${h}%`, background: i ? '#6366f1' : '#cbd5e1' }} />
        ))}
      </div>
    </Frame>
  ),
  duplicates: () => (
    <Frame className="justify-center gap-[3px]">
      {[3, 2, 2].map((n, i) => (
        <div key={i} className="flex items-center gap-1">
          <div className={`h-1.5 flex-1 ${FAINT}`} />
          <div className="rounded-sm bg-rose-100 px-0.5 text-[7px] font-bold leading-none text-rose-600">{n}×</div>
        </div>
      ))}
    </Frame>
  ),
  tornado: () => (
    <Frame className="justify-center gap-[3px]">
      {[[80, 60], [60, 70], [40, 30], [25, 20]].map(([l, r], i) => (
        <div key={i} className="flex h-2 items-center">
          <div className="flex flex-1 justify-end"><div className="h-full rounded-l-sm bg-indigo-500" style={{ width: `${l}%` }} /></div>
          <div className="w-1" />
          <div className="flex-1"><div className="h-full rounded-r-sm bg-teal-500" style={{ width: `${r}%` }} /></div>
        </div>
      ))}
    </Frame>
  ),
  record: () => (
    <Frame className="justify-center gap-1">
      <div className="text-[11px] font-bold leading-none text-amber-500">🏆 42</div>
      <div className="h-1.5 w-full rounded-full bg-slate-100">
        <div className="h-full w-3/4 rounded-full bg-amber-400" />
      </div>
    </Frame>
  ),
  lights: () => (
    <Frame className="justify-center">
      <div className="grid grid-cols-3 gap-1">
        {['#dc2626', '#f59e0b', '#16a34a', '#16a34a', '#f59e0b', '#16a34a'].map((c, i) => (
          <div key={i} className="flex items-center gap-0.5 rounded-sm border border-slate-100 p-0.5">
            <div className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />
            <div className={`h-1 flex-1 ${FAINT}`} />
          </div>
        ))}
      </div>
    </Frame>
  ),
  weekgrid: () => (
    <Frame className="justify-center gap-[2px]">
      {[0, 1, 2, 3].map((r) => (
        <div key={r} className="flex gap-[2px]">
          {[0, 1, 2, 3, 4, 5, 6].map((c) => (
            <div key={c} className="h-2 flex-1 rounded-[1px]" style={{ background: `rgba(79,70,229,${0.15 + (((r * 7 + c) * 37) % 80) / 100})` }} />
          ))}
        </div>
      ))}
    </Frame>
  ),
  stagetime: () => (
    <Frame className="justify-center gap-[3px]">
      {[[85, 95, '#f87171'], [60, 75, '#6366f1'], [40, 55, '#6366f1'], [25, 40, '#6366f1']].map(([m, p, c], i) => (
        <div key={i} className="relative h-2 w-full">
          <div className="absolute inset-y-[3px] left-0 rounded-sm bg-slate-200" style={{ width: `${p}%` }} />
          <div className="absolute inset-y-0 left-0 rounded-sm" style={{ width: `${m}%`, background: c }} />
          <div className="absolute inset-y-0 w-px bg-rose-400" style={{ left: '70%' }} />
        </div>
      ))}
    </Frame>
  ),
  statusage: () => (
    <Frame className="justify-center gap-[2px]">
      {[[0.9, 0.5, 0.2, 0.1], [0.4, 0.6, 0.5, 0.3], [0.2, 0.2, 0.4, 0.8]].map((r, i) => (
        <div key={i} className="flex gap-[2px]">
          <div className={`h-2.5 w-3 ${FAINT}`} />
          {r.map((k, j) => (
            <div key={j} className="h-2.5 flex-1 rounded-[1px]" style={{ background: ['#16a34a', '#ca8a04', '#ea580c', '#dc2626'][j], opacity: k }} />
          ))}
        </div>
      ))}
    </Frame>
  ),
  forecast: () => (
    <Frame className="items-center justify-center">
      <svg viewBox="0 0 60 30" className="h-full w-full" preserveAspectRatio="none">
        <path d="M38,14 L60,2 L60,18 L38,20 Z" fill="#c7d2fe" opacity="0.7" />
        <path d="M0,26 L6,22 L12,24 L18,18 L24,20 L30,15 L38,17" stroke="#94a3b8" strokeWidth="1.3" fill="none" />
        <path d="M38,17 L60,10" stroke="#6366f1" strokeWidth="1.8" strokeDasharray="3 2" fill="none" />
      </svg>
    </Frame>
  ),
  seasonal: () => (
    <Frame className="justify-center">
      <div className="relative flex h-full items-center gap-[2px]">
        <div className="absolute inset-x-0 top-1/2 h-px bg-slate-300" />
        {[30, -20, 10, -40, -10, 25, 45, 15, -25, 35, 20, -15].map((v, i) => (
          <div key={i} className="relative h-full flex-1">
            <div className="absolute inset-x-0 rounded-[1px]" style={{ [v > 0 ? 'bottom' : 'top']: '50%', height: `${Math.abs(v)}%`, background: v > 0 ? '#10b981' : '#f87171' }} />
          </div>
        ))}
      </div>
    </Frame>
  ),
  yoy: () => (
    <Frame className="justify-end">
      <div className="flex h-full items-end gap-[3px]">
        {[[50, 60], [70, 65], [55, 75], [80, 90], [60, 0]].map(([a, b], i) => (
          <div key={i} className="flex h-full flex-1 items-end gap-px">
            <div className={`flex-1 ${FAINT}`} style={{ height: `${a}%` }} />
            <div className="flex-1 rounded-t-sm bg-indigo-500" style={{ height: `${b}%` }} />
          </div>
        ))}
      </div>
    </Frame>
  ),
  bridge: () => (
    <Frame className="justify-end">
      <div className="flex h-full items-end gap-[3px]">
        {[[0, 55, '#64748b'], [55, 75, '#10b981'], [75, 85, '#10b981'], [70, 85, '#f87171'], [0, 70, '#64748b']].map(([lo, hi, c], i) => (
          <div key={i} className="relative h-full flex-1">
            <div className="absolute inset-x-0 rounded-[1px]" style={{ bottom: `${lo}%`, height: `${hi - lo}%`, background: c }} />
          </div>
        ))}
      </div>
    </Frame>
  ),
  venn: () => (
    <Frame className="items-center justify-center">
      <svg viewBox="0 0 60 34" className="h-full w-full">
        <circle cx="23" cy="17" r="14" fill="#6366f1" opacity="0.25" stroke="#6366f1" strokeOpacity="0.5" />
        <circle cx="37" cy="17" r="14" fill="#0ea5e9" opacity="0.25" stroke="#0ea5e9" strokeOpacity="0.5" />
        <text x="30" y="20" textAnchor="middle" style={{ fontSize: 8, fontWeight: 700 }} fill="#0f172a">
          12
        </text>
      </svg>
    </Frame>
  ),
  control: () => (
    <Frame className="items-center justify-center">
      <svg viewBox="0 0 60 30" className="h-full w-full" preserveAspectRatio="none">
        <path d="M0,6 L60,6 M0,24 L60,24" stroke="#ef4444" strokeDasharray="2 2" strokeWidth="0.7" />
        <path d="M0,15 L60,15" stroke="#94a3b8" strokeDasharray="2 2" strokeWidth="0.7" />
        <path d="M0,16 L8,13 L16,17 L24,14 L32,3 L40,15 L48,18 L56,13 L60,15" stroke="#6366f1" strokeWidth="1.3" fill="none" />
        <circle cx="32" cy="3" r="2" fill="#ef4444" />
      </svg>
    </Frame>
  ),
  anomalies: () => (
    <Frame className="justify-center gap-[3px]">
      {[['#ef4444', 'bg-rose-100'], ['#ef4444', 'bg-emerald-100'], ['', 'bg-slate-100'], ['', 'bg-slate-100']].map(([dot, badge], i) => (
        <div key={i} className="flex items-center gap-1">
          <div className="h-1.5 w-1.5 rounded-full" style={{ background: dot || 'transparent' }} />
          <div className={`h-1.5 flex-1 ${FAINT}`} />
          <div className={`h-1.5 w-3 rounded-full ${badge}`} />
        </div>
      ))}
    </Frame>
  ),
  percentiles: () => (
    <Frame className="justify-center">
      <div className="relative h-4 w-full">
        <div className="absolute inset-x-0 top-1/2 h-px bg-slate-300" />
        <div className="absolute top-[35%] h-[30%] rounded-full bg-slate-200" style={{ left: '10%', width: '75%' }} />
        <div className="absolute top-[15%] h-[70%] rounded-sm bg-indigo-400" style={{ left: '28%', width: '35%' }} />
        <div className="absolute inset-y-0 w-0.5 bg-slate-900" style={{ left: '42%' }} />
      </div>
    </Frame>
  ),
  due: () => (
    <Frame className="justify-center">
      <div className="grid grid-cols-4 gap-[3px]">
        {['bg-rose-100', 'bg-amber-100', 'bg-sky-100', 'bg-slate-100'].map((c, i) => (
          <div key={i} className={`h-5 rounded-sm ${c}`} />
        ))}
      </div>
      <div className={`mt-1 h-1 w-full ${FAINT}`} />
      <div className={`mt-0.5 h-1 w-4/5 ${FAINT}`} />
    </Frame>
  ),
  anniversary: () => (
    <Frame className="justify-center gap-[3px]">
      {['🎉', '', ''].map((e, i) => (
        <div key={i} className="flex items-center gap-1">
          <div className="w-2 text-[7px] leading-none">{e}</div>
          <div className={`h-1.5 flex-1 ${FAINT}`} />
          <div className="h-1.5 w-2.5 rounded-sm bg-indigo-100" />
        </div>
      ))}
    </Frame>
  ),
  journey: () => (
    <Frame className="justify-center gap-[3px]">
      {[100, 70, 45, 30].map((w, i) => (
        <div key={i} className="flex h-2 justify-start">
          <div className="h-full rounded-sm bg-indigo-500" style={{ width: `${w}%`, opacity: 1 - i * 0.15 }} />
        </div>
      ))}
    </Frame>
  ),
  podium: () => (
    <Frame className="justify-end">
      <div className="flex h-full items-end justify-center gap-[3px]">
        {[[70, '#94a3b8'], [100, '#f59e0b'], [50, '#b45309']].map(([h, c], i) => (
          <div key={i} className="w-1/4 rounded-t-sm" style={{ height: `${h}%`, background: c }} />
        ))}
      </div>
    </Frame>
  ),
  punchcard: () => (
    <Frame className="justify-center gap-[3px]">
      {[0, 1, 2, 3].map((r) => (
        <div key={r} className="flex items-center justify-between">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((c) => {
            const k = ((r * 8 + c) * 29) % 7
            return <div key={c} className="rounded-full bg-indigo-500" style={{ width: 2 + k, height: 2 + k, opacity: 0.3 + k / 10 }} />
          })}
        </div>
      ))}
    </Frame>
  ),
  momentum: () => (
    <Frame className="justify-center gap-1">
      <div className="flex items-center gap-1 rounded-sm bg-emerald-50 px-1 py-0.5">
        <span className="text-[9px] leading-none">🚀</span>
        <div className="h-1.5 flex-1 rounded-sm bg-emerald-300" />
      </div>
      <svg viewBox="0 0 60 14" className="h-3 w-full" preserveAspectRatio="none">
        <path d="M0,12 L10,11 L20,10 L30,10 L40,7 L50,5 L60,2" stroke="#6366f1" strokeWidth="1.5" fill="none" />
      </svg>
    </Frame>
  ),
  marimekko: () => (
    <Frame className="justify-center">
      <div className="flex h-full gap-px">
        {[[40, [50, 30, 20]], [30, [30, 40, 30]], [20, [60, 20, 20]], [10, [40, 40, 20]]].map(([w, parts], i) => (
          <div key={i} className="flex flex-col-reverse gap-px" style={{ width: `${w}%` }}>
            {parts.map((h, j) => (
              <div key={j} style={{ height: `${h}%`, background: ['#4F46E5', '#0EA5E9', '#10B981'][j] }} />
            ))}
          </div>
        ))}
      </div>
    </Frame>
  ),
  monthcal: () => (
    <Frame className="justify-center">
      <div className="grid grid-cols-7 gap-[2px]">
        {Array.from({ length: 28 }, (_, i) => (
          <div key={i} className="h-1.5 rounded-[1px]" style={{ background: i > 20 ? '#f1f5f9' : `rgba(79,70,229,${0.15 + ((i * 37) % 70) / 100})` }} />
        ))}
      </div>
    </Frame>
  ),
  newcomers: () => (
    <Frame className="justify-end">
      <div className="flex h-full items-end gap-[3px]">
        {[[30, 20], [35, 25], [30, 35], [40, 30], [45, 40]].map(([back, fresh], i) => (
          <div key={i} className="flex h-full flex-1 flex-col justify-end">
            <div className={FAINT} style={{ height: `${back}%` }} />
            <div className="bg-indigo-500" style={{ height: `${fresh}%` }} />
          </div>
        ))}
      </div>
    </Frame>
  ),
  chase: () => (
    <Frame className="justify-center gap-[3px]">
      {['👑', '2', '3', '4'].map((r, i) => (
        <div key={i} className="flex items-center gap-1">
          <div className="w-2 text-center text-[6px] font-bold leading-none text-slate-400">{r}</div>
          <div className={`h-1.5 flex-1 ${FAINT}`} />
          <div className={`h-1.5 w-4 rounded-sm ${i ? 'bg-indigo-200' : 'bg-emerald-200'}`} />
        </div>
      ))}
    </Frame>
  ),
  pyramid: () => (
    <Frame className="items-center justify-center gap-[3px]">
      {[
        [40, '#c7d2fe'],
        [60, '#a5b4fc'],
        [80, '#818cf8'],
        [100, '#6366f1'],
      ].map(([w, color], i) => (
        <div key={i} className="h-3 rounded-[2px]" style={{ width: `${w}%`, backgroundColor: color }} />
      ))}
    </Frame>
  ),
  note: () => (
    <Frame className="justify-center">
      <div className="flex items-center gap-1">
        <div className="h-1.5 w-8 rounded-sm bg-indigo-400/70" />
        <div className="h-px flex-1 bg-slate-200" />
      </div>
      <div className={`h-1 w-full ${FAINT}`} />
      <div className={`h-1 w-4/5 ${FAINT}`} />
      <div className={`h-1 w-3/5 ${FAINT}`} />
    </Frame>
  ),
  media: () => (
    <Frame className="items-center justify-center">
      <div className="flex h-full w-full items-center justify-center rounded-md bg-slate-100">
        <svg viewBox="0 0 24 24" className="h-6 w-6 text-slate-300" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="8.5" cy="9.5" r="1.5" />
          <path d="M21 16l-5-5-4 4-2-2-5 5" />
        </svg>
      </div>
    </Frame>
  ),
  spin360: () => (
    <Frame className="items-center justify-center">
      <div className="relative flex h-10 w-16 items-end justify-center">
        {/* the disc, seen from a low angle */}
        <div className="absolute bottom-0 h-3 w-14 rounded-[50%] bg-indigo-500/25" />
        <div className="absolute bottom-0 h-3 w-14 rounded-[50%] border border-indigo-400/40" />
        {/* the vehicle, as a shape rather than a photograph */}
        <div className="relative mb-1.5 flex items-end gap-0.5">
          <div className={`h-3.5 w-3.5 rounded-full border-2 border-slate-400`} />
          <div className={`mb-1 h-2 w-4 rounded-sm ${FAINT}`} />
          <div className={`h-3.5 w-3.5 rounded-full border-2 border-slate-400`} />
        </div>
        {/* the turn */}
        <div className="absolute -bottom-0.5 left-1/2 h-4 w-16 -translate-x-1/2 rounded-[50%] border-b border-dashed border-indigo-400/50" />
      </div>
      <div className={`mt-1 h-1 w-8 ${FAINT}`} />
    </Frame>
  ),
  countdown: () => (
    <Frame className="items-center justify-center">
      <div className={`h-1 w-10 ${FAINT}`} />
      <div className="flex items-end gap-1.5">
        {['12', '04', '38'].map((n, i) => (
          <div key={i} className="flex flex-col items-center">
            <span className="text-sm font-bold leading-none text-indigo-500">{n}</span>
            <span className={`mt-0.5 h-[3px] w-3 ${FAINT}`} />
          </div>
        ))}
      </div>
    </Frame>
  ),
}

// ---------------------------------------------------------------------
// The shapes behind one name
// ---------------------------------------------------------------------
// Twenty-one chart styles, drawn rather than listed. Several share a
// drawing: a bar and a cylinder bar differ by a rounded top, which is not a
// difference worth two sketches -- see lib/widgetVariants.js, which decides
// which shapes share which.

/** Horizontal bars of the given widths. */
function HBars({ widths }) {
  return (
    <div className="flex h-full flex-col justify-between py-0.5">
      {widths.map((w, i) => (
        <div key={i} className={`h-2 ${BAR}`} style={{ width: `${w}%` }} />
      ))}
    </div>
  )
}

/** A polyline across the frame, as a fraction of its height. */
function Line({ points, area = false }) {
  const path = points.map((y, i) => `${(i / (points.length - 1)) * 100},${100 - y}`).join(' ')
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full">
      {area && <polygon points={`0,100 ${path} 100,100`} className="fill-indigo-400/25" />}
      <polyline
        points={path}
        fill="none"
        className="stroke-indigo-400"
        strokeWidth="6"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

const VARIANTS = {
  // --- vertical bars ------------------------------------------------
  'chart:bar': () => (
    <Frame>
      <Bars heights={[45, 80, 60, 95, 35]} />
    </Frame>
  ),
  'chart:histogram': () => (
    <Frame>
      <div className="flex h-full items-end">
        {[20, 45, 80, 95, 70, 40, 18].map((h, i) => (
          <div key={i} className="flex-1 bg-indigo-400/70" style={{ height: `${h}%` }} />
        ))}
      </div>
    </Frame>
  ),
  'chart:lollipop': () => (
    <Frame>
      <div className="flex h-full items-end gap-1">
        {[45, 80, 60, 95, 35].map((h, i) => (
          <div key={i} className="flex flex-1 flex-col items-center justify-end" style={{ height: '100%' }}>
            <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
            <span className="w-[2px] flex-none bg-indigo-300" style={{ height: `${h}%` }} />
          </div>
        ))}
      </div>
    </Frame>
  ),
  'chart:waterfall': () => (
    <Frame>
      <div className="flex h-full items-end gap-1">
        {[
          { h: 40, b: 0 },
          { h: 22, b: 40 },
          { h: 18, b: 44 },
          { h: 26, b: 26 },
          { h: 62, b: 0 },
        ].map((s, i) => (
          <div key={i} className="relative h-full flex-1">
            <div className={`absolute w-full ${BAR}`} style={{ height: `${s.h}%`, bottom: `${s.b}%` }} />
          </div>
        ))}
      </div>
    </Frame>
  ),
  'chart:pareto': () => (
    <Frame className="relative">
      <Bars heights={[90, 65, 45, 28, 15]} />
      <div className="pointer-events-none absolute inset-2">
        <Line points={[35, 58, 74, 86, 95]} />
      </div>
    </Frame>
  ),

  // --- horizontal bars ----------------------------------------------
  'chart:hbar': () => (
    <Frame>
      <HBars widths={[90, 70, 55, 35]} />
    </Frame>
  ),
  'chart:funnel': () => (
    <Frame className="items-center">
      {[95, 74, 52, 30].map((w, i) => (
        <div key={i} className={`h-3 ${BAR}`} style={{ width: `${w}%` }} />
      ))}
    </Frame>
  ),

  // --- lines --------------------------------------------------------
  'chart:line': () => (
    <Frame>
      <Line points={[30, 55, 40, 78, 62, 90]} />
    </Frame>
  ),
  'chart:area': () => (
    <Frame>
      <Line points={[30, 55, 40, 78, 62, 90]} area />
    </Frame>
  ),

  // --- round --------------------------------------------------------
  'chart:pie': () => (
    <Frame className="items-center justify-center">
      <div
        className="h-12 w-12 rounded-full"
        style={{ background: 'conic-gradient(rgb(99 102 241 / .8) 0 45%, rgb(129 140 248 / .6) 45% 72%, rgb(199 210 254) 72% 100%)' }}
      />
    </Frame>
  ),
  'chart:donut': () => (
    <Frame className="items-center justify-center">
      <div
        className="flex h-12 w-12 items-center justify-center rounded-full"
        style={{ background: 'conic-gradient(rgb(99 102 241 / .8) 0 45%, rgb(129 140 248 / .6) 45% 72%, rgb(199 210 254) 72% 100%)' }}
      >
        <span className="h-6 w-6 rounded-full bg-white" />
      </div>
    </Frame>
  ),
  // Tilted, with a wall under it. Two stacked ellipses is the whole trick,
  // and at 140px it is the trick the real one uses as well.
  'chart:pie3d': () => (
    <Frame className="items-center justify-center">
      <div className="relative h-9 w-16">
        <div
          className="absolute inset-x-0 top-2.5 h-7 rounded-[50%]"
          style={{ background: 'conic-gradient(rgb(55 48 163), rgb(67 56 202), rgb(129 140 248))' }}
        />
        <div
          className="absolute inset-x-0 top-0 h-7 rounded-[50%]"
          style={{ background: 'conic-gradient(rgb(99 102 241 / .95) 0 45%, rgb(129 140 248 / .8) 45% 72%, rgb(199 210 254) 72% 100%)' }}
        />
      </div>
    </Frame>
  ),
  'chart:donut3d': () => (
    <Frame className="items-center justify-center">
      <div className="relative h-9 w-16">
        <div
          className="absolute inset-x-0 top-2.5 h-7 rounded-[50%]"
          style={{ background: 'conic-gradient(rgb(55 48 163), rgb(67 56 202), rgb(129 140 248))' }}
        />
        <div
          className="absolute inset-x-0 top-0 flex h-7 items-center justify-center rounded-[50%]"
          style={{ background: 'conic-gradient(rgb(99 102 241 / .95) 0 45%, rgb(129 140 248 / .8) 45% 72%, rgb(199 210 254) 72% 100%)' }}
        >
          <span className="h-3 w-7 rounded-[50%] bg-white" />
        </div>
      </div>
    </Frame>
  ),
  'chart:radial': () => (
    <Frame className="items-center justify-center">
      <div className="relative h-12 w-12">
        {[
          { s: 48, c: 'border-indigo-500' },
          { s: 34, c: 'border-indigo-400' },
          { s: 20, c: 'border-indigo-300' },
        ].map((r, i) => (
          <span
            key={i}
            className={`absolute rounded-full border-[3px] border-r-transparent border-t-transparent ${r.c}`}
            style={{ width: r.s, height: r.s, left: (48 - r.s) / 2, top: (48 - r.s) / 2 }}
          />
        ))}
      </div>
    </Frame>
  ),
  'chart:circles': () => (
    <Frame className="items-center justify-center">
      <div className="relative h-12 w-12">
        <span className="absolute inset-0 rounded-full bg-indigo-200" />
        <span className="absolute inset-[18%] rounded-full bg-indigo-300" />
        <span className="absolute inset-[36%] rounded-full bg-indigo-500" />
      </div>
    </Frame>
  ),
  'chart:radar': () => (
    <Frame className="items-center justify-center">
      <svg viewBox="0 0 100 100" className="h-12 w-12">
        <polygon points="50,6 94,38 77,90 23,90 6,38" className="fill-none stroke-slate-200" strokeWidth="4" />
        <polygon points="50,24 78,42 66,76 32,72 24,44" className="fill-indigo-400/40 stroke-indigo-400" strokeWidth="4" />
      </svg>
    </Frame>
  ),

  // --- areas of a rectangle -----------------------------------------
  'chart:treemap': () => (
    <Frame>
      <div className="grid h-full grid-cols-3 grid-rows-2 gap-0.5">
        <div className="col-span-2 row-span-2 rounded-sm bg-indigo-400/70" />
        <div className="rounded-sm bg-indigo-300/70" />
        <div className="rounded-sm bg-indigo-200" />
      </div>
    </Frame>
  ),

  // --- the bar families ---------------------------------------------
  'stacked:stacked': () => (
    <Frame>
      <div className="flex h-full items-end gap-1.5">
        {[[45, 25], [60, 30], [35, 20], [70, 15]].map((seg, i) => (
          <div key={i} className="flex h-full flex-1 flex-col justify-end">
            <div className="w-full rounded-t-sm bg-indigo-300" style={{ height: `${seg[1]}%` }} />
            <div className="w-full bg-indigo-500/70" style={{ height: `${seg[0]}%` }} />
          </div>
        ))}
      </div>
    </Frame>
  ),
  'stacked:percent': () => (
    <Frame>
      <div className="flex h-full items-end gap-1.5">
        {[65, 45, 80, 30].map((h, i) => (
          <div key={i} className="flex h-full flex-1 flex-col justify-end">
            <div className="w-full rounded-t-sm bg-indigo-300" style={{ height: `${100 - h}%` }} />
            <div className="w-full bg-indigo-500/70" style={{ height: `${h}%` }} />
          </div>
        ))}
      </div>
    </Frame>
  ),
  'stacked:grouped': () => (
    <Frame>
      <div className="flex h-full items-end gap-1.5">
        {[[70, 45], [50, 80], [90, 35]].map((pair, i) => (
          <div key={i} className="flex h-full flex-1 items-end gap-0.5">
            <div className="flex-1 rounded-sm bg-indigo-500/70" style={{ height: `${pair[0]}%` }} />
            <div className="flex-1 rounded-sm bg-indigo-300" style={{ height: `${pair[1]}%` }} />
          </div>
        ))}
      </div>
    </Frame>
  ),
}

export default function WidgetTypePreview({ type }) {
  // A variant falls back to its family's own sketch rather than to a chart:
  // a shape nobody has drawn yet should look like what it IS, not like a
  // bar chart.
  const Sketch =
    VARIANTS[type] || SKETCHES[type] || SKETCHES[String(type).split(':')[0]] || SKETCHES.chart
  return <Sketch />
}
