/**
 * Keyboard, mouse and touch, folded into one small state: a movement vector (relative to the screen), run, a camera drag, and
 * one-shot presses (interact, journal, escape). Touch gets a floating joystick on the left and a drag-to-look on the right.
 */
export class Input {
  readonly keys = new Set<string>()
  /** -1…1 on each axis, x right, y forward. */
  move = { x: 0, y: 0 }
  run = false
  /** Pending camera rotation from dragging, in radians (consumed by the camera). */
  look = { yaw: 0, pitch: 0 }
  zoom = 0
  private presses = new Set<string>()
  private dragging = false
  private lastX = 0
  private lastY = 0
  private touchMove: { id: number; ox: number; oy: number } | null = null
  private touchLook: { id: number; x: number; y: number } | null = null
  private touchMoveVec = { x: 0, y: 0 }
  enabled = true
  /** The element that should not steal clicks (UI sits above it). */
  isTouch = matchMedia('(pointer: coarse)').matches

  constructor(private el: HTMLElement) {
    addEventListener('keydown', this.onKeyDown)
    addEventListener('keyup', this.onKeyUp)
    addEventListener('blur', () => this.keys.clear())
    el.addEventListener('pointerdown', this.onPointerDown)
    addEventListener('pointermove', this.onPointerMove)
    addEventListener('pointerup', this.onPointerUp)
    addEventListener('pointercancel', this.onPointerUp)
    el.addEventListener('wheel', this.onWheel, { passive: true })
    el.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return
    const k = e.key.toLowerCase()
    if (!this.keys.has(k)) this.presses.add(k)
    this.keys.add(k)
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault()
  }
  private onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.key.toLowerCase()) }

  private onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      const half = this.el.clientWidth / 2
      if (e.clientX < half && !this.touchMove) this.touchMove = { id: e.pointerId, ox: e.clientX, oy: e.clientY }
      else if (!this.touchLook) this.touchLook = { id: e.pointerId, x: e.clientX, y: e.clientY }
      return
    }
    if (e.button === 0 || e.button === 2) {
      this.dragging = true
      this.lastX = e.clientX
      this.lastY = e.clientY
    }
  }
  private onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      if (this.touchMove && e.pointerId === this.touchMove.id) {
        const dx = (e.clientX - this.touchMove.ox) / 60, dy = (e.clientY - this.touchMove.oy) / 60
        const l = Math.hypot(dx, dy)
        const s = l > 1 ? 1 / l : 1
        this.touchMoveVec = { x: dx * s, y: -dy * s }
        if (l < 0.18) this.touchMoveVec = { x: 0, y: 0 }
      } else if (this.touchLook && e.pointerId === this.touchLook.id) {
        this.look.yaw -= (e.clientX - this.touchLook.x) * 0.006
        this.look.pitch += (e.clientY - this.touchLook.y) * 0.004
        this.touchLook.x = e.clientX
        this.touchLook.y = e.clientY
      }
      return
    }
    if (!this.dragging) return
    this.look.yaw -= (e.clientX - this.lastX) * 0.0055
    this.look.pitch += (e.clientY - this.lastY) * 0.0042
    this.lastX = e.clientX
    this.lastY = e.clientY
  }
  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      if (this.touchMove?.id === e.pointerId) { this.touchMove = null; this.touchMoveVec = { x: 0, y: 0 } }
      if (this.touchLook?.id === e.pointerId) this.touchLook = null
      return
    }
    this.dragging = false
  }
  private onWheel = (e: WheelEvent) => { this.zoom += Math.sign(e.deltaY) * 0.6 }

  /** Reads the keys into move/run; call once a frame. */
  poll() {
    if (!this.enabled) { this.move = { x: 0, y: 0 }; this.run = false; return }
    let x = 0, y = 0
    if (this.keys.has('w') || this.keys.has('arrowup')) y += 1
    if (this.keys.has('s') || this.keys.has('arrowdown')) y -= 1
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1
    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1
    x += this.touchMoveVec.x
    y += this.touchMoveVec.y
    const l = Math.hypot(x, y)
    if (l > 1) { x /= l; y /= l }
    this.move = { x, y }
    this.run = this.keys.has('shift') || Math.hypot(this.touchMoveVec.x, this.touchMoveVec.y) > 0.92
    if (this.keys.has('q') || this.keys.has('[')) this.look.yaw += 0.03
    if (this.keys.has('r') || this.keys.has(']')) this.look.yaw -= 0.03
  }

  /** True once per key press. */
  pressed(...keys: string[]): boolean {
    for (const k of keys) if (this.presses.delete(k)) return true
    return false
  }
  endFrame() { this.presses.clear() }

  /** Drains the pending look rotation. */
  takeLook() {
    const l = { ...this.look, zoom: this.zoom }
    this.look.yaw = 0; this.look.pitch = 0; this.zoom = 0
    return l
  }
}
