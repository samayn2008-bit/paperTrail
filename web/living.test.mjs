import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {Network, nodeColor} from './network.mjs';
import {ornaments,dress} from './foliage.mjs';
import {Color} from './vendor/three.module.min.js';
import {schedule} from './limbs.mjs';

// Isolated graph fixtures. No records from these tests are served.
function paper(id,year,references=[]) {
  return {id:'W'+id,year,references,referencesKnown:true,citationCount:3,
    authors:[],title:'Fixture '+id};
}
const page=(...papers)=>({papers,next:null});

test('mixed traversals cross the ground line and preserve a single directed record',()=>{
  const g=new Network(paper(1,2018,['https://openalex.org/W2']));
  g.merge(g.root,'citing',page(paper(3,2022,['W1'])));
  const citing=g.nodes.get('W3');
  g.merge(citing,'references',page(paper(4,2012),paper(2,2007)));
  const indirect=g.nodes.get('W4'), direct=g.nodes.get('W2');
  assert.equal(direct.parent,g.root);
  assert.equal(indirect.parent,citing);
  assert.ok(indirect.pos.y<0 && direct.pos.y<0 && citing.pos.y>0);
  assert.equal(g.edges.get('W1>W2').secondary,false);
  assert.equal(g.edges.get('W3>W2').secondary,true);
  const position=direct.pos.clone();
  g.merge(g.root,'references',page(paper(2,2007)));
  assert.equal(g.nodes.size,4);
  assert.ok(direct.pos.equals(position));
  g.merge(direct,'citing',page(paper(5,2016)));
  assert.ok(g.nodes.get('W5').pos.y>0);
  assert.deepEqual([...g.path(indirect)].map(n=>n.id),['W4','W3','W1']);
});

test('timeline never reveals a future or undated ancestor or a dangling branch',()=>{
  const g=new Network(paper(1,2018));
  g.merge(g.root,'references',page(paper(2,2010),paper(3,null)));
  g.merge(g.nodes.get('W2'),'references',page(paper(4,1995)));
  g.merge(g.root,'citing',page(paper(5,2023)));
  const at=through=>g.visible({depth:8,secondary:true,through});
  const ids=year=>at(year).nodes.map(n=>n.id);
  assert.deepEqual(ids(1990),[]);
  assert.deepEqual(ids(1995),['W4']);
  assert.deepEqual(ids(2010),['W2','W4']);
  assert.deepEqual(ids(2018),['W1','W2','W4']);
  assert.deepEqual(ids(2023),['W1','W2','W4','W5']);
  assert.equal(at(1995).edges.length,0);
  assert.equal(at(2010).edges.length,1);
  const stems=new Map();
  schedule(new Map([[g.nodes.get('W4'),{parts:[]}]]),stems,0,true);
  assert.equal(stems.size,0);
  assert.equal(ids(null).length,5);
  assert.deepEqual(g.visible({depth:8,references:false}).nodes.map(n=>n.id),['W1','W5']);
  assert.ok(g.visible({depth:8,citing:false}).nodes.every(n=>n.pos.y<=0));
});

test('optional terminal sprays respect LOD and never become graph nodes or edges',()=>{
  const g=new Network(paper(1,2020));
  g.merge(g.root,'citing',page(paper(2,2022)));
  g.merge(g.root,'references',page(paper(3,2012)));
  const items=[...g.nodes.values()].map(n=>({node:n,terminal:true,bloom:1,intensity:1,tint:new Color(nodeColor(n,'direction'))}));
  for (const warm of [false,true]) {
    const mesh=ornaments(warm);
    dress(mesh,items,warm,false,0,300);
    const count=mesh.geometry.drawRange.count;
    assert.ok(mesh.count>0);
    assert.ok(mesh.geometry.index.array.every(i=>i<mesh.geometry.attributes.position.count));
    dress(mesh,items,warm,true,0,300);
    assert.ok(mesh.geometry.drawRange.count<count);
    dress(mesh,items.map(p=>({...p,bloom:0})),warm,true,0,300);
    assert.equal(mesh.count,0);
    mesh.geometry.dispose();mesh.material.dispose();mesh.dispose();
  }
  assert.equal(g.nodes.size,3);
  assert.equal(g.edges.size,2);
});

test('home branding stays on the existing hash router and the viewer owns the viewport',()=>{
  const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
  const css=readFileSync(new URL('./tree.css',import.meta.url),'utf8');
  assert.match(html,/href="#home" class="brand"/);
  assert.match(css,/\.exploring form,\.tree \[hidden\]/);
  assert.match(css,/#content\.tree \{\s*position:fixed;inset:0;[^}]*height:100dvh/);
});
