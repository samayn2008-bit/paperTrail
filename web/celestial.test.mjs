import test from 'node:test';
import assert from 'node:assert/strict';
import { Network, nodeColor, size } from './network.mjs';
import { Orbit } from './camera.mjs';
import { lightPath, starfield } from './celestial.mjs';
import { placeLabel, drawCaptions } from './captions.mjs';
import { advance, schedule, updateTubes, branchMesh } from './limbs.mjs';

// Fixture classifications exist only in this test module.
function paper(i,topic=null,field=null) {
  return {id:'W'+i,topic,field,authors:['Mock author '+i],title:'Fixture '+i,year:2000+i,citationCount:i*10};
}
function network() {
  const graph=new Network(paper(1));
  graph.merge(graph.root,'citing',{papers:[
    paper(2,'Topic A','Field A'),paper(3,null,'Field B'),paper(4,'Topic A','Field A'),
    paper(5,null,'Field B'),paper(6),paper(7),paper(8),paper(9)
  ]});
  graph.merge(graph.root,'references',{papers:Array.from({length:8},(_,i)=>paper(10+i))});
  return graph;
}

test('topic and field pairs occupy shared forks without inventing a link or altering direction',()=>{
  const g=network();
  const get=i=>g.nodes.get('W'+i);
  const fork=i=>get(i).path.at(-2);
  assert.equal(fork(2),fork(4));
  assert.equal(fork(2).cluster.label,'Topic A');
  assert.equal(fork(3),fork(5));
  assert.equal(fork(3).cluster.kind,'Field');
  assert.equal(fork(6).cluster,undefined);
  assert.equal(g.edges.size,16);
  for (let i=2;i<=17;i++) {
    assert.ok(g.edges.has(i<10 ? 'W'+i+'>W1' : 'W1>W'+i));
    const palette=i<10 ? ['#42e8f5','#39d9c2','#599eff','#a78bfa','#53caff','#6ef1da'] : ['#ffbf69','#eda05c','#ffc477','#e49459'];
    assert.ok(palette.includes(nodeColor(get(i),'direction')));
  }
  assert.equal(nodeColor(g.root,'direction'),'#ffe0a0');
  assert.equal(size(get(2),'count'),2.45+Math.log10(21)*.67);
});

test('metadata clustering preserves the full initial set of positions and camera fit',()=>{
  const a=network(),b=new Network(paper(1));
  for (const dir of ['citing','references']) {
    b.merge(b.root,dir,{papers:Array.from({length:8},(_,i)=>paper((dir==='citing'?2:10)+i))});
  }
  const compare=g=>{
    const camera=new Orbit(), nodes=[...g.nodes.values()];
    camera.resize(820,610);
    camera.fit(nodes,true);
    return [camera.zoom,camera.target.toArray(),nodes.map(n=>n.pos.toArray())];
  };
  assert.deepEqual(compare(a),compare(b));
});

test('light travels root to tip by length, then clears without changing geometry',()=>{
  const g=network();
  g.merge(g.nodes.get('W2'),'references',{papers:[paper(25)]});
  const n=g.nodes.get('W25'),path=lightPath(n);
  assert.equal(path[0].start,0);
  assert.equal(path.at(-1).end,1);
  assert.equal(path.at(-1).part.curve.v3,n.pos);
  for (let i=1;i<path.length;i++) {
    assert.equal(path[i-1].end,path[i].start);
    assert.equal(path[i-1].part.curve.v3,path[i].part.curve.v0);
  }
  const mesh=branchMesh(),stems=new Map();
  schedule(new Map([...g.nodes.values()].map(x=>[x,{}])),stems,0,true);
  for (const stem of stems.values()) advance(stem,0);
  for (const span of path) stems.get(span.part).route=span;
  updateTubes(mesh,stems,true,false);
  const geo=mesh.geometry, attr=geo.getAttribute('route');
  assert.equal(attr.getX(stems.get(path[0].part).first),0);
  assert.equal(attr.getX(stems.get(path.at(-1).part).last-1),1);
  for (const stem of stems.values()) stem.route=null;
  updateTubes(mesh,stems,false,false);
  assert.equal(mesh.geometry,geo);
  assert.ok(attr.array.every(t=>t===-1));
  geo.dispose();mesh.material.dispose();
});

test('caption placement avoids edges, nodes and floating controls on desktop and mobile',()=>{
  for (const [w,h] of [[340,400],[820,610]]) {
    const occupied=[[0,h-60,w,h],[0,0,200,42],[w-46,0,w,110]];
    let placed=0;
    for (const [x,y] of [[4,15],[w-5,42],[w/2,h-50],[w/2,h/2],[20,h/2]]) {
      const anchor={x,y,r:8};
      occupied.push([x-8,y-8,x+8,y+8]);
      const pos=placeLabel(anchor,112,25,w,h,occupied);
      if (!pos) continue;
      placed++;
      const [l,t,r,b]=pos.box;
      assert.ok(l>=8 && t>=8 && r<=w-8 && b<=h-8);
      assert.ok(occupied.every(([a,c,d,e])=>d<=l || e<=t || a>=r || c>=b));
      occupied.push(pos.box);
    }
    assert.ok(placed>=2);
  }
  assert.equal(placeLabel({x:80,y:60,r:5},75,30,160,120,[[0,0,160,120]]),null);
});

test('an obscured root loses its caption and toggle hides non-hovered labels',()=>{
  const g=network(),history=new Map(),ctx={measureText:s=>({width:s.length*6}),beginPath(){},roundRect(){},fill(){},stroke(){},fillText(){}};
  const root={node:g.root,x:120,y:160,r:12,z:.7,amount:1};
  const cover={node:g.nodes.get('W3'),x:119,y:162,r:13,z:.5,amount:1};
  const draw=(hits,on)=>drawCaptions(ctx,hits,g.root,null,on,500,340,[],history,()=>false,1);
  draw([root],true);
  assert.ok(history.has(g.root));
  draw([root,cover],true);
  assert.ok(!history.has(g.root));
  draw([root,cover],false);
  assert.equal(history.size,0);
});

test('starfield is a deterministic three-dimensional shell in one points object',()=>{
  const a=starfield(),b=starfield();
  const pos=a.geometry.getAttribute('position');
  assert.ok(a.isPoints && pos.count>1000);
  assert.deepEqual(pos.array,b.geometry.getAttribute('position').array);
  const radii=Array.from({length:pos.count},(_,i)=>Math.hypot(pos.getX(i),pos.getY(i),pos.getZ(i)));
  assert.ok(Math.min(...radii)>800 && Math.max(...radii)>3000);
  for (const sky of [a,b]) { sky.geometry.dispose(); sky.material.dispose(); }
});
