/* Stands in for Overleaf's editor page: the same CodeMirror version, event and parts as its source code has. */
import { history, historyKeymap, invertedEffects, isolateHistory, redo, undo } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import { ChangeSet, EditorSelection, EditorState, Prec, StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, hoverTooltip, keymap, ViewPlugin, WidgetType } from '@codemirror/view';

const CodeMirror = { ChangeSet, Decoration, EditorSelection, EditorView, Prec, StateEffect, StateField, ViewPlugin, WidgetType, hoverTooltip, keymap, syntaxTree, undo, redo, invertedEffects, isolateHistory };

function state(doc: string, readOnly = false) {
  const extensions: Extension[] = [];
  window.dispatchEvent(new CustomEvent('UNSTABLE_editor:extensions', { detail: { CodeMirror, extensions } }));
  return EditorState.create({ doc, extensions: [history(), EditorView.theme({ '&': { height: '100vh' } }), keymap.of(historyKeymap), EditorView.lineWrapping, EditorState.readOnly.of(readOnly), extensions] });
}

const view = new EditorView({ parent: document.body, state: state('One is here. In order to win, rivers cool~\\cite{a} cities. Three is here.') });
Object.assign(window, { view, openFile: (doc: string, readOnly?: boolean) => view.setState(state(doc, readOnly)) });

// Overleaf's file tree uses react-dnd, whose listeners cancel every drag they do not know.
window.addEventListener('dragstart', (event) => event.defaultPrevented || event.preventDefault());
window.addEventListener('dragover', (event) => {
  event.preventDefault();
  event.dataTransfer!.dropEffect = 'none';
});
window.addEventListener('drop', () => {
  throw new Error('Invariant Violation: Cannot call drop while not dragging.');
});
