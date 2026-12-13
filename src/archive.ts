import { createWorld } from './sim'
import { campaignSummary, compare, type Comparison } from './campaignHistory'
import ascensionScenario from '../scenarios/Votive-Ascension.json?url'
import districtScenario from '../scenarios/Votive-Districts.json?url'
import convergenceScenario from '../scenarios/Votive-Convergence.json?url'
import type { World } from './model'
import { esc } from './ui'
import { bytes, decodeSnapshot, encodeSnapshot, inspectSnapshot, maxBytes, playable } from './snapshot'

let comparing: { label:string; summary:Comparison }[]=[]
export interface Summary {
  comparison?: Comparison
  original?: boolean
  checkpoint?: string
  id: string
  name: string
  color: string
  tick: number
  time: number
  bytes: number
  rev: number
  version: number
  manual: boolean
}
export interface Loaded {
  slot: string
  world: World
  view: any
  readOnly: boolean
}
type Entry = { id: string; rev: number; time: number; manual: boolean; checkpoint?: true; text: string; hash: number }
type Session = {
  id: string
  head: number
  locked: Promise<boolean>
  unlock?: () => void
  writes: Promise<void>
}
const storeName = 'snapshots'
const lockedMessage = 'Another tab owns this world. Close it and reopen Saved Worlds to resume.'
// Only playable worlds are eligible for Continue. Older saves stay in place and can be exported.
export const worlds: Summary[] = []
const legacy: Summary[] = []
let versions: Summary[] = []
let db: IDBDatabase | undefined
let active: Session | undefined
let failure = '',
  skipped = 0,
  quota = ''

function message(e: unknown) {
  if (e instanceof Error && e.name === 'QuotaExceededError')
    return 'Storage full. Export your world before leaving.'
  return e instanceof Error ? e.message : String(e)
}
function checksum(s: string) {
  let hash = 2166136261
  for (let i = 0; i < s.length; i++) hash = Math.imul(hash ^ s.charCodeAt(i), 16777619)
  return hash >>> 0
}
function verify(entry: Entry) {
  if (
    !entry ||
    typeof entry.text !== 'string' ||
    entry.hash !== checksum(entry.text) ||
    !/^[a-zA-Z0-9-]+$/.test(entry.id) ||
    !Number.isSafeInteger(entry.rev) ||
    !Number.isSafeInteger(entry.time)
  )
    throw new Error('Unreadable snapshot. Choose an earlier copy.')
  return inspectSnapshot(entry.text)
}
function checkpointTitle(w: World) {
  const { age, work } = w.factions.p
  if (work?.wonAt !== undefined) return 'The Great Work'
  if (work?.synced) return 'Convergence · ' + work.installed.length + ' installed'
  if (age === 2) return work?.cycle ? 'Synchronization' : 'Awakening'
  return work?.blueprint ? 'First Light' : 'First Offering'
}

function summary(entry: Entry, w: ReturnType<typeof inspectSnapshot>['world']): Summary {
  const p = w.version === 4 ? w.factions.p : w
  return {
    comparison:w.version===4?campaignSummary(w):undefined,
    id: entry.id,
    rev: entry.rev,
    time: entry.time,
    manual: entry.manual,
    checkpoint: entry.checkpoint && w.version === 4 ? checkpointTitle(w) : undefined,
    // Retain the original bytes of the last pre-Great Work snapshot even after rotation.
    original: w.version === 4 && (JSON.parse(entry.text).world.revision ?? 0) < 6,
    bytes: bytes(entry.text),
    name: p.name || w.seed,
    color: p.color,
    version: w.version,
    tick: w.tick,
  }
}
function rebuild() {
  versions.sort((a, b) => b.time - a.time || b.rev - a.rev)
  const newest = new Map<string, Summary>()
  for (const v of versions) if (!newest.has(v.id) || newest.get(v.id)!.rev < v.rev) newest.set(v.id, v)
  worlds.length = legacy.length = 0
  for (const save of newest.values()) (save.version === 4 ? worlds : legacy).push(save)
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (db) return resolve(db)
    const request = indexedDB.open('Votive', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: ['id', 'rev'] })
    request.onsuccess = () => {
      const connection = (db = request.result)
      connection.onversionchange = () => {
        connection.close()
        db = undefined
      }
      resolve(connection)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Close older Votive tabs to finish opening storage.'))
  })
}
function read<T>(query: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const request = query(db!.transaction(storeName).objectStore(storeName))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
function estimate() {
  void globalThis.navigator?.storage
    ?.estimate?.()
    .then(({ usage, quota: limit }) => {
      if (limit && usage !== undefined)
        quota = formatSize(usage) + ' of ' + formatSize(limit) + ' used by this site'
    })
    .catch(() => {})
}

export async function initArchive() {
  try {
    await active?.writes
    await openDatabase()
    // Validate one file at a time, including earlier copies. A corrupt head
    // never hides the last good save or makes other worlds inaccessible.
    const valid: Summary[] = []
    let rejected = 0
    await new Promise<void>((resolve, reject) => {
      const cursor = db!.transaction(storeName).objectStore(storeName).openCursor()
      cursor.onerror = () => reject(cursor.error)
      cursor.onsuccess = () => {
        if (!cursor.result) return resolve()
        const entry: Entry = cursor.result.value
        try {
          valid.push(summary(entry, verify(entry).world))
        } catch {
          rejected++
        }
        cursor.result.continue()
      }
    })
    skipped = rejected
    versions = valid
    rebuild()
    estimate()
  } catch (e) {
    failure = 'Local storage unavailable. ' + message(e)
  }
}

function session(id: string, head: number): Session {
  const state: Session = { id, head, locked: Promise.resolve(true), writes: Promise.resolve() }
  const locks = globalThis.navigator?.locks
  // Older engines still have the atomic expected-revision guard below.
  if (locks)
    state.locked = new Promise<boolean>((resolve) => {
      void locks
        .request('votive:' + id, { ifAvailable: true }, (lock) => {
          if (!lock) {
            resolve(false)
            return
          }
          return new Promise<void>((release) => {
            state.unlock = release
            resolve(true)
          })
        })
        .catch(() => resolve(false))
    })
  return state
}

function close(s?: Session) {
  if (s) void Promise.all([s.writes, s.locked]).then(() => s.unlock?.())
}
export function releaseWorld() {
  close(active)
  active = undefined
}
function randomSlot() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join('-')
}
export function newSlot() {
  releaseWorld()
  active = session(randomSlot(), 0)
  return active.id
}

// Compare and write within one transaction. Read back the new bytes before trimming
// older revisions. On any error IndexedDB rolls back all changes, including deletes.
function commit(state: Session, row: Entry) {
  return new Promise<number[]>((resolve, reject) => {
    const tx = db!.transaction(storeName, 'readwrite')
    const target = tx.objectStore(storeName)
    const existing = target.getAllKeys(IDBKeyRange.bound([row.id, 0], [row.id, Number.MAX_SAFE_INTEGER]))
    const remove: number[] = []
    let cause: Error
    tx.oncomplete = () => resolve(remove)
    tx.onabort = () => reject(cause || tx.error || new Error('Write interrupted.'))
    existing.onsuccess = () => {
      const keys = existing.result as [string, number][]
      if ((keys.at(-1)?.[1] ?? 0) !== state.head) {
        cause = new Error('Newer save in another tab. Export this session or reopen Saved Worlds.')
        tx.abort()
        return
      }
      target.add(row)
      const check = target.get([row.id, row.rev])
      check.onsuccess = () => {
        const stored: Entry = check.result
        if (!stored || stored.text !== row.text || stored.hash !== checksum(row.text)) {
          cause = new Error('Save verification failed. Previous copy kept.')
          tx.abort()
          return
        }
        // Retrying a scenario should still be possible after normal saves rotate.
        // Keep three bookmarks independently from the two manual and three auto slots.
        const previous = versions
          .filter((v) => v.id === row.id && v.version === 4 && v.manual === row.manual &&
            !!v.checkpoint === !!row.checkpoint)
          .sort((a, b) => b.rev - a.rev)
        const original = versions.find(v => v.id === row.id && v.original)
        for (const old of previous.slice(row.manual && !row.checkpoint ? 1 : 2)) {
          if (old === original) continue
          remove.push(old.rev)
          target.delete([row.id, old.rev])
        }
      }
    }
  })
}

async function write(state: Session, world: World, view: any, manual: boolean, checkpoint?: true) {
  // Capture now, never after an asynchronous frame or a wait for another save.
  const text = encodeSnapshot(world, view)
  const row: Entry = { id: state.id, time: Date.now(), text, hash: checksum(text), manual, checkpoint, rev: 0 }
  const info = summary(row, world)
  const job = state.writes.then(async () => {
    if (!(await state.locked)) throw new Error(lockedMessage)
    if (!db) await openDatabase()
    info.rev = row.rev = state.head + 1
    const removed = await commit(state, row)
    state.head = row.rev
    versions = versions.filter((v) => v.id !== row.id || !removed.includes(v.rev))
    versions.unshift(info)
    rebuild()
    estimate()
    return info
  })
  state.writes = job.then(
    () => {},
    () => {},
  )
  return job
}
export async function saveWorld(
  slot: string, world: World, view: any = {}, manual = false, { checkpoint }: { checkpoint?: true } = {},
) {
  try {
    if (active?.id !== slot) throw new Error('Reopen this world to save it.')
    const info = await write(active, world, view, manual || !!checkpoint, checkpoint)
    failure = ''
    return info
  } catch (e) {
    failure = 'Save failed. ' + message(e)
    throw new Error(failure)
  }
}

export function saveCheckpoint(slot: string, world: World, view: any = {}) {
  return saveWorld(slot, world, view, true, { checkpoint: true })
}

async function fork(world: World, view: any): Promise<Loaded> {
  const fresh = session(randomSlot(), 0)
  try {
    await write(fresh, world, view, true)
    releaseWorld()
    active = fresh
    failure = ''
    return { slot: fresh.id, world, view, readOnly: false }
  } catch (e) {
    close(fresh)
    throw e
  }
}
async function getEntry(id: string, rev?: number) {
  if (!db) await openDatabase()
  const index = rev ?? worlds.find((m) => m.id === id)?.rev ?? legacy.find((m) => m.id === id)?.rev
  if (!index) throw new Error('Choose a valid save.')
  const entry: Entry = await read((s) => s.get([id, index]))
  return { entry, data: verify(entry) }
}
export async function loadWorld(id: string, rev?: number): Promise<Loaded> {
  try {
    await active?.writes
    // Continue and Open follow the latest verified revision, even when the
    // title screen was already open as the previous writer saved and left.
    if (rev === undefined) await initArchive()
    const { entry, data } = await getEntry(id, rev)
    const { world, view } = playable(data)
    const keys = await read((s) => s.getAllKeys(IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])))
    // Restore older copies into separate worlds. Preserve all later progress.
    if ((keys.at(-1) as [string, number])[1] !== entry.rev) return await fork(world, view)
    if (!active || active.id !== id || !(await active.locked)) {
      releaseWorld()
      active = session(id, entry.rev)
    }
    const readOnly = !(await active.locked) || active.head !== entry.rev
    failure = readOnly ? lockedMessage : ''
    return { slot: id, world, view, readOnly }
  } catch (e) {
    failure = message(e)
    await initArchive()
    throw e
  }
}

function download(text: string, tick: number) {
  const href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = href
  a.download = 'votive-' + tick + '.json'
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 60000)
}
export function exportWorld(world: World, view: any = {}) {
  download(encodeSnapshot(world, view), world.tick)
}
function pickFile() {
  return new Promise<File | undefined>((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.onchange = () => resolve(input.files?.[0])
    input.oncancel = () => resolve(undefined)
    input.click()
  })
}
export async function archiveAction(
  action: string,
  beforeSwitch?: () => Promise<boolean>,
): Promise<Loaded | undefined> {
  const [op, id, rev] = action.split(':')
  try {
    if (op === 'compare') {
      const selected=versions.find(v=>v.id===id&&v.rev===Number(rev))
      if (!selected?.comparison) return
      if(comparing.length===2) comparing=[]
      comparing.push({label:selected.name+' · tick '+selected.tick,summary:selected.comparison})
      return
    }
    if (op==='clearComparison') { comparing=[]; return }
    if (op==='replay') {
      const {world}=playable((await getEntry(id,Number(rev))).data)
      if(beforeSwitch && !(await beforeSwitch())) return
      const {name,color}=world.factions.p
      return await fork(createWorld({seed:world.seed,name,color}),{})
    }
    if (op === 'load') {
      // Capture the selected revision first. Saving the active session can
      // otherwise rotate the selected backup out of its three-copy window.
      const copy = rev ? playable((await getEntry(id, Number(rev))).data) : undefined
      if (beforeSwitch && !(await beforeSwitch())) return
      if (copy) return await fork(copy.world, copy.view)
      return await loadWorld(id)
    }
    if (op === 'export') {
      const { entry, data } = await getEntry(id, Number(rev))
      download(entry.text, data.world.tick)
    }
    if (op === 'scenario') {
      const [url, name] = id === 'gift' ? [ascensionScenario, 'Ascension']
        : id === 'test' ? [districtScenario, 'Districts'] : [convergenceScenario, 'Convergence']
      const sample = await fetch(url)
      if (!sample.ok) throw new Error('This chapter could not be loaded. Try again when connected.')
      const { world, view } = decodeSnapshot(await sample.text())
      if (beforeSwitch && !(await beforeSwitch())) return
      world.factions.p.name = name
      return await fork(world, view)
    }
    if (op === 'import') {
      const file = await pickFile()
      if (!file) return
      if (file.size > maxBytes) throw new Error('Choose a save under 32 MiB.')
      const { world, view } = decodeSnapshot(await file.text())
      if (beforeSwitch && !(await beforeSwitch())) return
      return await fork(world, view)
    }
  } catch (e) {
    failure = message(e)
    throw e
  }
}

function formatSize(n: number) {
  return n < 1048576 ? Math.ceil(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB'
}
function revision(s: Summary, older = false) {
  const stamp = new Date(s.time).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const dest = s.id + ':' + s.rev
  // An explicit revision always goes through archiveAction's fork path, even
  // when the checkpoint is also the latest revision of the current world.
  const open = !older ? `<button data-archive="load:${s.id}">Open</button>` : ''
  const retry = s.checkpoint || older
    ? `<button data-archive="load:${dest}">${s.checkpoint ? 'Retry checkpoint' : 'Restore copy'}</button>`
    : ''
  const elapsed = Math.floor(s.tick / 1200) + 'm ' + Math.floor((s.tick % 1200) / 20) + 's'
  return `<div style="color:var(--muted,#a9b5c7);font-size:.89em;margin:6px 0;line-height:1.6">
    ${s.original ? 'Before the Great Work' : s.checkpoint ? 'Checkpoint · ' + esc(s.checkpoint) : s.manual ? 'Manual' : 'Auto'} · ${esc(stamp)} · ${formatSize(s.bytes)}<br>
    ${elapsed} played · Tick ${s.tick}</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      ${s.version === 4 ? open + retry : `<small>Version ${s.version}</small>`}
      ${s.comparison?`<button data-archive="compare:${dest}">Compare</button><button data-archive="replay:${dest}">Replay same seed</button>`:''}
      <button data-archive="export:${dest}">Export</button>
    </div>`
}
function listWorlds(items: Summary[], activeSlot?: string) {
  return items
    .map((s) => {
      const copies = versions.filter((v) => v.id === s.id && v.rev !== s.rev)
      const checkpoints = copies.filter((v) => v.checkpoint)
      const older = copies.filter((v) => !v.checkpoint)
      return `<section style="padding:16px 0;border-top:1px solid #344050;overflow-wrap:anywhere">
      <strong><span style="color:${s.color}">●</span> ${esc(s.name)}</strong>${s.id === activeSlot ? ' · Current' : ''}
      ${revision(s)}
      ${checkpoints.length || s.checkpoint
        ? '<p><small>The last three checkpoints are kept separately. Each retry creates a new world.</small></p>'
        : ''}
      ${checkpoints.map((v) => revision(v, true)).join('')}
      ${
        older.length
          ? `<details><summary style="cursor:pointer;line-height:44px">Earlier saves (${older.length})</summary>
        ${s.version === 4 ? '<small>Restoring creates a separate world.</small>' : ''}
        ${older.map((v) => revision(v, true)).join('')}
      </details>`
          : ''
      }
    </section>`
    })
    .join('')
}
export function archivePanel(activeSlot?: string) {
  const list = listWorlds(worlds, activeSlot)
  const older = legacy.length
    ? `<h3>Earlier versions</h3>
       <p>These worlds use the previous progression system. Export a copy to play in the original version.</p>
       ${listWorlds(legacy)}`
    : ''
  return `${failure ? `<p role="alert">${esc(failure)}</p>` : ''}
    ${skipped ? `<p role="alert">${skipped} unreadable ${skipped === 1 ? 'copy' : 'copies'} kept in storage. Opening a surviving earlier save creates a new world.</p>` : ''}
    <div style="display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin:12px 0">
      <button data-archive="import">Import world</button><small>Creates a new slot</small>
    </div>
    <p><small>Saved in this browser. Export a copy to move devices.${quota ? '<br>' + quota : ''}</small></p>
    <details id="scenarios" class="scenarios"><summary>Try a chapter</summary>
      <p>These positions come from one uninterrupted settlement. Each opens a separate world.</p>
      <div class="row"><button data-archive="scenario:gift">Ascension</button><small>Open Goals to choose your permanent gift.</small></div>
      <div class="row"><button data-archive="scenario:test">Districts</button><small>Tune the supply network and synchronize two districts.</small></div>
      <div class="row"><button data-archive="scenario:doctrine">Convergence</button><small>Choose a doctrine and finish the wonder with 25 supply lines.</small></div>
    </details>
    ${comparing.length?`<section id="comparison" aria-live="polite"><h3>Campaign comparison</h3>
      <p>${comparing.map(s=>esc(s.label)).join(' / ')}</p>
      ${comparing.length===1?'Choose Compare on another save from this seed.':compare(comparing[0].summary,comparing[1].summary)}
      <button data-archive="clearComparison">Clear comparison</button></section>`:''}
    ${list?'<small>Replay starts a new settlement with only your seed, name and color. Retry preserves the checkpoint in a new slot.</small>':''}
    ${list + older || '<p>No verified saves yet.</p>'}`
}
