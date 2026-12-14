import type { EntityHandle, World } from '@forgeax/engine/ecs';
import type { AssetRegistry } from '@forgeax/engine/assets-runtime';
import { createPlaneGeometry } from '@forgeax/engine/geometry';
import { Materials } from '@forgeax/engine/render';
import { Transform } from '@forgeax/engine/scene';
import { evaluateHand, type ActorId, type Card, type GameSnapshot } from './original/game/GameEngine.ts';
import { propKit } from './table-props.ts';
import { flatRotation, paintedTexture } from './table-buttons.ts';

// Clear the central voxel surface (0.98401) without shifting either score in X/Z.
const SCORE_PLATE_Y = 0.994
const SCORE_PLATE_W = 1.34
const SCORE_PLATE_H = 0.46
const SCORE_PLATE_POS: Readonly<Record<ActorId, {x:number,y:number}>> = {
  // 玩家贴片比 Boss 侧略靠桌心：近侧按键帽在透视里会盖住下缘
  player: {x:0,y:1.3},
  // Boss 侧右邻道具格第 5 格，右移会压到格框，整体往左让 20cm
  boss: {x:-0.21,y:-1.545},
}
/** Boss 侧离镜头远、视角更斜，贴片按比例放大才能与玩家侧同样好读 */
const SCORE_PLATE_SCALE: Readonly<Record<ActorId, number>> = { player: 1, boss: 1.55 }
/** 纵深缩放：Boss 贴片压扁纵深，把圈顶从对沿键帽底下抽回来，近侧又不压到暗牌 */
const SCORE_PLATE_DEPTH: Readonly<Record<ActorId, number>> = { player: 1, boss: 1.5 }
/** 对面贴片立起一点正对镜头，否则远侧透视会把字压扁；0 = 平贴台呢。
 * 倾角两头都有限制：太大立牌会挡对沿按键、椭圆顶越过桌沿围栏；太小字被压扁。 */
const SCORE_PLATE_TILT: Readonly<Record<ActorId, number>> = { player: 0, boss: 0.12 }
/** 椭圆印刷圈的贴图参数：Boss 侧圈更扁、横向收窄，圈顶避开键帽、圈右避开道具格 */
const SCORE_RING: Readonly<Record<ActorId, { cy: number; rx: number; ry: number }>> = {
  player: { cy: 96, rx: 238, ry: 76 },
  boss: { cy: 92, rx: 212, ry: 60 },
}
/** 游戏主镜头机位，用于让 Boss 贴片转向观众 */
const SCORE_PLATE_VIEW = {z:5.02}


function paintScore(
  actor: ActorId,
  ctx: OffscreenCanvasRenderingContext2D,
  info: {
    total: number
    busted: boolean
    hidden: boolean
    stayed: boolean
    target: number
    flashTarget?: boolean
    perfect: boolean
    dealt: boolean
  },
): void {
  const w = 640
  const h = 220
  ctx.clearRect(0, 0, w, h)
  if (!info.dealt) {
    return
  }
  const isPlayer = actor === 'player'
  const ink = info.busted
    ? (isPlayer ? '#9a8767' : '#ab4a33')
    : info.perfect
      ? '#e8c774'
      : isPlayer
        ? '#d8c7a4'
        : '#ff8a5a'
  const dim = isPlayer ? 'rgba(238,218,176,0.93)' : 'rgba(255,165,115,0.98)'
  const spaced = ctx as OffscreenCanvasRenderingContext2D & { letterSpacing: string }

  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  // 淡淡的暗色晕染底，让字在绿色台呢上立得住，又不像贴了一块面板
  const halo = ctx.createRadialGradient(w / 2, 100, 12, w / 2, 100, 330)
  halo.addColorStop(0, 'rgba(4,8,5,0.3)')
  halo.addColorStop(1, 'rgba(4,8,5,0)')
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, w, h)

  // 一圈椭圆印刷线，像台呢自带的标记，也让点数更容易被眼睛抓到
  const ring = SCORE_RING[actor]
  ctx.beginPath()
  ctx.ellipse(w / 2, ring.cy, ring.rx, ring.ry, 0, 0, Math.PI * 2)
  ctx.strokeStyle = info.busted
    ? isPlayer
      ? 'rgba(154,135,103,0.22)'
      : 'rgba(171,74,51,0.3)'
    : isPlayer
      ? 'rgba(244,230,192,0.24)'
      : 'rgba(255,140,80,0.34)'
  ctx.lineWidth = 7
  ctx.stroke()

  // 原版层次：大字总点数+ 小字「+ ?」与目标后缀（雅黑），不做强行同字号。
  // 只做贴圈适配：行宽/数字高度超出印刷圈时整体等比缩小，避免两位数再顶出去。
  const fontK = isPlayer ? 1 : 1.12
  const numText = String(info.total)
  const suffixText = `/${info.target}`
  const gap = info.hidden ? 18 : 0
  const suffixGap = 10
  const numFontFor = (size: number) => `700 ${size}px Arial, "Microsoft YaHei", sans-serif`
  const smallFontFor = (size: number) => `600 ${size}px "Microsoft YaHei", "Segoe UI", sans-serif`
  spaced.letterSpacing = '0px'
  const measure = (scale: number) => {
    const numSize = Math.max(24, Math.round(132 * fontK * scale))
    const smallSize = Math.max(14, Math.round(76 * fontK * scale))
    ctx.font = numFontFor(numSize)
    const numBox = ctx.measureText(numText)
    const numW = numBox.width
    const numH = numBox.actualBoundingBoxAscent + numBox.actualBoundingBoxDescent
    ctx.font = smallFontFor(smallSize)
    const qW = info.hidden ? ctx.measureText('+ ?').width : 0
    const suffixW = ctx.measureText(suffixText).width
    return {
      numSize,
      smallSize,
      numW,
      qW,
      suffixW,
      numH,
      contentW: numW + gap + qW + suffixGap + suffixW,
    }
  }
  let scale = 1
  let m = measure(scale)
  const maxW = ring.rx * 2 - 36
  const maxH = ring.ry * 2 - 14
  if (m.contentW > maxW) scale *= maxW / m.contentW
  if (m.numH > maxH) scale *= maxH / m.numH
  if (scale < 1) m = measure(Math.max(0.55, scale))
  if (m.contentW > maxW) m = measure(Math.max(0.4, scale * maxW / m.contentW))
  const { numSize, smallSize, numW, qW, suffixW, contentW } = m
  const left = (w - contentW) / 2
  const numX = left + numW / 2
  const qX = left + numW + gap + qW / 2
  const suffixX = left + numW + gap + qW + suffixGap + suffixW / 2

  ctx.font = numFontFor(numSize)
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(6,10,7,0.85)'
  ctx.lineWidth = Math.max(5, Math.round(11 * Math.min(1, numSize / (132 * fontK))))
  ctx.strokeText(numText, numX, 100)
  ctx.shadowColor = 'rgba(0,0,0,0.65)'
  ctx.shadowBlur = 3
  ctx.shadowOffsetY = 3
  ctx.fillStyle = ink
  ctx.fillText(numText, numX, 100)
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetY = 0
  ctx.font = smallFontFor(smallSize)
  ctx.strokeStyle = 'rgba(6,10,7,0.45)'
  ctx.lineWidth = Math.max(4, Math.round(6 * Math.min(1, smallSize / (76 * fontK))))
  if (info.hidden) {
    ctx.strokeText('+ ?', qX, 110)
    ctx.fillStyle = dim
    ctx.fillText('+ ?', qX, 110)
  }
  ctx.strokeText(suffixText, suffixX, 110)
  ctx.fillStyle = info.flashTarget ? '#ff4937' : dim
  if (info.flashTarget) { ctx.shadowColor = '#ed2c16'; ctx.shadowBlur = 15 }
  ctx.fillText(suffixText, suffixX, 110)
  ctx.shadowBlur = 0

  // 爆牌：数字上一道划叉，不用读字也能认出
  if (info.busted) {
    ctx.strokeStyle = isPlayer ? 'rgba(244,230,192,0.7)' : 'rgba(255,96,64,0.85)'
    ctx.lineWidth = 8
    ctx.beginPath()
    ctx.moveTo(left - 16, 138)
    ctx.lineTo(left + contentW + 16, 62)
    ctx.stroke()
  }

  const status = info.busted
    ? '爆 牌'
    : info.perfect
      ? '满 点'
      : info.stayed
        ? '停 牌'
        : ''
  if (status) {
    ctx.font = '700 39px "Microsoft YaHei", "Segoe UI", sans-serif'
    spaced.letterSpacing = '9px'
    ctx.fillStyle = info.busted
      ? isPlayer
        ? 'rgba(244,230,192,0.6)'
        : 'rgba(255,96,64,0.9)'
      : info.perfect
        ? '#e8c774'
        : dim
    ctx.strokeStyle = 'rgba(6,10,7,0.45)'
    ctx.lineWidth = 6
    ctx.strokeText(status, w / 2, 194)
    ctx.fillText(status, w / 2, 194)
  }
  ctx.restore()
}

export function tableScores(world: World, assets: AssetRegistry, parent: EntityHandle) {
  const kit = propKit(world, assets);
  const plane = kit.mesh(createPlaneGeometry(SCORE_PLATE_W, SCORE_PLATE_H).unwrap());
  const plates = (['player','boss'] as const).map(actor => {
    let ctx!: OffscreenCanvasRenderingContext2D;
    const texture = paintedTexture(assets,640,220,c => { ctx = c; });
    const material = kit.material(Materials.unlit([1,1,1,1],{
      baseColorTexture:texture, alphaMode:'premultiplied', queue:3000,
      renderState:{depthWriteEnabled:false, blend:{
        color:{srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'},
        alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'},
      }},
    }));
    const scale = SCORE_PLATE_SCALE[actor]
    const depth = SCORE_PLATE_DEPTH[actor]
    const tilt = SCORE_PLATE_TILT[actor]
    const pos = SCORE_PLATE_POS[actor]
    // 立起的贴片绕中心翻转：抬高半个贴片高度，让贴近镜头的一边仍贴着台呢
    const yaw = tilt > 0 ? Math.atan2(-pos.x, SCORE_PLATE_VIEW.z - pos.y) : 0
    const lift = tilt > 0 ? Math.sin(tilt) * (SCORE_PLATE_H * depth) / 2 + 0.03 : 0
    const mesh = kit.spawn(parent,plane,material,{
      pos:[pos.x,SCORE_PLATE_Y+lift,pos.y], quat:flatRotation(-Math.PI/2+tilt,yaw), scale:[scale,depth,1]
    });
    const draw = (info: Parameters<typeof paintScore>[2]) => {
      paintScore(actor,ctx,info);
      assets.writeRange(texture,{origin:{x:0,y:0},size:{width:640,height:220},
        data:new Uint8Array(ctx.getImageData(0,0,640,220).data.buffer)}).unwrap();
    };
    return {actor,texture,mesh,draw,scale,depth,key:'empty',elapsed:0.45,
      target:21, restore:undefined as (()=>void)|undefined};
  });

  function sync(snapshot: GameSnapshot) {
    for (const plate of plates) {
      const {actor} = plate;
      const view = actor === 'player' ? snapshot.player : snapshot.boss
      // 玩家暗牌点数已刻在牌背，直接显示真实总分；Boss 仍只计可见牌
      const shown = actor === 'player'
        ? view.visibleHand
        : evaluateHand(view.visibleHand.visible.filter((card): card is Card => card !== null), snapshot.roundTarget)
      const hidden = actor === 'boss' && view.visibleHand.visible.some((card) => card === null)
      const dealt = shown.cards.length > 0
      const key = dealt
        ? `${shown.total}|${shown.busted}|${view.stayed}|${hidden}|${snapshot.roundTarget}|${snapshot.lastPerfectWin}`
        : 'empty'
      if (key === plate.key) continue
      const changed = dealt && plate.key !== 'empty' && plate.target !== snapshot.roundTarget;
      plate.key = key;
      plate.target = snapshot.roundTarget;
      const info = {
        total: shown.total,
        busted: shown.busted,
        hidden,
        stayed: view.stayed,
        target: snapshot.roundTarget,
        perfect: actor === 'player' && snapshot.lastPerfectWin,
        dealt,
      };
      plate.draw({...info,flashTarget:changed});
      plate.restore = changed ? () => plate.draw(info) : undefined;
      if (dealt) plate.elapsed = 0;
    }
  }
  function update(delta:number) {
    for (const p of plates) {
      if (p.elapsed >= .45) continue;
      p.elapsed = Math.min(.45,p.elapsed+delta);
      const k = 1 + Math.sin(p.elapsed/.45*Math.PI)*(p.restore ? .18 : .05);
      if (p.elapsed >= .45 && p.restore) { p.restore(); p.restore = undefined; }
      world.set(p.mesh,Transform,{scale:[p.scale*k,p.depth*k,1]}).unwrap();
    }
  }
  return {sync,update,get busy() { return plates.some(p=>p.elapsed < .45); },dispose(){
    kit.dispose();
    for (const p of plates) assets.release(p.texture).unwrap();
  }};
}
