// INR everywhere on both surfaces (the Command Centre and Enterprise Asset Intelligence):
// no dollar sign as currency, no USD label, in any page, component or data file they render.
// Illustrative sample figures are restated through lib/inr.js. Comments and internal field
// names (value_usd and the like) are not screens and are not checked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { inr, inrUsdM } from '../inr.js';

const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const ROOTS = ['app/eai', 'app/command-center', 'app/portfolio', 'app/tenants', 'app/asset-portfolio', 'app/datacenters', 'app/integrations',
  'app/incidents', 'app/maintenance', 'app/reports', 'app/scenarios', 'app/deployments', 'app/sustainability', 'app/settings', 'app/assets',
  'app/ai-insights', 'app/services', 'components/eai', 'components/asset-portfolio', 'components/command-center', 'components/eaiq', 'lib/eaiq', 'data'];
const SKIP = ['data/cockpit', 'data/eaiq-pack'];
const CURRENCY = [/\$\$\{/, /(?<![\w$\\])\$\d/, /['"]\$['"]/, />\s*\$\{[^}]+\}\s?[MKB]\b/, /[^`$\w]\$\{[^}]+\}\s?M\b/, /\bUSD\b/, /US\$/,
  /₹[\d,.]+\s?[MKB]\b/,                                                    // rupees in millions: lakh and crore instead
  /<DollarSign\b|Icon=\{DollarSign\}|[iI]con: DollarSign\b|CircleDollarSign|BadgeDollarSign/];   // a dollar icon is a dollar symbol

function* files(dir) {
  for (const f of readdirSync(join(ROOT, dir))) {
    const rel = `${dir}/${f}`;
    if (SKIP.some((s) => rel.startsWith(s))) continue;
    if (statSync(join(ROOT, rel)).isDirectory()) yield* files(rel);
    else if (/\.(js|jsx)$/.test(f) && !f.includes('.test.')) yield rel;
  }
}

test('no currency dollar sign or USD label on either surface', () => {
  const hits = [];
  for (const r of ROOTS) for (const f of files(r)) {
    readFileSync(join(ROOT, f), 'utf8').split('\n').forEach((line, i) => {
      const code = line.trim();
      if (code.startsWith('//') || code.startsWith('*') || code.startsWith('/*')) return;
      if (CURRENCY.some((re) => re.test(code))) hits.push(`${f}:${i + 1}  ${code.slice(0, 100)}`);
    });
  }
  assert.deepEqual(hits, []);
});

test('INR is written the way an Indian finance audience reads it', () => {
  assert.equal(inr(2.46e9 * 84), '₹20,664 crore');
  assert.equal(inr(4.5e5), '₹4.5 lakh');
  assert.equal(inr(16085), '₹16,085');
  assert.equal(inrUsdM(24.7), '₹207.5 crore');
});
