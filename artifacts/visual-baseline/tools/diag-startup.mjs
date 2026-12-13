import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** 启动诊断：打开页面，收集完整控制台输出 / 异常 / 失败请求后退出。用法：node diag-startup.mjs <url> [port] */
const url = process.argv[2];
const debugPort = Number(process.argv[3] ?? 9473);
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const profile = fs.mkdtempSync(path.join(process.cwd(), 'artifacts/visual-baseline/native/chrome-profile-' + debugPort + '-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`,
  '--window-size=1280,720', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  '--mute-audio', '--ignore-gpu-blocklist', '--enable-webgl', 'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });
let err = '';
chrome.stderr.on('data', (d) => { err += String(d); });
async function wsUrl() {
  for (let i = 0; i < 100; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* wait */ }
    await sleep(200);
  }
  throw new Error('no debugger');
}
const ws = new WebSocket(await wsUrl());
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let nextId = 1;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result ?? msg.error); pending.delete(msg.id); return; }
  if (msg.method === 'Runtime.consoleAPICalled') {
    console.log('--- console.' + msg.params.type + ' ---');
    console.log(msg.params.args.map((a) => a.value ?? a.description ?? JSON.stringify(a.preview ?? {})).join(' '));
  } else if (msg.method === 'Runtime.exceptionThrown') {
    console.log('--- exception ---');
    console.log(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
  } else if (msg.method === 'Network.loadingFailed') {
    console.log('--- request failed ---', msg.params.errorText, msg.params.type);
  }
});
const send = (method, params = {}) => { const id = nextId++; ws.send(JSON.stringify({ id, method, params })); return new Promise((r) => pending.set(id, r)); };
await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
await send('Page.navigate', { url });
await sleep(Number(process.argv[4] ?? 12000));
const dom = await send('Runtime.evaluate', { expression: `JSON.stringify({buttons:[...document.querySelectorAll('button')].map(b=>b.textContent), labels:[...document.querySelectorAll('[aria-label]')].map(e=>e.getAttribute('aria-label'))})`, returnByValue: true });
console.log('--- dom ---', dom.result?.value);
try { ws.close(); } catch { /* ignore */ }
chrome.kill();
await sleep(400);
process.exit(0);
