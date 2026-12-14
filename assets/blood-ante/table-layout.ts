type Vector = readonly [number, number, number];
export const bossPosition = [0, 0.26, -3.4] as const;
export const tableScale = [3 / 0.62, 0.98 / 0.525, 2.35 / 0.62] as const;

/** Shared by the deck model, its hover lift and the lesson camera. */
export function playerDeckPosition(aspect: number) {
  return aspect < 1.2 ? { x: -.55, z: 1.48 } : { x: -1.28, z: 1.82 };
}

export function linearColor(hex: number): Vector {
  const linear = (channel: number) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return [linear(hex >> 16), linear((hex >> 8) & 255), linear(hex & 255)];
}

export function lightDirection(origin: Vector, target: Vector): Vector {
  const x = target[0] - origin[0];
  const y = target[1] - origin[1];
  const z = target[2] - origin[2];
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
}
