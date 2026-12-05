import clsx from 'clsx'
import { ExternalLink } from 'lucide-react'
import { Segmented } from './ui'
import {
  fellowGrinderLabel,
  fellowGuideLabel,
  fellowSummary,
  type FellowDay,
  type FellowGrinder,
  type FellowGuideKind,
} from '../lib/fellow'

const kinds: FellowGuideKind[] = ['aiden', 'staggX', 'series1']

/**
 * Picks one of Fellow's brew guides for the day. The parent fills the form
 * from it; this shows what the guide says, the grind range for each of
 * Fellow's grinders (the user's own one highlighted) and the profile link.
 */
export function FellowGuidePicker({
  guide,
  value,
  onChange,
  grinder,
  unit,
}: {
  guide: FellowDay
  value: FellowGuideKind | null
  onChange: (kind: FellowGuideKind | null) => void
  grinder: FellowGrinder | null
  unit: 'C' | 'F'
}) {
  const link = value && value !== 'staggX' ? guide[value].link : null
  const grind = value ? (Object.entries(guide[value].grind) as [FellowGrinder, string][]) : []
  return (
    <div className="space-y-2.5 rounded-xl border border-line bg-paper-2/50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="label mb-0">Fellow guide · Day {guide.day}</span>
        <Segmented<FellowGuideKind | ''>
          label="Fellow brew guide"
          value={value ?? ''}
          // Pressing the selected guide again lets go of it (the fields stay).
          onChange={(k) => onChange(k === value ? null : k || null)}
          options={kinds.map((k) => ({ value: k, label: fellowGuideLabel[k] }))}
        />
      </div>
      {value ? (
        <div className="space-y-1 text-xs">
          <p className="text-ink-2">{fellowSummary(guide, value, unit)}</p>
          <p className="text-ink-3">
            Grind:{' '}
            {grind.map(([g, range], i) => (
              <span key={g}>
                {i > 0 && ' · '}
                <span className={clsx(g === grinder && 'font-semibold text-ink')}>
                  {fellowGrinderLabel[g]} {range}
                </span>
              </span>
            ))}
          </p>
          {link && (
            <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-ink-2 underline underline-offset-4 hover:text-ink">
              Open profile in the Fellow app <ExternalLink size={12} />
            </a>
          )}
        </div>
      ) : (
        <p className="text-xs text-ink-3">Fill the recipe from Fellow's guide for this day.</p>
      )}
    </div>
  )
}
