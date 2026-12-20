import { CATEGORIES, ENTRIES, type Category, type Journal } from '../systems/Journal'
import { DEFAULT_SETTINGS, type Save, type Settings } from '../systems/Save'

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html) e.innerHTML = html
  return e
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/**
 * The paper-and-ink interface: a title card, a quiet prompt over whatever she can touch, little discovery stickers, dialogue strips,
 * the scrapbook journal and the settings. Everything is plain DOM over the canvas, so it stays crisp and works on touch.
 */
export class UI {
  readonly root: HTMLElement
  private promptEl: HTMLElement
  private toasts: HTMLElement
  private dialog: HTMLElement
  private notice: HTMLElement
  private journalEl: HTMLElement
  private settingsEl: HTMLElement
  private titleEl: HTMLElement
  private hud: HTMLElement
  private hint: HTMLElement
  private bar: HTMLElement
  private status: HTMLElement
  private journalCount: HTMLElement
  private tab: Category = 'flowers'
  private modalCount = 0
  private dialogResolve: (() => void) | null = null
  private dialogLines: string[] = []
  private dialogIndex = 0
  private noticeResolve: (() => void) | null = null
  onSettings: (s: Settings) => void = () => {}
  onReset: () => void = () => {}
  onPlay: (resume: boolean) => void = () => {}
  onMute: (m: boolean) => void = () => {}
  onInteractTap: () => void = () => {}
  muted = false

  constructor(root: HTMLElement, private save: Save, private journal: Journal) {
    this.root = root
    root.innerHTML = ''
    this.hud = el('div', 'hud hidden')
    this.hud.innerHTML = `
      <button class="tag" data-act="journal" aria-label="Open the journal (J)"><span class="ico">📖</span><span class="lbl">Journal</span><span class="count">0</span></button>
      <button class="tag small" data-act="sound" aria-label="Mute or unmute sound (M)"><span class="ico">🔊</span></button>
      <button class="tag small" data-act="settings" aria-label="Settings (Esc)"><span class="ico">⚙️</span></button>`
    this.journalCount = this.hud.querySelector('.count') as HTMLElement
    this.hud.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button')
      if (!b) return
      const act = b.dataset.act
      if (act === 'journal') this.toggleJournal()
      else if (act === 'settings') this.toggleSettings()
      else if (act === 'sound') { this.muted = !this.muted; (b.querySelector('.ico') as HTMLElement).textContent = this.muted ? '🔇' : '🔊'; this.onMute(this.muted) }
    })
    this.promptEl = el('button', 'prompt hidden')
    this.promptEl.addEventListener('click', (e) => { e.stopPropagation(); this.onInteractTap() })
    this.toasts = el('div', 'toasts')
    this.dialog = el('div', 'dialog hidden')
    this.dialog.addEventListener('click', () => this.advanceDialog())
    this.notice = el('div', 'notice-wrap hidden')
    this.journalEl = el('div', 'journal-wrap hidden')
    this.settingsEl = el('div', 'settings-wrap hidden')
    this.hint = el('div', 'hint hidden', '<b>W A S D</b> walk &nbsp;·&nbsp; <b>Shift</b> run &nbsp;·&nbsp; <b>drag</b> to look &nbsp;·&nbsp; <b>E</b> to touch things &nbsp;·&nbsp; <b>J</b> journal')
    this.titleEl = el('div', 'title-card')
    this.bar = el('div', 'thread')
    this.status = el('div', 'status', 'Unpacking the village…')
    this.buildTitle()
    this.buildSettings()
    this.buildJournal()
    root.append(this.hud, this.promptEl, this.toasts, this.dialog, this.notice, this.journalEl, this.settingsEl, this.hint, this.titleEl)
    this.refreshCount()
    save.onChange(() => { this.refreshCount(); if (!this.journalEl.classList.contains('hidden')) this.renderJournal() })
    addEventListener('keydown', this.onKey)
  }

  /* --------------------------------------------------------------- title */
  private buildTitle() {
    const t = this.titleEl
    t.innerHTML = `
      <div class="title-paper">
        <div class="kicker">a small handmade world</div>
        <h1>The Little<br/>Things Village</h1>
        <div class="stitch"></div>
        <p class="blurb">Wander. Sit on benches. Ring the bell.<br/>Nothing here is in a hurry.</p>
        <div class="loadbox"></div>
        <div class="buttons hidden"></div>
        <div class="fine">Headphones help. Best on a big screen; works on a small one.</div>
      </div>`
    const box = t.querySelector('.loadbox') as HTMLElement
    const thread = el('div', 'thread-track')
    thread.appendChild(this.bar)
    box.append(thread, this.status)
  }

  setLoading(p: number, text?: string) {
    this.bar.style.width = Math.round(p * 100) + '%'
    if (text) this.status.textContent = text
  }

  /** Loading finished: offer to begin (or continue). */
  ready() {
    const buttons = this.titleEl.querySelector('.buttons') as HTMLElement
    this.titleEl.querySelector('.loadbox')!.classList.add('hidden')
    buttons.classList.remove('hidden')
    buttons.innerHTML = ''
    const resume = this.save.hasProgress
    const go = (r: boolean) => {
      this.titleEl.classList.add('leaving')
      setTimeout(() => this.titleEl.remove(), 1400)
      this.hud.classList.remove('hidden')
      this.hint.classList.remove('hidden')
      setTimeout(() => this.hint.classList.add('hidden'), 14000)
      this.onPlay(r)
    }
    if (resume) {
      const c = el('button', 'btn primary', 'Continue')
      c.addEventListener('click', () => go(true))
      const n = el('button', 'btn', 'Start again')
      n.addEventListener('click', () => { this.save.reset(); go(false) })
      buttons.append(c, n)
      c.focus()
    } else {
      const b = el('button', 'btn primary', 'Begin')
      b.addEventListener('click', () => go(false))
      buttons.append(b)
      b.focus()
    }
  }

  /* -------------------------------------------------------------- prompt */
  /** Shows the "touch this" label at a screen point, or hides it. */
  prompt(label: string | null, x = 0, y = 0, touch = false) {
    if (!label) { this.promptEl.classList.add('hidden'); return }
    if (this.promptEl.dataset.label !== label) {
      this.promptEl.dataset.label = label
      this.promptEl.innerHTML = `<span class="key">${touch ? '☝' : 'E'}</span><span class="txt">${esc(label)}</span>`
    }
    this.promptEl.classList.remove('hidden')
    this.promptEl.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`
  }

  /* --------------------------------------------------------------- toast */
  toast(title: string, body = '', icon = '✨', kind: 'find' | 'note' = 'note') {
    const t = el('div', 'toast ' + kind)
    t.innerHTML = `<span class="sticker">${icon}</span><span class="words"><b>${esc(title)}</b>${body ? `<i>${esc(body)}</i>` : ''}</span>`
    this.toasts.appendChild(t)
    requestAnimationFrame(() => t.classList.add('in'))
    setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 600) }, kind === 'find' ? 5200 : 3200)
    while (this.toasts.children.length > 4) this.toasts.firstElementChild?.remove()
  }

  /* ------------------------------------------------------------- dialogue */
  get modal() { return this.modalCount > 0 }
  private lock(n: number) { this.modalCount += n }

  /** A line of talk in a paper strip. Resolves when the last line is dismissed. */
  speak(name: string, lines: string[]): Promise<void> {
    if (this.dialogResolve) return Promise.resolve()
    this.dialogLines = lines
    this.dialogIndex = 0
    this.dialog.innerHTML = `${name ? `<div class="name">${esc(name)}</div>` : ''}<div class="say"></div><div class="more">▸ <u>E</u> or tap</div>`
    this.dialog.classList.remove('hidden')
    this.showLine()
    this.lock(1)
    return new Promise((r) => { this.dialogResolve = r })
  }
  private typeTimer = 0
  private showLine() {
    const say = this.dialog.querySelector('.say') as HTMLElement
    const text = this.dialogLines[this.dialogIndex]
    clearInterval(this.typeTimer)
    let i = 0
    say.textContent = ''
    this.typeTimer = window.setInterval(() => {
      i += 2
      say.textContent = text.slice(0, i)
      if (i >= text.length) clearInterval(this.typeTimer)
    }, 30)
  }
  private advanceDialog() {
    if (!this.dialogResolve) return
    const say = this.dialog.querySelector('.say') as HTMLElement
    const text = this.dialogLines[this.dialogIndex]
    if (say.textContent !== text) { clearInterval(this.typeTimer); say.textContent = text; return }
    this.dialogIndex++
    if (this.dialogIndex >= this.dialogLines.length) {
      this.dialog.classList.add('hidden')
      const r = this.dialogResolve
      this.dialogResolve = null
      this.lock(-1)
      r()
    } else this.showLine()
  }

  /** A paper notice held up to read (the noticeboard, a sign). */
  read(title: string, lines: string[]): Promise<void> {
    if (this.noticeResolve) return Promise.resolve()
    this.notice.innerHTML = `<div class="notice"><div class="pin"></div><h3>${esc(title)}</h3>${lines.map((l) => `<p>${esc(l)}</p>`).join('')}<div class="more">▸ <u>E</u> to put it back</div></div>`
    this.notice.classList.remove('hidden')
    this.lock(1)
    return new Promise((r) => { this.noticeResolve = r })
  }
  private closeNotice() {
    if (!this.noticeResolve) return
    this.notice.classList.add('hidden')
    const r = this.noticeResolve
    this.noticeResolve = null
    this.lock(-1)
    r()
  }

  /* -------------------------------------------------------------- journal */
  private buildJournal() {
    this.journalEl.innerHTML = `<div class="book"><button class="close" aria-label="Close the journal">✕</button><div class="tabs"></div><div class="pages"></div></div>`
    this.journalEl.addEventListener('click', (e) => { if (e.target === this.journalEl) this.toggleJournal() })
    ;(this.journalEl.querySelector('.close') as HTMLElement).addEventListener('click', () => this.toggleJournal())
  }
  private renderJournal() {
    const tabs = this.journalEl.querySelector('.tabs') as HTMLElement
    tabs.innerHTML = ''
    for (const c of CATEGORIES) {
      const b = el('button', 'tab' + (c.id === this.tab ? ' on' : ''), `${esc(c.title)} <small>${this.journal.countIn(c.id)}/${this.journal.totalIn(c.id)}</small>`)
      b.addEventListener('click', () => { this.tab = c.id; this.renderJournal() })
      tabs.appendChild(b)
    }
    const cat = CATEGORIES.find((c) => c.id === this.tab)!
    const pages = this.journalEl.querySelector('.pages') as HTMLElement
    pages.innerHTML = `<h2>${esc(cat.title)}</h2><p class="blurb">${esc(cat.blurb)}</p>`
    const grid = el('div', 'grid')
    ENTRIES.filter((e) => e.category === this.tab).forEach((e, i) => {
      const found = this.journal.found(e.id)
      const card = el('div', 'card' + (found ? ' found' : ''))
      const tilt = ((i * 37) % 7) - 3
      card.style.setProperty('--tilt', tilt * 0.9 + 'deg')
      card.style.setProperty('--paper', e.color)
      card.innerHTML = found
        ? `<div class="sticker">${e.icon}</div><b>${esc(e.title)}</b><i>${esc(e.note)}</i>`
        : `<div class="sticker empty">?</div><b>· · ·</b><i>${esc(e.hint)}</i>`
      grid.appendChild(card)
    })
    pages.appendChild(grid)
  }
  private refreshCount() { this.journalCount.textContent = `${this.journal.count}/${this.journal.total}` }

  toggleJournal(force?: boolean) {
    const open = force ?? this.journalEl.classList.contains('hidden')
    if (open === !this.journalEl.classList.contains('hidden')) return
    if (open) { this.settingsEl.classList.add('hidden'); this.renderJournal() }
    this.journalEl.classList.toggle('hidden', !open)
    this.lock(open ? 1 : -1)
  }

  /* ------------------------------------------------------------- settings */
  private buildSettings() {
    const s = this.save.data.settings
    this.settingsEl.innerHTML = `
      <div class="panel">
        <button class="close" aria-label="Close settings">✕</button>
        <h2>Settings</h2>
        <label>Character <select data-k="character"><option value="3d">Felt doll (3D)</option><option value="2d">Paper doll (2D)</option></select></label>
        <label>Sound <input type="range" min="0" max="1" step="0.05" data-k="volume"></label>
        <label>Music <input type="range" min="0" max="1" step="0.05" data-k="music"></label>
        <label>Time of day
          <select data-k="mood"><option value="morning">Morning</option><option value="afternoon">Afternoon</option><option value="golden">Golden hour</option><option value="evening">Evening</option><option value="night">Night</option></select>
        </label>
        <label class="check"><input type="checkbox" data-k="autoTime"> Let the day pass</label>
        <label>Weather <select data-k="weather"><option value="clear">Clear</option><option value="rain">Rain</option></select></label>
        <label>Motion <select data-k="cadence"><option value="handmade">Handmade (15 per second)</option><option value="classic">Classic stop-motion (12)</option><option value="smooth">Smooth</option></select></label>
        <label class="check"><input type="checkbox" data-k="calm"> Calm: no wobble, no camera drift</label>
        <label>Detail <select data-k="quality"><option value="auto">Automatic</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
        <div class="row"><button class="btn small" data-act="forget">Forget everything</button><span class="fine">Changes to detail apply after a reload.</span></div>
      </div>`
    const panel = this.settingsEl
    const apply = () => {
      const next: Settings = { ...DEFAULT_SETTINGS, ...this.save.data.settings }
      panel.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-k]').forEach((i) => {
        const k = i.dataset.k as keyof Settings
        const v = i instanceof HTMLInputElement && i.type === 'checkbox' ? i.checked : i instanceof HTMLInputElement && i.type === 'range' ? Number(i.value) : i.value
        ;(next as unknown as Record<string, unknown>)[k] = v
      })
      this.save.data.settings = next
      this.save.touch()
      this.onSettings(next)
    }
    panel.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-k]').forEach((i) => {
      const k = i.dataset.k as keyof Settings
      if (i instanceof HTMLInputElement && i.type === 'checkbox') i.checked = Boolean(s[k])
      else i.value = String(s[k])
      i.addEventListener('input', apply)
      i.addEventListener('change', apply)
    })
    ;(panel.querySelector('.close') as HTMLElement).addEventListener('click', () => this.toggleSettings(false))
    panel.addEventListener('click', (e) => { if (e.target === panel) this.toggleSettings(false) })
    ;(panel.querySelector('[data-act="forget"]') as HTMLElement).addEventListener('click', () => {
      if (confirm('Forget everything you have found, and start the village again?')) { this.save.reset(); this.onReset() }
    })
  }
  syncSettings() {
    const s = this.save.data.settings
    this.settingsEl.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-k]').forEach((i) => {
      const k = i.dataset.k as keyof Settings
      if (i instanceof HTMLInputElement && i.type === 'checkbox') i.checked = Boolean(s[k])
      else i.value = String(s[k])
    })
  }
  toggleSettings(force?: boolean) {
    const open = force ?? this.settingsEl.classList.contains('hidden')
    if (open === !this.settingsEl.classList.contains('hidden')) return
    if (open) { this.journalEl.classList.contains('hidden') || this.toggleJournal(false); this.syncSettings() }
    this.settingsEl.classList.toggle('hidden', !open)
    this.lock(open ? 1 : -1)
  }

  /* ------------------------------------------------------------------ keys */
  private onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) { if (e.key === 'Escape') (e.target as HTMLElement).blur(); return }
    const k = e.key.toLowerCase()
    if (this.titleEl.isConnected && !this.titleEl.classList.contains('leaving')) {
      if (k === 'enter' || k === ' ') (this.titleEl.querySelector('.btn.primary') as HTMLElement | null)?.click()
      return
    }
    if (this.dialogResolve && (k === 'e' || k === 'enter' || k === ' ')) { e.preventDefault(); this.advanceDialog(); return }
    if (this.noticeResolve && (k === 'e' || k === 'enter' || k === ' ' || k === 'escape')) { e.preventDefault(); this.closeNotice(); return }
    if (k === 'j') this.toggleJournal()
    else if (k === 'escape') { if (!this.journalEl.classList.contains('hidden')) this.toggleJournal(false); else this.toggleSettings() }
    else if (k === 'm') (this.hud.querySelector('[data-act="sound"]') as HTMLElement).click()
  }

  dispose() { removeEventListener('keydown', this.onKey) }
}
