// Carry the ending across one reload without changing saves or the address.
// History state also works in embedded players that disable session storage.
export const returnKey = 'blood-ante.return-to-opening';

export function returnToOpening(win: Window) {
  try {
    win.sessionStorage.setItem(returnKey, '1');
  } catch {
    win.history.replaceState({ [returnKey]: win.history.state }, '');
  }
  win.location.reload();
}

// Inlined by the startup template. Keep this function self-contained.
export function consumeReturn(win: Window, key: string): boolean {
  const state = win.history.state;
  if (state && Object.prototype.hasOwnProperty.call(state, key)) {
    win.history.replaceState(state[key], '');
    return true;
  }
  try {
    if (win.sessionStorage.getItem(key) !== '1') return false;
    win.sessionStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
