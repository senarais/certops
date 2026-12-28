#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const dir = mkdtempSync(path.join(tmpdir(), 'certops-export-test-'));
try {
  // Run the real exporter and metrics against synthetic content, not exam banks.
  mkdirSync(path.join(dir, 'lib'));
  copyFileSync('scripts/export-hf-dataset.mjs', path.join(dir, 'export-hf-dataset.mjs'));
  copyFileSync('scripts/lib/distractor-metrics.mjs', path.join(dir, 'lib/distractor-metrics.mjs'));
  writeFileSync(path.join(dir, 'lib/content-io.mjs'), `
    export const flatten = packs => packs.flatMap(p => p.items.map(item => ({ item })));
    export const loadAllContent = async () => ({
      fixture: {
        cert: { id: 'fixture', status: 'live' },
        questionPacks: [{ items: [
          { id: 'single', type: 'single', question: 'Synthetic single', options: [{ id: 'a', text: 'One' }, { id: 'b', text: 'Two' }], correctAnswers: ['a'] },
          { id: 'multiple', type: 'multiple', question: 'Synthetic multiple', options: [{ id: 'a', text: 'One' }, { id: 'b', text: 'Two' }, { id: 'c', text: 'Three' }], correctAnswers: ['a', 'b'] }
        ] }],
        flashcardPacks: []
      }
    });
  `);
  const out = path.join(dir, 'out');
  const run = datasetId => {
    const env = { ...process.env };
    delete env.HF_DATASET_ID;
    if (datasetId) env.HF_DATASET_ID = datasetId;
    execFileSync(process.execPath, [path.join(dir, 'export-hf-dataset.mjs'), '--out', out], { env });
    return readFileSync(path.join(out, 'README.md'), 'utf8');
  };
  for (const [datasetId, expected] of [[undefined, 'mchittineni/certops'], ['example/synthetic', 'example/synthetic']]) {
    const card = run(datasetId);
    const rows = readFileSync(path.join(out, 'questions.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.deepEqual(rows.map(row => row.type), ['single', 'multiple']);
    assert.ok(card.includes('`multiple` where more than one applies.'));
    assert.ok(!card.includes('REPLACE_WITH'));
    assert.ok(card.includes(`load_dataset("${expected}", "questions", split="train")`));
  }
  console.log('  ok  dataset card matches exported type and uses the default or configured repository');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
