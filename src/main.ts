import './ui/base.css'
import { Experience } from './core/Experience'
import { Journal } from './systems/Journal'
import { Save } from './systems/Save'
import { UI } from './ui/UI'

const canvas = document.getElementById('stage') as HTMLCanvasElement
const save = new Save()
const journal = new Journal(save)
const ui = new UI(document.getElementById('ui') as HTMLElement, save, journal)

const phases = ['Unpacking the village…', 'Cutting out the cottages…', 'Gluing the river down…', 'Teaching the cat to sit…', 'Winding up the windmill…']
ui.setLoading(0.02, phases[0])

Experience.create(canvas, { save, journal, ui }, (p) => {
  ui.setLoading(p, phases[Math.min(phases.length - 1, Math.floor(p * phases.length))])
}).then((exp) => {
  ;(window as unknown as { village: Experience }).village = exp
  if (import.meta.env.DEV) void import('./debug/Reachability').then((m) => { ;(exp as unknown as { audit: () => unknown }).audit = () => m.auditReachability(exp) })
  ui.onPlay = (resume) => exp.begin(resume)
  exp.start()
  ui.setLoading(1, 'Ready.')
  ui.ready()
}).catch((e) => {
  console.error(e)
  document.body.insertAdjacentHTML('beforeend', '<pre style="position:fixed;inset:20px;z-index:99;color:#6b3a28;font:16px Georgia;white-space:pre-wrap">' + String(e.stack ?? e.message ?? e) + '</pre>')
})
