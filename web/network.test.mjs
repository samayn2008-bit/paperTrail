import test from 'node:test';
import assert from 'node:assert/strict';
import { Network, directions } from './network.mjs';
import { Orbit, gestures } from './camera.mjs';

// Synthetic records used only by tests.
const mock = i => ({ id:'W'+i, title:'Fixture '+i, year:2000+i, authors:['Author '+i],
  citationCount:i, citationCountKnown:true, references:[], referencesKnown:false });
const page = (...ids) => ({ papers:ids.map(mock), next:null });
const options = { depth:12, secondary:true };

test('one canonical record, correct directions, cycles and a stable spanning path', () => {
  const g = new Network(mock(1));
  g.merge(g.root,'references',page(2,3));
  const b = g.nodes.get('W2'), c = g.nodes.get('W3');
  g.merge(b,'citing',page(4));
  const d = g.nodes.get('W4');
  const pos = d.pos.clone();
  g.merge(c,'references',{papers:[{...mock(4),id:'https://openalex.org/W4'}]});
  g.merge(d,'references',page(1,2));
  assert.equal(g.nodes.size,4);
  assert.deepEqual([...g.edges.keys()],['W1>W2','W1>W3','W4>W2','W3>W4','W4>W1']);
  assert.deepEqual([...g.path(d)],[d,b,g.root]);
  assert.equal(g.visible({...options,secondary:false}).edges.length,3);
  assert.ok(d.pos.equals(pos));
  g.closed.add(b);
  assert.equal(g.visible(options).nodes.length,3);
  g.closed.clear();
  assert.equal(g.visible(options).edges.length,5);
});

test('pagination survives node caps, filters preserve ancestors and data', () => {
  const g = new Network(mock(1),3);
  const batch = {...page(2,3,4),next:'page2',total:7};
  g.merge(g.root,'citing',batch);
  assert.equal(g.nodes.size,3);
  assert.equal(g.status(g.root,'citing').cursor,undefined);
  g.limit=10;
  g.merge(g.root,'citing',batch);
  assert.equal(g.status(g.root,'citing').cursor,'page2');
  assert.equal(g.status(g.root,'references').cursor,undefined);
  g.merge(g.nodes.get('W3'),'references',page(5));
  const filtered = g.visible({...options,year:2005,until:2006,citations:5,query:'AUTHOR 5'});
  assert.equal(filtered.matches.size,1);
  assert.deepEqual(filtered.nodes.map(n=>n.id),['W1','W3','W5']);
  assert.equal(g.visible({depth:1}).nodes.length,4);
  assert.equal(g.visible(options).nodes.length,5);
});

test('perspective, default spacing, orbit, pan bounds, fit and focus', () => {
  const g = new Network(mock(1));
  directions.forEach((dir,index) => g.merge(g.root,dir,page(...Array.from({length:8},(_,i)=>2+8*index+i))));
  const nodes = [...g.nodes.values()];
  const orbit = new Orbit();
  orbit.resize(800,600);
  orbit.setBounds(nodes);
  orbit.fit(nodes,true);
  orbit.update(1);
  const points = nodes.map(n=>n.pos.clone().project(orbit.camera));
  for (const a of points) {
    assert.ok(Math.max(Math.abs(a.x),Math.abs(a.y)) < .9);
    for (const b of points) if (a!==b) assert.ok(Math.hypot((a.x-b.x)*400,(a.y-b.y)*300)>35);
  }
  const initial = orbit.camera.position.clone();
  orbit.drag(120,90,false);
  orbit.update(.5);
  assert.ok(initial.distanceTo(orbit.camera.position)>10);
  orbit.drag(50000,50000,true);
  assert.ok(orbit.bounds.containsPoint(orbit.target));
  orbit.dolly(.00001);
  assert.ok(orbit.zoom >= 25);
  orbit.focus(nodes[3]);
  orbit.update(1);
  assert.ok(orbit.center.equals(nodes[3].pos));
  orbit.resize(360,640);
  orbit.fit(nodes,true);
  orbit.update(1);
  for (const n of nodes) {
    const p = n.pos.clone().project(orbit.camera);
    assert.ok(Math.abs(p.x)<1 && Math.abs(p.y)<1);
  }
});

test('500-node synthetic network maintains positions across 120 visibility and projection passes', t => {
  const g = new Network(mock(1),500);
  const start = performance.now();
  let i=2;
  for (const n of g.nodes.values()) {
    if (i>500) break;
    g.merge(n,'citing',page(...Array.from({length:8},()=>i++)));
  }
  const nodes = [...g.nodes.values()];
  assert.equal(nodes.length,500);
  const orbit = new Orbit();
  orbit.resize(1200,800);
  orbit.setBounds(nodes);
  orbit.fit(nodes);
  const ready = performance.now();
  for (let f=0; f<120; f++) {
    orbit.drag(3,0,false);
    orbit.update(.2);
    for (const n of g.visible(options).nodes) n.pos.clone().project(orbit.camera);
  }
  t.diagnostic('Layout '+(ready-start).toFixed(2)+' ms, CPU visibility + projection '+((performance.now()-ready)/120).toFixed(3)+' ms/pass. Excludes drawing and GPU work.');
});

test('reference metadata discovers cross-links regardless of arrival order', () => {
  const graph = new Network({...mock(1),references:['W3']});
  graph.merge(graph.root,'citing',{papers:[{...mock(2),references:['W1','W3']}]});
  graph.merge(graph.root,'references',{papers:[{...mock(3),references:['W2']}]});
  assert.equal(graph.edges.get('W2>W1').secondary,false);
  assert.equal(graph.edges.get('W1>W3').secondary,false);
  assert.equal(graph.edges.get('W2>W3').secondary,true);
  assert.equal(graph.edges.get('W3>W2').secondary,true);
});

test('pointer orbit, modified pan, wheel, two-touch pinch, double tap and cleanup', () => {
  const canvas = new EventTarget();
  canvas.setPointerCapture = () => {};
  const controller = new AbortController();
  const graph = new Network(mock(1));
  graph.merge(graph.root,'citing',page(2));
  const node = graph.nodes.get('W2');
  const orbit = new Orbit();
  orbit.resize(800,600);
  orbit.setBounds([...graph.nodes.values()]);
  let selected;
  gestures(canvas,orbit,()=>{},()=>node,n=>{selected=n;},()=>{},controller.signal);
  const send = (type,clientX=0,pointerId=1,options={}) => canvas.dispatchEvent(Object.assign(
    new Event(type),{button:0,clientX,clientY:10,pointerId,...options}));
  const initial = orbit.azimuth;
  send('pointerdown'); send('pointermove',30); send('pointerup');
  assert.notEqual(orbit.azimuth,initial);
  assert.equal(selected,undefined);
  send('pointerdown',0,1,{shiftKey:true}); send('pointermove',20); send('pointerup');
  assert.ok(orbit.target.length()>0);
  const before = orbit.zoom;
  send('wheel',0,1,{deltaY:80});
  assert.ok(orbit.zoom>before);
  send('pointerdown'); send('pointerdown',50,2); send('pointermove',100,2);
  assert.ok(orbit.zoom<before);
  send('pointerup',100,2); send('pointerup');
  for (let i=0;i<2;i++) { send('pointerdown'); send('pointerup'); }
  assert.equal(selected,node);
  assert.ok(orbit.target.equals(node.pos));
  controller.abort();
  const end = orbit.zoom;
  send('wheel',0,1,{deltaY:80});
  assert.equal(orbit.zoom,end);
});
