import { a as _a } from './a';
import { b as _b } from './b';
import { c1 as _c1 } from './c1';
import { c2 as _c2 } from './c2';
import { c3 as _c3 } from './c3';
import { d as _d } from './d';
import type { Messages } from '../../lib/lang';

export default { ..._a, ..._b, ..._c1, ..._c2, ..._c3, ..._d } satisfies Partial<Messages>;
