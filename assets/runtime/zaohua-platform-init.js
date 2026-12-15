import { initialize, game, lifecycle } from 'zaohua-platform-sdk';

await initialize({ capabilities: ['game.loading', 'game.lifecycle'] });
game.loading();

const html = document.documentElement;
let paused = false;
const frozen = new Set();
function changePause(value) {
  if (paused === value) return;
  paused = value;
  html.toggleAttribute('data-ba-platform-paused', value);
  if (paused) {
    for (const animation of document.getAnimations()) {
      if (animation.playState === 'running') {
        animation.pause();
        frozen.add(animation);
      }
    }
  } else {
    for (const animation of frozen) if (animation.playState === 'paused') animation.play();
    frozen.clear();
  }
  document.dispatchEvent(new Event('ba-platform-change'));
}
const unregister = lifecycle.register({
  pause: () => changePause(true),
  resume: () => changePause(false),
  getState: () => ({ paused }),
});
for (const type of ['keydown','keyup','pointerdown','pointermove','pointerup','touchstart','touchend','click','wheel']) {
  window.addEventListener(type, event => {
    if (!paused) return;
    if (event.cancelable) event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture:true, passive:false });
}
// The opening sound prompt can need a gesture. Release the host cover as soon
// as the engine accepts input and the main menu is mounted under the flight.
function reportReady() {
  if (html.dataset.forgeaxInput !== 'open' || !document.querySelector('#game-ui .ba-title')) return;
  ready.disconnect();
  game.loaded();
}
const ready = new MutationObserver(reportReady);
ready.observe(html, {childList:true,subtree:true,attributes:true,attributeFilter:['data-forgeax-input']});
// An embedded host can finish its handshake after the menu has mounted.
reportReady();
window.addEventListener('pagehide', event => {
  if (!event.persisted) {
    ready.disconnect();
    unregister();
  }
});
