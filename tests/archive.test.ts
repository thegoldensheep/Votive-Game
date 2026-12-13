import { initWork } from '../src/campaign'
import { populate } from '../src/regions'
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { spawn, type World } from '../src/model'
import { command, createWorld, step } from '../src/sim'
import {
  archiveAction,
  archivePanel,
  initArchive,
  loadWorld,
  newSlot,
  releaseWorld,
  saveCheckpoint,
  saveWorld,
  worlds,
} from '../src/archive'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'

function sample(): World {
  const w: World = {
    version: 4,
    revision: 14,
    seed: 'lighthouse',
    tick: 523,
    serial: 0,
    entities: {},
    events: [],
    factions: {
      p: {
        id: 'p',
        age: 1,
        name: 'Ilex',
        color: '#eea576',
        god: 'g',
        temple: 't',
        charge: 58.5,
        kindling: 0,
        autoSpawn: true,
        lastSpawn: 0,
        levels: { copper: 1, seats: 1, spawn: 2 },
        ponder: 'revelation',
        progress: { education: 34, revelation: 12, efficiency: 6, spawn: 25 },
      },
    },
  }
  const own = { owner: 'p', home: 't', x: 0, y: 0 }
  spawn(w, { ...own, kind: 'building', type: 'temple', id: 't' })
  spawn(w, {
    ...own,
    kind: 'building',
    type: 'hall',
    id: 'h',
    x: -90,
    project: 'education',
    fallback: 'science',
  })
  spawn(w, { ...own, kind: 'god', id: 'g', x: 30, task: { kind: 'survey', progress: 1, target: 'c' } })
  spawn(w, {
    kind: 'resource',
    id: 'i',
    x: 80,
    y: 0,
    type: 'O',
    seen: true,
    surveyed: true,
    stock: 7,
    cap: 20,
  })
  spawn(w, { kind: 'resource', id: 'c', x: -140, y: 0, type: 'C', seen: true, stock: 100, cap: 100 })
  spawn(w, {
    ...own,
    kind: 'dot',
    id: 'd',
    x: 11,
    inv: { O: 4 },
    task: { kind: 'mine', target: 'i', returning: true },
  })
  spawn(w, {
    ...own,
    kind: 'dot',
    id: 'f',
    name: 'Juniper',
    dotType: 'faith',
    level: 2,
    post: 't',
    seat: 5,
    seated: true,
  })
  spawn(w, { ...own, kind: 'dot', id: 's', dotType: 'scientist', post: 'h', seat: 1, seated: false })
  populate(w)
  initWork(w)
  return w
}
beforeEach(initArchive)
afterEach(releaseWorld)

it('checks versions, references, inventory, jobs, assignments and project progress before loading a world', () => {
  const text = encodeSnapshot(sample())
  for (const mutate of [
    (s: any) => (s.version = 5),
    (s: any) => (s.world.version = 42),
    (s: any) => (s.world.factions.p.temple = 'missing'),
    (s: any) => (s.world.entities.d.home = 'missing'),
    (s: any) => (s.world.entities.d.id = 'g'),
    (s: any) => (s.world.entities.d.inv = { O: -1 }),
    (s: any) => (s.world.entities.d.inv = { O: 1.5 }),
    (s: any) => (s.world.entities.d.inv = { wood: 1 }),
    (s: any) => (s.world.entities.d.inv = { N: 1 }),
    (s: any) => (s.world.entities.d.task = { kind: 'move', x: 12 }),
    (s: any) => (s.world.entities.i.surveyed = false),
    (s: any) => (s.world.entities.f.level = 5),
    (s: any) => (s.world.entities.s.post = 't'),
    (s: any) => (s.world.entities.f.seat = 6),
    (s: any) => (s.world.entities.f2 = { ...s.world.entities.f, id: 'f2' }),
    (s: any) => (s.world.entities.s.dotType = 'soldier'),
    (s: any) => (s.world.factions.p.charge = 125),
    (s: any) => (s.world.factions.p.levels.copper = 2),
    (s: any) => (s.world.factions.p.progress.education = 1e6),
    (s: any) => (s.world.entities.h.project = 'unknown'),
    (s: any) => (s.world.entities.h.fallback = 'shards'),
    (s: any) => (s.world.factions.p.age = 2),
    (s: any) => (s.world.factions.p.gift = 'gates'),
    (s: any) => (s.world.factions.p.gates = [{ entrance: { x: 20 } }]),
    (s: any) => (s.world.factions.p.encounter = { ruin: 'h', units: ['s'] }),
    (s: any) => (s.world.factions.p.cooldowns = { gate: -1 }),
    (s: any) => (s.world.entities.i.type = 'Fe'),
    (s: any) => (s.world.entities.t.inv = { Fe: 41 }),
    (s: any) => (s.world.entities.h.upgrading = true),
    (s: any) => (s.world.entities.h.branch = 'unknown'),
    (s: any) => (s.world.entities.s.training = { course: 'level', progress: -1 }),
    (s: any) => (s.world.entities.d.level = 3),
    (s: any) => (s.world.factions.p.ponder = 's'),
    (s: any) => (s.world.factions.p.autoSpawn = 'yes'),
    (s: any) => (s.world.factions.p.lastSpawn = 530),
    (s: any) => (s.world.entities.g.dead = 'false'),
  ]) {
    const data = JSON.parse(text)
    mutate(data)
    expect(() => decodeSnapshot(JSON.stringify(data))).toThrow()
  }
  expect(() => decodeSnapshot(text.replace('"view":{}', '"view":{"__proto__":{}}'))).toThrow()
  expect(() => decodeSnapshot(text.replace('"tick":523', '"tick":1e309'))).toThrow()
  expect(() => decodeSnapshot('["bad"]')).toThrow()
  expect(() => decodeSnapshot('{')).toThrow()
})

it('captures cargo, active tasks, individual levels, assignments and concurrent projects before asynchronous writes', async () => {
  const w = sample(),
    slot = newSlot(),
    view = { follow: 'd', camera: { x: 0, y: 0, z: 1.25 } }
  const original = structuredClone(w)
  const job = saveWorld(slot, w, view)
  w.tick++
  w.factions.p.progress.education++
  await job
  releaseWorld()
  const restored = await loadWorld(slot)
  expect(restored.world).toEqual(original)
  expect(restored.view).toEqual(view)
  expect(restored.readOnly).toBe(false)
})

it('resumes a real survey, then auto-spawns a worker at the same tick as uninterrupted play', () => {
  const w = createWorld({ seed: 'continuity' })
  // The processor completes two 8-second cycles while the god is away.
  spawn(w, {
    owner: 'p',
    home: w.factions.p.temple,
    kind: 'building',
    type: 'ironPlant',
    x: -60,
    y: 10,
    inv: { O: 8 },
  })
  const deposit = Object.values(w.entities).find((e) => e.type === 'O' && e.seen)!
  expect(command(w, 'autoSpawn', { enabled: true })).toBe('')
  expect(command(w, 'survey', { target: deposit.id })).toBe('')
  step(w, 20)
  expect(deposit.surveyed).toBe(false)
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  for (const timeline of [w, copy]) {
    step(timeline, 40)
    expect(timeline.entities[deposit.id].surveyed).toBe(true)
    expect(command(timeline, 'mine', { target: deposit.id })).toBe('')
    step(timeline, 300)
    expect(timeline.factions.p.lastSpawn).not.toBeNull()
  }
  expect(copy).toEqual(w)
  expect(decodeSnapshot(encodeSnapshot(copy)).world).toEqual(w)
})

it('retains Age II deliveries, study, storage, gates and expeditions across a save', () => {
  const w = sample()
  const f = w.factions.p
  f.age = 2
  f.gift = 'gates'
  f.autoSpawn = false
  f.autoIce = true
  f.gates = [{ entrance: { x: 55, y: 60 }, exit: { x: 230, y: 180 }, enabled: true, active: true }]
  f.cooldowns = { gate: 3000 }
  const own = { owner: 'p', home: 't', x: 0, y: 0 }
  const structure = (id: string, type: string) => spawn(w, { ...own, kind: 'building', id, type })
  const store = structure('store', 'storehouse')
  store.dedicated = 'Fe'
  store.inv = { Fe: 222 }
  const plant = structure('forge', 'ironPlant')
  Object.assign(plant, {
    order: { good: 'Cu', count: 2 },
    batch: 0.75,
    improvements: { transmute: 2 },
    inv: { Fe: 6 },
    upgrading: true,
    upgrade: 'yield',
    materials: { Cu: 2 },
    hasteUntil: 1200,
  })
  structure('school', 'workerSchool')
  spawn(w, {
    ...own,
    kind: 'dot',
    id: 'student',
    post: 'school',
    seat: 0,
    seated: true,
    training: { course: 'level', progress: 500, task: { kind: 'mine', target: 'i', manual: true } },
  })
  structure('post', 'station')
  spawn(w, { kind: 'landmark', type: 'ruin', id: 'ruin', seen: true, x: 205, y: 160, hp: 224 })
  spawn(w, {
    ...own,
    kind: 'dot',
    id: 'scout',
    dotType: 'military',
    post: 'post',
    seat: 0,
    patrol: { x: 300, y: 400 },
  })
  spawn(w, {
    ...own,
    kind: 'dot',
    id: 'guard',
    dotType: 'military',
    post: 'post',
    seat: 1,
    inBattle: true,
    hp: 81,
  })
  f.encounter = { ruin: 'ruin', units: ['guard'] }
  const text = encodeSnapshot(w, { plans: [{ type: 'autoIce', p: { enabled: false } }] })
  const copy = decodeSnapshot(text)
  expect(copy.world).toEqual(w)
  expect(copy.view.plans[0].type).toBe('autoIce')
  for (const mutate of [
    (e: any) => delete e.forge.materials,
    (e: any) => (e.forge.upgrade = 'seats'),
    (e: any) => (e.forge.improvements.yield = 3),
    (e: any) => (e.forge.improvements.seats = 1),
    (e: any) => (e.forge.order.count = -1),
    (e: any) => (e.forge.batch = 2),
    (e: any) => (e.store.pending = 'O'),
    (e: any) => (e.store.inv.Cu = 1),
    (e: any) => (e.store.inv.Fe = 241),
    (e: any) => delete e.scout.post,
    (e: any) => delete e.guard.inBattle,
    (e: any) => delete e.student.training,
    (e: any) => (e.student.training.course = 'craft'),
    (e: any) => (e.student.training.progress = 21600),
    (e: any) => (e.student.level = 4),
    (e: any) => (e.student.task = { kind: 'move', x: 55, y: 70 }),
    (e: any) => (e.student.training.task.target = 'missing'),
    (e: any) => (e.h.fallback = 'patrol'),
  ]) {
    const altered = JSON.parse(text)
    mutate(altered.world.entities)
    expect(() => decodeSnapshot(JSON.stringify(altered))).toThrow(/Invalid save/)
  }
  step(w, 60)
  step(copy.world, 60)
  expect(copy.world).toEqual(w)
})

it('sequences writes, rotates 3 autosaves independently from manual saves and forks old snapshots', async () => {
  const slot = newSlot()
  const jobs = []
  for (let i = 1; i <= 7; i++) jobs.push(saveWorld(slot, { ...sample(), tick: i }, {}, i === 1 || i === 4))
  const results = await Promise.all(jobs)
  expect(results.map((r) => r.rev)).toEqual([1, 2, 3, 4, 5, 6, 7])
  await initArchive()
  const panel = archivePanel(slot)
  for (const rev of [1, 4, 5, 6]) expect(panel).toContain('load:' + slot + ':' + rev)
  expect(panel).toContain('load:' + slot + '"')
  for (const rev of [2, 3]) expect(panel).not.toContain('load:' + slot + ':' + rev)
  const recovered = await loadWorld(slot, 1)
  expect(recovered.slot).not.toBe(slot)
  expect(recovered.world.tick).toBe(1)
  expect((await loadWorld(slot)).world.tick).toBe(7)
})

it('preserves scenario checkpoints separately and retries with the original orders in a new world', async () => {
  const slot = newSlot(), world = sample()
  const view = { camera: { x: 11, y: 31, z: 2 }, plans: [{ type: 'hold', p: {} }] }
  const capture = saveCheckpoint(slot, world, view)
  world.tick++
  view.plans.length = 0
  const mark = await capture
  expect(mark.manual).toBe(true)
  expect(mark.checkpoint).toBe('First Offering')
  for (let i = 0; i < 8; i++) await saveWorld(slot, { ...world, tick: 530 + i }, {}, i % 2 === 0)
  await initArchive()
  const panel = archivePanel(slot)
  expect(panel).toContain('Checkpoint · First Offering')
  expect(panel).toContain('load:' + slot + ':1">Retry checkpoint')
  for (const rev of [4, 5, 6, 7, 8]) {
    const link = 'load:' + slot + ':' + rev + '"'
    if (rev === 4) expect(panel).not.toContain(link)
    else expect(panel).toContain(link)
  }
  const retry = await archiveAction('load:' + slot + ':1')
  expect(retry?.slot).not.toBe(slot)
  expect(retry?.world.tick).toBe(523)
  expect(retry?.view.plans).toEqual([{ type: 'hold', p: {} }])
  expect(retry?.view.camera).toEqual(view.camera)
  expect((await loadWorld(slot)).world.tick).toBe(537)
})

it('rotates only verified checkpoints and forks even the newest checkpoint on Retry', async () => {
  const slot = newSlot(), world = sample()
  for (let tick = 600; tick < 604; tick++) await saveCheckpoint(slot, { ...world, tick })
  await expect(saveCheckpoint(slot, { ...world, tick: NaN })).rejects.toThrow('Save failed')
  await initArchive()
  const panel = archivePanel(slot)
  expect(panel).not.toContain('load:' + slot + ':1"')
  for (const rev of [2, 3, 4]) expect(panel).toContain('load:' + slot + ':' + rev + '">Retry checkpoint')
  expect(panel).toContain('load:' + slot + '">Open')
  const retry = await archiveAction('load:' + slot + ':4')
  expect(retry?.slot).not.toBe(slot)
  expect(retry?.world.tick).toBe(603)
  expect(worlds.find((s) => s.id === retry?.slot)?.checkpoint).toBeUndefined()
  expect(worlds.find((s) => s.id === slot)?.rev).toBe(4)
})

function externalWrite(slot: string, rev: number, text: string, hash = 0) {
  return new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('Votive', 1)
    req.onsuccess = () => {
      const tx = req.result.transaction('snapshots', 'readwrite')
      tx.objectStore('snapshots').put({ id: slot, rev, time: Date.now(), manual: false, text, hash })
      tx.oncomplete = () => {
        req.result.close()
        resolve()
      }
      tx.onabort = () => reject(tx.error)
    }
  })
}
it('keeps the last verified pre-migration copy through checkpoint and autosave rotation', async () => {
  const slot = 'before-scenario-bookmarks'
  const w = sample()
  w.revision = 5
  delete w.factions.p.work
  const text = JSON.stringify({ format: 'votive', version: 4, world: w, view: {} })
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  await externalWrite(slot, 1, text, hash >>> 0)
  const loaded = await loadWorld(slot)
  for (let i = 0; i < 4; i++) {
    await saveCheckpoint(slot, loaded.world)
    await saveWorld(slot, loaded.world)
  }
  await initArchive()
  const panel = archivePanel(slot)
  expect(panel).toContain('Before the Great Work')
  expect(panel).toContain('export:' + slot + ':1"')
  const original = await archiveAction('load:' + slot + ':1')
  expect(original?.slot).not.toBe(slot)
  expect(original?.world.factions.p.work?.quiet).toBe(true)
})

it('preserves previous saves if validation fails or a newer revision appears in another tab', async () => {
  const slot = newSlot(),
    w = sample()
  await saveWorld(slot, w)
  await expect(saveWorld(slot, { ...w, tick: NaN })).rejects.toThrow('Save failed')
  await externalWrite(slot, 2, 'bad write')
  await expect(saveWorld(slot, w)).rejects.toThrow('another tab')
  await initArchive()
  expect(worlds.find((s) => s.id === slot)?.rev).toBe(1)
  expect(archivePanel(slot)).toContain('unreadable')
  const recovered = await loadWorld(slot)
  expect(recovered.slot).not.toBe(slot)
  expect(recovered.world).toEqual(w)
})

it('keeps a recovery target even if saving the current session rotates it out', async () => {
  const slot = newSlot(),
    w = sample()
  for (let tick = 1; tick <= 3; tick++) await saveWorld(slot, { ...w, tick })
  const copy = await archiveAction('load:' + slot + ':1', async () => {
    await saveWorld(slot, { ...w, tick: 4 })
    return true
  })
  expect(copy?.world.tick).toBe(1)
  expect((await loadWorld(slot)).world.tick).toBe(4)
})

it.each([1, 2, 3])(
  'reserves version %i worlds for export, leaving Continue and restore for current worlds',
  async (version) => {
    const id = 'legacy-' + version
    const old = JSON.stringify({
      format: 'votive',
      version,
      world: {
        version,
        tick: 640,
        seed: 'original',
        factions: { p: { name: '<First Light>', color: '#112233' } },
      },
      view: {},
    })
    let hash = 2166136261
    for (let i = 0; i < old.length; i++) hash = Math.imul(hash ^ old.charCodeAt(i), 16777619)
    await externalWrite(id, 1, old, hash >>> 0)
    await externalWrite(id, 2, old, hash >>> 0)
    await initArchive()
    const panel = archivePanel()
    expect(panel).not.toContain('<First Light>')
    expect(panel).toContain('Earlier versions')
    expect(panel).toContain('export:' + id + ':1')
    expect(panel).toContain('export:' + id + ':2')
    expect(panel).not.toContain('load:' + id)
    expect(worlds.some((s) => s.id === id)).toBe(false)
    expect(() => decodeSnapshot(old)).toThrow(/earlier version/i)
    await expect(archiveAction('load:' + id + ':1')).rejects.toThrow(/earlier version/i)
    await expect(loadWorld(id)).rejects.toThrow(/earlier version/i)

    // Export must preserve the original file byte-for-byte, including legacy fields.
    const anchor = { click: vi.fn(), remove: vi.fn() }
    const url = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
    vi.stubGlobal('document', { createElement: () => anchor, body: { append: vi.fn() } })
    try {
      await archiveAction('export:' + id + ':2')
      expect(anchor.click).toHaveBeenCalledOnce()
      expect(await (url.mock.calls[0][0] as Blob).text()).toBe(old)
    } finally {
      vi.unstubAllGlobals()
      url.mockRestore()
    }
  },
)

it('D49 N45 · compares two immutable revisions and replays without inheriting orders, debt or totals', async () => {
  const id=newSlot()
  const w=createWorld({seed:'first-light'})
  step(w,200)
  await saveCheckpoint(id,w)
  step(w,200)
  await saveWorld(id,w)
  await initArchive()
  await archiveAction('compare:'+id+':1')
  expect(archivePanel(id)).toContain('Choose Compare')
  await archiveAction('compare:'+id+':2')
  expect(archivePanel(id)).toContain('campaign-comparison')
  const saved=await archiveAction('load:'+id+':1')
  expect(saved?.world.tick).toBe(200)
  expect(saved?.slot).not.toBe(id)
  const replay=await archiveAction('replay:'+id+':2')
  expect(replay?.world.seed).toBe('first-light')
  expect(replay?.world.tick).toBe(0)
  expect(replay?.slot).not.toBe(id)
  expect(replay?.world.campaignTotals).toBeUndefined()
  expect(replay?.world.economy).toBeUndefined()
  expect((await loadWorld(id)).world.tick).toBe(400)
  await archiveAction('clearComparison')
})
