import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { spawn, type World } from '../src/model'
import {
  archiveAction,
  archivePanel,
  initArchive,
  loadWorld,
  newSlot,
  releaseWorld,
  saveWorld,
  worlds,
} from '../src/archive'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'

function sample(): World {
  const w: World = {
    version: 2,
    seed: 'lighthouse',
    tick: 523,
    serial: 0,
    seq: 0,
    plans: [],
    routes: [],
    regions: {},
    chunks: {},
    entities: {},
    events: [],
    factions: {
      p: {
        id: 'p',
        name: 'Ilex',
        color: '#eea576',
        age: 2,
        god: 'g',
        temple: 't',
        state: 'Alive',
        tech: [],
        knowledge: 24,
        devotion: 9,
      },
    },
    aggression: 40,
    abundance: 1,
    productivity: 1,
  }
  spawn(w, { kind: 'building', type: 'temple', id: 't', x: 0, y: 0, owner: 'p', home: 't' })
  spawn(w, { kind: 'god', id: 'g', x: 30, y: 0, owner: 'p', home: 't' })
  spawn(w, {
    kind: 'dot',
    id: 'd',
    name: 'Dot 01',
    owner: 'p',
    home: 't',
    x: 11,
    y: 0,
    inv: [{ g: 'O', n: 4, origin: 't', owner: 'p' }],
    task: { src: 'd1,-1:2', dest: 't', phase: 'deliver' },
  })
  return w
}
beforeEach(initArchive)
afterEach(releaseWorld)

it('checks save versions, references, identity, bounded cargo and untrusted fields', () => {
  const text = encodeSnapshot(sample())
  for (const mutate of [
    (s: any) => (s.version = 3),
    (s: any) => (s.world.version = 42),
    (s: any) => (s.world.factions.p.temple = 'missing'),
    (s: any) => (s.world.entities.d.home = 'missing'),
    (s: any) => (s.world.entities.d.id = 'g'),
    (s: any) => (s.world.entities.d.inv[0].n = -1),
    (s: any) => (s.world.entities.d.inv[0].n = 1.5),
    (s: any) => (s.world.entities.d.inv[0].g = 'wood'),
    (s: any) => (s.world.entities.d.manual = { kind: 'move', x: 12 }),
    (s: any) => (s.world.entities.d.nextPost = { job: 'Build', site: 't' }),
    (s: any) => (s.world.entities.t.autoBirth = true),
    (s: any) => (s.world.factions.p.charge = 125),
    (s: any) => (s.world.factions.p.controlled = 't'),
    (s: any) => (s.world.factions.p.manaWork = { site: 't', id: 'wrong' }),
    (s: any) => (s.world.productivity = 4),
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

it('round trips physical lots, view preferences and partial altar work during a fall', async () => {
  const w = sample(),
    slot = newSlot(),
    view = { follow: 'd', zoom: 1.25, bookmarks: ['d'], pin: 'industry' }
  w.entities.g.dead = true
  w.factions.p.state = 'Fallen'
  w.factions.p.ritual = {
    tick: 400,
    remaining: 380,
    eligible: ['d'],
    offered: 0,
    queue: [{ id: 'd', seq: 1 }],
    service: 12,
    lost: [],
    losses: [],
  }
  const original = structuredClone(w)
  const job = saveWorld(slot, w, view)
  w.tick++
  w.factions.p.ritual.service++
  await job
  releaseWorld()
  const restored = await loadWorld(slot)
  expect(restored.world).toEqual(original)
  expect(restored.view).toEqual(view)
  expect(restored.readOnly).toBe(false)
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

function externalWrite(slot: string, rev: number, text: string) {
  return new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('Votive', 1)
    req.onsuccess = () => {
      const tx = req.result.transaction('snapshots', 'readwrite')
      tx.objectStore('snapshots').put({ id: slot, rev, time: Date.now(), manual: false, text, hash: 0 })
      tx.oncomplete = () => {
        req.result.close()
        resolve()
      }
      tx.onabort = () => reject(tx.error)
    }
  })
}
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
