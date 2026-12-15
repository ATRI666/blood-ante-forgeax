import { expect, it, vi } from 'vitest';
import { director } from '../flight/director.ts';
import { consumeReturn, returnKey, returnToOpening } from '../flight/return.ts';
import { cinema } from '../table-cinema.ts';
import type { SoundEngine } from '../original/audio/SoundEngine.ts';

const film = vi.hoisted(() => ({ finish: undefined as (()=>void) | undefined }));
vi.mock('../table-cutscene-film.ts', () => ({
  chapterFilmFor: () => ({}), endingFilmFor: () => ({}),
  PixelFilmPlayer: class {
    constructor(_canvas: unknown, _spec: unknown, hooks:{onFinish:()=>void}) { film.finish = hooks.onFinish; }
    start() {}
    dispose() {}
  },
}));

function host(blocked=false) {
  const saved = new Map<string,string>();
  const history = {state:{previous:true},replaceState(value:{previous:true}) {this.state=value;}};
  const win = Object.assign(new EventTarget(), {
    history, location:{reload:vi.fn()}, clearTimeout,
    sessionStorage:{
      setItem(k:string,v:string){ if(blocked)throw Error(); saved.set(k,v); },
      getItem:(k:string)=>saved.get(k), removeItem:(k:string)=>saved.delete(k),
    },
  });
  return win as unknown as Window;
}

it.each([true,false])('整局结局结束才返回，胜利为 %s，普通章节不返回',async won=>{
  const win=host();
  const doc={defaultView:win,createElement:()=>({style:{},dataset:{},append(){},remove(){},setAttribute(){}})};
  const root={ownerDocument:doc,append(){}} as unknown as HTMLElement;
  const movie=cinema(root,{} as SoundEngine,vi.fn(),vi.fn());
  film.finish=undefined;
  movie.chapter(1);
  await vi.waitFor(()=>expect(film.finish).toBeDefined());
  film.finish!();
  expect(win.location.reload).not.toHaveBeenCalled();
  film.finish=undefined;
  movie.ending(won);
  await vi.waitFor(()=>expect(film.finish).toBeDefined());
  expect(win.location.reload).not.toHaveBeenCalled();
  film.finish!();
  expect(win.location.reload).toHaveBeenCalledOnce();
  expect(consumeReturn(win,returnKey)).toBe(true);
  expect(consumeReturn(win,returnKey)).toBe(false);
  movie.dispose();
});

it('禁用会话存储时仍只拦截一次，恢复页面历史状态',()=>{
  const win=host(true);
  returnToOpening(win);
  expect(consumeReturn(win,returnKey)).toBe(true);
  expect(consumeReturn(win,returnKey)).toBe(false);
  expect(win.history.state).toEqual({previous:true});
});

// Run the actual serialized startup director with a controllable loader and clock.
function opening(returning=true, reduced=false, music?: {ready:Promise<void>}, touch=false) {
  const node=()=>Object.assign(new EventTarget(),{
    style:{}, hidden:false, dataset:{}, classList:new Set<string>(),
    setAttribute(){},removeAttribute(){},remove:vi.fn(),replaceWith(){},cloneNode:()=>({}),
  });
  const prompt=node(),meter=Object.assign(node(),{querySelector:node});
  const parts:Record<string,unknown>={'[data-return-prompt]':prompt,'.flight-meter':meter,button:node(),canvas:node()};
  const shell=Object.assign(node(),{querySelector:(selector:string)=>parts[selector]});
  const doc=Object.assign(node(),{documentElement:node(),body:{append(){}},querySelector:()=>({animate(){}})});
  let frame:FrameRequestCallback|undefined;
  const win=Object.assign(node(),{Event,performance,matchMedia:(query:string)=>({matches:query.includes('coarse')?touch:reduced}),
    requestAnimationFrame:(fn:FrameRequestCallback)=>{frame=fn;},cancelAnimationFrame(){}});
  const send=vi.fn();
  let publish:(event:unknown)=>void;
  const screen={subscribe(fn:typeof publish){publish=fn;return ()=>{};}};
  const start=new Function('doc','win','shell','screen','returning','paintFlight','music',director);
  const remove=(prompt.classList as Set<string>);
  Object.assign(remove,{remove:remove.delete.bind(remove)});
  start(doc,win,shell,screen,returning,()=>send,music);
  function progress(percent:number,phase='loading'){
    publish({progress:{percent},phase});
    frame?.(performance.now());
  }
  return {progress,click:()=>shell.dispatchEvent(new Event('click')),send,meter,prompt,shell};
}

it('回到开场时提前点击才显示进度，准备完再收尾',()=>{
  const o=opening();
  o.progress(30);
  expect(o.meter.hidden).toBe(true);
  expect(o.prompt.classList.has('visible')).toBe(true);
  o.click();
  expect(o.meter.hidden).toBe(false);
  expect(o.prompt.classList.has('visible')).toBe(false);
  expect(o.send).not.toHaveBeenCalled();
  o.progress(100,'entered');
  expect(o.meter.hidden).toBe(true);
  expect(o.send).toHaveBeenCalledWith({finish:true});
});

it('加载完成仍循环等待点击，只请求一次动画收尾',()=>{
  const o=opening();
  o.progress(100,'entered');
  expect(o.send).not.toHaveBeenCalled();
  o.click();o.click();
  expect(o.send).toHaveBeenCalledExactlyOnceWith({finish:true});
  expect(o.meter.hidden).toBe(true);
  expect(o.shell.remove).not.toHaveBeenCalled();
});

it('无音乐时首次加载不拦截，减少动态时仍需确认返回',()=>{
  const first=opening(false);
  first.progress(20);
  expect(first.meter.hidden).toBe(false);
  first.progress(100,'entered');
  expect(first.send).toHaveBeenCalledWith({finish:true});
  const still=opening(true,true);
  still.progress(100,'entered');
  expect(still.shell.remove).not.toHaveBeenCalled();
  still.click();
  expect(still.shell.remove).toHaveBeenCalledOnce();
});

it('自动播放已就绪时无需点击，结局返回仍等玩家确认',async()=>{
  const music={ready:Promise.resolve()};
  const first=opening(false,false,music), back=opening(true,false,music);
  await music.ready;
  first.progress(100,'entered');
  back.progress(100,'entered');
  expect(first.send).toHaveBeenCalledExactlyOnceWith({finish:true});
  expect(first.prompt.classList.has('visible')).toBe(false);
  expect(back.send).not.toHaveBeenCalled();
  back.click();
  expect(back.send).toHaveBeenCalledExactlyOnceWith({finish:true});
});

it('浏览器拦截时持续加载，100% 后等待一次点击，音频稍后成功不会重复收尾',async()=>{
  let allow!:()=>void;
  const ready=new Promise<void>(resolve=>{allow=resolve;});
  const first=opening(false,false,{ready});
  first.progress(40);
  expect(first.meter.hidden).toBe(false);
  first.progress(100,'entered');
  expect(first.meter.hidden).toBe(true);
  expect(first.prompt.classList.has('visible')).toBe(true);
  expect(first.send).not.toHaveBeenCalled();
  first.click();
  first.click();
  allow();
  await ready;
  expect(first.send).toHaveBeenCalledExactlyOnceWith({finish:true});
});

it('加载中提前点击可以继续，设备仍拒绝音频也不会卡死',()=>{
  const first=opening(false,true,{ready:new Promise(()=>{})});
  first.progress(5);
  first.click();
  expect(first.meter.hidden).toBe(false);
  expect(first.prompt.classList.has('visible')).toBe(false);
  first.progress(100,'entered');
  expect(first.shell.remove).toHaveBeenCalledOnce();
});

it('触屏自动播放受限时保留开场音乐提示，轻触后只收尾一次',()=>{
  const blocked = {ready:new Promise<void>(()=>{})};
  const first = opening(false,false,blocked,true);
  first.progress(70);
  expect(first.shell.remove).not.toHaveBeenCalled();
  first.progress(100,'entered');
  expect(first.shell.remove).not.toHaveBeenCalled();
  expect(first.prompt.hidden).toBe(false);
  expect(first.send).not.toHaveBeenCalled();
  first.click(); first.click();
  expect(first.send).toHaveBeenCalledExactlyOnceWith({finish:true,mobile:true});
  const back = opening(true,false,blocked,true);
  back.progress(100,'entered');
  expect(back.shell.remove).not.toHaveBeenCalled();
  back.click();
  expect(back.send).toHaveBeenCalledExactlyOnceWith({finish:true,mobile:true});
  const still = opening(false,true,blocked,true);
  still.progress(100,"entered");
  expect(still.shell.remove).not.toHaveBeenCalled();
  still.click();
  expect(still.shell.remove).toHaveBeenCalledOnce();
});
