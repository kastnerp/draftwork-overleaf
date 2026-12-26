import { pinnedAltsOf, type Sentence } from './latex.ts';
import type { Range } from './segment.ts';

/** A sentence with other versions. The chosen one is in the paper. */
export interface Versions {
  chosen: string;
  others: string[];
}

export type Places = Map<Versions, Range>;

const plain = (source: string) => source.replace(/\s+/g, ' ').trim();

function wordOverlap(a: string, b: string): number {
  const wa = new Set(a.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  const wb = new Set(b.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  if (!wa.size || !wb.size) return 1;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared++;
  return shared / Math.min(wa.size, wb.size);
}

/**
 * Finds the sentence of each entry again after an edit. `places` holds where it stood, moved along with
 * the text. An entry without a place is found by its words, such as after opening another file.
 * Changes `list` where the paper was edited, and says whether it did.
 */
export function settle(list: Versions[], places: Places, sentences: Sentence[]): { places: Places; changed: boolean } {
  const settled: Places = new Map();
  const taken = new Map<number, Versions>();
  let changed = false;

  for (const entry of [...list]) {
    const place = places.get(entry);
    if (!place || place.from >= place.to) continue;
    const first = sentences.findIndex((s) => s.to > place.from && s.from < place.to);
    if (first < 0) continue;
    const last = sentences.findLastIndex((s) => s.to > place.from && s.from < place.to);
    const owner = taken.get(first);
    if (owner && first === last) {
      // Two sentences became one, which gets the versions of both.
      for (const other of entry.others) if (!owner.others.includes(other)) owner.others.push(other);
      list.splice(list.indexOf(entry), 1);
      changed = true;
      continue;
    }
    // When one sentence splits into several, bind to the closest single sentence instead of spanning all of them.
    let best = -1;
    let bestScore = -1;
    for (let i = first; i <= last; i++) {
      if (taken.has(i)) continue;
      const score = plain(sentences[i].source) === plain(entry.chosen) ? 2 : wordOverlap(entry.chosen, sentences[i].source);
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best < 0) continue;
    if (first < last && plain(sentences[best].source) !== plain(entry.chosen) && entry.chosen.trim() && !entry.others.includes(entry.chosen)) {
      entry.others.push(entry.chosen);
      changed = true;
    }
    taken.set(best, entry);
    settled.set(entry, { from: sentences[best].from, to: sentences[best].to });
  }

  for (const entry of list) {
    if (settled.has(entry)) continue;
    const found = sentences.findIndex((s, i) => !taken.has(i) && plain(s.source) === plain(entry.chosen));
    if (found < 0) continue;
    taken.set(found, entry);
    settled.set(entry, { from: sentences[found].from, to: sentences[found].to });
  }
  return { places: settled, changed };
}

/** Takes over what the paper says now. Undo or wholesale rewrites preserve the previous version instead of losing it. */
export function follow(entry: Versions, source: string): boolean {
  if (entry.chosen === source) return false;
  const other = entry.others.indexOf(source);
  if (other >= 0) entry.others[other] = entry.chosen;
  else if (wordOverlap(entry.chosen, source) < 0.25 && entry.chosen.trim() && !entry.others.includes(entry.chosen)) {
    entry.others.push(entry.chosen);
  }
  entry.chosen = source;
  return true;
}

/** Imports any `% alt: ...` comment lines immediately above sentences into `list` and `places`. */
export function syncPinned(tex: string, sentences: Sentence[], list: Versions[], places: Places): boolean {
  let changed = false;
  for (const sentence of sentences) {
    const { alts } = pinnedAltsOf(tex, sentence.from);
    if (!alts.length) continue;
    let entry: Versions | undefined;
    for (const [candidate, place] of places) {
      if (sentence.from >= place.from && sentence.to <= place.to) {
        entry = candidate;
        break;
      }
    }
    if (!entry) {
      entry = { chosen: sentence.source, others: [] };
      list.push(entry);
      places.set(entry, { from: sentence.from, to: sentence.to });
      changed = true;
    }
    for (const alt of alts) {
      const clean = plain(alt.text);
      if (!clean || clean === plain(sentence.source)) continue;
      if (!entry.others.some((o) => plain(o) === clean)) {
        entry.others.push(alt.text.trim());
        changed = true;
      }
    }
  }
  return changed;
}
