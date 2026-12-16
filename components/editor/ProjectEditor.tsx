'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { calculateProject, saveProject } from '@/app/actions/projects'
import type { ProjectDoc } from '@/lib/engine/types.ts'
import type { EstimateOutcome } from '@/lib/estimate-service'
import { Button } from '@/components/ui/button'
import { Badge, EmptyState, Notice } from '@/components/ui/notice'
import { TabList } from '@/components/ui/tabs'
import { formatDateTime } from '@/components/ui/format'
import CutPlans from '@/components/results/CutPlans'
import EstimateSummary from '@/components/results/EstimateSummary'
import FabricRolls from '@/components/results/FabricRolls'
import OffcutLog from '@/components/results/OffcutLog'
import SalesPurchase from '@/components/results/SalesPurchase'
import ColorlineMaster from './ColorlineMaster'
import Downloads from './Downloads'
import FabricMaster from './FabricMaster'
import { useUnsavedGuard } from './useUnsavedGuard'
import WallsTab from './WallsTab'

type Tab = 'walls' | 'masters' | 'estimate' | 'cutplans' | 'sales' | 'offcuts' | 'fabric'
const RESULT_TABS: ReadonlySet<Tab> = new Set(['estimate', 'cutplans', 'sales', 'offcuts', 'fabric'])

interface ProjectInfo {
  id: string
  name: string
  location: string
  version: number
  updatedAt: string
  updatedBy: string
}

export default function ProjectEditor({
  project,
  initialDoc,
  initialOutcome,
  readOnly,
}: {
  project: ProjectInfo
  initialDoc: ProjectDoc
  initialOutcome: EstimateOutcome | null
  readOnly: boolean
}) {
  const [doc, setDoc] = useState(initialDoc)
  const [name, setName] = useState(project.name)
  const [location, setLocation] = useState(project.location)
  const [version, setVersion] = useState(project.version)
  const [savedAt, setSavedAt] = useState({ at: project.updatedAt, by: project.updatedBy })
  const [dirty, setDirty] = useState(false)
  const [saveError, setSaveError] = useState<{ message: string; conflict: boolean } | null>(null)
  const [saving, startSaving] = useTransition()

  // Each change to the walls or masters bumps the revision; an estimate is current when made from the latest one.
  const [revision, setRevision] = useState(0)
  const [outcome, setOutcome] = useState<{ value: EstimateOutcome; revision: number } | null>(
    initialOutcome ? { value: initialOutcome, revision: 0 } : null,
  )
  const [calculating, startCalculating] = useTransition()
  const [calcError, setCalcError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('walls')

  const current = outcome !== null && outcome.revision === revision
  const view = current && outcome.value.ok ? outcome.value.view : null

  useUnsavedGuard(dirty && !readOnly)

  // Counts every edit, so a save only clears "unsaved" if nothing changed while it was in flight.
  const edits = useRef(0)
  function markDirty() {
    edits.current += 1
    setDirty(true)
  }

  function changeDoc(next: ProjectDoc) {
    setDoc(next)
    markDirty()
    setRevision((r) => r + 1)
  }

  const save = useCallback(() => {
    if (readOnly || saving) return
    setSaveError(null)
    const at = edits.current
    startSaving(async () => {
      const result = await saveProject({ id: project.id, version, name, location, doc })
      if (!result.ok) {
        setSaveError({ message: result.error, conflict: !!result.conflict })
        return
      }
      setVersion(result.version)
      setSavedAt({ at: result.updatedAt, by: 'you' })
      if (edits.current === at) setDirty(false)
    })
  }, [readOnly, saving, project.id, version, name, location, doc])

  const calculate = useCallback(() => {
    const rev = revision
    const snapshot = doc
    setCalcError(null)
    startCalculating(async () => {
      const result = await calculateProject(snapshot)
      if (!result.ok) {
        setCalcError(result.error)
        return
      }
      setOutcome({ value: result.outcome, revision: rev })
    })
  }, [doc, revision])

  // Ctrl/Cmd+S saves, as in a desktop app.
  const saveRef = useRef(save)
  useEffect(() => {
    saveRef.current = save
  }, [save])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        saveRef.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function openTab(next: Tab) {
    setTab(next)
    if (RESULT_TABS.has(next) && !current && doc.walls.length > 0 && !calculating) calculate()
  }

  const tabs = [
    { id: 'walls' as const, label: `Walls (${doc.walls.length})` },
    { id: 'masters' as const, label: 'Colours & fabrics' },
    { id: 'estimate' as const, label: 'Estimate' },
    { id: 'cutplans' as const, label: 'Sheet cut plans' },
    { id: 'sales' as const, label: 'Sales & purchase' },
    { id: 'offcuts' as const, label: 'Offcut log' },
    { id: 'fabric' as const, label: 'Fabric rolls' },
  ]

  const nameInvalid = !name.trim()

  return (
    <div>
      <header className="border-b border-senses-gray-100 bg-white px-4 pt-5 sm:px-8">
        <nav aria-label="Breadcrumb" className="text-sm text-senses-gray-500">
          <Link href="/" className="hover:text-senses-black hover:underline">
            Projects
          </Link>
          <span aria-hidden="true"> / </span>
          <span className="text-senses-gray-700">{name || 'Untitled'}</span>
        </nav>

        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            {readOnly ? (
              <>
                <h1 className="text-3xl font-bold">{name}</h1>
                <p className="text-senses-gray-600">{location || 'Location not specified'}</p>
              </>
            ) : (
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <h1 className="sr-only">{name || 'Untitled project'}</h1>
                <label className="min-w-0 flex-[2_1_18rem]">
                  <span className="sr-only">Project name</span>
                  <input
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value)
                      markDirty()
                    }}
                    maxLength={200}
                    aria-invalid={nameInvalid}
                    placeholder="Project name"
                    className="w-full border-b border-transparent bg-transparent py-0.5 text-3xl font-bold hover:border-senses-gray-200 focus:border-senses-black focus:outline-none"
                  />
                </label>
                <label className="min-w-0 flex-[1_1_12rem]">
                  <span className="sr-only">Location</span>
                  <input
                    value={location}
                    onChange={(e) => {
                      setLocation(e.target.value)
                      markDirty()
                    }}
                    maxLength={200}
                    placeholder="Add location"
                    className="w-full border-b border-transparent bg-transparent py-1 text-lg text-senses-gray-700 hover:border-senses-gray-200 focus:border-senses-black focus:outline-none sm:mt-2"
                  />
                </label>
              </div>
            )}
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-senses-gray-500" aria-live="polite">
              {readOnly && <Badge>View only</Badge>}
              {dirty ? (
                <Badge tone="yellow">Unsaved changes</Badge>
              ) : (
                <span>
                  Saved {formatDateTime(savedAt.at)} by {savedAt.by}
                </span>
              )}
              <span aria-hidden="true">·</span>
              {doc.walls.length === 0 ? (
                <span>No walls yet</span>
              ) : calculating ? (
                <span>Calculating…</span>
              ) : current ? (
                <Badge tone="ok">Estimate up to date</Badge>
              ) : (
                <Badge>Estimate out of date</Badge>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="accent"
              onClick={() => {
                calculate()
                if (!RESULT_TABS.has(tab)) setTab('estimate')
              }}
              disabled={calculating || doc.walls.length === 0}
            >
              {calculating ? 'Calculating…' : 'Calculate'}
            </Button>
            <Downloads projectId={project.id} dirty={dirty} />
            {!readOnly && (
              <Button onClick={save} disabled={saving || !dirty || nameInvalid} title="Ctrl+S">
                {saving ? 'Saving…' : 'Save'}
              </Button>
            )}
          </div>
        </div>

        {saveError && (
          <Notice tone="error" className="mt-3">
            {saveError.message}{' '}
            {saveError.conflict && (
              <button type="button" onClick={() => window.location.reload()} className="font-semibold underline">
                Reload the latest version
              </button>
            )}
          </Notice>
        )}

        <div className="mt-4">
          <TabList label="Project sections" tabs={tabs} value={tab} onChange={openTab} idPrefix="project" />
        </div>
      </header>

      <div
        role="tabpanel"
        id="project-panel"
        aria-labelledby={`project-tab-${tab}`}
        tabIndex={0}
        className="px-4 py-6 focus:outline-none sm:px-8"
      >
        {tab === 'walls' && (
          <WallsTab
            doc={doc}
            readOnly={readOnly}
            results={view?.walls ?? null}
            onChange={changeDoc}
            onOpenMasters={() => setTab('masters')}
          />
        )}
        {tab === 'masters' && (
          <div className="space-y-6">
            <ColorlineMaster doc={doc} readOnly={readOnly} onChange={changeDoc} />
            <FabricMaster doc={doc} readOnly={readOnly} onChange={changeDoc} />
          </div>
        )}
        {RESULT_TABS.has(tab) && (
          <Results
            tab={tab}
            doc={doc}
            name={name}
            location={location}
            outcome={outcome?.value ?? null}
            current={current}
            calculating={calculating}
            calcError={calcError}
            onCalculate={calculate}
            onAddWalls={() => setTab('walls')}
          />
        )}
      </div>
    </div>
  )
}

function Results({
  tab,
  doc,
  name,
  location,
  outcome,
  current,
  calculating,
  calcError,
  onCalculate,
  onAddWalls,
}: {
  tab: Tab
  doc: ProjectDoc
  name: string
  location: string
  outcome: EstimateOutcome | null
  current: boolean
  calculating: boolean
  calcError: string | null
  onCalculate: () => void
  onAddWalls: () => void
}) {
  if (doc.walls.length === 0) {
    return (
      <EmptyState title="Nothing to estimate yet" action={<Button onClick={onAddWalls}>Add walls</Button>}>
        Add at least one wall, then calculate.
      </EmptyState>
    )
  }
  if (calcError) return <Notice tone="error">{calcError}</Notice>
  if (!outcome) {
    return (
      <div role="status" aria-busy="true" className="space-y-3">
        <span className="sr-only">Calculating the estimate…</span>
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-16 animate-pulse bg-senses-gray-50" />
        ))}
      </div>
    )
  }

  const stale = !current && (
    <Notice tone="warning" className="mb-4">
      {calculating ? 'Recalculating with your latest changes…' : 'The walls or masters changed since this estimate.'}{' '}
      {!calculating && (
        <button type="button" onClick={onCalculate} className="font-semibold underline">
          Recalculate
        </button>
      )}
    </Notice>
  )

  if (!outcome.ok) {
    return (
      <>
        {stale}
        <Notice tone="error">Calculation failed: {outcome.error}</Notice>
      </>
    )
  }

  const view = outcome.view
  return (
    <div className={!current ? 'opacity-90' : ''}>
      {stale}
      {tab === 'estimate' && <EstimateSummary view={view} projectName={name} location={location} />}
      {tab === 'cutplans' && <CutPlans pools={view.pools} />}
      {tab === 'sales' && <SalesPurchase view={view} />}
      {tab === 'offcuts' && <OffcutLog log={view.reuseLog} />}
      {tab === 'fabric' && <FabricRolls rolls={view.fabric} />}
    </div>
  )
}
