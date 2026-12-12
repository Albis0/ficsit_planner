import type { Messages } from '../../lib/lang';
import { part1 } from './part1';
import { part2 } from './part2';
import { part3 } from './part3';
import { part4 } from './part4';
import { part5 } from './part5';

/** Turkish. A string left out here shows in English; tests/lang.test.ts keeps keys and {placeholders} in step with English. */
export default { ...part1, ...part2, ...part3, ...part4, ...part5 } satisfies Partial<Messages>;
