import { promptLine } from './prompt-line.ts';
import { ruleFadeOut } from './trial-dialogue.ts';

// Instructions persist until the scene changes. Temporary feedback borrows
// the same space and yields it back to the latest instruction.
export function tablePrompts(doc: Document) {
  const hint = doc.createElement('div'), notice = doc.createElement('div');
  hint.className = 'ba-hint';
  notice.className = 'ba-notice';
  const instruction = promptLine(hint), feedback = promptLine(notice);
  const reduced = doc.defaultView?.matchMedia('(prefers-reduced-motion: reduce)');
  let message = '', temporary = '';
  let showing: ReturnType<typeof promptLine> | undefined;
  let transition: ReturnType<typeof setTimeout> | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;

  function refresh() {
    if (transition !== undefined) return; // Read the newest request when the fade finishes.
    if (showing) {
      const instant = !!reduced?.matches;
      showing.show('', instant);
      showing = undefined;
      if (!instant) {
        transition = setTimeout(() => {
          transition = undefined;
          refresh();
        }, ruleFadeOut);
        return;
      }
    }
    if (temporary || message) {
      showing = temporary ? feedback : instruction;
      showing.show(temporary || message);
    }
  }

  function showNotice(value: string) {
    clearTimeout(expiry);
    if (value) expiry = setTimeout(() => showNotice(''), 3800);
    if (temporary === value) return;
    temporary = value;
    refresh();
  }

  return {
    hint, notice, showNotice,
    setHint(value: string) {
      if (message === value) return;
      message = value;
      if (temporary && value) showNotice('');
      else if (!temporary) refresh();
    },
    dispose() {
      clearTimeout(expiry);
      clearTimeout(transition);
      instruction.dispose();
      feedback.dispose();
    },
  };
}
