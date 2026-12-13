import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import type { EntityHandle, World } from '@forgeax/engine/ecs';
import { createBoxGeometry, createCapsuleGeometry, createSphereGeometry, createCylinderGeometry, createPlaneGeometry } from './table-voxel.ts';
import { box3, quat, ray } from '@forgeax/engine/math';
import { Materials, MeshRenderer, Visibility, VisibilityStateValue } from '@forgeax/engine/render';
import { GlobalTransform, Transform, worldDespawnScene } from '@forgeax/engine/scene';
import type { ActorId } from './original/game/GameEngine.ts';
import { linearColor } from './table-layout.ts';
import { bossKeyFrame } from './boss-chapters.ts';
import { propKit, subtreeBounds } from './table-props.ts';

type Action = 'hit' | 'stand';
export type TablePick = Action | 'deck';
export function flatRotation(pitch: number, yaw: number) {
  const q = quat.fromEuler(quat.create(), pitch, yaw, 0, 'YXZ');
  return [q[0]!, q[1]!, q[2]!, q[3]!] as const;
}

export function paintedTexture(assets: AssetRegistry, width: number, height: number, draw: (ctx: OffscreenCanvasRenderingContext2D) => void) {
  const ctx = new OffscreenCanvas(width, height).getContext('2d')!;
  draw(ctx);
  return assets.create({
    kind: 'texture', shape: { viewDimension: '2d', extent: { width, height } },
    format: 'rgba8unorm-srgb', colorSpace: 'srgb', mips: { kind: 'none' },
    data: new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer),
  }).unwrap();
}

function label(assets: AssetRegistry, action: Action) {
  return paintedTexture(assets, 512, 320, ctx => {
    ctx.fillStyle = action === 'hit' ? '#39332a' : '#342726'
    ctx.fillRect(0, 0, 512, 320)
    ctx.strokeStyle = '#8d7050'
    ctx.lineWidth = 3
    ctx.strokeRect(14, 14, 484, 292)
    ctx.strokeStyle = 'rgba(196,166,116,0.13)'
    ctx.lineWidth = 1
    for (let i = 0; i < 24; i += 1) {
      const px = (i * 137) % 480
      const py = (i * 89) % 300
      ctx.beginPath()
      ctx.moveTo(px, py)
      ctx.lineTo(px + 15 + (i % 7) * 5, py - 3)
      ctx.stroke()
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // 去掉页面压暗层后按键字会被桌面灯顶到接近全白：字色比原先压暗两档，
    // 只留低强度自发光保证暗处可读
    ctx.fillStyle = '#e0c89e'
    ctx.font = 'bold 104px "Microsoft YaHei", sans-serif'
    ctx.fillText(action === 'hit' ? '要牌' : '停牌', 256, 122)
    ctx.font = 'bold 40px Arial, sans-serif'
    ctx.fillStyle = '#c5a578'
    ctx.fillText(action === 'hit' ? 'H  ·  HIT' : 'S  ·  STAND', 256, 239)
  });
}

export function intersects(world: World, entity: EntityHandle, pointer: ray.Ray, x: number, y: number, z: number) {
  const t = world.get(entity, GlobalTransform);
  if (!t.ok) return false;
  const local = box3.fromPoints(box3.create(), [[-x,-y,-z],[x,y,z]]);
  return ray.rayAabbIntersects(pointer, box3.transformBox3(box3.create(), local, t.value.world)).hit;
}

export function tableButtons(world: World, assets: AssetRegistry, parent: EntityHandle, spawnHand: (parent: EntityHandle)=>EntityHandle) {
  const kit = propKit(world, assets);
  const box = (x: number, y: number, z: number) => kit.mesh(createBoxGeometry(x,y,z).unwrap());
  const metal = (rgb: number, metallic: number, roughness: number) =>
    kit.material(Materials.standard({ baseColor: [...linearColor(rgb),1], metallic, roughness }));
  const player = kit.group(parent,{},true);
  const model = spawnHand(player);
  const bounds = subtreeBounds(world,assets,model);
  if (!bounds) throw new Error('Missing hand bounds');
  const size = .22*1.15/Math.max(1e-6,bounds[3]!-bounds[0]!,bounds[4]!-bounds[1]!,bounds[5]!-bounds[2]!);
  const boss = kit.group(parent,{scale:[1.25,1.25,1.25]},true);
  const skin = metal(0x604438,0,.86), nail = metal(0x171311,0,.9);
  const sphere = kit.mesh(createSphereGeometry(1,16,12).unwrap());
  kit.spawn(boss,sphere,skin,{scale:[.068,.03,.095]});
  for(let i=0;i<4;i++){
    const x=(i-1.5)*.029;
    const finger=kit.mesh(createCapsuleGeometry(.012,i===1||i===2?.085:.07,4,8).unwrap());
    kit.spawn(boss,finger,skin,{pos:[x,.002,.09],quat:flatRotation(Math.PI/2,0)});
    kit.spawn(boss,sphere,nail,{pos:[x,.014,.135],scale:[.009,.00405,.0108]});
  }
  kit.spawn(boss,kit.mesh(createCapsuleGeometry(.014,.06,4,8).unwrap()),skin,
    {pos:[-.078,0,.045],quat:flatRotation(Math.PI/2,.65)});
  kit.spawn(boss,kit.mesh(createCylinderGeometry(.055,.075,.22,12).unwrap()),metal(0x211b18,0,.92),
    {pos:[0,.018,-.15],quat:flatRotation(Math.PI/2,0)});
  const hands={player,boss};
  const presses: Partial<Record<ActorId,{action:Action;time:number}>>={};
  const iron = metal(0x262421,0.7,0.65);
  const brass = metal(0x947047,0.65,0.52);
  const base = box(.64,.05,.44), rim = box(.59,.018,.39), body = box(.53,.028,.33);
  const strip = box(.12,.012,.014);
  const screw = kit.mesh(createCylinderGeometry(.014,.014,.008,8).unwrap());
  const plane = kit.mesh(createPlaneGeometry(.525,.325).unwrap());
  const textures = { hit: label(assets,'hit'), stand: label(assets,'stand') };
  const lights = [.02,1.4,2.6,3.2,.02,3.2].map(emissiveIntensity => kit.material(Materials.standard({
    baseColor: [...linearColor(0x483921),1], roughness:.45, metallic:.35, emissive:linearColor(0xe5a24b), emissiveIntensity,
  })));
  const buttons = (['hit','stand'] as const).flatMap(action => {
    const texture = textures[action];
    const labels = [.05,.18,.24,.3,.06,.5].map(emissiveIntensity => kit.material(Materials.standard({
      baseColor:[1,1,1,1], baseColorTexture:texture, metallic:.2, roughness:.72,
      emissive:[1,1,1], emissiveTexture:texture, emissiveIntensity,
    })));
    return (['player','boss'] as const).map(actor => {
      const sign = actor === 'player' ? 1 : -1;
      const root = kit.group(parent,{pos:[(action==='hit'?-.32:.32)*.82*sign, .98+.06+.025*.82,2.12*sign],
        scale:[.82,.82,.82],quat:flatRotation(.2,sign===1?0:Math.PI)});
      kit.spawn(root,base,iron,{});
      kit.spawn(root,rim,brass,{pos:[0,.03,0]});
      const cap = kit.group(root,{pos:[0,.044,0]});
      kit.spawn(cap,body,iron,{});
      const face = kit.spawn(cap,plane,labels[0]!,{pos:[0,.015,0],quat:flatRotation(-Math.PI/2,0)});
      const lamp = kit.spawn(root,strip,lights[0]!,{pos:[0,.034,-.189]});
      for (const x of [-.282,.282]) kit.spawn(root,screw,brass,{pos:[x,.026,.165]});
      return {root,actor,action,cap,face,lamp,labels,mode:0,y:.044,remaining:0};
    });
  });
  let airWeight=0;
  return {
    setSuspension(weight:number){
      if(airWeight===weight)return;
      airWeight=weight;
      if(weight>0 && presses.boss){
        delete presses.boss;
        world.set(boss,Visibility,{state:VisibilityStateValue.hidden}).unwrap();
      }
      for(const b of buttons)if(b.actor==='boss'){
        const {pos,pitch,yaw}=bossKeyFrame(b.action,weight);
        world.set(b.root,Transform,{pos,quat:flatRotation(pitch,yaw)}).unwrap();
      }
    },
    /** 键帽当前高度：对手真臂 IK 按兼容层 `button.cap` 的实时位置求解，不再写死按下高度 */
    capHeight(actor: ActorId, action: Action) {
      return buttons.find(b => b.actor === actor && b.action === action)!.y;
    },
    pick(pointer: ray.Ray) {
      return buttons.find(b=>b.actor==='player' && intersects(world,b.root,pointer,.319,.06,.22))?.action;
    },
    /**
     * 兼容层 `updatePlayerButtonPress`（4971-4975）与 `updateBoss`（3962-3966）在途按压的收起条件：
     * 双方都判机位 / 血袋特写 / 道具演出，只有 Boss 的手额外判姿态（`poseState !== 'idle'`）。
     * 原生没有道具演出，`itemActions.busy` 无对应物。
     */
    animateHands(dt:number, atTable:boolean, bossAtTable:boolean = atTable) {
      for(const actor of ['player','boss'] as const){
        const press=presses[actor];
        if(!press) continue;
        press.time+=dt;
        const entity=hands[actor];
        if(!(actor==='player'?atTable:bossAtTable) || press.time>.46){
          world.set(entity,Visibility,{state:VisibilityStateValue.hidden}).unwrap();
          delete presses[actor];
          continue;
        }
        const p=Math.min(1,press.time/.44), q=(p-.52)/.48;
        const w=p<.3?1-(1-p/.3)**3:p<.52?1:q<.5?1-4*q**3:4*(1-q)**3;
        const me=actor==='player', side=press.action==='hit'?-1:1;
        const cap=buttons.find(b=>b.actor===actor && b.action===press.action)!;
        const dy=cap.y+.06, dz=me?.18:-.18;
        const ty=1.0605+.82*(dy*Math.cos(.2)-dz*Math.sin(.2));
        const tz=(me?1:-1)*(2.12+.82*(dy*Math.sin(.2)+dz*Math.cos(.2)));
        const x=me?side*(.32*.82+.14*(1-w)):-side*.54*.82;
        const y=(me?1.36:1.4)*(1-w)+ty*w+Math.sin(w*Math.PI)*(me?.08:.07);
        const z=(me?2.85:-2.78)*(1-w)+tz*w;
        world.set(entity,Transform,{pos:[x,y,z],quat:flatRotation(0,me?side*.08:0),
          scale:me?[side*size,size,size]:[1.25,1.25,1.25]}).unwrap();
        world.set(entity,Visibility,{state:VisibilityStateValue.inherited}).unwrap();
      }
    },
    press(actor: ActorId, action: Action, withHand=true) {
      if(withHand) presses[actor]={action,time:0};
      // 兼容层 playPlayerTableAction:4920 / playBossTableAction:5003：键帽按下保持 0.28s
      for (const b of buttons) if (b.actor===actor && b.action===action) b.remaining=.28;
    },
    update(dt: number, enabled: boolean, busted: boolean, hover?: TablePick, down?: TablePick) {
      for (const b of buttons) {
        const active = b.remaining>0;
        b.remaining=Math.max(0,b.remaining-dt);
        const ok = b.actor==='player' && enabled && !(busted && b.action==='hit');
        const over = ok && hover===b.action;
        const target = active || (ok && down===b.action) ? .026 : over ? .064 : .044;
        if (Math.abs(target-b.y)>.00001) {
          b.y+=(target-b.y)*Math.min(1,dt*28);
          world.set(b.cap,Transform,{pos:[0,b.y,0]}).unwrap();
        }
        const mode = b.actor==='boss' ? (active?5:airWeight>.5?1:4) : active?3:over?2:ok?1:0;
        if (mode===b.mode) continue;
        world.set(b.face,MeshRenderer,{materials:[b.labels[mode]!]}).unwrap();
        world.set(b.lamp,MeshRenderer,{materials:[lights[mode]!]}).unwrap();
        b.mode=mode;
      }
    },
    dispose() {
      worldDespawnScene(world,model).unwrap();
      kit.dispose();
      for (const t of Object.values(textures)) assets.release(t).unwrap();
    },
  };
}
