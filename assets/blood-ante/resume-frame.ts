// OffscreenCanvas can keep presenting the last corridor frame after the world
// and the HUD have switched. Compare only the game canvas, excluding the HUD.
export function changedScene(before: Uint8ClampedArray, after: Uint8ClampedArray) {
  // Compare spatial colour patterns independently of the lamp's brightness.
  let dot = 0, a = 0, b = 0;
  for (let i = 0; i < before.length; i++) {
    if (i % 4 === 3) continue;
    const x = before[i]!, y = after[i]!;
    dot += x * y;
    a += x * x;
    b += y * y;
  }
  return a > 0 && b > 0 && dot < .9 * Math.sqrt(a * b);
}

export function watchCorridorFrame(surface: HTMLCanvasElement | null) {
  if (!surface) return;
  const canvas = surface.ownerDocument.createElement('canvas');
  canvas.width = 16;
  canvas.height = 9;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const sample = () => {
    try {
      ctx.drawImage(surface, 0, 0, canvas.width, canvas.height);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    } catch {
      // Some hosts don't expose a readable canvas. Use the game phase there.
      return undefined;
    }
  };
  const before = sample();
  if (!before) return;
  return () => {
    const after = sample();
    return !!after && changedScene(before, after);
  };
}
