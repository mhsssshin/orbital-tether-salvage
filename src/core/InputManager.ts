/** InputManager — keyboard + mouse aim + touch (floating stick and buttons). */

export interface Vec2 {
  x: number;
  y: number;
}

const BLOCK_KEYS = new Set([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
]);

export class InputManager {
  private keys = new Set<string>();
  private pressEdge = false;
  private releaseEdge = false;
  private releaseAllEdge = false;
  private pauseEdge = false;
  private dockEdge = false;
  private muteEdge = false;
  private joy: Vec2 = { x: 0, y: 0 };
  private tetherHeld = false;
  mouse: Vec2 | null = null;
  mouseDown = false;
  touchMode = false;
  onTouchModeChange: ((touch: boolean) => void) | null = null;

  setDeviceType(type: string | null): void {
    if (!type) return;
    const touch = type === 'mobile' || type === 'tablet';
    if (touch !== this.touchMode) {
      this.touchMode = touch;
      this.onTouchModeChange?.(touch);
    }
  }

  private onFirstTouch = (): void => {
    if (!this.touchMode) {
      this.touchMode = true;
      this.onTouchModeChange?.(true);
    }
  };

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp, { passive: false });
    window.addEventListener('blur', this.clearKeys);
    canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    canvas.addEventListener('mousemove', this.onMouseMove);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('touchstart', this.onFirstTouch, { passive: true });
    // CrazyGames guideline: decide from system info, not from touch support
    // (many desktop laptops have touch screens). Primary coarse pointer is the
    // fallback outside the portal; a real touch later switches layouts.
    this.touchMode = matchMedia('(pointer: coarse)').matches;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (BLOCK_KEYS.has(e.code)) e.preventDefault();
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    if (!this.keys.has(e.code)) {
      if (e.code === 'KeyP' || e.code === 'Escape') this.pauseEdge = true;
      if (e.code === 'KeyE') this.dockEdge = true;
      if (e.code === 'KeyQ') this.releaseAllEdge = true;
      if (e.code === 'KeyM') this.muteEdge = true;
    }
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (BLOCK_KEYS.has(e.code)) e.preventDefault();
    this.keys.delete(e.code);
  };

  private clearKeys = (): void => {
    this.keys.clear();
    this.resetPointer();
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (e.button === 0) {
      if (!this.mouseDown) this.pressEdge = true;
      this.mouseDown = true;
      this.tetherHeld = true;
    } else if (e.button === 2) {
      this.releaseAllEdge = true;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0 && this.mouseDown) {
      this.mouseDown = false;
      this.tetherHeld = false;
      this.releaseEdge = true;
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    this.mouse = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  get axis(): Vec2 {
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;
    x += this.joy.x;
    y += this.joy.y;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  get boostHeld(): boolean {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('Space');
  }

  get heldTether(): boolean {
    return this.tetherHeld;
  }

  consumePress(): boolean {
    const v = this.pressEdge;
    this.pressEdge = false;
    return v;
  }

  consumeRelease(): boolean {
    const v = this.releaseEdge;
    this.releaseEdge = false;
    return v;
  }

  consumeReleaseAll(): boolean {
    const v = this.releaseAllEdge;
    this.releaseAllEdge = false;
    return v;
  }

  consumePause(): boolean {
    const v = this.pauseEdge;
    this.pauseEdge = false;
    return v;
  }

  consumeDock(): boolean {
    const v = this.dockEdge;
    this.dockEdge = false;
    return v;
  }

  consumeMute(): boolean {
    const v = this.muteEdge;
    this.muteEdge = false;
    return v;
  }

  /** Virtual joystick vector (-1..1) supplied by the DOM stick. */
  setJoystick(x: number, y: number): void {
    this.joy.x = x;
    this.joy.y = y;
  }

  /** Mobile TETHER button: press and hold to keep lines, release to throw. */
  setTetherButton(down: boolean): void {
    if (down && !this.tetherHeld) this.pressEdge = true;
    if (!down && this.tetherHeld) this.releaseEdge = true;
    this.tetherHeld = down;
  }

  toggleTetherButton(): void {
    this.setTetherButton(!this.tetherHeld);
  }

  triggerReleaseAll(): void {
    this.releaseAllEdge = true;
  }

  resetPointer(): void {
    this.mouseDown = false;
    this.tetherHeld = false;
  }

  clearEdges(): void {
    this.pressEdge = false;
    this.releaseEdge = false;
    this.releaseAllEdge = false;
    this.pauseEdge = false;
    this.dockEdge = false;
    this.muteEdge = false;
  }
}
