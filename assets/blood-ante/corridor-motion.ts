import { type EntityHandle, type World } from '@forgeax/engine/ecs';
import { quat } from '@forgeax/engine/math';
import { Visibility, VisibilityStateValue } from '@forgeax/engine/render';
import { Name, Transform } from '@forgeax/engine/scene';
import {entryFrame, readingSeconds, type EntryFrame} from './corridor-gaze.ts';
import script from './original/data/corridor.json' with { type: 'json' };

export const corridorChannel = 'blood-ante/corridor';
type Side = 'L' | 'R';
type Phase = 'ready' | 'contract' | 'walk' | 'choose' | 'plate' | 'open' | 'black' | 'resuming' | 'done';
export type CorridorAction =
  | { readonly type: 'sync'; readonly resumeLevel: number | null; readonly reducedMotion: boolean; readonly flying?: boolean; readonly webGpuAvailable?: boolean; readonly mobileTable?: boolean }
  | { readonly type: 'paperLanded' }
  | { readonly type: 'approach'; readonly seconds: number }
  | { readonly type: 'resume' }
  | { readonly type: 'covered' }
  | { readonly type: 'blackoutElapsed' }
  | { readonly type: 'skip' }
  | { readonly type: 'walk'; readonly readPaper?: boolean; readonly reducedMotion: boolean; readonly showSilhouette: boolean }
  | { readonly type: 'door'; readonly side: Side };

export type CorridorEvent =
  | { readonly type: 'room'; readonly state: 'ready' | 'failed' }
  | { readonly type: 'phase'; readonly phase: Phase; readonly side: Side }
  | { readonly type: 'line'; readonly text: string | null }
  | { readonly type: 'audio'; readonly cue: 'plate' | 'door' | 'rush' | 'rustle' }
  | { readonly type: 'audio'; readonly cue: 'rat'; readonly direction: number; readonly distant: boolean }
  | { readonly type: 'rushCover'; readonly opacity: number }
  | { readonly type: 'silhouette' };

// Same duration on both clocks. Rendering may suspend simulation time while
// the first room pipelines compile. The UI clock must never skip the first room frame.
export const blackoutSeconds = (reduced: boolean) => reduced ? 2.2 : 2.9;
const walkSeconds = 11;
const walkEndZ = -10.4;
const openSeconds = 1.1;
const rushRevealAt = 1.12;
const rushDashAt = 1.94;
const rushDuration = 2.15;
const cap = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (value: number) => value * value * (3 - 2 * value);
const cubic = (t: number) => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
const multiply = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  const out = quat.multiply(quat.create(), Array.from(a), Array.from(b));
  return [out[0]!, out[1]!, out[2]!, out[3]!] as const;
};
const yRotation = (angle: number) => [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)] as const;
const zRotation = (angle: number) => [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)] as const;
const xRotation = (angle: number) => [Math.sin(angle / 2), 0, 0, Math.cos(angle / 2)] as const;

// CorridorScene.readyFlicker uses the waiting clock, independent of frame rate and gameplay RNG.
function lampHash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function readyFlicker(seconds: number) {
  const slot = Math.floor(seconds / 2.4);
  if (lampHash(slot * 3.1 + 9.4) > 0.82) return 1;
  const start = 0.2 + lampHash(slot * 7.3 + 1.9) * 0.9;
  const t = seconds - slot * 2.4 - start;
  if (t < 0 || t >= 0.8) return 1;
  if (t < 0.08 || (t >= 0.17 && t < 0.22) || (t >= 0.46 && t < 0.6)) return 0.06;
  return 0.82 + lampHash(slot + Math.floor(seconds * 40)) * 0.18;
}

export function attachCorridorMotion(world: World, camera: EntityHandle, root: EntityHandle, port: MessagePort, enterTable: (side: Side) => void, canEnter = () => true) {
  const named = new Map(Array.from(world.iterDescendants(root)).flatMap((entity) => {
    const name = world.get(entity, Name);
    return name.ok ? [[name.value.value, entity] as const] : [];
  }));
  const node = (name: string) => {
    const handle = named.get(name);
    if (handle === undefined) throw new Error('Original corridor node unavailable: ' + name);
    return handle;
  };
  const doors = { L: node('DoorPivotL'), R: node('DoorPivotR') };
  const leftPlate = node('DoorPlateRuntimeL');
  const rightSeal = node('RightDoorSealRuntime');
  const resumePlates = [1, 2, 3].map((level) => node('ResumePlateRuntime' + level));
  const silhouette = node('SilhouetteRuntime');
  const rush = node('RushRuntime');
  const rest = (entity: EntityHandle) => {
    const { pos, quat: rotation } = world.get(entity, Transform).unwrap();
    return { pos: [pos[0]!, pos[1]!, pos[2]!] as const, quat: Array.from(rotation) };
  };
  const doorRest = { L: rest(doors.L), R: rest(doors.R) };
  const plateRest = rest(leftPlate);
  const resumeRest = resumePlates.map(rest);
  const rushRest = rest(rush);
  for (const entity of [silhouette, rush, rightSeal, ...resumePlates]) {
    if (!world.get(entity, Visibility).ok) {
      world.addComponent(entity, { component: Visibility, data: { state: VisibilityStateValue.hidden } }).unwrap();
    }
  }
  const visibility = new Map<EntityHandle, boolean>();
  const visible = (entity: EntityHandle, show: boolean) => {
    if (visibility.get(entity) === show) return;
    visibility.set(entity, show);
    world.set(entity, Visibility, { state: show ? VisibilityStateValue.inherited : VisibilityStateValue.hidden }).unwrap();
  };
  visible(silhouette, false);
  visible(rush, false);
  visible(rightSeal, true);
  for (const plate of resumePlates) visible(plate, false);

  let phase: Phase = 'ready';
  let side: Side = 'L';
  let phaseTime = 0;
  let elapsed = 0;
  let idleClock=0;
  let flying=false, mobile=false;
  let webGpuAvailable=true;
  let arrival=0;
  let opening:EntryFrame|null=null;
  let gazeX = 0;
  let gazeY = 1.5;
  let line: string | null = null;
  let resumeIndex: number | undefined;
  let reducedMotion = false;
  let showSilhouette = false;
  let silhouetteSeen = false;
  let rushPlayed = false;
  let cover = 0;
  let shakeUntil = 0;
  let plateLanded = false;
  const emit = (event: CorridorEvent) => port.postMessage({ channel: corridorChannel, event });
  const announce = () => emit({ type: 'phase', phase, side });
  const setPhase = (next: Phase) => {
    phase = next;
    phaseTime = 0;
    announce();
  };
  const setLine = (text: string | null) => {
    if (text === line) return;
    line = text;
    emit({ type: 'line', text });
  };
  let covered=false;
  let blackoutElapsed=false;
  let roomEntered=false;
  const open = () => {
    setPhase('open');
    emit({ type: 'audio', cue: 'door' });
  };
  const receive = ({ data }: MessageEvent) => {
    if (data?.channel !== corridorChannel || !data.action) return;
    const action: CorridorAction = data.action;
    if(action.type==='approach' && flying && phase==='ready' && Number.isFinite(action.seconds)){
      arrival=Math.max(arrival,Math.min(action.seconds,3.6));
    }
    if (action.type === 'paperLanded' && phase === 'ready') {
      flying = false;
      idleClock = 0;
    }
    if (phase === 'black') {
      if (action.type === 'covered') covered = true;
      if (action.type === 'blackoutElapsed') blackoutElapsed = true;
    }
    if (action.type === 'sync') {
      if (phase === 'ready') {
        reducedMotion = action.reducedMotion;
        webGpuAvailable = action.webGpuAvailable ?? webGpuAvailable;
        mobile = action.mobileTable ?? mobile;
        flying = !!action.flying && !reducedMotion;
        arrival=0;
        const level = action.resumeLevel;
        resumeIndex = level && level >= 1 && level <= resumePlates.length ? level - 1 : undefined;
        visible(rightSeal, resumeIndex === undefined);
        resumePlates.forEach((plate, index) => visible(plate, index === resumeIndex));
      }
      announce();
    }
    if (action.type === 'resume' && phase === 'ready' && resumeIndex !== undefined) {
      side = 'R';
      opening = null;
      setPhase('resuming');
      return;
    }
    if (action.type === 'walk' && phase === 'ready') {
      ({ reducedMotion, showSilhouette } = action);
      setPhase(action.readPaper?'contract':'walk');
    }
    if (action.type === 'skip' && (phase === 'walk'||phase==='contract')) {
      visible(silhouette, false);
      setLine(null);
      setPhase('choose');
    }
    if (action.type === 'door' && phase === 'choose' && (action.side === 'L' || resumeIndex !== undefined)) {
      side = action.side;
      setPhase('plate');
    }
  };
  port.addEventListener('message', receive);
  return {
    bulb: node('Opal.001'),
    get opening(){return opening},
    get webGpuAvailable(){return webGpuAvailable},
    get shadow(){
      if(phase==='walk' && showSilhouette && phaseTime>=8.94 && phaseTime<9.60)return 'walk';
      if(phase==='open' && side==='L' && !reducedMotion && phaseTime>=rushRevealAt && phaseTime<rushDashAt)return 'door';
      return null;
    },
    get doorwayGlow(){
      return phase==='open' && side==='L' && !reducedMotion
        ? .68*smooth(cap((phaseTime-.86)/.52)) : 0;
    },
    get lampScale() {
      if(phase==='walk' && showSilhouette && !reducedMotion){
        return 1-.47*smooth(cap((phaseTime-8.42)/.55))*(1-smooth(cap((phaseTime-9.55)/.88)));
      }
      if(phase==='open' && side==='L' && !reducedMotion){
        return 1-.79*smooth(cap((phaseTime-.21)/.96));
      }
      if(phase==='black' && !reducedMotion)return .21;
      return phase === 'ready' && !reducedMotion ? readyFlicker(phaseTime) : 1;
    },
    update(delta: number) {
      if (phase === 'done') return false;
      if (phase === 'resuming') {
        // Apply the room switch in the same update pass as the door routes.
        if (!canEnter()) return true;
        enterTable(side);
        setPhase('done');
        return false;
      }
      // A delayed mobile frame must not teleport the walking camera or skip a cue.
      if (mobile && (phase === 'walk' || phase === 'contract')) delta = Math.min(delta, 1/15);
      phaseTime += delta;
      if(phase==='ready'||phase==='contract')idleClock+=delta;
      if(phase==='contract'){
        // The fingers brush the sheet before the louder flex, 0.5 s into the clip.
        if(phaseTime>=1.69 && phaseTime<2.3 && phaseTime-delta<1.69)emit({type:'audio',cue:'rustle'});
        if(phaseTime>=readingSeconds){
          const carry=phaseTime-readingSeconds;
          setPhase('walk');phaseTime=carry;
        }
      }
      elapsed += delta;
      let x = 0;
      let y = 1.6 + Math.sin(elapsed * 2.1) * 0.012;
      let z = phase === 'ready' ? 0 : walkEndZ;
      let targetX = phase === 'plate' || phase === 'open' ? (side === 'L' ? -0.85 : 0.85) : 0;
      let targetY = 1.5;
      let roll = 0;
      if (phase === 'walk') {
        const t = cap(phaseTime / walkSeconds);
        z = walkEndZ * (1 - Math.cos(Math.PI * t)) / 2;
        x = Math.sin(elapsed * 5.2) * 0.035 + Math.sin(elapsed * 1.1) * 0.02;
        y += Math.abs(Math.sin(elapsed * 5.2)) * 0.008;
        roll = Math.sin(elapsed * 1.1) * 0.015;
        const amp = 1 - smooth(cap((phaseTime - 6.8) / 1.88));
        targetX = (Math.sin(elapsed * 0.55) * 0.5 + Math.sin(elapsed * 0.23 + 1.1) * 0.3) * 4 * amp;
        targetY += (Math.sin(elapsed * 0.42 + 0.7) * 0.5 + Math.sin(elapsed * 0.19) * 0.3) * 2.5 * amp;
        const weight=smooth(cap(phaseTime/1.05))*smooth(cap((walkSeconds-phaseTime)/1.1));
        x*=weight;
        y=1.6+(y-1.6)*weight+.006*(1-weight)*Math.sin(elapsed*2.1);
        roll*=weight;
        const present = this.shadow==='walk';
        visible(silhouette, present);
        if (present && !silhouetteSeen) {
          silhouetteSeen = true;
          emit({ type: 'silhouette' });
        }
        setLine(script.walk.find((entry) => phaseTime >= entry.at && phaseTime < entry.end)?.text ?? null);
        if (t === 1) setPhase('choose');
      }
      if (phase === 'plate') {
        const tip = reducedMotion ? 0.05 : 0.16;
        const air = reducedMotion ? 0.22 : 0.46;
        const bounce = reducedMotion ? 0 : 0.09;
        const falling = cap((phaseTime - tip) / air);
        const tipping = cap(phaseTime / tip);
        const bouncing = bounce && falling === 1 ? Math.sin(Math.PI * cap((phaseTime - tip - air) / bounce)) : 0;
        const selectedPlate = side === 'R' && resumeIndex !== undefined ? resumePlates[resumeIndex]! : leftPlate;
        const source = side === 'R' && resumeIndex !== undefined ? resumeRest[resumeIndex]! : plateRest;
        const [a, b, c] = source.pos;
        const tilt = -0.28 * tipping - (Math.PI / 2 - 0.28) * falling + bouncing * 0.05;
        const turn = 0.02 * tipping + 0.12 * falling;
        world.set(selectedPlate, Transform, {
          pos: [a, b + (0.014 - b) * falling ** 2 + bouncing * 0.045, c],
          quat: multiply(multiply(source.quat, xRotation(tilt)), zRotation(turn)),
        }).unwrap();
        if (falling === 1 && !plateLanded) {
          plateLanded = true;
          emit({ type: 'audio', cue: 'plate' });
        }
        if (phaseTime >= tip + air + bounce) open();
      }
      if (phase === 'open') {
        const angle = cubic(cap(phaseTime / openSeconds)) * 1.85 * (side === 'L' ? 1 : -1);
        world.set(doors[side], Transform, { quat: multiply(doorRest[side].quat, yRotation(angle)) }).unwrap();
        if (side === 'L' && !reducedMotion) {
          if (!rushPlayed && phaseTime >= rushDashAt - 0.09) {
            rushPlayed = true;
            emit({ type: 'audio', cue: 'rush' });
          }
          if (phaseTime >= rushRevealAt) {
            // RushRuntime was exported with alpha=0. Both planes share the same
            // artwork and the walk is over, so reuse its visible material and mesh.
            visible(silhouette, true);
            const dash = cap((phaseTime - rushDashAt) / 0.11);
            const stride=smooth(cap((phaseTime-rushRevealAt)/(rushDashAt-rushRevealAt)));
            const progress = .15*stride + .59*dash**2;
            if (dash > .5 && !shakeUntil) shakeUntil = phaseTime + .22;
            // Use the same clock as the plane so the overlay cannot run ahead of the dash.
            const opacity = cap((dash - .6) / .4);
            if (opacity > cover) {
              cover = opacity;
              emit({type:'rushCover', opacity});
            }
            world.set(silhouette, Transform, {
              pos: [-.85+.22*stride+.42*dash**2, rushRest.pos[1]+.018*Math.sin(stride*Math.PI*2), -13.745+3.32*progress],
              quat: multiply(rushRest.quat, zRotation(-0.044 * Math.min(1, dash * 3))),
            }).unwrap();
          }
        }
        if (side === 'R' && phaseTime >= 1.2) {
          if (!canEnter()) return true;
          enterTable(side);
          setPhase('done');
          return false;
        }
        if (side === 'L' && phaseTime >= rushDuration) {
          visible(silhouette, false);
          setPhase('black');
        }
      }
      // If the presentation port missed 'covered', allow a full fade plus
      // the normal hold before taking the camera. Late replies are idempotent.
      if (phase === 'black' && (covered || phaseTime >= blackoutSeconds(reducedMotion) + 1)) {
        // Render the room under the existing blackout. Once we give up the
        // camera, no later corridor frame may write the doorway transform.
        if (!roomEntered) {
          if (!canEnter()) return true;
          enterTable(side);
          roomEntered=true;
          return true;
        }
        if (blackoutElapsed || phaseTime >= blackoutSeconds(reducedMotion)) {
          setPhase('done');
          return false;
        }
        return true;
      }
      const lookWeight = Math.min(1, delta * 1.6);
      gazeX += (targetX - gazeX) * lookWeight;
      gazeY += (targetY - gazeY) * lookWeight;
      opening=entryFrame(phase,phaseTime,elapsed,reducedMotion,[x,y,z],[gazeX,gazeY,-14],idleClock,roll,flying?arrival:undefined);
      if (flying && phase === 'ready' && opening) {
        opening.paper = null;
        opening.rat = null;
      }
      const rat = opening?.rat;
      if (rat && opening?.audiblePass && rat.age >= .52 && rat.age < 1.1 && rat.age - delta < .52) {
        emit({type:'audio', cue:'rat', direction:rat.dir, distant:phase==='walk'});
      }
      if(opening){[x,y,z]=opening.eye;roll=opening.roll}
      const pos = [x, y, z] as const;
      const view = quat.fromLookAt(quat.create(), pos, opening?.target??[gazeX, gazeY, -14], [0, 1, 0]);
      if (phase === 'open' && phaseTime < shakeUntil) {
        const decay = (shakeUntil - phaseTime) / .22;
        x += (Math.random() - .5) * .05 * decay;
        y += (Math.random() - .5) * .06 * decay;
        roll += (Math.random() - .5) * .03 * decay;
      }
      world.set(camera, Transform, { pos: [x,y,z], quat: multiply(view, zRotation(roll)) }).unwrap();
      return true;
    },
    dispose: () => port.removeEventListener('message', receive),
  };
}
