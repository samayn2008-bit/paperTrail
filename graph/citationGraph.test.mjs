import test from 'node:test';
import assert from 'node:assert/strict';
import {createGraph,mergePage,visit,edgeKey,radiusFor} from './citationGraph.mjs';
const paper=id=>({id,title:id,citationCount:10,references:[]});
const page=(ids,next=null)=>({papers:ids.map(paper),next,total:ids.length});
test('references point down and citing works point toward original',()=>{
 let g=createGraph(paper('A'));g=mergePage(g,'A','references',page(['B']));g=mergePage(g,'A','citing',page(['E']));
 assert.ok(g.edges['A>B']);assert.ok(g.edges['E>A']);assert.ok(g.nodes.B.y>g.nodes.A.y);assert.ok(g.nodes.E.y<g.nodes.A.y);
});
test('shared papers are reused and old positions are preserved',()=>{
 let g=createGraph(paper('A'));g=mergePage(g,'A','references',page(['B','C']));g=mergePage(g,'B','references',page(['D']));const old=g.nodes.D;
 g=mergePage(g,'C','references',page(['D']));assert.equal(g.nodes.D,old);assert.equal(Object.keys(g.nodes).length,4);assert.ok(g.edges['B>D']);assert.ok(g.edges['C>D']);
 const n=Object.keys(g.edges).length;g=mergePage(g,'C','references',page(['D']));assert.equal(Object.keys(g.edges).length,n);
});
test('visiting unrelated papers never invents a citation trail',()=>{
 let g=createGraph(paper('A'));g=mergePage(g,'A','references',page(['B','C']));g=visit(g,'B');g=visit(g,'C');assert.equal(Object.keys(g.trail).length,0);g=visit(g,'A');assert.ok(g.trail[edgeKey('A','C')]);
});
test('pagination, empty relationships and bounded node sizes',()=>{
 let g=createGraph(paper('A'));g=mergePage(g,'A','citing',page([],null));assert.equal(g.pages['A:citing'].next,null);assert.equal(Object.keys(g.nodes).length,1);
 g=mergePage(g,'A','references',page(['B'],8));g=mergePage(g,'A','references',page(['C'],null));assert.equal(g.pages['A:references'].loaded,2);assert.ok(radiusFor(1e10)<=21);
});

test('remaining counts use unique relationships across pages and shared discoveries', async()=>{
 const {connectionStatus}=await import('./citationGraph.mjs');
 let g=createGraph({...paper('A'),citationCountKnown:true,citationCount:250});
 const first=Array.from({length:8},(_,i)=>`C${i}`);
 g=mergePage(g,'A','citing',{...page(first,'page2'),total:250});
 assert.equal(connectionStatus(g,'A','citing').remaining,242);
 const original=g.nodes.C0;
 g=mergePage(g,'A','citing',{...page(['C0','C8'],'page3'),total:250});
 assert.equal(g.pages['A:citing'].loaded,9);
 assert.equal(connectionStatus(g,'A','citing').remaining,241);
 assert.equal(g.nodes.C0,original);
 // Discovering a citation through the other paper also counts as displayed.
 g=mergePage(g,'A','references',page(['B']));
 g=mergePage(g,'B','references',page(['A']));
 assert.equal(connectionStatus(g,'A','citing').remaining,240);
});

test('pagination is independent for each paper and each direction', async()=>{
 const {connectionStatus}=await import('./citationGraph.mjs');
 let g=createGraph(paper('A'));
 g=mergePage(g,'A','references',{...page(['B'],8),total:40});
 g=mergePage(g,'A','citing',{...page(['C'],'cursor-A'),total:12});
 g=mergePage(g,'B','references',{...page(['D'],8),total:15});
 assert.equal(g.pages['A:references'].next,8);
 assert.equal(g.pages['A:citing'].next,'cursor-A');
 assert.equal(connectionStatus(g,'A','references').remaining,39);
 assert.equal(connectionStatus(g,'B','references').remaining,14);
 g=mergePage(g,'B','references',page([],null));
 assert.equal(connectionStatus(g,'B','references').hasMore,false);
 assert.equal(connectionStatus(g,'A','references').hasMore,true);
});

test('unknown totals omit exact counts and exhausted cursors hide controls', async()=>{
 const {connectionStatus}=await import('./citationGraph.mjs');
 let g=createGraph(paper('A'));
 assert.equal(connectionStatus(g,'A','citing').remaining,null);
 g=mergePage(g,'A','citing',{papers:[paper('B')],next:'next',total:null});
 assert.equal(connectionStatus(g,'A','citing').remaining,null);
 assert.equal(connectionStatus(g,'A','citing').hasMore,true);
 g=mergePage(g,'A','citing',{papers:[],next:null,total:null});
 assert.equal(connectionStatus(g,'A','citing').hasMore,false);
 // A known total is exhausted even if OpenAlex returns a final non-null cursor.
 g=mergePage(g,'A','citing',{papers:[],next:'sentinel',total:1});
 assert.equal(connectionStatus(g,'A','citing').hasMore,false);
});

test('Show More Citations extends above the existing canopy, not back into the trunk',()=>{
 const ids=prefix=>Array.from({length:8},(_,i)=>`${prefix}${i}`);
 let g=createGraph(paper('A'));
 g=mergePage(g,'A','citing',{...page(ids('C'),'next'),total:32});
 const top=Math.min(...ids('C').map(id=>g.nodes[id].y));
 const before={...g.nodes};
 g=mergePage(g,'A','citing',{...page(ids('N'),'next2'),total:32});
 for(const id of ids('N')) {
   assert.ok(g.nodes[id].y<top,`${id} must extend above the existing canopy`);
   assert.ok(g.edges[`${id}>A`]);
 }
 for(const id of Object.keys(before)) assert.equal(g.nodes[id],before[id]);
});

test('Show More References extends below existing roots and each node has its own frontier',()=>{
 const ids=prefix=>Array.from({length:8},(_,i)=>`${prefix}${i}`);
 let g=createGraph(paper('A'));
 g=mergePage(g,'A','references',{...page(ids('R'),8),total:24});
 const bottom=Math.max(...ids('R').map(id=>g.nodes[id].y));
 g=mergePage(g,'A','references',{...page(ids('N'),16),total:24});
 for(const id of ids('N'))assert.ok(g.nodes[id].y>bottom);
 g=mergePage(g,'R0','citing',{...page(['X','Y'],'more'),total:4});
 const top=Math.min(g.nodes.X.y,g.nodes.Y.y);
 g=mergePage(g,'R0','citing',{...page(['Z'],null),total:4});
 assert.ok(g.nodes.Z.y<top);
 assert.ok(g.edges['Z>R0']);
});
