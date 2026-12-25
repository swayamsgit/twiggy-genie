// Generates public-his/group.html from src/guest.js so the guest page has one
// source. The static copy reads its token from ?t=; the worker-served copy takes
// it from the path.
import { writeFileSync } from 'node:fs';
import { renderGuestPage } from '../src/guest.js';

const html = renderGuestPage('', { apiBase: 'https://twiggy-genie.swayamsdeep444.workers.dev' })
  .replace('const TOKEN = "";', "const TOKEN = new URLSearchParams(location.search).get('t') || '';");
writeFileSync(new URL('../public-his/group.html', import.meta.url), html);
console.log('group.html', html.length, 'bytes');
