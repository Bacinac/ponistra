import { load } from './dictionaries';
import { LANGUAGES } from './index';

// A page waits for its language to arrive before it draws; a test draws at once in either.
await Promise.all(LANGUAGES.map(load));
