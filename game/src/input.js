// Input: keyboard (arrows / WASD, Space handbrake, P pause, M mute,
// Enter start, R restart) and mouse (click the on-screen buttons). The
// module only records what is held; main.js decides what it means in each
// screen state.
export function makeInput() {
  const keys = new Set();
  const pressed = new Set(); // keys pressed since the last consume()
  const clicks = []; // {x, y} in canvas pixels, consumed by the UI

  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'handbrake',
    Enter: 'enter',
    KeyP: 'pause',
    KeyM: 'mute',
    KeyR: 'restart',
    Escape: 'escape',
  };

  function onKeyDown(e) {
    const name = KEYMAP[e.code];
    if (!name) return;
    e.preventDefault();
    if (!keys.has(name)) pressed.add(name);
    keys.add(name);
  }
  function onKeyUp(e) {
    const name = KEYMAP[e.code];
    if (!name) return;
    keys.delete(name);
  }
  function onMouseDown(e) {
    const rect = e.target.getBoundingClientRect();
    clicks.push({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return {
    attachCanvas(canvas) {
      canvas.addEventListener('mousedown', onMouseDown);
    },
    held(name) { return keys.has(name); },
    // True once per physical press, then cleared.
    wasPressed(name) {
      if (pressed.has(name)) { pressed.delete(name); return true; }
      return false;
    },
    // Driving input for one frame: throttle, brake, steer, handbrake.
    drive() {
      return {
        throttle: (this.held('up') ? 1 : 0),
        brake: (this.held('down') ? 1 : 0),
        steer: (this.held('left') ? -1 : 0) + (this.held('right') ? 1 : 0),
        handbrake: this.held('handbrake'),
      };
    },
    // Clicks since the last call, as {x, y} canvas coordinates.
    takeClicks() { return clicks.splice(0, clicks.length); },
    // Clear the one-shot presses (called each frame after the UI read them).
    endFrame() { pressed.clear(); },
  };
}
