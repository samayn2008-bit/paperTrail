// Screen-space boxes are expressed in CSS pixels, independent of canvas DPR.
export function reservedAreas(stage) {
  if (!stage.parentElement) return [];
  const origin=stage.getBoundingClientRect();
  const boxes=[];
  for (const sibling of [...stage.parentElement.children,document.querySelector('.brand')].filter(Boolean)) {
    if (sibling===stage) continue;
    const r=sibling.getBoundingClientRect();
    if (r.width && r.height) boxes.push([r.left-origin.left,r.top-origin.top,r.right-origin.left,r.bottom-origin.top]);
  }
  return boxes;
}

export function placeLabel(anchor,width,height,w,h,occupied,preferred) {
  if (width>w-16 || height>h-16) return null;
  const {x,y,r}=anchor;
  const gap=r+15;
  const offsets=[
    [gap,-height/2],[-gap-width,-height/2],[-width/2,-gap-height],[-width/2,gap],
    [gap,-gap-height],[-gap-width,-gap-height],[gap,gap],[-gap-width,gap]
  ];
  const order = x>w/2 ? [1,0,2,3,5,4,7,6] : [0,1,2,3,4,5,6,7];
  if (preferred!=null) order.unshift(preferred);
  for (const i of order) {
    const [dx,dy]=offsets[i];
    const a=Math.max(8,Math.min(w-width-8,x+dx));
    const b=Math.max(8,Math.min(h-height-8,y+dy));
    if (occupied.some(([l,t,right,bottom])=>l<a+width+4 && right>a-4 && t<b+height+4 && bottom>b-4)) continue;
    return {x:a,y:b,box:[a,b,a+width,b+height],side:i};
  }
  return null;
}

function shortText(ctx,str,limit) {
  if (ctx.measureText(str).width<=limit) return str;
  let low=0,high=str.length;
  while (low<high) {
    const mid=Math.ceil((low+high)/2);
    if (ctx.measureText(str.slice(0,mid)+'…').width<=limit) low=mid;
    else high=mid-1;
  }
  return str.slice(0,low)+'…';
}

function obscured(p,hits) {
  return hits.some(q=>q.z<p.z && q.r>1 && Math.hypot(q.x-p.x,q.y-p.y)<q.r+.28*p.r);
}

export function drawCaptions(ctx,hits,active,hovered,enabled,w,h,obstacles,history,project,step) {
  const occupied=obstacles.slice();
  const visible = new Map();
  for (const p of hits) {
    if (p.leaving || p.amount<.75) continue;
    const r=p.r+(p.node===active || !p.node.parent ? 8 : 2);
    occupied.push([p.x-r,p.y-r,p.x+r,p.y+r]);
    visible.set(p.node,p);
  }
  const candidates=new Map();
  function add(p) {
    if (p && !candidates.has(p.node)) candidates.set(p.node,p);
  }
  add(visible.get(hovered));
  if (enabled) {
    add(visible.get(active));
    add(visible.get(hits.find(p=>!p.node.parent)?.node));
    const forks = new Set();
    for (const p of visible.values()) {
      if (p.node.depth!==1 || !p.parts?.length || p.node.direction!=='citing') continue;
      const fork=p.node.path.at(-2);
      if (fork.cluster?.nodes.every(n=>visible.has(n))) forks.add(fork);
    }
    for (const fork of forks) {
      const anchor={r:5,cluster:fork.cluster};
      if (project(fork.curve.v3,anchor)) candidates.set(fork,anchor);
    }
    for (const dir of ['citing','references']) {
      const group=[...visible.values()].filter(p=>p.node.depth===1 && p.node.direction===dir);
      group.sort((a,b)=>b.node.paper.citationCount-a.node.paper.citationCount);
      add(group[0]);
    }
  }
  const used=new Set();
  let fading=false;
  for (const [key,p] of candidates) {
    if (used.size>=(w<600 ? 4 : 10)) break;
    if (p.x<0 || p.y<0 || p.x>w || p.y>h || p.leaving || p.amount<.75) continue;
    const preview=p.node && p.node===hovered;
    const root=p.node && !p.node.parent;
    const old=history.get(key);
    const hidden=obscured(p,hits);
    if (hidden && !old) continue;
    const paper=p.node?.paper;
    const year=paper?.year || '';
    const author=paper?.authors[0]?.split(' ').pop();
    const caption=p.cluster ? p.cluster.kind.toUpperCase()+'  ·  '+p.cluster.label :
      (root ? 'CENTER   ·   ' : '')+[author || paper.id.split('/').pop(),year].filter(Boolean).join('  ');
    const sub=preview && paper.citationCountKnown ? paper.citationCount.toLocaleString()+' citations' : '';
    ctx.font=p.cluster ? '600 11px system-ui' : '500 12px system-ui';
    const limit=Math.min(w-42,preview ? 260 : p.cluster ? 170 : 148);
    const text=shortText(ctx,caption,limit);
    const detail=shortText(ctx,sub,limit);
    const width=Math.ceil(Math.max(ctx.measureText(text).width,ctx.measureText(detail).width))+20;
    const height=sub ? 47 : 26;
    const pos=placeLabel(p,width,height,w,h,occupied,old?.side);
    if (!pos) continue;
    const target=hidden ? 0 : 1;
    const alpha=(old?.alpha || 0)*(1-step)+target*step;
    if (Math.abs(alpha-target)>.015) fading=true;
    if (alpha<.01 && hidden) continue;
    occupied.push(pos.box);
    history.set(key,{alpha,side:pos.side});
    used.add(key);
    ctx.globalAlpha=alpha;
    ctx.fillStyle=preview ? '#17233bf5' : '#0b1429e6';
    ctx.strokeStyle=root ? '#ffcb7877' : p.cluster ? '#a78bfa75' : '#b8d4ff38';
    ctx.shadowColor='#010413ad';
    ctx.shadowBlur=8;
    ctx.lineWidth=1;
    ctx.beginPath(); ctx.roundRect(pos.x,pos.y,width,height,8); ctx.fill();
    ctx.shadowBlur=0; ctx.stroke();
    ctx.fillStyle=root ? '#ffda98' : p.cluster ? '#c7b9ff' : '#f4f3fa';
    ctx.fillText(text,pos.x+10,pos.y+17);
    if (sub) {
      ctx.fillStyle='#bccde7';
      ctx.font='11px system-ui';
      ctx.fillText(detail,pos.x+10,pos.y+35);
    }
  }
  for (const key of history.keys()) if (!used.has(key)) history.delete(key);
  ctx.globalAlpha=1;
  return fading;
}
