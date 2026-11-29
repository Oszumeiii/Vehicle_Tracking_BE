import { plateTwins } from './plate-forms';

/**
 * The character pairs the OCR models confuse most, most confused first (each sorted: "68" is
 * 6<->8). Measured two ways and ranked by the sum of the two shares (scripts/eval_lookalikes.mjs,
 * docs/EVALUATION.md "Bảng 15 cặp ký tự dễ nhầm"):
 * - icpr: substitutions in the same-length misreads of SE-ResNet34-C and SVTRv2 on the 1000
 *   ICPR validation tracks (against the true plate);
 * - camera: one-character disagreements when the same car of the same Balneário Camboriú
 *   footage was read twice (Pizza Hot, 21/11: 476 cases; no true plate needed).
 * The top 15 give about 6 readings per plate and hold the true plate for ~30 % of the misreads
 * on the ICPR test split (all 122 pairs seen: about 50 readings for ~52 %). I/1 is not among
 * them: a Brazilian plate fixes where letters and digits go, so the models (almost) never
 * confuse a letter with a digit.
 */
export const LOOKALIKE_PAIRS: readonly {
  pair: string;
  rank: number;
  icpr: number;
  camera: number;
}[] = (
  [
    ['68', 41, 33],
    ['IT', 2, 36],
    ['HM', 26, 19],
    ['BD', 13, 26],
    ['VY', 16, 20],
    ['CE', 6, 25],
    ['BR', 12, 19],
    ['08', 14, 17],
    ['OQ', 21, 10],
    ['QU', 5, 20],
    ['13', 16, 11],
    ['46', 22, 4],
    ['HN', 13, 8],
    ['89', 17, 5],
    ['VW', 11, 9],
  ] as const
).map(([pair, icpr, camera], index) => ({ pair, rank: index + 1, icpr, camera }));

/** For each character, the characters it is confused with and the rank of that pair. */
const PARTNERS = new Map<string, { to: string; rank: number }[]>();
for (const { pair, rank } of LOOKALIKE_PAIRS)
  for (const [from, to] of [
    [pair[0], pair[1]],
    [pair[1], pair[0]],
  ]) {
    PARTNERS.set(from, [...(PARTNERS.get(from) ?? []), { to, rank }]);
  }

/** Rank of the pair of two characters in LOOKALIKE_PAIRS, or null when they are not one. */
export function pairRank(a: string, b: string) {
  const pair = [a, b].sort().join('');
  return LOOKALIKE_PAIRS.find((item) => item.pair === pair)?.rank ?? null;
}

/** One character of a plate read as another. */
export interface Change {
  index: number;
  from: string;
  to: string;
  /** Rank of the pair in LOOKALIKE_PAIRS (1 = confused most); null when it is not one. */
  rank: number | null;
  /** The other Brazilian format of the same plate (ABC1234 = ABC1C34): not a misread. */
  mercosul: boolean;
}

/** Characters changed by a misread; the Mercosul spelling of the same plate counts none. */
export const changeCount = (changes: Change[]) =>
  changes.filter((change) => !change.mercosul).length;

/** A Brazilian plate: old LLLNNNN or Mercosul LLLNLNN (the rule of app/recognition/ctc_decoders.py). */
export const validPlate = (text: string) => /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(text);

/** Plates shorter than this get no other readings: too many plates would match. */
export const MIN_LENGTH = 5;

/** The places where `text` differs from `plate` (same length), ranked when the pair is a look-alike. */
export function changesBetween(plate: string, text: string): Change[] {
  if (plate.length !== text.length) return [];
  const twin = plateTwins(plate).includes(text);
  return [...text].flatMap((to, index) =>
    to === plate[index]
      ? []
      : [
          {
            index,
            from: plate[index],
            to,
            rank: twin ? null : pairRank(plate[index], to),
            mercosul: twin,
          },
        ],
  );
}

/**
 * The other ways a plate could have been read: one character replaced by the character it is
 * most confused with (LOOKALIKE_PAIRS), most confused pair first. A valid Brazilian plate gets
 * only valid Brazilian readings; the two formats of one plate count as one reading.
 */
export function readingVariants(plate: string) {
  if (plate.length < MIN_LENGTH) return [];
  const strict = validPlate(plate);
  const seen = new Set(plateTwins(plate));
  const readings: { plate: string; change: Change }[] = [];
  for (let index = 0; index < plate.length; index++)
    for (const { to, rank } of PARTNERS.get(plate[index]) ?? []) {
      const text = plate.slice(0, index) + to + plate.slice(index + 1);
      if ((strict && !validPlate(text)) || plateTwins(text).some((twin) => seen.has(twin)))
        continue;
      plateTwins(text).forEach((twin) => seen.add(twin));
      readings.push({
        plate: text,
        change: { index, from: plate[index], to, rank, mercosul: false },
      });
    }
  return readings.sort(
    (a, b) => a.change.rank! - b.change.rank! || a.change.index - b.change.index,
  );
}

/** `text` then its other Brazilian format, each with what tells it from the searched plate. */
function withTwins(text: string, changes: Change[]) {
  return plateTwins(text)
    .sort((a, b) => Number(b === text) - Number(a === text))
    .map((twin): [string, Change[]] => [
      twin,
      twin === text
        ? changes
        : [...changes, { index: 4, from: text[4], to: twin[4], rank: null, mercosul: true }].sort(
            (a, b) => a.index - b.index,
          ),
    ]);
}

/**
 * Every spelling the approximate search looks up for a plate, with what tells it from the plate:
 * the plate, its other Brazilian format (no change), then each reading of readingVariants and
 * its other format (one change), in that order. match=similar and the live highlight use it.
 */
export function similarSpellings(plate: string) {
  const spellings = new Map<string, Change[]>(withTwins(plate, []));
  for (const reading of readingVariants(plate))
    for (const [spelling, changes] of withTwins(reading.plate, [reading.change]))
      if (!spellings.has(spelling)) spellings.set(spelling, changes);
  return spellings;
}
