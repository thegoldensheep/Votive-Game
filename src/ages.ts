import { nextPanel } from './nextUI'
import { savingOffering } from './ascension'
import type { World } from './model'
import { attr, btn, icon, nav } from './ui'
import { gifts, milestones, trialsRequired } from './ascension'
import { meter } from './inspectorParts'
import './goals.css'

export function goalsButton(w: World) {
  const goals = w.factions.p.age === 1 ? milestones(w) : undefined
  const ready = goals?.ready
  const count = goals ? `${goals.done}/${goals.total}` : w.factions.p.work?.synced ? 'Age III' : 'Age II'
  return `<button id="goals" class="${ready ? 'ready' : ''}" ${attr('panel', { panel: 'ages' })}
    aria-label="Goals" aria-describedby="goal-total" title="${ready ? 'Ready to ascend' : goals ? 'Requirements for Ascension' : 'Great Work goals'}">
    ${icon('Star', 16)}<span>Goals <small id="goal-total" aria-live="polite">${count}</small></span>
  </button>`
}

type Goal = ReturnType<typeof milestones>['choices'][number]
function checklist(items: Goal[], start: number, optional = false) {
  return `<ol>${items.map((m, i) => `<li id="goal-${start + i}" class="${m.done ? 'done' : ''}">
    <span class="goal-check">${icon('Check', 17)}</span>
    <div><h4>${m.name}</h4>${m.done || optional ? '' : '<small>' + m.guide + '</small>'}</div>
    ${m.done ? '<small>Complete</small>' : optional ? '<small>Optional</small>' : btn(m.link, 'panel', {
      panel: m.panel, id: m.id, blueprint: m.panel === 'build' ? 'copperPlant' : undefined,
    })}
  </li>`).join('')}</ol>`
}

export function agePanel(w: World) {
  const { gift, work } = w.factions.p
  if (gift) {
    const blessing = gifts[gift]
    const goal = !work?.blueprint ? 'Send the First Offering or survey the Reliquary to unlock district orders.' :
      !work.synced ? 'Open the Exchange, Reliquary and Crucible, then synchronize two districts.' :
      !work.doctrine ? 'Choose a final doctrine to begin installing components.' :
      work.wonAt !== undefined ? 'The Great Work is complete. Your settlement can keep growing.' :
      `Installed · ${work.installed.length} components. Complete eight in total, including two from each district.`
    return `<h3>${work?.synced ? 'Age III · Convergence' : 'Age II · Awakening'}</h3>
      <div class="card active"><h4>${icon('Star')}${blessing.name}</h4><p>${blessing.effect}</p></div>
      <div class="card">${nav('Great Work', 'work')}
      <p>${goal}</p></div>
      <div class="inspect-grid"><section><h3>Expand</h3>
      <p>Train level III builders, then refine ice for mana and crystals for spells and industry.</p>
      ${nav('Schools and processors', 'build')}</section>
      <section><h3>Explore</h3><p>Specialize a Science Hall in military science. Research Military construction, build a station and send patrols to discover ruins.</p>
      ${nav('Research', 'research')}</section>
      <section><h3>Awaken</h3><p>Research the Military School and Doctrine II to train your first Soldiers. Attach a Military Faith Outpost to a station to send casters with its garrison.</p>
      ${nav('Learn spells', 'ponder')}</section></div>`
  }

  const { choices, required, completed, done, total, ready } = milestones(w)
  return `<section class="ascension">
    <div class="between"><h3>Requirements for Ascension</h3><strong>${done} / ${total} milestones</strong></div>
    ${meter(done, total)}
    <p>Ascend to unlock ice, crystals, military science and two more levels of training. Your settlement carries over.</p>
    <h3>Complete any three trials · ${completed}/4</h3>
    ${checklist(choices, 0, completed >= trialsRequired)}
    <h3>Rite and offering · both required</h3>
    ${checklist(required, choices.length)}
    </section>
    ${savingOffering(w) ? nextPanel(w) : ''}
    <h3>Choose a permanent gift</h3>
    <p>Ascending consumes 20 iron and 10 copper ingots. Choosing one gift closes the other two for this world.</p>
    <div class="inspect-grid gifts">${Object.entries(gifts)
      .map(
        ([key, item]) =>
          `<section><h4>${icon('Star')}${item.name}</h4><p>${item.effect}</p>
      ${btn('Ascend · ' + item.name, 'ascend', { gift: key, confirm: true }, 'primary', !ready)}</section>`,
      )
      .join('')}</div>`
}
