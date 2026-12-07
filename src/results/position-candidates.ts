import { normalizePlate } from '../common/http';
import { changesBetween } from './lookalikes';
import { plateMercosul } from './plate-forms';

/** One character the model may have read at an unsure plate position. */
export interface PositionOption {
  char: string;
  probability: number;
}

/**
 * An unsure position of a read (decoding.positions, app/recognition/ctc_decoders.py
 * position_scores): its index in the read and its most likely characters, best first.
 */
export interface UnsurePosition {
  index: number;
  options: PositionOption[];
}

/** At most this many unsure positions, each with at most this many options (3 x 3 x 3 = 27). */
export const MAX_UNSURE = 3;
export const MAX_OPTIONS = 3;
/** With three unsure positions only the most likely plates are listed (10 of 27). */
export const TOP_CANDIDATES = 10;

/** decoding.positions as the worker writes them for `text`, the read plate. */
export function validPositions(positions: unknown, text: string): positions is UnsurePosition[] {
  if (!Array.isArray(positions) || positions.length > MAX_UNSURE) return false;
  let last = -1;
  for (const position of positions) {
    if (
      !position ||
      typeof position !== 'object' ||
      Object.keys(position).length !== 2 ||
      !Number.isInteger(position.index) ||
      position.index <= last ||
      position.index >= text.length ||
      !Array.isArray(position.options) ||
      position.options.length < 1 ||
      position.options.length > MAX_OPTIONS
    )
      return false;
    last = position.index;
    const chars = new Set<string>();
    let total = 0;
    for (const option of position.options) {
      if (
        !option ||
        typeof option !== 'object' ||
        Object.keys(option).length !== 2 ||
        typeof option.char !== 'string' ||
        !/^[A-Z0-9]$/.test(option.char) ||
        chars.has(option.char) ||
        typeof option.probability !== 'number' ||
        !Number.isFinite(option.probability) ||
        option.probability < 0 ||
        option.probability > 1
      )
        return false;
      chars.add(option.char);
      total += option.probability;
    }
    // The read character is always one of the options; each probability is rounded.
    if (!chars.has(text[position.index]) || total > 1.001) return false;
  }
  return true;
}

/**
 * The plates a read could be: every combination of its unsure positions' options, the other
 * characters as read (probability: the product of the options'). The read plate comes first,
 * then the others most likely first. The read is what the decoder chose over all five frames,
 * so it stays first even when one character's own scores favour another option. One or two
 * unsure positions list them all (at most 9); three list the read and the most likely others,
 * TOP_CANDIDATES of 27. A plate in both Brazilian formats is one vehicle: the two combine, and
 * the read keeps the form it was read in. `total` counts them all.
 */
export function positionCandidates(text: string, positions: UnsurePosition[]) {
  const reading = normalizePlate(text);
  if (!reading || !positions.length) return { candidates: [], total: 0 };
  let combos = [{ plate: reading, probability: 1 }];
  for (const position of positions)
    combos = combos.flatMap((combo) =>
      position.options.map((option) => ({
        plate:
          combo.plate.slice(0, position.index) +
          option.char +
          combo.plate.slice(position.index + 1),
        probability: combo.probability * option.probability,
      })),
    );
  const vehicles = new Map<string, { plate: string; probability: number }>();
  for (const combo of combos) {
    const key = plateMercosul(combo.plate);
    const same = vehicles.get(key);
    if (!same) vehicles.set(key, { ...combo });
    else {
      if (combo.probability > same.probability) same.plate = combo.plate;
      same.probability += combo.probability;
    }
  }
  const read = vehicles.get(plateMercosul(reading));
  if (read) read.plate = reading;
  const ranked = [...vehicles.values()]
    .sort(
      (a, b) =>
        Number(b === read) - Number(a === read) ||
        b.probability - a.probability ||
        a.plate.localeCompare(b.plate),
    )
    .map((combo) => ({
      plate: combo.plate,
      probability: Math.round(combo.probability * 10000) / 10000,
      changes: changesBetween(reading, combo.plate),
    }));
  return {
    candidates: positions.length >= MAX_UNSURE ? ranked.slice(0, TOP_CANDIDATES) : ranked,
    total: ranked.length,
  };
}
