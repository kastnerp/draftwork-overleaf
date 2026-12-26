import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sentencesOf } from '../src/latex.ts';
import { oneLineEach } from '../src/lines.ts';

const convert = (tex: string) => oneLineEach(tex, sentencesOf(tex)).reduceRight((out, c) => out.slice(0, c.from) + c.insert + out.slice(c.to), tex);

test('every sentence starts on a line of its own', () => {
  const tex = 'One is, e.g. Smith et al. (2020). Two is.  Three\nis~\\cite{a}. % Why. Not.\n\n  \\item Four is. Five is 3.5 m.\n\\begin{verbatim}\nA is. B is.\n\\end{verbatim}\n';
  const lines = convert(tex);
  assert.equal(lines, 'One is, e.g. Smith et al. (2020).\nTwo is.\nThree\nis~\\cite{a}. % Why. Not.\n\n  \\item Four is.\n  Five is 3.5 m.\n\\begin{verbatim}\nA is. B is.\n\\end{verbatim}\n');
  assert.equal(convert(lines), lines);
});
