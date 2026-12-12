// Reads an Unreal translation table (.locres, versions 1-3): namespace + key -> text.
import fs from 'node:fs';

export function readLocres(file) {
  const b = fs.readFileSync(file);
  let o = 16; // magic
  const ver = b[o++];
  let strOff = -1;
  if (ver >= 1) {
    strOff = Number(b.readBigInt64LE(o));
    o += 8;
  }
  if (ver >= 2) o += 4; // entry count
  const fstr = () => {
    const n = b.readInt32LE(o);
    o += 4;
    if (n === 0) return '';
    if (n < 0) {
      const s = b.toString('utf16le', o, o + (-n - 1) * 2);
      o += -n * 2;
      return s;
    }
    const s = b.toString('utf8', o, o + n - 1);
    o += n;
    return s;
  };
  const body = o;
  o = strOff;
  const count = b.readInt32LE(o);
  o += 4;
  const strings = [];
  for (let i = 0; i < count; i++) {
    strings.push(fstr());
    if (ver >= 2) o += 4; // reference count
  }
  o = body;
  const out = new Map();
  const spaces = b.readInt32LE(o);
  o += 4;
  for (let i = 0; i < spaces; i++) {
    if (ver >= 2) o += 4;
    const ns = fstr();
    const keys = b.readInt32LE(o);
    o += 4;
    for (let j = 0; j < keys; j++) {
      if (ver >= 2) o += 4;
      const key = fstr();
      o += 4; // source text hash
      out.set(`${ns}\u0001${key}`, strings[b.readInt32LE(o)]);
      o += 4;
    }
  }
  return out;
}
