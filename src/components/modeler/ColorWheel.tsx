import { useRef, useState } from 'react';
import { hexToOklch, oklchToHex } from '../../lib/model/color';

const SIZE = 148;
/** The strength at the wheel's rim; the slider runs over the lightness the eye reads as colour, not as black or white. */
const C_MAX = 0.2;
const L_MIN = 0.2;
const L_MAX = 0.95;
const lightOf = (slider: number) => L_MIN + ((L_MAX - L_MIN) * (slider - 10)) / 90;
const sliderOf = (l: number) => Math.round(Math.min(100, Math.max(10, 10 + ((l - L_MIN) / (L_MAX - L_MIN)) * 90)));

/** '#abc123', 'abc123' or '#abc' as '#aabbcc'; anything else is not a colour yet. */
export function typedHex(text: string): string | undefined {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!m) return undefined;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return `#${h.toLowerCase()}`;
}

/**
 * Any colour: round for the hue (round the wheel) and how strong it is (out from the middle), a slider for how light.
 * While the pointer is down only the wheel and `onLive` hear of it (the floor takes the colour straight away); the model
 * is told once, on letting go, so a drag makes one undo step and no recalculation per move.
 */
export function ColorWheel({
  value,
  label,
  onChange,
  onLive,
}: {
  value: string;
  label: string;
  onChange: (hex: string) => void;
  onLive?: (hex: string) => void;
}) {
  const [live, setLive] = useState<string>();
  const [typed, setTyped] = useState<string>();
  const latest = useRef<string>(undefined);
  const hex = live ?? value;
  const c = hexToOklch(hex);
  const show = (next: string) => {
    latest.current = next;
    setLive(next);
    onLive?.(next);
  };
  const commit = () => {
    if (latest.current && latest.current !== value) onChange(latest.current);
    latest.current = undefined;
    setLive(undefined);
  };
  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    // The wheel starts at the top and runs clockwise.
    const h = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
    show(oklchToHex({ h, c: Math.min(1, Math.hypot(dx, dy) / (r.width / 2)) * C_MAX, l: Math.min(L_MAX, Math.max(L_MIN, c.l)) }));
  };
  const at = (Math.min(1, c.c / C_MAX) * SIZE) / 2;
  const a = (c.h * Math.PI) / 180;
  return (
    <div className="color-picker">
      <div
        className="color-wheel"
        role="slider"
        aria-label={label}
        aria-valuetext={hex}
        aria-valuenow={Math.round(c.h)}
        tabIndex={0}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          pick(e);
        }}
        onPointerMove={(e) => e.buttons && pick(e)}
        onPointerUp={commit}
        onPointerCancel={commit}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 6 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -6 : 0;
          if (!step) return;
          e.preventDefault();
          show(oklchToHex({ ...c, h: (c.h + step + 360) % 360, c: c.c || C_MAX }));
        }}
        onKeyUp={commit}
      >
        <span className="color-dot" style={{ left: SIZE / 2 + at * Math.sin(a), top: SIZE / 2 - at * Math.cos(a), background: hex }} />
      </div>
      <input
        type="range"
        className="color-light"
        aria-label={label}
        min={10}
        max={100}
        value={sliderOf(c.l)}
        style={{ background: `linear-gradient(90deg, ${oklchToHex({ ...c, l: L_MIN })}, ${oklchToHex({ ...c, l: L_MAX })})` }}
        onChange={(e) => show(oklchToHex({ ...c, l: lightOf(Number(e.target.value)) }))}
        onPointerUp={commit}
        onKeyUp={commit}
      />
      <input
        className="text-field color-hex"
        aria-label={`${label} (hex)`}
        maxLength={7}
        spellCheck={false}
        autoComplete="off"
        value={typed ?? hex}
        onChange={(e) => {
          setTyped(e.target.value);
          // Six digits are taken as they are typed; the short '#abc' waits for the field to be left.
          const next = e.target.value.replace('#', '').length === 6 ? typedHex(e.target.value) : undefined;
          if (next && next !== value) {
            onLive?.(next);
            onChange(next);
          }
        }}
        onBlur={() => {
          const next = typed === undefined ? undefined : typedHex(typed);
          if (next && next !== value) {
            onLive?.(next);
            onChange(next);
          }
          setTyped(undefined);
        }}
      />
    </div>
  );
}
