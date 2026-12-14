import {describe,it,expect} from 'vitest';
import {tableBloodCloseup} from '../table-blood-closeup.ts';
import {typedText} from '../table-cinema.ts';
import {effectDensity} from '../table-atmosphere.ts';
import {cutsceneFor} from '../original/narrative/cutsceneScript.ts';
import {ENDINGS} from '../original/narrative/endingScript.ts';
import {RULES} from '../rules.ts';
function recovery(){
  const calls:string[]=[];
  const noop=()=>{};
  const rack={sync:noop,drained:()=>true};
  const cut=tableBloodCloseup({
    snapshot:()=>null,levelIndex:()=>0,recovery:s=>calls.push(s),
    racks:{player:rack,boss:rack},
    pose:{state:()=>'idle',holdBeforePlant:noop,releasePlantHold:noop,holdBeforeStill:noop,releaseStillHold:noop},
    camera:{shot:'table',settled:true,setShot:s=>{calls.push(s);return true}}
  });
  return {cut,calls};
}
describe('原生牌局呈现',()=>{
  it('按存活玩家恢复节拍依次起身、回桌、转血袋',()=>{
    const {cut,calls}=recovery();cut.play('player',1,1);
    for(const dt of [0,.2,2.05,1.8,1.7])cut.update(dt);
    expect(calls).toEqual(['impact','grip','playerDown','playerSitUp','rise','table','reset','bloodPlayer']);
  });
  it('暂停不推进，切镜中断后复位',()=>{
    const {cut,calls}=recovery();cut.play('player',1,1);
    cut.update(0);cut.update(0);cut.beforeShot('death');cut.update(5);
    expect(calls).toEqual(['impact','reset']);expect(cut.active).toBe(false);
  });
  it('过场只对应第二、三层，胜利不提供普通跳过',()=>{
    expect(cutsceneFor(0)).toBeNull();
    for(const spec of [cutsceneFor(1)!,cutsceneFor(2)!,ENDINGS.win,ENDINGS.lose]){
      expect(spec.lines.length).toBeGreaterThan(0);
      expect(spec.duration).toBeGreaterThan(2.6);
    }
    expect(ENDINGS.win.skippable).toBe(false);
    expect(ENDINGS.lose.skippable).toBe(true);
  });
  it('标点后停顿，手册含快捷键',()=>{
    expect(typedText('我，来',115)).toBe('我，');
    expect(RULES.some(r=>r.title==='快捷键')).toBe(true);
  });
  it('低画质停用颗粒，自动档按视口减少',()=>{
    expect(effectDensity('low',false)).toBe(0);
    expect(effectDensity('auto',true)).toBeLessThan(effectDensity('auto',false));
  });
});
