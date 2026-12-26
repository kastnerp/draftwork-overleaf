import type { Sentence } from './latex.ts';

/** Starts every sentence on a new line. To LaTeX a line break is a space, so the PDF stays the same. */
export function oneLineEach(tex: string, sentences: Sentence[]) {
  return sentences.slice(1).flatMap((sentence, i) => {
    const { to } = sentences[i];
    // Anything but spaces in between, such as a command, stays as it is.
    if (!/^[ \t]+$/.test(tex.slice(to, sentence.from))) return [];
    const line = tex.lastIndexOf('\n', to - 1) + 1;
    return [{ from: to, to: sentence.from, insert: `\n${/^[ \t]*/.exec(tex.slice(line))![0]}` }];
  });
}
