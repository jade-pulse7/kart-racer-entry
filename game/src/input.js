// Keyboard input: arrows / WASD to drive, Space or Enter to use an item and to
// start, R to restart. Edges (press events) are consumed once per frame.

const DRIVE_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
]);

export function createInput(target = window) {
  const down = new Set();
  const edges = { use: false, start: false, restart: false };

  const onDown = (e) => {
    const c = e.code;
    if (DRIVE_KEYS.has(c) || c === 'Space') e.preventDefault();
    if (e.repeat) return;
    down.add(c);
    if (c === 'Space' || c === 'Enter' || c === 'NumpadEnter') {
      edges.use = true;
      edges.start = true;
    }
    if (c === 'KeyR') edges.restart = true;
  };
  const onUp = (e) => {
    down.delete(e.code);
  };
  const onBlur = () => {
    down.clear();
  };

  target.addEventListener('keydown', onDown, { passive: false });
  target.addEventListener('keyup', onUp);
  target.addEventListener('blur', onBlur);

  return {
    down: (code) => down.has(code),
    takeUse() {
      const v = edges.use;
      edges.use = false;
      return v;
    },
    takeStart() {
      const v = edges.start;
      edges.start = false;
      return v;
    },
    takeRestart() {
      const v = edges.restart;
      edges.restart = false;
      return v;
    },
    clearEdges() {
      edges.use = edges.start = edges.restart = false;
    },
  };
}
