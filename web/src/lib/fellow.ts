import type { BrewInput } from '../api'
import { fellowDays } from './fellow-guides'
import { cToF, formatTemp, formatTime, fToC, round } from './format'

// Fellow's brew guides for each day of the Onyx advent calendar: an Aiden
// drip profile, a Stagg X pour-over recipe and a Series 1 espresso profile,
// each with grind ranges for Fellow's grinders.

export type FellowGuideKind = 'aiden' | 'staggX' | 'series1'

/** Fellow's grinders, as the blog's grind tables name them. */
export type FellowGrinder = 'odeGen2' | 'odeSsp' | 'opus2' | 'opus'

export type GrindRanges = Partial<Record<FellowGrinder, string>>

interface Pulses {
  intervalS: number
  tempsC: number[]
}

export interface FellowDay {
  day: number
  aiden: {
    link: string
    ratio: number
    bloom: { ratio: number; seconds: number; tempC: number }
    single: Pulses
    batch: Pulses
    grind: GrindRanges
  }
  series1: {
    link: string
    doseG: number
    ratio: number
    tempC: number
    preinfusion: { seconds: number; bar: number }
    infusion: { seconds: number; bar: number }
    grind: GrindRanges
  }
  staggX: { doneByS: number; grind: GrindRanges }
}

export const fellowGrinderLabel: Record<FellowGrinder, string> = {
  odeGen2: 'Ode Gen 2',
  odeSsp: 'Ode + SSP',
  opus2: 'Opus 2',
  opus: 'Opus',
}

export const fellowGuideLabel: Record<FellowGuideKind, string> = {
  aiden: 'Aiden',
  staggX: 'Stagg X',
  series1: 'Series 1',
}

// The Stagg X recipe is the same every day; only the finish time changes.
const STAGG_DOSE_G = 18
const STAGG_WATER_G = 280
const STAGG_TEMP_F = 204

export function fellowGuide(day: number | undefined): FellowDay | undefined {
  return day == null ? undefined : fellowDays.find((d) => d.day === day)
}

/** Which of Fellow's grind columns applies to a grinder, if any. */
export function fellowGrinderFor(model: string | undefined, burrset: string): FellowGrinder | null {
  if (!model) return null
  const m = model.toLowerCase()
  if (/\bode\b/.test(m) && /\bssp\b/i.test(burrset)) return 'odeSsp'
  if (/\bode\s*gen\s*2\b/.test(m)) return 'odeGen2'
  if (/\bopus\s*2\b/.test(m)) return 'opus2'
  if (/\bopus\b/.test(m)) return 'opus'
  return null
}

/** Temperatures as a comma list with one unit, e.g. "93.5, 92, 91°C". */
function temps(cs: number[], unit: 'C' | 'F') {
  const vals = cs.map((c) => (unit === 'F' ? Math.round(cToF(c)) : round(c, 1)))
  return `${vals.join(', ')}°${unit}`
}

function pulses(p: Pulses, unit: 'C' | 'F') {
  return `${p.tempsC.length} pulses every ${p.intervalS}s at ${temps(p.tempsC, unit)}`
}

/** One line describing the guide, for the picker. */
export function fellowSummary(g: FellowDay, kind: FellowGuideKind, unit: 'C' | 'F'): string {
  switch (kind) {
    case 'aiden': {
      const a = g.aiden
      return `1:${a.ratio} · bloom ${a.bloom.ratio}× for ${a.bloom.seconds}s at ${formatTemp(a.bloom.tempC, unit)} · single serve ${pulses(a.single, unit)}`
    }
    case 'staggX':
      return `${STAGG_DOSE_G}g → ${STAGG_WATER_G}g water · ${unit === 'F' ? `${STAGG_TEMP_F}°F` : formatTemp(fToC(STAGG_TEMP_F), 'C')} · done by ${formatTime(g.staggX.doneByS)}`
    case 'series1': {
      const s = g.series1
      return `${s.doseG}g → ${round(s.doseG * s.ratio, 1)}g · ${formatTemp(s.tempC, unit)} · pre-infuse ${s.preinfusion.seconds}s at ${s.preinfusion.bar} bar, then ${s.infusion.seconds}s at ${s.infusion.bar} bar`
    }
  }
}

/** Notes text recording the guide used, for the brew's notes field. */
export function fellowNotes(g: FellowDay, kind: FellowGuideKind, unit: 'C' | 'F'): string {
  switch (kind) {
    case 'aiden': {
      const a = g.aiden
      return [
        `Fellow's Aiden profile for day ${g.day}: 1:${a.ratio}, bloom ${a.bloom.ratio}× for ${a.bloom.seconds}s at ${formatTemp(a.bloom.tempC, unit)}.`,
        `Single serve: ${pulses(a.single, unit)}.`,
        `Batch: ${pulses(a.batch, unit)}.`,
      ].join('\n')
    }
    case 'staggX':
      return `Fellow's Stagg X recipe for day ${g.day}: ${fellowSummary(g, kind, unit)}.`
    case 'series1':
      return `Fellow's Series 1 profile for day ${g.day}: ${fellowSummary(g, kind, unit)}.`
  }
}

export type GuideFields = Pick<BrewInput, 'method' | 'doseG' | 'tempC' | 'targetTimeS'> & { ratio: number }

/**
 * Recipe fields a guide sets. Aiden profiles have no dose or brew time (the
 * machine asks for the dose when you brew), so those are left as they are.
 */
export function fellowFields(g: FellowDay, kind: FellowGuideKind): Partial<GuideFields> {
  switch (kind) {
    case 'aiden':
      return { method: 'Fellow Aiden', ratio: g.aiden.ratio, tempC: g.aiden.bloom.tempC }
    case 'staggX':
      return {
        method: 'Fellow Stagg X',
        doseG: STAGG_DOSE_G,
        ratio: STAGG_WATER_G / STAGG_DOSE_G,
        tempC: round(fToC(STAGG_TEMP_F), 1),
        targetTimeS: g.staggX.doneByS,
      }
    case 'series1': {
      const s = g.series1
      return {
        method: 'Espresso',
        doseG: s.doseG,
        ratio: s.ratio,
        tempC: s.tempC,
        targetTimeS: s.preinfusion.seconds + s.infusion.seconds,
      }
    }
  }
}
