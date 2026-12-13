import {ITEM_ACTION_SPECS} from '../item-action-config.ts';
import {ITEM_PART_GEOMETRY} from '../item-action-geometry.ts';
import {it,expect} from 'vitest';
import {actionPose,removedItem} from '../table-props.ts';
import {grantPose} from '../table-supply-tray.ts';
import {ITEM_IDS} from '../original/game/GameEngine.ts';

it('matches the consumed copy without stealing a shifted neighbour',()=>{
  expect(removedItem(['hammer','saw','hammer'],['hammer','saw'])).toBe('hammer');
  expect(removedItem(['hammer','saw'],['saw','hammer'])).toBeUndefined();
});
it('reaches the other slot before the effect and retires the model',()=>{
  const from=[1,1,1] as const, to=[2,1,-1] as const;
  expect(actionPose('gloves','player',from,.5,to).pos).toEqual(to);
  for(const id of ITEM_IDS){
    expect(actionPose(id,'player',from,0).pos).toEqual(from);
    expect(actionPose(id,'boss',from,1).scale).toBeCloseTo(.001);
    expect(actionPose(id,'boss',from,.7).pos[2]).toBeCloseTo(-actionPose(id,'player',from,.7).pos[2]);
  }
});
it('loads below the table, rises, transfers once and settles empty',()=>{
  expect(grantPose(.3).y).toBeCloseTo(-.42);
  expect(grantPose(1).loaded).toBe(true);
  expect(grantPose(1).light).toBeCloseTo(1);
  expect(grantPose(1.82).transfer).toBe(true);
  expect(grantPose(1.82).loaded).toBe(false);
  expect(grantPose(2.72).y).toBeCloseTo(0);
  expect(grantPose(2.72).done).toBe(true);
});

it('所有在用道具先接触，后结算和释放，结束前保留回位时间',()=>{
  for(const item of ITEM_IDS){
    const {start,contact,commit,release,end}=ITEM_ACTION_SPECS[item].timings;
    expect(start).toBeLessThan(contact);
    expect(contact).toBeLessThan(commit);
    expect(commit).toBeLessThan(release);
    expect(release).toBeLessThan(end);
  }
});

it('分项部件的几何工厂全部合法：参数不合法会让 start() 在推特写之前中断',()=>{
  for(const [name,make] of Object.entries(ITEM_PART_GEOMETRY)){
    expect(make().ok,name).toBe(true);
  }
});
