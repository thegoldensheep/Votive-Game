// The soundscape is deliberately isolated from game ticks and seeded streams.
const channels = ['music', 'effects', 'alerts'] as const
type Bus = (typeof channels)[number]
const levels: Record<Bus, number> = { music: 2, effects: 3, alerts: 3 }
const key = 'votive.mix.1'
let context: AudioContext | undefined
let buses: Record<Bus, GainNode>
let chord = 0
const last = new Map<string, number>()
const palette = [
  [38, 57, 64, 66],
  [33, 57, 59, 64],
  [35, 54, 62, 69],
  [31, 57, 62, 66],
  [38, 54, 61, 69],
  [33, 52, 59, 66],
  [40, 55, 62, 66],
  [31, 54, 59, 62],
]

function voice(
  channel: Bus,
  pitch: number,
  delay: number,
  length: number,
  peak: number,
  attack = 0.012,
  pan = 0,
  triangle = false,
) {
  const c = context!
  const wave = c.createOscillator()
  const amp = c.createGain()
  const start = c.currentTime + delay
  wave.type = triangle ? 'triangle' : 'sine'
  wave.frequency.value = 440 * 2 ** ((pitch - 69) / 12)
  amp.gain.setValueAtTime(0, start)
  amp.gain.linearRampToValueAtTime(peak, start + attack)
  amp.gain.exponentialRampToValueAtTime(0.00002, start + length)
  wave.connect(amp)
  if (c.createStereoPanner && pan) {
    const panner = c.createStereoPanner()
    panner.pan.value = pan
    amp.connect(panner).connect(buses[channel])
  } else amp.connect(buses[channel])
  wave.start(start)
  wave.stop(start + length)
}

function drift() {
  if (context?.state !== 'running' || !levels.music || document.hidden) return
  const notes = palette[chord % palette.length]
  voice('music', notes[0], 0, 15, 0.1, 2.9)
  voice('music', notes[1], 0.2, 12, 0.045, 3.3, -0.4)
  voice('music', notes[2], 0.8, 11, 0.033, 3.5, 0.28)
  if (chord % 3 !== 1) voice('music', notes[3], 2.4, 9, 0.02, 1.2, 0.52)
  if (chord % 4 === 2) voice('music', notes[1] + 12, 4.1, 5, 0.025, 0.18, -0.4)
  chord++
}

function mix() {
  if (context)
    for (const bus of channels) {
      buses[bus].gain.setTargetAtTime(levels[bus] / 4, context.currentTime, 0.025)
    }
}

export function startAudio() {
  try {
    if (!context) {
      try {
        const saved = JSON.parse(localStorage.getItem(key) || '{}')
        for (const bus of channels) if ([0, 1, 2, 3, 4].includes(saved[bus])) levels[bus] = saved[bus]
      } catch {
        /* Storage is optional. */
      }
      const c = (context = new AudioContext())
      buses = { music: c.createGain(), effects: c.createGain(), alerts: c.createGain() }
      const safety = c.createDynamicsCompressor()
      safety.threshold.value = -10
      safety.connect(c.destination)
      for (const bus of channels) buses[bus].connect(safety)
      mix()
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) void c.suspend().catch(() => {})
        else void c.resume().catch(() => {})
      })
      window.setInterval(drift, 7800)
      void c
        .resume()
        .then(drift)
        .catch(() => {})
    } else if (context.state !== 'running') void context.resume().catch(() => {})
  } catch {
    /* Play remains available without Web Audio. */
  }
}

// MIDI tones, spacing in seconds, decay, bus. Unrecognized events remain silent.
const chimes: Record<string, [number[], number, number, Bus]> = {
  birth: [[62, 69], 0.1, 1.1, 'effects'],
  build: [[50, 57, 62], 0.09, 0.55, 'effects'],
  discover: [[78, 83, 88, 90], 0.14, 1.8, 'effects'],
  research: [[57, 64, 69, 74], 0.16, 2.3, 'alerts'],
  ponder: [[62, 71, 78], 0.16, 1.7, 'alerts'],
  alert: [[69, 69], 0.18, 0.42, 'alerts'],
}
export function cue(sound: string) {
  if (!context || context.state !== 'running' || document.hidden) return
  if (!Object.hasOwn(chimes, sound)) return
  const [notes, step, length, bus] = chimes[sound]
  const now = context.currentTime
  if (!levels[bus] || now - (last.get(sound) ?? -10) < (bus === 'alerts' ? 3 : 1.05)) return
  last.set(sound, now)
  notes.forEach((note, i) => {
    voice(bus, note, step * i, length, 0.12, 0.014, i % 2 ? 0.13 : -0.13)
    voice(bus, note + 12.04, step * i, length * 0.66, 0.03, 0.006, 0, sound === 'build')
  })
}

export function audioPanel() {
  return channels
    .map((bus) => {
      const caption = bus[0].toUpperCase() + bus.slice(1)
      return `<div style="display:flex;align-items:center;gap:6px;margin:4px 0">
      <span style="flex:1">${caption}</span>
      <button style="min-width:44px" aria-label="Decrease ${bus}" data-audio="${bus}:-1" ${levels[bus] === 0 ? 'disabled' : ''}>−</button>
      <span style="width:5ch;text-align:center">${levels[bus] ? levels[bus] * 25 + '%' : 'Off'}</span>
      <button style="min-width:44px" aria-label="Increase ${bus}" data-audio="${bus}:1" ${levels[bus] === 4 ? 'disabled' : ''}>+</button>
    </div>`
    })
    .join('')
}
export function audioAction(action: string) {
  startAudio()
  const [name, change] = action.split(':')
  const bus = name as Bus
  if (!channels.includes(bus) || !['-1', '1'].includes(change)) return
  levels[bus] = Math.max(0, Math.min(4, levels[bus] + Number(change)))
  mix()
  if (bus === 'music' && levels[bus] === 1 && change === '1') drift()
  if (bus !== 'music') cue(bus === 'effects' ? 'birth' : 'alert')
  try {
    localStorage.setItem(key, JSON.stringify(levels))
  } catch {
    /* volatile preference */
  }
}
