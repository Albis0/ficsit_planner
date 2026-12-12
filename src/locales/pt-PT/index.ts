import { a as _a } from './a';
import { b as _b } from './b';
import type { Messages } from '../../lib/lang';

export default { ..._a, ..._b } satisfies Partial<Messages>;
