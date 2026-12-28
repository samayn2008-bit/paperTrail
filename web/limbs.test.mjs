import assert from 'node:assert/strict';
import test from 'node:test';
import { Network, directions } from './network.mjs';
import { schedule, advance, branchMesh, updateTubes } from './limbs.mjs';

// Geometry-only test fixtures. No records enter the website.
const mock = i => ({id:'W'+i});
function tree(limit) {
  const g = new Network(mock(1),limit);
  let id = 2;
  for (const n of g.nodes.values()) {
    for (const dir of directions) {
      g.merge(n,dir,{papers:Array.from({length:8},()=>mock(id++))});
    }
    if (g.nodes.size>=limit) break;
  }
  return g;
}
const itemsFor = g => new Map([...g.nodes.values()].map(n=>[n,{}]));

test('citations grow up and references grow down at every depth with stable forks',()=>{
  const g=tree(150);
  const [a,b]=g.root.children;
  assert.notEqual(a.path[0],g.root.children[8].path[0]);
  assert.equal(a.path.at(-2),b.path.at(-2));
  assert.notEqual(a.path.at(-1),b.path.at(-1));
  const second=tree(150);
  for (const n of g.nodes.values()) {
    assert.ok(second.nodes.get(n.id).pos.equals(n.pos));
    if (!n.parent) continue;
    let last=n.parent.pos;
    for (const part of n.path) {
      assert.ok(part.curve.v0.equals(last));
      assert.ok(part.start>part.end);
      const sign = n.direction === 'citing' ? 1 : -1;
      assert.ok((part.curve.v3.y-last.y)*sign>0);
      last=part.curve.v3;
    }
    assert.ok(n.pos.equals(last));
  }
  assert.equal(g.nodes.size,g.edges.size+1);
});

test('sequential growth, cached shared stem, leaf-first collapse and reduced motion',()=>{
  const g=tree(17), stems=new Map(), items=itemsFor(g);
  schedule(items,stems,0,false);
  const n=g.root.children[0], first=stems.get(n.path[0]), tip=stems.get(n.path.at(-1));
  const midpoint = (first.start+first.end)/2;
  assert.ok(first.start > items.get(g.root).ready);
  advance(first,midpoint);
  advance(tip,midpoint);
  assert.equal(first.amount,.5);
  assert.equal(tip.amount,0);
  assert.ok(items.get(n).ready>tip.start);
  for (const s of stems.values()) advance(s,2000);
  items.get(n).leaving=true;
  schedule(items,stems,2100,false);
  assert.equal(first.amount,1);
  assert.ok(!first.leaving);
  assert.ok(tip.start>items.get(n).retire);
  advance(tip,3000);
  assert.equal(tip.amount,0);
  items.set(n,{});
  schedule(items,stems,3200,true);
  const restored=stems.get(n.path.at(-1));
  assert.equal(advance(restored,3200),false);
  assert.equal(restored.amount,1);
});

test('500 papers share one indexed tube mesh, cached on camera-only frames',t=>{
  const g=tree(500), stems=new Map(), items=itemsFor(g);
  schedule(items,stems,0,true);
  for (const stem of stems.values()) advance(stem,0);
  const mesh=branchMesh();
  const start=performance.now();
  updateTubes(mesh,stems,true,false);
  const built=performance.now();
  const geometry=mesh.geometry;
  const style=geometry.getAttribute('tintGrowth');
  const version=style.version;
  for (let i=0;i<120;i++) updateTubes(mesh,stems,false,false);
  t.diagnostic(stems.size+' shared segments, '+geometry.index.count/3+' triangles. Initial CPU mesh construction '+(built-start).toFixed(2)+' ms, unchanged mesh check '+((performance.now()-built)/120).toFixed(3)+' ms/pass.');
  assert.equal(style.version,version);
  assert.ok(geometry.getAttribute('offset3').array.every(Number.isFinite));
  assert.ok(geometry.index.array.every(i=>i<style.count));
  assert.equal(style.getW(0),1);
  mesh.geometry.dispose();
  mesh.material.dispose();
});
