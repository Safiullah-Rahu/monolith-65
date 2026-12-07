/**
 * 65% ANSI layout, 67 keys, rotary encoder in the top-right slot.
 * Units: 1u = 19.05 mm = 1 world unit. Rows run back (0) to front (4).
 */

export type KeyKind = 'alpha' | 'mod' | 'accent';

export interface KeyDef {
  /** Index into every per-key buffer. */
  index: number;
  /** Visible legend. */
  label: string;
  /** KeyboardEvent.code values that press this key. */
  codes: string[];
  row: number;
  /** Left edge in units from the board's left edge. */
  x: number;
  width: number;
  kind: KeyKind;
  /** Centre in board space (x right, z toward the typist), set below. */
  cx: number;
  cz: number;
}

type Spec = [label: string, width: number, kind: KeyKind, codes: string[]];

const k = (label: string, codes: string | string[], width = 1, kind: KeyKind = 'alpha'): Spec => [
  label,
  width,
  kind,
  Array.isArray(codes) ? codes : [codes],
];

const letters = (s: string): Spec[] => s.split('').map((c) => k(c, `Key${c}`));

const ROWS: Spec[][] = [
  [
    k('esc', ['Escape', 'Backquote'], 1, 'accent'),
    k('1', 'Digit1'),
    k('2', 'Digit2'),
    k('3', 'Digit3'),
    k('4', 'Digit4'),
    k('5', 'Digit5'),
    k('6', 'Digit6'),
    k('7', 'Digit7'),
    k('8', 'Digit8'),
    k('9', 'Digit9'),
    k('0', 'Digit0'),
    k('-', 'Minus'),
    k('=', 'Equal'),
    k('back', 'Backspace', 2, 'mod'),
  ],
  [
    k('tab', 'Tab', 1.5, 'mod'),
    ...letters('QWERTYUIOP'),
    k('[', 'BracketLeft'),
    k(']', 'BracketRight'),
    k('\\', 'Backslash', 1.5, 'mod'),
    k('pgup', ['PageUp', 'Home', 'Delete', 'Insert'], 1, 'mod'),
  ],
  [
    k('caps', 'CapsLock', 1.75, 'mod'),
    ...letters('ASDFGHJKL'),
    k(';', 'Semicolon'),
    k("'", 'Quote'),
    k('enter', ['Enter', 'NumpadEnter'], 2.25, 'accent'),
    k('pgdn', 'PageDown', 1, 'mod'),
  ],
  [
    k('shift', 'ShiftLeft', 2.25, 'mod'),
    ...letters('ZXCVBNM'),
    k(',', 'Comma'),
    k('.', 'Period'),
    k('/', 'Slash'),
    k('shift', 'ShiftRight', 1.75, 'mod'),
    k('↑', 'ArrowUp', 1, 'mod'),
    k('end', 'End', 1, 'mod'),
  ],
  [
    k('ctrl', 'ControlLeft', 1.25, 'mod'),
    k('opt', ['MetaLeft', 'OSLeft'], 1.25, 'mod'),
    k('alt', 'AltLeft', 1.25, 'mod'),
    k('', 'Space', 6.25, 'alpha'),
    k('alt', 'AltRight', 1, 'mod'),
    k('fn', ['ContextMenu', 'F1'], 1, 'mod'),
    k('ctrl', 'ControlRight', 1, 'mod'),
    k('←', 'ArrowLeft', 1, 'mod'),
    k('↓', 'ArrowDown', 1, 'mod'),
    k('→', 'ArrowRight', 1, 'mod'),
  ],
];

export const BOARD_WIDTH_U = 16;
export const BOARD_DEPTH_U = 5;

/** Slot the encoder occupies (row 0, last unit). */
export const ENCODER_SLOT = { cx: BOARD_WIDTH_U / 2 - 0.5, cz: -BOARD_DEPTH_U / 2 + 0.5 };

function build(): KeyDef[] {
  const keys: KeyDef[] = [];
  ROWS.forEach((row, r) => {
    let x = 0;
    for (const [label, width, kind, codes] of row) {
      keys.push({
        index: keys.length,
        label,
        codes,
        row: r,
        x,
        width,
        kind,
        cx: x + width / 2 - BOARD_WIDTH_U / 2,
        cz: r + 0.5 - BOARD_DEPTH_U / 2,
      });
      x += width;
    }
  });
  return keys;
}

export const KEYS: readonly KeyDef[] = build();
export const KEY_COUNT = KEYS.length;

/** KeyboardEvent.code → key index. */
export const CODE_TO_KEY: ReadonlyMap<string, number> = new Map(KEYS.flatMap((key) => key.codes.map((c) => [c, key.index] as const)));

/** Finds the key under a point in board space (units). */
export function keyAt(x: number, z: number): number {
  const row = Math.floor(z + BOARD_DEPTH_U / 2);
  if (row < 0 || row >= ROWS.length) return -1;
  const lx = x + BOARD_WIDTH_U / 2;
  for (const key of KEYS) {
    if (key.row === row && lx >= key.x && lx < key.x + key.width) return key.index;
  }
  return -1;
}

/** Index of the first key whose legend matches a character, for typing cascades. */
export function keyForChar(ch: string): number {
  if (ch === ' ') return KEYS.findIndex((key) => key.codes.includes('Space'));
  const upper = ch.toUpperCase();
  const code = /[A-Z]/.test(upper) ? `Key${upper}` : /[0-9]/.test(ch) ? `Digit${ch}` : null;
  if (code) return CODE_TO_KEY.get(code) ?? -1;
  const byLabel = KEYS.findIndex((key) => key.label === ch);
  return byLabel;
}
