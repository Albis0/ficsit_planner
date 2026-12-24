// Tells the search engines that share IndexNow (Bing among them) which pages the live site has now. The key is public
// by design: the file of the same name on the site is what shows the request comes from its owner.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const key = readdirSync(join(root, 'public'))
  .map((f) => f.match(/^([0-9a-f]{32})\.txt$/)?.[1])
  .find(Boolean);
const urlList = [...readFileSync(join(root, 'dist', 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const host = new URL(urlList[0]).host;

// A search engine not being told is no reason to call a finished deploy failed.
try {
  const r = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host, key, keyLocation: `https://${host}/${key}.txt`, urlList }),
  });
  console.log(`IndexNow: ${urlList.length} addresses sent, answer ${r.status}`);
} catch (e) {
  console.log(`IndexNow: not sent (${e.message})`);
}
