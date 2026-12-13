import './assignment.css'
import { type AssignmentArea, type Entity, type Point, type World, dist, live } from './model'
import { actionIssue, assignmentIssue, inArea } from './assignmentRules'
import { actionLabel, assignmentHints, suggestions, targetName } from './assignmentSuggestions'
import { assignmentAvailability, assignmentWarning } from './assignments'
import { dotName } from './military'
import { attr, btn, esc, ib, icon } from './ui'

// The editor owns only a draft. No world position, selection, post, or speed changes
// until the validated order is issued. The camera is restored on leaving the editor.
export interface AssignmentEditor {
  actor: string
  step: 'place' | 'actions' | 'view'
  area: AssignmentArea
  selected: string
  expectedRevision?: number
  camera: Point & { z: number }
}

export function startEditor(d: Entity, camera: AssignmentEditor['camera'], view: boolean): AssignmentEditor {
  const assignment = d.assignment
  return {
    actor: d.id,
    step: view ? 'view' : 'place',
    selected: '',
    expectedRevision: assignment?.revision,
    camera: { ...camera },
    area: {
      center: assignment ? { ...assignment.center } : { x: d.x, y: d.y },
      radius: assignment?.radius ?? 125,
      actions: assignment?.actions.map((a) => ({ ...a })) ?? [],
    },
  }
}

export function areaTarget(e: Entity, area: AssignmentArea) {
  return (e.kind === 'resource' || e.kind === 'building' || e.kind === 'landmark') &&
    inArea(area, e)
}

function recommendations(w: World, d: Entity, editor: AssignmentEditor) {
  const { area, selected } = editor
  const options = live(w)
    .filter((e) => areaTarget(e, area))
    .sort((a, b) => dist(area.center, a) - dist(area.center, b))
    .map((e) => `<option value="${esc(e.id)}" ${selected === e.id ? 'selected' : ''}>${esc(targetName(w, e.id))}</option>`)
  const picker = `<select id="assignment-target" aria-label="Select an object in the circle" ${attr('assignmentTarget')}>
      <option value="" ${selected ? '' : 'selected'}>${options.length ? 'Choose on map or here' : 'No objects in range'}</option>
      ${options.join('')}</select>`
  if (area.actions.length >= 10) return '<small>All 10 actions are in use. Remove one to add another.</small>'
  const choices = suggestions(w, d, area, selected)
  if (!choices.length)
    return picker + '<small>' + (selected ? 'No more compatible actions here. Select another object.' :
      options.length ? 'Choose a resource or building to see useful actions.' : 'Go back to adjust the area.') + '</small>'
  const buttons = choices.map(({ action, reason }, index) =>
    `<button class="assignment-add" ${attr('assignmentAdd', { index })}>${icon('Plus')}
      <span>${esc(actionLabel(w, action))}<small>${esc(reason)}</small></span></button>`)
  return picker + `<h3>${selected ? 'Recommended' : 'Suggested next actions'}</h3>
    ${buttons.slice(0, 4).join('')}
    ${buttons.length > 4 ? '<details><summary>More actions (' + (buttons.length - 4) + ')</summary>' + buttons.slice(4).join('') + '</details>' : ''}`
}

function actionList(w: World, d: Entity, { area, step }: AssignmentEditor) {
  const view = step === 'view'
  const entries = area.actions.map((action, index) => {
    const others = area.actions.filter((a) => a !== action)
    const issue = action.missing ? 'Missing target' : action.completed ? 'Complete' :
      actionIssue(w, d, { ...area, actions: others }, action)
    const label = actionLabel(w, action)
    const active = view && d.assignment?.activeActionId === action.id
    return `<li><span class="${active ? 'good' : ''}">${esc(label)}
      ${issue ? '<small class="' + (action.completed ? 'good' : 'warn') + '">' + esc(issue) + '</small>' : ''}</span>
      ${view ? '' : ib('X', 'Remove ' + label, 'assignmentRemove', { index })}</li>`
  })
  return `<h3>Actions · ${entries.length} / 10</h3>
    ${entries.length ? '<ol>' + entries.join('') + '</ol>' : '<small>Add an action to start the assignment.</small>'}`
}

export function assignmentPanel(w: World, editor: AssignmentEditor, speed: number) {
  const { area, actor, step } = editor
  const d = w.entities[actor]
  const place = step === 'place', view = step === 'view'
  const invalid = area.actions.some((action) => action.missing || action.completed)
  const issue = step === 'actions' && area.actions.length
    ? invalid ? 'Remove completed or missing actions to save.' : assignmentIssue(w, d, area)
    : ''
  const notes = place ? '' : assignmentHints(w, d, area)
    .map((hint) => '<small class="assignment-hint">' + esc(hint) + '</small>').join('')
  const heading = view ? 'Work area · ' + area.radius + ' units' : place ? '1 / 2 · Place area' : '2 / 2 · Choose actions'
  const header = `<header class="glass assignment-head">
    ${icon('CircleDot', 22)}<div><strong><span>Assignment · </span>${esc(dotName(w, d))}</strong>
    <small>${heading} · Paused</small></div>
    <div class="strip">${ib('Minus', 'Zoom out', 'zoom', { by: 1 / 1.3 })}${ib('Plus', 'Zoom in', 'zoom', { by: 1.3 })}
    ${ib('LocateFixed', 'Fit work area', 'assignmentFit')}</div></header>`
  const cancel = btn(view ? 'Close' : 'Cancel', 'assignmentCancel')
  const content = place
    ? `<div class="assignment-place">
        <div><strong>Place the dot</strong><small>Click or tap the map to move the work area.</small></div>
        <label for="assignment-radius">Radius
          <input id="assignment-radius" type="range" min="25" max="300" step="5" value="${area.radius}" ${attr('assignmentRadius')}>
          <output for="assignment-radius">${area.radius} units</output></label>
        <div>${cancel}${btn('Next', 'assignmentNext', {}, 'primary')}</div></div>`
    : view
      ? `<section class="body">${actionList(w, d, editor)}${notes}</section>
        <div class="assignment-view"><div><strong>${esc(d.status)}</strong>
        <small>${esc(assignmentAvailability(w, d))}</small></div>
        ${cancel}${btn('Edit', 'assignmentEdit', {}, 'primary', !!assignmentAvailability(w, d))}</div>`
      : `<div class="assignment-columns">
        <section id="assignment-choices" class="body">${recommendations(w, d, editor)}</section>
        <section id="assignment-list" class="body" aria-live="polite">${actionList(w, d, editor)}</section>
      </div>
      ${issue || notes ? '<div class="assignment-notes" role="status">' +
        (issue ? '<small class="warn">' + esc(issue) + '</small>' : notes) + '</div>' : ''}
      <div class="assignment-controls">
        ${btn('Back', 'assignmentBack')}${cancel}
        <small>${speed ? 'School paused while assigned' : 'Starts on resume'}</small>
        <strong>${area.actions.length}/10</strong>
        <button class="assignment-count ${issue ? 'warn' : ''}" aria-label="Review actions" ${attr('assignmentList')}>${area.actions.length}/10</button>
        ${btn('Save', 'assignmentSave', {}, 'primary', !area.actions.length || !!issue)}</div>`
  return header + `<aside id="sheet" class="dock glass assignment" aria-label="Assignment" data-panel="assignment" data-step="${step}">${content}</aside>`
}

export function editorOrder(w: World, editor: AssignmentEditor) {
  const { actor, area, expectedRevision } = editor, d = w.entities[actor]
  const warning = assignmentWarning(w, d, area)
  if (warning && !confirm(warning)) return
  return { actor, ...area, expectedRevision, confirm: !!warning }
}
