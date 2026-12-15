// Serialized by the startup template. Keep runtime dependencies local so the
// same audio graph can outlive the loading cover and finish under the menu.
export function startOpeningMusic(doc: Document, settingsKey: string, defaultVolume: number) {
  const win = doc.defaultView!;
  const element = doc.querySelector<HTMLAudioElement>('#ba-opening-music');
  if (!element) return;
  const track = element;
  doc.body.append(track);
  const ctx = new win.AudioContext();
  const gain = ctx.createGain();
  ctx.createMediaElementSource(track).connect(gain).connect(ctx.destination);
  const events = new win.AbortController();
  const options = { signal: events.signal, capture: true };
  const level = .46;
  let volume = defaultVolume;
  try {
    const saved = JSON.parse(win.localStorage.getItem(settingsKey) ?? '{}');
    if (saved?.muted === true) volume = 0;
    else if (typeof saved?.volume === 'number' && saved.volume >= 0 && saved.volume <= 1) volume = saved.volume;
  } catch { /* Storage may be unavailable before the first gesture. */ }
  let exited = false, leaving = false, disposed = false;
  const available = () => !disposed && !leaving && !exited && !doc.hidden && !doc.documentElement?.hasAttribute?.('data-ba-platform-paused') && volume > 0;
  const playing = () => !track.paused && ctx.state === 'running';
  // play() can resolve while Web Audio is still suspended, and resume()
  // can stay pending until a gesture. Wait for both parts of the audio path.
  let release!: () => void;
  const ready = new Promise<void>(resolve => { release = resolve; });
  let streaming = false;
  function checkPlayback() {
    if (!volume || (streaming && playing())) release();
  }
  function play() {
    if (!available() || playing()) return;
    if (ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().then(checkPlayback, () => {});
    if (track.paused) void track.play().catch((error: DOMException) => {
      // An interrupted play is normal when the page goes into the background.
      if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') dispose();
    });
  }
  function sync() {
    if (disposed || leaving) return;
    gain.gain.setTargetAtTime(volume * level, ctx.currentTime, .045);
    if (available()) play();
    else { streaming = false; track.pause(); }
    checkPlayback();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    events.abort();
    release();
    track.pause();
    track.removeAttribute('src');
    track.load();
    track.remove();
    void ctx.close().catch(() => {});
  }
  function fade() {
    if (leaving || disposed) return;
    // Do not start a new phrase when Start is the first permitted gesture.
    if (!playing() || track.currentTime === 0 || !volume) return dispose();
    leaving = true;
    const t = ctx.currentTime;
    const current = gain.gain.value;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(current, t);
    gain.gain.linearRampToValueAtTime(0, t + 1.5);
    win.setTimeout(dispose, 1550);
  }
  const music = {
    setVolume(value: number) { volume = value; sync(); },
    setExited(value: boolean) { exited = value; sync(); },
    get level() { return gain.gain.value; },
    ready, fade, dispose,
  };
  Object.assign(track, { music });
  ctx.addEventListener('statechange', checkPlayback, options);
  track.addEventListener('playing', () => { streaming = true; checkPlayback(); }, options);
  track.addEventListener('error', dispose, options);
  for (const event of ['pointerdown', 'touchend', 'keydown', 'click']) {
    win.addEventListener(event, play, options);
  }
  doc.addEventListener('ba-platform-change', sync, options);
  doc.addEventListener('visibilitychange', () => {
    if (leaving && doc.hidden) dispose();
    else sync();
  }, options);
  win.addEventListener('pagehide', e => { if (!e.persisted) dispose(); }, options);
  gain.gain.value = 0;
  track.src = track.dataset.src!;
  delete track.dataset.src;
  sync();
  return music;
}

export type OpeningTrack = HTMLAudioElement & { music?: ReturnType<typeof startOpeningMusic> };
