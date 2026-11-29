// Which character pairs the "other readings" use (src/results/lookalikes.ts LOOKALIKE_PAIRS),
// and what they give.
//
//   npm run build
//   node scripts/eval_lookalikes.mjs [--root data/evaluation/icpr]
//
// Ranking: each pair's share of the substitutions in the same-length misreads of the two OCR
// models on the ICPR validation split (true plates known), plus its share of the one-character
// disagreements on the project's Balneário Camboriú footage (CAMERA below). Then, on the ICPR
// test split and for the top K pairs: how often the true plate is one of the readings of a
// misread plate (one character replaced, valid Brazilian plates only, both formats of a plate
// once), how many readings a plate gets, and the same with the model's own alternatives
// (decoder candidates from 2 %). Checks that the top 15 are LOOKALIKE_PAIRS in that order.
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { LOOKALIKE_PAIRS, readingVariants } from '../dist/src/results/lookalikes.js';
import { plateTwins } from '../dist/src/results/plate-forms.js';

const { values } = parseArgs({ options: { root: { type: 'string', default: 'data/evaluation/icpr' } } });
const ROOT = values.root;

/**
 * The same car of the same footage read twice, one character apart (paired by time, at most
 * 1.5 s apart on the recording clock, without any look-alike table): Pizza Hot 21/11, the
 * 11:00-13:00 upload (SVTRv2) against its replay as a camera (SE-ResNet34-C), and the 11:00-11:30
 * replay camera (SE-ResNet34-C) against the upload. 476 cases; pairs seen at least 4 times.
 * Measured on 29/11/2026; the replays' reads expire with the cameras' 7-day retention.
 */
const CAMERA_TOTAL = 476;
const CAMERA = {
  IT: 36, '68': 33, BD: 26, CE: 25, QU: 20, VY: 20, BR: 19, HM: 19, '08': 17, AR: 12, '13': 11, OQ: 10,
  CG: 9, VW: 9, AX: 9, '25': 8, DO: 8, HN: 8, OU: 8, '24': 7, IX: 7, PV: 7, '35': 6, AB: 6, '06': 6,
  '69': 5, '89': 5, '09': 5, '12': 4, '46': 4, FP: 4, KR: 4,
};

const load = (file) =>
  JSON.parse(readFileSync(`${ROOT}/${file}`, 'utf8')).rows.map((row) => ({
    truth: row.plate_text.toUpperCase().replace(/[\s.-]/g, ''),
    read: (row.machine_text ?? '').toUpperCase(),
    candidates: row.candidates ?? [],
  }));
const key = (a, b) => [a, b].sort().join('');
const same = (a, b) => plateTwins(a).includes(b);

const icpr = {};
for (const file of ['validation/readings.json', 'svtrv2/validation/readings.json'])
  for (const { truth, read } of load(file))
    if (read !== truth && read.length === truth.length)
      for (let i = 0; i < read.length; i++)
        if (read[i] !== truth[i]) icpr[key(read[i], truth[i])] = (icpr[key(read[i], truth[i])] ?? 0) + 1;
const icprTotal = Object.values(icpr).reduce((a, b) => a + b, 0);
const ranking = [...new Set([...Object.keys(icpr), ...Object.keys(CAMERA)])]
  .map((pair) => ({
    pair,
    icpr: icpr[pair] ?? 0,
    camera: CAMERA[pair] ?? 0,
    score: (icpr[pair] ?? 0) / icprTotal + (CAMERA[pair] ?? 0) / CAMERA_TOTAL,
  }))
  .sort((a, b) => b.score - a.score || a.pair.localeCompare(b.pair));

/** readingVariants() with the top `pairs` instead of LOOKALIKE_PAIRS (same rules). */
function readings(plate, pairs) {
  const partners = {};
  for (const pair of pairs) {
    (partners[pair[0]] ??= []).push(pair[1]);
    (partners[pair[1]] ??= []).push(pair[0]);
  }
  const strict = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(plate);
  const seen = new Set(plateTwins(plate));
  const out = [];
  for (let i = 0; i < plate.length && plate.length >= 5; i++)
    for (const to of partners[plate[i]] ?? []) {
      const text = plate.slice(0, i) + to + plate.slice(i + 1);
      if ((strict && !/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(text)) || plateTwins(text).some((t) => seen.has(t))) continue;
      plateTwins(text).forEach((t) => seen.add(t));
      out.push(text);
    }
  return out;
}

const tests = { R34C: load('candidates/r34c-test/readings.json'), SVTRv2: load('candidates/svtrv2-test/readings.json') };
const report = { icpr_substitutions: icprTotal, camera_disagreements: CAMERA_TOTAL, ranking: ranking.slice(0, 25), sets: [] };
for (const k of [10, 15, 20, ranking.length]) {
  const pairs = ranking.slice(0, k).map((item) => item.pair);
  const row = { pairs: k, camera_covered_percent: Math.round((100 * pairs.reduce((s, p) => s + (CAMERA[p] ?? 0), 0)) / CAMERA_TOTAL) };
  for (const [model, rows] of Object.entries(tests)) {
    const wrong = rows.filter((r) => !same(r.read, r.truth));
    const listed = (r) => readings(r.read, pairs).some((text) => same(text, r.truth));
    const weighed = (r) => r.candidates.some((c) => c.probability >= 0.02 && same(c.text, r.truth));
    row[model] = {
      readings_per_plate: +(rows.reduce((s, r) => s + readings(r.read, pairs).length, 0) / rows.length).toFixed(1),
      truth_listed_percent: +((100 * wrong.filter(listed).length) / wrong.length).toFixed(1),
      with_model_percent: +((100 * wrong.filter((r) => listed(r) || weighed(r)).length) / wrong.length).toFixed(1),
      read_or_listed_percent: +((100 * (rows.length - wrong.length + wrong.filter((r) => listed(r) || weighed(r)).length)) / rows.length).toFixed(1),
    };
  }
  report.sets.push(row);
}
const top = ranking.slice(0, 15).map((item) => item.pair);
report.matches_lookalike_pairs = JSON.stringify(top) === JSON.stringify(LOOKALIKE_PAIRS.map((p) => p.pair));
// The production function gives the same readings as the evaluation one for the top 15.
report.same_readings = tests.R34C.every((r) => JSON.stringify(readingVariants(r.read).map((x) => x.plate).sort()) === JSON.stringify(readings(r.read, top).sort()));
console.log(JSON.stringify(report, null, 1));
