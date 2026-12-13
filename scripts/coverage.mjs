import { readFileSync, writeFileSync } from 'node:fs'

const entries = JSON.parse(readFileSync('docs/resource-management.json', 'utf8'))
const titles = [
  'All phases',
  'Costs and forecasts',
  'Next allocation',
  'Supply and service',
  'Production and trade',
  'Convergence and replay',
]
const esc = (value) =>
  String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const files = (paths) => paths.map((file) => '<code>' + esc(file) + '</code>').join(' ')
const rows = entries
  .toSorted((a, b) => a.phase - b.phase)
  .map(
    (r) =>
      '<details id="' +
      r.id +
      '" data-phase="' +
      r.phase +
      '" data-score="' +
      r.score +
      '"><summary>' +
      '<b>' +
      r.id +
      '</b><span>' +
      esc(r.guideline) +
      '</span><small>p. ' +
      r.page +
      '</small><em>' +
      (r.score > 0 ? '+' : '') +
      r.score +
      '</em></summary>' +
      '<div class="evidence"><section><h3>Proposed rule in the review</h3><p>' +
      esc(r.resolver) +
      '</p><h3>Acceptance check in the review</h3><p>' +
      esc(r.check) +
      '</p></section>' +
      '<section><h3>Phase ' +
      r.phase +
      ' · ' +
      titles[r.phase] +
      '</h3><h4>Implementation</h4>' +
      files(r.implementation) +
      '<h4>Tests tagged ' +
      r.id +
      '</h4>' +
      files(r.tests) +
      '<h4>Related browser workflow</h4>' +
      files([r.workflow]) +
      '</section></div></details>',
  )
  .join('\n')
const options = titles
  .map(
    (t, i) =>
      '<option value="' +
      i +
      '">' +
      (i ? '0' + i + ' · ' : '') +
      t +
      ' (' +
      entries.filter((r) => !i || r.phase === i).length +
      ')</option>',
  )
  .join('')
const document = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Votive · Resource management coverage</title>
<style>
*{box-sizing:border-box}body{font:16px/1.52 system-ui,sans-serif;color:#182d33;background:#f7f6f1;margin:0}
main{max-width:1080px;margin:0 auto;padding:4rem 32px 6rem}
header{border-top:4px solid #22463f}header div{display:flex;justify-content:space-between;text-transform:uppercase;letter-spacing:.1em;font-size:.76rem;padding-top:1rem;color:#205c52;font-weight:bold}
h1{font:normal clamp(36px,5.8vw,68px)/1.08 Georgia,serif;letter-spacing:-.04em;margin:2.4rem 0 1rem}p{max-width:78ch;margin:0 0 1em}
form{display:flex;gap:.8rem;flex-wrap:wrap;align-items:end;padding:24px 0;background:#f7f6f1}
input,select,button{font:inherit;color:inherit;display:block;border:1px solid #a0ada5;background:white;border-radius:6px;padding:10px;width:100%;min-height:46px}
label{font-size:.85rem;font-weight:550}input,select{margin-top:4px;font-size:.95rem;font-weight:400}label:first-child{flex:1 1 235px}
button{width:auto;cursor:pointer;background:#154e46;color:white}button:hover{background:#243936} :focus-visible{outline:3px solid #c86e24;outline-offset:3px}
details{border-bottom:1px solid #c6d0c7;scroll-margin-top:1rem}
summary,.key{display:grid;grid-template-columns:60px 1fr 48px 36px 16px;align-items:center;gap:12px;cursor:pointer;list-style:none;padding:15px 10px}
summary::-webkit-details-marker{display:none}summary:after{content:'+';font-size:1.4rem}details[open] summary:after{content:'−'}
summary:hover,details[open]{background:#fff}summary b,summary em,code{font:600 .9em ui-monospace,monospace;color:#19594d}
small,summary em{text-align:center}small{color:#4f6262}.key{background:#e4ebe5;cursor:default;font-size:.83rem;font-weight:bold}
.evidence{padding:4px 32px 20px 82px;display:grid;grid-template-columns:1.45fr 1fr;gap:36px;font-size:.93rem}
h3,h4{font-size:.84rem;margin:1em 0 .4em;color:#305752}h4{color:#374845}code{display:inline-block;margin:.15rem 0;padding:3px 4px;background:#edf2ee;overflow-wrap:anywhere}section{min-width:0}
details[data-score^="-"] em{color:#9a4328}
@media(max-width:700px){main{padding:1.2rem 14px}summary,.key{grid-template-columns:36px 1fr 32px 23px 12px;padding:.8rem 4px;gap:6px;font-size:.9rem}.key{font-size:.7rem}.evidence{display:block;padding:0 15px 20px}label,button{flex:1 1 100%}header div{font-size:.62rem}}
@media print{form{display:none}details{break-inside:avoid}main{padding:0}.evidence{font-size:10pt}}
</style>
<main><header><div><span>Votive &nbsp; / &nbsp; The Great Work</span><span>Rules 14</span></div>
<h1>Resource management</h1>
<p>All 100 guidelines from the design review, grouped by implementation phase. Expand a row to find the proposed rule, its check and the corresponding source and tests.</p>
<p>Scores describe the original game at <span style="white-space:nowrap"><code>2016c67</code>.</span> A higher score favors the original design. A test reference identifies automated coverage. Human comprehension and preference still need playtesting.</p></header>
<form onsubmit="return false"><label>Find a rule, file or material<input type="search" id="search" placeholder="Try D06, copper or supply"></label>
<label>Phase<select id="phase">${options}</select></label>
<label>Original score<select id="score"><option value="all">All scores</option><option value="negative">Negative</option><option value="mixed">Zero</option><option value="positive">Positive</option></select></label>
<button type="button" id="expand">Expand visible</button></form>
<div class="key"><span>ID</span><output aria-live="polite">100 guidelines</output><span>Page</span><span>Score</span></div>
${rows}
</main>
<script>
const all=Array.from(document.querySelectorAll('details')), find=id=>document.getElementById(id)
const toggle=find('expand')
function count(){
const selected=find('phase').value,score=find('score').value,search=find('search').value.toLowerCase().trim()
for (const row of all) {
const value=Number(row.dataset.score)
row.hidden=!!((selected!=='0'&&selected!==row.dataset.phase)||(score!=='all'&&score!==(value<0?'negative':value>0?'positive':'mixed'))||(search&&!row.textContent.toLowerCase().includes(search)))
}
const visible=all.filter(r=>!r.hidden)
document.querySelector('output').textContent=visible.length+' of 100 guidelines'
toggle.disabled=!visible.length
toggle.textContent=visible.length && visible.every(r=>r.open)?'Collapse visible':'Expand visible'
}
document.querySelector('form').addEventListener('input',count)
toggle.onclick=()=>{const open=toggle.textContent==='Expand visible';for (const row of all) if(!row.hidden) row.open=open;count()}
for(const item of all)item.addEventListener('toggle',count)
if(location.hash&&all.includes(find(location.hash.slice(1)))) find(location.hash.slice(1)).open=true
count()
</script></html>`
writeFileSync('docs/coverage.html', document)
