import { leafCopy, turnSheet } from './guide-turn.ts';

export const chapters = ['规则','王牌图鉴','道具图鉴'] as const;
type Chapter = typeof chapters[number];
const titles = ['牌局规则','王牌图鉴','道具图鉴'];
const volume = ['卷一','卷二','卷三'];

let fibres: string | undefined;
function grain(doc: Document) {
  if (fibres) return fibres;
  const tile = doc.createElement('canvas');
  tile.width = tile.height = 256;
  const ctx = tile.getContext('2d');
  if (!ctx) return 'none';
  let seed = 27;
  // The paper has its own deterministic texture, independent of the deck RNG.
  const rand = () => (seed = Math.imul(seed,1664525) + 1013904223 >>> 0) / 4294967296;
  for (let i=0; i<24000; i++) {
    ctx.fillStyle = rand()>.54 ? '#602e10' : '#fff3c1';
    ctx.globalAlpha = rand()*.15;
    ctx.fillRect(Math.floor(rand()*256),Math.floor(rand()*256),rand()<.045 ? 2+rand()*6 : 1,1);
  }
  for (let i=0; i<95; i++) {
    ctx.fillStyle='#632a11';
    ctx.globalAlpha=rand()*.24;
    ctx.fillRect(rand()*256,rand()*256,rand()*3+1,rand()*1.6+.5);
  }
  return fibres = 'url('+tile.toDataURL()+')';
}

// Keep entries whole and in reading order. Use the fewest spreads first,
// then distribute the text so the final spread is not nearly empty.
export function paginateEntries(heights: number[], gap: number, limit: number, columns: number) {
  const n = heights.length;
  if (!n) return [];
  const cost: number[][] = Array.from({ length: n+1 }, () => Array(n+1).fill(Infinity));
  const cut: number[][] = Array.from({ length: n+1 }, () => []);
  cost[0][0] = 0;
  for (let pages=1; pages<=n; pages++) {
    for (let end=pages; end<=n; end++) {
      let used=0;
      for (let start=end-1; start>=pages-1; start--) {
        used += heights[start] + (start===end-1 ? 0 : gap);
        if (used>limit && start!==end-1) break;
        const score=cost[pages-1][start] + (limit-used)**2;
        if (score<cost[pages][end]) {
          cost[pages][end]=score;
          cut[pages][end]=start;
        }
      }
    }
    if (Number.isFinite(cost[pages][n]) && (pages%columns===0 || pages===n)) {
      const starts: number[]=[];
      let cursor=n;
      for (let p=pages; p>0; p--) {
        cursor=cut[p][cursor];
        starts.unshift(cursor);
      }
      return starts;
    }
  }
  return [0];
}

export function paperBook(dialog: HTMLDialogElement, nav: HTMLElement, first: Chapter,
  render: (tab: Chapter, parent: HTMLElement) => void, rustle: () => void) {
  const doc = dialog.ownerDocument, win = doc.defaultView!;
  const add = (parent: HTMLElement, cls: string, text = '', tag = 'div') => {
    const el = doc.createElement(tag);
    el.className = cls;
    el.textContent = text;
    parent.append(el);
    return el;
  };
  dialog.style.setProperty('--fibres',grain(doc));
  const cover = add(dialog,'ba-binding');
  const spread = add(cover,'ba-spread');
  const storage = add(dialog,'ba-storage');
  storage.hidden = true;
  const pages = [0,1].map(index => {
    const leaf = add(spread,'ba-sheet');
    leaf.dataset.side = index ? 'right' : 'left';
    const line = add(leaf,'ba-running');
    const content = add(leaf,'ba-writing');
    const foot = add(leaf,'ba-folio');
    const seal = add(leaf,'ba-imprint','印');
    seal.setAttribute('aria-hidden','true');
    return {leaf,line,content,foot};
  });
  // Separate controls from the paper captured for each animation strip.
  const corner = (cls: string, name: string) => {
    const button = add(spread, 'ba-corner '+cls, '', 'button') as HTMLButtonElement;
    button.type='button';
    button.setAttribute('aria-label', name);
    const curl=add(button,'ba-curl','','span');
    curl.setAttribute('aria-hidden','true');
    add(curl,'ba-fold','','span');
    const number=add(curl,'ba-destination','','span');
    return { button, number };
  };
  const prev=corner('ba-prev','上一页');
  const next=corner('ba-next','下一页');
  const counter=add(dialog,'ba-count');
  counter.setAttribute('aria-live','polite');
  counter.setAttribute('aria-atomic','true');
  const buttons = chapters.map((name,index) => {
    const b = add(nav,'ba-ribbon',name,'button') as HTMLButtonElement;
    b.dataset.volume = ['I','II','III'][index];
    b.setAttribute('aria-label',name);
    b.onclick = () => { if (name!==current) change(name,0,index>chapters.indexOf(current)); };
    return b;
  });
  let current=first, offset=0, columns=2;
  let entries: HTMLElement[] = [], leaves: HTMLElement[][] = [];
  let stopTurn: (()=>void) | undefined;
  const show = () => {
    const index = chapters.indexOf(current);
    for (const [i,b] of buttons.entries()) b.setAttribute('aria-pressed',String(i===index));
    dialog.dataset.page = current;
    for (const p of pages) storage.append(...p.content.children);
    for (let i=0; i<columns; i++) {
      const p=pages[i], num=offset+i;
      p.line.textContent = i===0 && columns===2 ? '血契手册' : volume[index]+' · '+titles[index];
      p.content.replaceChildren(...(leaves[num] ?? []));
      p.content.scrollTop=0;
      p.foot.textContent = num < leaves.length ? String(num+1).padStart(2,'0') : '◆';
    }
    const end=Math.min(offset+columns,leaves.length);
    const focused=doc.activeElement;
    prev.button.disabled=offset===0;
    next.button.disabled=end>=leaves.length;
    prev.number.textContent=prev.button.disabled ? '' : String(offset).padStart(2,'0');
    next.number.textContent=next.button.disabled ? '' : String(end+1).padStart(2,'0');
    counter.textContent=current+'，第 '+(offset+1)+(end>offset+1?' 至 '+end:'')+' 页，共 '+leaves.length+' 页';
    if ((focused===prev.button && prev.button.disabled) || (focused===next.button && next.button.disabled)) {
      buttons[index].focus({preventScroll:true});
    }
  };
  // Measure with the final font and column width. Entries stay intact; an
  // unusually tall entry can scroll within its own leaf on short screens.
  const paginate = (anchor?: HTMLElement) => {
    stopTurn?.();
    columns = win.matchMedia('(max-width: 740px)').matches ? 1 : 2;
    spread.classList.toggle('ba-single',columns===1);
    pages[1].leaf.hidden=columns===1;
    for (const {leaf} of pages) leaf.dataset.chapter=current;
    const probe=pages[0].content;
    probe.replaceChildren(...entries);
    const limit=probe.clientHeight-1;
    const gap=parseFloat(win.getComputedStyle(probe).rowGap)||0;
    const heights=entries.map(e=>e.getBoundingClientRect().height);
    const breaks=paginateEntries(heights,gap,limit,columns);
    leaves=breaks.map((start,i)=>entries.slice(start,breaks[i+1]));
    const at=anchor ? leaves.findIndex(group=>group.includes(anchor)) : 0;
    offset=Math.floor(Math.max(0,at)/columns)*columns;
    show();
  };
  const change = (tab: Chapter, position: number, forward: boolean) => {
    stopTurn?.();
    const animate = !win.matchMedia('(prefers-reduced-motion: reduce)').matches && !!spread.animate;
    const visible = pages.slice(0,columns).map(p=>p.leaf);
    const before = animate ? visible.map(leafCopy) : [];
    if (current!==tab) {
      current=tab;
      storage.replaceChildren();
      for (const p of pages) p.content.replaceChildren();
      render(tab,storage);
      entries=Array.from(storage.children) as HTMLElement[];
      paginate();
    } else {
      offset=position;
      show();
    }
    if (before.length) stopTurn=turnSheet(spread,before,visible,forward);
    rustle();
  };
  const move = (direction: number) => {
    const to=offset+direction*columns;
    if (to>=0 && to<leaves.length) change(current,to,direction>0);
  };
  prev.button.onclick=()=>move(-1);
  next.button.onclick=()=>move(1);
  let wheelAt=-Infinity, startX=0, startY=0;
  spread.onwheel=e=>{
    const target=(e.target as Element).closest('.ba-writing');
    if (target && target.scrollHeight>target.clientHeight) return;
    if (e.ctrlKey || Math.abs(e.deltaY)<5) return;
    e.preventDefault();
    if (e.timeStamp-wheelAt>480) { wheelAt=e.timeStamp; move(Math.sign(e.deltaY)); }
  };
  spread.ontouchstart=e=>{ startX=e.touches[0].clientX; startY=e.touches[0].clientY; };
  spread.ontouchend=e=>{
    const dx=e.changedTouches[0].clientX-startX, dy=e.changedTouches[0].clientY-startY;
    if (Math.abs(dx)>45 && Math.abs(dx)>Math.abs(dy)*1.5) {
      // A swipe starting on a folded corner must not also click it on release.
      if (e.cancelable) e.preventDefault();
      move(dx<0 ? 1 : -1);
    }
  };
  dialog.onkeydown=e=>{
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (['ArrowRight','ArrowLeft','PageDown','PageUp'].includes(e.key)) {
      e.preventDefault();
      if (!e.repeat) move(e.key==='ArrowRight'||e.key==='PageDown' ? 1:-1);
    }
  };
  render(first,storage);
  entries=Array.from(storage.children) as HTMLElement[];
  paginate();
  let width=spread.clientWidth, height=spread.clientHeight;
  const observer=new ResizeObserver(()=>{
    if (dialog.open && (width!==spread.clientWidth || height!==spread.clientHeight)) {
      width=spread.clientWidth; height=spread.clientHeight;
      paginate(leaves[offset]?.[0]);
    }
  });
  observer.observe(spread);
  return () => { observer.disconnect(); stopTurn?.(); dialog.onkeydown=null; };
}
