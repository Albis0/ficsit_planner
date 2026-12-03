/** The orange of the cards' headings, for an area nobody has coloured. */
export const AREA_COLOR = '#fa9549';

/** A colour the way the eye weighs it: the same lightness looks equally light at every hue (unlike HSV). */
export interface Oklch {
  /** 0 (black) to 1 (white). */
  l: number;
  /** How strong; 0 is grey, about 0.3 is the strongest a screen shows. */
  c: number;
  /** Degrees, 0 to 360. */
  h: number;
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLinear = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

export function hexToOklch(hex: string): Oklch {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => toLinear(x / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(a, bb), h: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360 };
}

/** Linear sRGB of an Oklch colour; a channel outside 0..1 means the screen cannot show it. */
function linearOf({ l, c, h }: Oklch): number[] {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const [x, y, z] = [
    l + 0.3963377774 * a + 0.2158037573 * b,
    l - 0.1055613458 * a - 0.0638541728 * b,
    l - 0.0894841775 * a - 1.291485548 * b,
  ].map((v) => v ** 3);
  return [
    4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
    -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
    -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
  ];
}

const inGamut = (rgb: number[]) => rgb.every((v) => v >= -0.0005 && v <= 1.0005);

/** The hex of a colour; one too strong for a screen keeps its lightness and hue and gives up strength. */
export function oklchToHex(color: Oklch): string {
  let { c } = color;
  if (!inGamut(linearOf({ ...color, c }))) {
    let [lo, hi] = [0, c];
    for (let i = 0; i < 24; i++) {
      c = (lo + hi) / 2;
      if (inGamut(linearOf({ ...color, c }))) lo = c;
      else hi = c;
    }
    c = lo;
  }
  return `#${linearOf({ ...color, c })
    .map((v) =>
      Math.round(fromLinear(Math.min(1, Math.max(0, v))) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}
