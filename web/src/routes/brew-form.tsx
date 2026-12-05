import { useMemo, useState, type FormEvent } from 'react'
import { Link, getRouteApi, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Trash2 } from 'lucide-react'
import { useEscapeTo } from '../lib/shortcuts'
import {
  api,
  brewQuery,
  catalogQuery,
  coffeeKeys,
  coffeesQuery,
  grindersQuery,
  meQuery,
  recipesQuery,
  useApiMutation,
  type Brew,
  type BrewInput,
  type Visibility,
} from '../api'
import { ErrorText, Field, PageHeader, RatioInput, Segmented, Spinner, StarInput, SuggestInput, TempInput, TimeInput, Toggle } from '../components/ui'
import { formatRatio, formatTemp, formatTime } from '../lib/format'
import { FlavorPicker } from '../components/Flavors'
import { visibilityHint, visibilityOptions } from '../lib/visibility'
import { FellowGuidePicker } from '../components/FellowGuide'
import { fellowFields, fellowGrinderFor, fellowGuide, fellowNotes, type FellowDay, type FellowGuideKind, type GuideFields } from '../lib/fellow'

const newRoute = getRouteApi('/app/brews/new')
const editRoute = getRouteApi('/app/brews/$brewId/edit')

type Draft = Omit<BrewInput, 'ratio'> & { ratio: number | null }

/** What a Fellow guide last wrote into the form, so later changes only replace a guide's values. */
type GuideFill = { fields?: Partial<GuideFields>; grind?: string; notes?: string }

const emptyDraft = (coffeeId: number | undefined, visibility: Visibility): Draft => ({
  coffeeId: coffeeId ?? 0,
  title: '',
  recipeId: null,
  method: '',
  doseG: null,
  ratio: null,
  tempC: null,
  targetTimeS: null,
  actualTimeS: null,
  grinderId: null,
  burrset: '',
  grindSetting: '',
  rating: null,
  notes: '',
  descriptors: [],
  visibility,
  excludeFromGlobal: false,
})

function fromBrew(b: Brew): Draft {
  return {
    coffeeId: b.coffeeId,
    title: b.title,
    recipeId: b.recipeId,
    method: b.method,
    doseG: b.doseG,
    ratio: b.ratio,
    tempC: b.tempC,
    targetTimeS: b.targetTimeS,
    actualTimeS: b.actualTimeS,
    grinderId: b.grinderId,
    burrset: b.burrset,
    grindSetting: b.grindSetting,
    rating: b.rating,
    notes: b.notes,
    descriptors: b.descriptors ?? [],
    visibility: b.visibility,
    excludeFromGlobal: b.excludeFromGlobal,
    brewedAt: b.brewedAt,
  }
}

function BrewForm({ initial, brewId }: { initial: Draft; brewId?: number }) {
  const navigate = useNavigate()
  const { data: me } = useQuery(meQuery)
  const { data: coffees } = useQuery(coffeesQuery())
  const { data: recipes } = useQuery(recipesQuery)
  const { data: grinders } = useQuery(grindersQuery)
  const { data: catalog } = useQuery(catalogQuery)
  const [d, setD] = useState<Draft>(initial)
  // Esc goes back to the coffee being brewed, or the calendar if none is picked yet.
  useEscapeTo(d.coffeeId ? { to: '/coffee/$coffeeId', params: { coffeeId: d.coffeeId } } : { to: '/' })
  // Bumped when a preset is applied so the uncontrolled-text inputs re-read their values.
  const [presetKey, setPresetKey] = useState(0)
  const unit = me?.tempUnit ?? 'C'
  const set = (patch: Partial<Draft>) => setD((prev) => ({ ...prev, ...patch }))

  const grinder = grinders?.find((g) => g.id === d.grinderId)
  const coffee = coffees?.find((c) => c.id === d.coffeeId)
  const guide = fellowGuide(coffee?.day)
  const fellowGrinder = fellowGrinderFor(grinder?.model, d.burrset)
  // The Fellow guide in use, and the grind and notes text it last filled in,
  // so switching guides, days or grinders replaces only what a guide wrote.
  const [guideKind, setGuideKind] = useState<FellowGuideKind | null>(null)
  const [guideFill, setGuideFill] = useState<GuideFill>({})

  const save = useApiMutation(
    (body: BrewInput) =>
      brewId ? api<Brew>(`/brews/${brewId}`, { method: 'PUT', json: body }) : api<Brew>('/brews', { method: 'POST', json: body }),
    coffeeKeys,
  )
  const del = useApiMutation(() => api(`/brews/${brewId}`, { method: 'DELETE' }), coffeeKeys)

  const sortedCoffees = useMemo(
    () => [...(coffees ?? [])].sort((a, b) => Number(b.opened) - Number(a.opened) || a.day - b.day),
    [coffees],
  )

  /**
   * Fills the form from a Fellow guide, replacing the recipe fields. The grind
   * setting and notes are only replaced when empty or still a guide's.
   */
  function applyGuide(kind: FellowGuideKind | null, day = coffee?.day) {
    setGuideKind(kind)
    const g = fellowGuide(day)
    if (!kind || !g) return
    const fields = fellowFields(g, kind)
    const patch: Partial<Draft> = { recipeId: null }
    // Switching guides clears the dose and time the last one set when the
    // new one has none (Aiden asks for the dose at brew time).
    if (guideKind && guideKind !== kind) Object.assign(patch, { doseG: null, targetTimeS: null })
    Object.assign(patch, fields)
    const fill: GuideFill = { ...guideFill, fields }
    const notes = fellowNotes(g, kind, unit)
    if (!d.notes.trim() || d.notes === guideFill.notes) {
      patch.notes = notes
      fill.notes = notes
    }
    Object.assign(patch, guideGrind(g, kind, grinder?.model, d.burrset, fill))
    setGuideFill(fill)
    set(patch)
    setPresetKey((k) => k + 1)
  }

  /**
   * When the day changes under a selected guide: if the recipe fields are
   * still exactly what the guide wrote, switch to the new day's guide;
   * otherwise keep the user's edits and let go of the guide, so they re-pick
   * it to apply the new day's values.
   */
  function changeGuideDay(day: number | undefined) {
    if (!guideKind) return
    const untouched = (Object.keys(guideFill.fields ?? {}) as (keyof GuideFields)[]).every((k) => d[k] === guideFill.fields?.[k])
    if (untouched) {
      applyGuide(guideKind, day)
      return
    }
    // The old day's notes and grind no longer apply; drop them unless edited.
    const patch: Partial<Draft> = {}
    if (guideFill.notes != null && d.notes === guideFill.notes) patch.notes = ''
    if (guideFill.grind != null && d.grindSetting === guideFill.grind) patch.grindSetting = ''
    set(patch)
    setGuideFill({})
    setGuideKind(null)
  }

  /** The grind setting for the guide on this grinder, if it should replace the current one. */
  function guideGrind(g: FellowDay, kind: FellowGuideKind, grinderModel: string | undefined, burrset: string, fill: { grind?: string }) {
    const key = fellowGrinderFor(grinderModel, burrset)
    const grind = key ? g[kind].grind[key] : undefined
    // Leave a grind the user typed alone.
    if (d.grindSetting && d.grindSetting !== guideFill.grind) return {}
    // No range for this grinder (e.g. espresso on an Ode): clear the last guide's.
    fill.grind = grind
    return { grindSetting: grind ?? '' }
  }

  /** After a grinder or burr change, swaps in the guide's grind for it. */
  function refreshGuideGrind(grinderModel: string | undefined, burrset: string) {
    const g = fellowGuide(coffee?.day)
    if (!guideKind || !g) return
    const fill = { ...guideFill }
    const patch = guideGrind(g, guideKind, grinderModel, burrset, fill)
    setGuideFill(fill)
    set(patch)
  }

  function applyRecipe(id: number | null) {
    setGuideKind(null)
    const r = recipes?.find((x) => x.id === id)
    if (!r) {
      set({ recipeId: null })
      return
    }
    // Partial presets: only fill the fields the preset sets, keep the rest.
    const patch: Partial<Draft> = { recipeId: r.id }
    if (r.method) patch.method = r.method
    if (r.doseG != null) patch.doseG = r.doseG
    if (r.ratio != null) patch.ratio = r.ratio
    if (r.tempC != null) patch.tempC = r.tempC
    if (r.targetTimeS != null) patch.targetTimeS = r.targetTimeS
    set(patch)
    setPresetKey((k) => k + 1)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!d.coffeeId || d.ratio == null) return
    save.mutate({ ...d, ratio: d.ratio }, {
      onSuccess: (b) => navigate({ to: '/coffee/$coffeeId', params: { coffeeId: b.coffeeId } }),
    })
  }

  const missing = !d.coffeeId ? 'Pick a coffee.' : !d.method ? 'Pick your equipment.' : d.ratio == null ? 'Enter a brew ratio.' : null

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1fr_320px] lg:gap-10">
      <div className="space-y-6">
        <section className="card space-y-4 p-5">
          <h2 className="display text-xl">Coffee</h2>
          <Field label="Day">
            <select
              className="input"
              value={d.coffeeId || ''}
              onChange={(e) => {
                const id = Number(e.target.value)
                set({ coffeeId: id })
                changeGuideDay(coffees?.find((c) => c.id === id)?.day)
              }}
              required
            >
              <option value="" disabled>
                Choose a coffee…
              </option>
              {sortedCoffees.map((c) => (
                <option key={c.id} value={c.id}>
                  Day {c.day} — {c.opened ? c.info?.name : 'unopened (will open it)'}
                </option>
              ))}
            </select>
          </Field>
          {coffee && !coffee.opened && <p className="text-xs text-ink-3">Saving this brew will open door {coffee.day}.</p>}
          <Field label="Title (optional)">
            <input className="input" value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Second try, finer" maxLength={80} />
          </Field>
        </section>

        <section className="card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="display text-xl">Recipe</h2>
            {recipes && recipes.length > 0 ? (
              <select
                className="input !w-auto !py-1.5 text-sm"
                value={d.recipeId ?? ''}
                onChange={(e) => applyRecipe(e.target.value ? Number(e.target.value) : null)}
                aria-label="Fill from a preset"
              >
                <option value="">Fill from preset…</option>
                {recipes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            ) : (
              <Link to="/profile" hash="recipes" className="text-xs font-semibold text-ink-2 underline underline-offset-4">
                Save presets in your profile
              </Link>
            )}
          </div>
          {guide && <FellowGuidePicker guide={guide} value={guideKind} onChange={(k) => applyGuide(k)} grinder={fellowGrinder} unit={unit} />}
          <div key={presetKey} className="space-y-4">
            <Field label="Equipment">
              <SuggestInput id="methods" value={d.method} onChange={(v) => set({ method: v })} options={catalog?.methods ?? []} placeholder="V60, Espresso, AeroPress…" required />
            </Field>
            <RatioInput doseG={d.doseG} ratio={d.ratio} method={d.method} onChange={(v) => set(v)} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Water temp">
                <TempInput tempC={d.tempC} unit={unit} onChange={(tempC) => set({ tempC })} />
              </Field>
              <Field label="Target time">
                <TimeInput seconds={d.targetTimeS} onChange={(targetTimeS) => set({ targetTimeS })} />
              </Field>
            </div>
          </div>
        </section>

        <section className="card space-y-4 p-5">
          <h2 className="display text-xl">The brew</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Actual time" hint={d.targetTimeS != null && d.actualTimeS != null ? `${d.actualTimeS - d.targetTimeS >= 0 ? '+' : ''}${d.actualTimeS - d.targetTimeS}s vs target` : 'm:ss'}>
              <TimeInput seconds={d.actualTimeS} onChange={(actualTimeS) => set({ actualTimeS })} />
            </Field>
            <Field label="Grind setting">
              <input className="input" value={d.grindSetting} onChange={(e) => set({ grindSetting: e.target.value })} placeholder="e.g. 4.2 or 22 clicks" maxLength={40} />
            </Field>
            <Field label="Grinder">
              <select
                className="input"
                value={d.grinderId ?? ''}
                onChange={(e) => {
                  const id = e.target.value ? Number(e.target.value) : null
                  const g = grinders?.find((x) => x.id === id)
                  const burrset = g?.burrsets[0] ?? ''
                  set({ grinderId: id, burrset })
                  refreshGuideGrind(g?.model, burrset)
                }}
              >
                <option value="">{grinders?.length ? 'No grinder' : 'Add grinders in your profile'}</option>
                {grinders?.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nickname ? `${g.nickname} (${g.model})` : g.model}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Burrs">
              {grinder && grinder.burrsets.length > 1 ? (
                <select
                  className="input"
                  value={d.burrset}
                  onChange={(e) => {
                    set({ burrset: e.target.value })
                    refreshGuideGrind(grinder.model, e.target.value)
                  }}
                >
                  {grinder.burrsets.map((b) => (
                    <option key={b}>{b}</option>
                  ))}
                </select>
              ) : (
                <input
                  className="input"
                  value={d.burrset}
                  onChange={(e) => {
                    set({ burrset: e.target.value })
                    refreshGuideGrind(grinder?.model, e.target.value)
                  }}
                  placeholder={grinder ? 'Stock' : '—'}
                  disabled={!grinder}
                />
              )}
            </Field>
          </div>
        </section>

        <section className="card space-y-4 p-5">
          <div>
            <h2 className="display text-xl">Flavor</h2>
            <p className="mt-1 text-sm text-ink-2">What did you taste?</p>
          </div>
          <FlavorPicker value={d.descriptors} onChange={(descriptors) => set({ descriptors })} groups={catalog?.flavors ?? []} />
          <Field label="Notes">
            <textarea className="input min-h-24" value={d.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Tasting notes, pour schedule, what you'd change…" maxLength={4000} />
          </Field>
        </section>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <section className="card space-y-5 p-5">
          <div>
            <span className="label">Your rating</span>
            <StarInput value={d.rating} onChange={(rating) => set({ rating })} />
          </div>
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="label mb-0">Visible to</span>
              <Segmented<Visibility>
                label="Visible to"
                value={d.visibility}
                onChange={(visibility) => set({ visibility })}
                options={visibilityOptions}
              />
            </div>
            <p className="mt-1.5 text-xs text-ink-3">{visibilityHint[d.visibility]}</p>
          </div>
          <Toggle
            checked={d.excludeFromGlobal}
            onChange={(excludeFromGlobal) => set({ excludeFromGlobal })}
            label="Exclude from ratings"
            hint="Keep this rating and its flavors out of the community and group averages (e.g. a botched brew)."
          />
          <div className="border-t border-line pt-4 text-xs text-ink-3">
            {d.ratio != null && d.method && (
              <p>
                {d.method} · {formatRatio({ ...d, ratio: d.ratio })} · {formatTemp(d.tempC, unit)} · {formatTime(d.actualTimeS)}
              </p>
            )}
          </div>
          <ErrorText error={save.error ?? del.error} />
          <button className="btn btn-accent w-full" disabled={save.isPending || !!missing} title={missing ?? undefined}>
            {save.isPending ? 'Saving…' : brewId ? 'Save changes' : 'Log brew'}
          </button>
          {missing && <p className="text-center text-xs text-ink-3">{missing}</p>}
          {brewId && (
            <button
              type="button"
              className="btn btn-danger w-full"
              disabled={del.isPending}
              onClick={() => del.mutate(undefined, { onSuccess: () => navigate({ to: '/brews' }) })}
            >
              <Trash2 size={15} /> Delete brew
            </button>
          )}
        </section>
      </aside>
    </form>
  )
}

export function NewBrewPage() {
  const { coffeeId } = newRoute.useSearch()
  const { isPending } = useQuery(coffeesQuery())
  const { data: me } = useQuery(meQuery)
  if (isPending || !me) return <Spinner />
  return (
    <>
      <BackLink />
      <PageHeader eyebrow="New brew" title="Log a brew" />
      <BrewForm initial={emptyDraft(coffeeId, me.defaultVisibility)} />
    </>
  )
}

export function EditBrewPage() {
  const { brewId } = editRoute.useParams()
  const { data, isPending, error } = useQuery(brewQuery(brewId))
  if (isPending) return <Spinner />
  if (error) return <ErrorText error={error} />
  if (!data.mine) return <ErrorText error="You can only edit your own brews." />
  return (
    <>
      <BackLink />
      <PageHeader eyebrow={`Day ${data.coffeeDay}${data.coffeeName ? ` · ${data.coffeeName}` : ''}`} title="Edit brew" />
      <BrewForm key={data.id} initial={fromBrew(data)} brewId={data.id} />
    </>
  )
}

function BackLink() {
  return (
    <button onClick={() => history.back()} className="mb-6 inline-flex items-center gap-1 text-sm font-semibold text-ink-2 hover:text-ink">
      <ArrowLeft size={16} /> Back
    </button>
  )
}
