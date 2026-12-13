import type { World } from './model'
import { attr, btn, icon, nav } from './ui'
import { gifts, milestones } from './ascension'
import { meter } from './inspectorParts'
import './goals.css'

export function goalsButton(w: World) {
  const goals = w.factions.p.age === 1 ? milestones(w) : []
  const done = goals.filter((m) => m.done).length
  const ready = goals.length && done === goals.length
  const count = goals.length ? `${done}/${goals.length}` : 'Age II'
  return `<button id="goals" class="${ready ? 'ready' : ''}" ${attr('panel', { panel: 'ages' })}
    aria-label="Goals" aria-describedby="goal-total" title="${ready ? 'Ready to ascend' : goals.length ? 'Requirements for Ascension' : 'Age II goals'}">
    ${icon('Star', 16)}<span>Goals <small id="goal-total" aria-live="polite">${count}</small></span>
  </button>`
}

export function agePanel(w: World) {
  const { gift } = w.factions.p
  if (gift) {
    const blessing = gifts[gift]
    return `<h3>Age II · Awakening</h3>
      <div class="card active"><h4>${icon('Star')}${blessing.name}</h4><p>${blessing.effect}</p></div>
      <div class="inspect-grid"><section><h3>Expand</h3>
      <p>Train level III builders, then refine ice for mana and crystals for spells and industry.</p>
      ${nav('Schools and processors', 'build')}</section>
      <section><h3>Explore</h3><p>Specialize a second Science Hall in military science. Research Military construction, build a station and send patrols to discover ruins.</p>
      ${nav('Research', 'research')}</section>
      <section><h3>Awaken</h3><p>Research the Military School and Doctrine II to train your first Soldiers. Attach a Military Faith Outpost to a station to send casters with its garrison.</p>
      ${nav('Learn spells', 'ponder')}</section></div>`
  }

  const list = milestones(w)
  const complete = list.filter((item) => item.done).length
  const ready = complete === list.length
  const guide = [
    'Survey copper, build its processor, then have a level II worker install an upgrade.',
    'Train a scientist at the university. Specialize a hall in industry and research Processing speed.',
    'Learn Revelation. Cast it near the temple with two dots praying, then build a Faith School and train a worshipper.',
    'Auto-spawn saves iron for the offering once the other three milestones are complete.',
  ]
  return `<section class="ascension">
    <div class="between"><h3>Requirements for Ascension</h3><strong>${complete} / ${list.length} milestones</strong></div>
    ${meter(complete, list.length)}
    <p>Ascend to unlock ice, crystals, military science and two more levels of training. Your settlement carries over.</p>
    <ol>${list
      .map(
        (m, i) => `<li id="goal-${i}" class="${m.done ? 'done' : ''}">
          <span class="goal-check">${icon('Check', 17)}</span>
          <div><h4>${m.name}</h4>${m.done ? '' : '<small>' + guide[i] + '</small>'}</div>
          ${m.done ? '<small>Complete</small>' : btn(['Processor', 'Science', 'Faith', 'Stock'][i], 'panel', {
            panel: m.panel, id: m.id, blueprint: m.panel === 'build' ? 'copperPlant' : undefined,
          })}
        </li>`,
      )
      .join('')}</ol></section>
    <h3>Choose a permanent gift</h3>
    <p>Ascending consumes 20 iron and 10 copper ingots. You can only choose once.</p>
    <div class="inspect-grid gifts">${Object.entries(gifts)
      .map(
        ([key, item]) =>
          `<section><h4>${icon('Star')}${item.name}</h4><p>${item.effect}</p>
      ${btn('Ascend · ' + item.name, 'ascend', { gift: key, confirm: true }, 'primary', !ready)}</section>`,
      )
      .join('')}</div>`
}
