import type { Text } from '@codemirror/state';
import type { Paper } from './bar.ts';
import type { Paragraph, Section, Sentence } from './latex.ts';
import { moveApart, moveInto, moveParagraph, moveSection, moveSentence, type Move } from './moves.ts';

type Part = { kind: 'sentence'; part: Sentence } | { kind: 'paragraph'; part: Paragraph } | { kind: 'section'; part: Section };
export type Dragged = Part & { doc: Text };
/** `into` is the end of a section, `apart` a new paragraph beside another one. */
export type Place = { target: Sentence | Paragraph | Section; after: boolean; how?: 'into' | 'apart' };

export function startDrag(paper: Paper, part: Part, event: DragEvent) {
  // Overleaf's file tree listens on the window and cancels drags that are not its own.
  event.stopPropagation();
  if (paper.readOnly) return event.preventDefault();
  paper.dragged = { ...part, doc: paper.view.state.doc };
  event.dataTransfer!.effectAllowed = 'move';
  // Not as plain text, or a drop outside the paper would paste it.
  event.dataTransfer!.setData('application/x-draftwork', part.kind);
}

export function dropAt(paper: Paper, { target, after, how }: Place) {
  const { dragged, sentences, paragraphs, sections, view } = paper;
  paper.dragged = null;
  // shortcut: any edit during the drag, also a co-author's, cancels it. Map the places when that gets in the way.
  if (!dragged || !dragged.doc.eq(view.state.doc)) return;
  const text = view.state.doc.toString();
  let move: Move | null;
  if (dragged.kind === 'section') move = moveSection(text, dragged.part, target as Section, after);
  else if (how === 'into') move = moveInto(text, dragged.part, target as Section, sections, paragraphs);
  else if (dragged.kind === 'paragraph') move = moveParagraph(text, dragged.part, target as Paragraph, after);
  else if (how === 'apart') move = moveApart(text, dragged.part, target, after);
  else {
    const same = sentences.find((s) => s.from === target.from && s.to === target.to);
    move = same ? moveSentence(text, sentences, dragged.part, same, after) : null;
  }
  if (move) paper.apply(move);
}
