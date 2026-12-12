/** Small line icons for the chrome (game icons are for items and buildings). Drawn in currentColor. */
const PATHS = {
  // Sawtooth factory roof with a chimney.
  factory: 'M3 20V10l5 3V10l5 3V10l5 3V4h3v16z M7 16h2 M11 16h2 M15 16h2',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  // An open manual.
  book: 'M12 6.5C10 5 7 4.5 3 5v13c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5V5c-4-.5-7 0-9 1.5z M12 6.5v13',
  // A folded paper map.
  map: 'M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z M9 4v13.5 M15 6.5V20',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6 M12 17h.01',
  gear: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.5 7.5 0 0 0 7 6.5l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.5 7.5 0 0 0 2.6-1.5l2.4 1 2-3.4z',
  // A pocket calculator: screen on top, keys below.
  calculator: 'M5 3h14v18H5z M8 6h8v4H8z M8 14h.01 M12 14h.01 M16 14h.01 M8 18h.01 M12 18h.01 M16 18h.01',
  flag: 'M5 21V4 M5 4h11l-2 4 2 4H5',
  bug: 'M8 8a4 4 0 0 1 8 0 M7 10h10v4a5 5 0 0 1-10 0z M12 10v9 M3 12h4 M17 12h4 M4 7l3 2 M20 7l-3 2 M4 18l3-2 M20 18l-3-2',
  bulb: 'M9 18h6 M10 21h4 M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V17h5v-1.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z',
  check: 'M4 12.5 9.5 18 20 6.5',
  close: 'M6 6l12 12 M18 6 6 18',
  // Speaker with sound waves, and a stop square.
  speaker: 'M4 9v6h4l5 4V5L8 9z M16.5 9a4 4 0 0 1 0 6 M19 6.5a8 8 0 0 1 0 11',
  stop: 'M7 7h10v10H7z',
  layout: 'M3 4h18v16H3z M3 9h18 M9 9v11',
  // Two windows, one behind the other: a world is a desktop of its own.
  worlds: 'M8 8h13v12H8z M8 12h13 M3 16V4h13',
  floor: 'M3 3h18v18H3z M3 9h18 M3 15h18 M9 3v18 M15 3v18',
  palette:
    'M12 3a9 9 0 1 0 0 18c1 0 1.6-.8 1.6-1.6 0-.9-.7-1.3-.7-2.1 0-.9.7-1.6 1.6-1.6H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z M7.5 11.5h.01 M10 7.5h.01 M14.5 7.5h.01',
  sliders: 'M4 6h10 M18 6h2 M4 12h4 M12 12h8 M4 18h12 M20 18h0 M14 4v4 M8 10v4 M16 16v4',
  database: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6 M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  cloud: 'M7 18a4 4 0 0 1-.6-8A5.6 5.6 0 0 1 17 8.600 4.700 4.700 0 0 1 17 18z',
  battery: 'M3 7h16v10H3z M21 10v4 M6 10v4 M9 10v4',
  plus: 'M12 5v14 M5 12h14',
  lock: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4',
  send: 'M3 11 21 3l-8 18-2-8z M11 13l10-10',
  download: 'M12 4v11 M7 10l5 5 5-5 M4 20h16',
  upload: 'M12 20V9 M7 14l5-5 5 5 M4 4h16',
  /** An arrow going down into a tray: something comes in from outside (a game save). */
  import: 'M12 3v11 M7.5 9.5 12 14l4.5-4.5 M4 13v7h16v-7',
  reset: 'M4 4v6h6 M5.5 15a7.5 7.5 0 1 0 1.8-7.8L4 10',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13',
  share:
    'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M8.6 13.5l6.8 4 M15.4 6.5l-6.8 4',
  copy: 'M8 8h12v12H8z M16 8V4H4v12h4',
  rename: 'M4 20h4L19 9l-4-4L4 16z M13 7l4 4',
  picture: 'M4 4h16v16H4z M8 14l3-3 5 5 M15 9h.01',
  more: 'M5 12h.01 M12 12h.01 M19 12h.01',
  news: 'M4 5h16v14H4z M8 9h8 M8 13h8 M8 17h5',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z M15.5 15.5 21 21',
  // Back and forward along a bent arrow, as undo and redo are everywhere.
  undo: 'M9 14 4 9l5-5 M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  redo: 'M15 14l5-5-5-5 M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
  // One card feeding two, laid out left to right.
  tidy: 'M3 9.5h6v5H3z M15 4h6v5h-6z M15 15h6v5h-6z M9 12h3 M12 6.5v11 M12 6.5h3 M12 17.5h3',
  // Round arrows: start again.
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M4 4l16 16',
  chevronLeft: 'M15 5l-7 7 7 7',
  chevronUp: 'M5 15l7-7 7 7',
  chevronDown: 'M5 9l7 7 7-7',
  chevronRight: 'M9 5l7 7-7 7',
  // Drawn on the 24 box's own middle, so they sit optically centred where a typed arrow sits on its baseline.
  arrowRight: 'M4 12h16 M14 6l6 6-6 6',
  arrowDown: 'M12 4v16 M6 14l6 6 6-6',
  github:
    'M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.7c-2.8.6-3.4-1.3-3.4-1.3-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.3 1.1 2.9.8.1-.6.3-1.1.6-1.3-2.2-.3-4.6-1.1-4.6-5a3.9 3.9 0 0 1 1-2.7 3.6 3.6 0 0 1 .1-2.7s.8-.3 2.8 1a9.6 9.6 0 0 1 5 0c1.9-1.3 2.8-1 2.8-1 .5 1.4.2 2.4.1 2.7a3.9 3.9 0 0 1 1 2.7c0 3.9-2.3 4.7-4.6 5 .4.3.7.9.7 1.9v2.8c0 .3.2.6.7.5A10 10 0 0 0 12 2z',
} as const;

export type GlyphName = keyof typeof PATHS;

export function Glyph({
  name,
  size = 20,
  className,
  weight = 1.8,
}: {
  name: GlyphName;
  size?: number;
  className?: string;
  weight?: number;
}) {
  const filled = name === 'bolt' || name === 'github';
  return (
    <svg
      className={`glyph ${className ?? ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={weight}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
