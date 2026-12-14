// Only the visible leaves are copied. The book underneath always has the final
// contents and focus, even if another tab is chosen halfway through the turn.
export function leafCopy(leaf: HTMLElement) {
  const copy = leaf.cloneNode(true) as HTMLElement;
  for (const entry of copy.querySelectorAll('article,section,button')) {
    const ink = leaf.ownerDocument.createElement('div');
    ink.className = entry.className;
    ink.append(...entry.childNodes);
    entry.replaceWith(ink);
  }
  return copy;
}

export function turnSheet(spread: HTMLElement, before: HTMLElement[], after: HTMLElement[], forward: boolean) {
  const doc = spread.ownerDocument;
  const overlay = doc.createElement('div');
  overlay.className = 'ba-turn';
  overlay.inert = true;
  overlay.setAttribute('aria-hidden','true');
  const single = before.length === 1;
  const dir = forward ? 1 : -1;
  const width = spread.clientWidth / before.length;
  const pivot = single ? (forward ? 0 : width) : width;
  const start = single || !forward ? 0 : 1;
  const front = before[start];
  const back = single ? null : leafCopy(after[1-start]);
  // The stationary old page is gradually covered by the reverse of the new one.
  if (!single) overlay.append(before[1-start]);
  const shade = doc.createElement('div');
  shade.className = 'ba-cast';
  overlay.append(shade);
  const timing: KeyframeAnimationOptions = { duration: single ? 390 : 540, fill: 'both', easing: 'cubic-bezier(.33,.05,.26,1)' };
  const count = 10, step = width / count;
  const strips: HTMLElement[] = [];
  const frames: Keyframe[][] = [];
  const face = (sheet: HTMLElement, index: number) => {
    const piece = doc.createElement('div');
    piece.className = 'ba-face';
    const copy = sheet.cloneNode(true) as HTMLElement;
    Object.assign(copy.style,{width:width+'px', left:-step*index+'px'});
    piece.append(copy);
    return piece;
  };
  for (let i=0; i<count; i++) {
    const strip = doc.createElement('div');
    strip.className = 'ba-strip';
    strip.style.width = (step + .65) + 'px';
    const j = forward ? i : count-1-i;
    strip.append(face(front,j));
    if (back) strip.append(face(back,count-1-j));
    strips.push(strip);
    frames.push([]);
    overlay.append(strip);
  }
  // Integrate the tangents along a flexible leaf. Its free edge leads the spine
  // on lift, then curls towards the landing page. Adjacent strips share a seam.
  for (let k=0; k<=24; k++) {
    const t = k / 24;
    const lift = Math.sin(Math.PI*t);
    let x=pivot, z=0;
    for (let i=0; i<count; i++) {
      const u=(i+.5)/count;
      const angle = (single ? 2.05 : Math.PI)*t + lift*(u-.5)*.92;
      const dx=dir*step*Math.cos(angle), dz=step*Math.sin(angle);
      frames[i].push({
        transform:'translate3d('+(forward?x:x+dx)+'px,0,'+(forward?z:z+dz)+'px) rotateY('+(-dir*angle)+'rad)',
      });
      x+=dx;
      z+=dz;
    }
  }
  spread.append(overlay);
  const sweep = shade.animate([
    {opacity:0,transform:'translateX('+(dir*32)+'%)'},
    {opacity:.65,transform:'translateX(0)'},
    {opacity:0,transform:'translateX('+(-dir*32)+'%)'}
  ],timing);
  for (const [i,strip] of strips.entries()) {
    strip.animate(frames[i],timing);
    for (const plane of strip.children) {
      plane.animate([{filter:'brightness(1)'},{filter:'brightness(' + (.76 + .035*i) + ')'},{filter:'brightness(1)'}],timing);
    }
  }
  sweep.onfinish = () => overlay.remove();
  return () => overlay.remove();
}
