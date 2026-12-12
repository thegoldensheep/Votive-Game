import { buildings, goods, mineAge, uses } from './data'
import { numerals } from './discoveries'
import { available, locked, recipes } from './economy'
import { dist, live, type Entity, type Good, type World } from './model'
import { codes } from './stock'
import { attr, btn, esc, nav, type UI } from './ui'
import { known } from './vision'

export const materialLink = (g: Good, label = goods[g]) => btn(label, 'panel', { panel: 'materials', g })

// Only count goods a carrier can actually take. A processor's inputs, a staged
// manifest and cargo already promised to someone else cannot supply this site.
export function supply(w: World, site: Entity, g: Good) {
  if (!site.built || site.paused || (!buildings[site.type]?.storage && recipes[site.type]?.g !== g) ||
    !site.inv.some((lot) => lot.g === g)) return 0
  return Math.max(0, available(w, site, g) - locked(site, g))
}

export function materialDetails({ w, f, city, view }: UI) {
  const g: Good = codes.includes(view.material) ? view.material : 'O'
  const sites = live(w, f.id).filter((b) => b.kind === 'building' && b.home === city.id)
  const stock = sites.reduce((sum, site) => sum + supply(w, site, g), 0)
  const producer = Object.keys(recipes).find((key) => recipes[key].g === g)
  const age = producer ? buildings[producer].age : mineAge[g]
  const visit = (type: string) => {
    const b = buildings[type]
    const site = sites.find((s) => s.type === type)
    if (site) return nav('Inspect ' + site.name, 'inspect', site.id)
    return b.age > f.age
      ? btn(b.name + ' · Age ' + numerals[b.age], 'panel', { panel: 'ages', age: b.age })
      : btn('Place ' + b.name, 'aim', { action: 'place', params: { type }, label: b.name })
  }
  const options = codes.map((key) =>
    `<option value="${key}" ${key === g ? 'selected' : ''}>${goods[key]}</option>`,
  ).join('')
  let source = ''
  if (!producer || g === 'F') {
    const nearest = live(w)
      .filter((e) => e.kind === 'resource' && e.type === g && known(w, f, e))
      .sort((a, b) => dist(a, city) - dist(b, city))[0]
    source = nearest
      ? nav('Nearest known site · ' + Math.round(dist(nearest, city)) + ' units', 'resource', nearest.id)
      : nav('Explore for ' + goods[g].toLowerCase(), 'frontier')
  }
  if (producer) {
    const r = recipes[producer]
    const inputs = Object.entries(r.input)
      .map(([k, n]) => materialLink(k as Good, n + ' ' + goods[k as Good].toLowerCase()))
      .join('')
    source += `<p>${buildings[producer].name} · 2 per ${r.time}s · ${buildings[producer].power} power</p>
      <div class="row">${inputs}</div>${visit(producer)}`
  }
  const outputs = Object.values(recipes)
    .filter((r) => r.input[g])
    .map((r) => materialLink(r.g, r.input[g] + ' → 2 ' + goods[r.g].toLowerCase()))
    .join('')
  const structures = Object.values(buildings)
    .filter((b) => b.cost[g])
    .map((b) => `<p>${numerals[b.age]} · ${b.name} · ${b.cost[g]} ${goods[g].toLowerCase()}</p>`)
    .join('')
  return `<div class="between"><select aria-label="Material" ${attr('set', { key: 'material' })}>${options}</select>
    <small>Age ${numerals[age]}</small></div>
    <p>${esc(city.name)} · ${stock} available</p>
    <div class="card"><strong>${goods[g]}</strong><p>${uses[g]}</p>
      ${age > f.age ? '<p>Opens in Age ' + numerals[age] + '</p>' : ''}${source}</div>
    ${outputs ? '<h3>Next products</h3><div class="row">' + outputs + '</div>' : ''}
    <div class="row">${nav('Build', 'build')}${nav('Stores', 'stock')}
      ${g === 'R' || g === 'Z' ? nav('Research', 'research') : ''}
      ${g === 'T' || g === 'E' ? nav('Works', 'works') : ''}</div>
    ${structures ? '<h3>Construction costs</h3>' + structures : ''}`
}
