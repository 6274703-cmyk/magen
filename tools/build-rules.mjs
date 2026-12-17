// Generates rules/minimal.json, balanced.json, aggressive.json from lib/block-sets.js.
// Edit the lists, run `node tools/build-rules.mjs`, reload the extension.
import { writeFileSync } from 'node:fs';
import { SETS } from '../lib/block-sets.js';

const ALL_TYPES = ['script', 'image', 'sub_frame', 'xmlhttprequest', 'stylesheet', 'media', 'font', 'ping', 'websocket', 'other'];

for (const [name, set] of Object.entries(SETS)) {
  const rules = [];
  let id = 1;
  rules.push({
    id: id++, priority: 1, action: { type: 'block' },
    condition: { requestDomains: set.domains, resourceTypes: ALL_TYPES }
  });
  for (const { f, types } of set.filters) {
    rules.push({
      id: id++, priority: 1, action: { type: 'block' },
      condition: { urlFilter: f, resourceTypes: types || ALL_TYPES }
    });
  }
  writeFileSync(new URL(`../rules/${name}.json`, import.meta.url), JSON.stringify(rules, null, 2) + '\n');
  console.log(name, rules.length, 'rules,', set.domains.length, 'domains');
}
