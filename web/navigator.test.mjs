import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Network} from './network.mjs';
import {parse,validate} from './intent.mjs';
import {discover,reveal} from './discovery.mjs';
import {rank,comparePapers} from './relevance.mjs';

// Isolated synthetic records. References run from source to target.
const paper=(id,refs=[],extra={})=>({id:'W'+id,title:'Fixture '+id,references:refs.map(i=>'https://openalex.org/W'+i),
  referencesKnown:true,year:2020,authors:['A. Tester'],citationCountKnown:true,citationCount:id,type:'article',...extra});
function run(graph,params,request=()=>assert.fail('unexpected network request'),opts={}) {
  return discover({graph,anchor:graph.root,query:params,request,signal:new AbortController().signal,...opts});
}

test('structured interpretation, contextual refinement and strict input validation',()=>{
  const q=parse('Find highly cited papers published after 2018 that cite this paper and focus on quantum error correction.');
  assert.deepEqual(q,validate({direction:'citing',sort:'citations',publication_year_min:2019,topic:'quantum error correction'}));
  const recent=parse('Only show papers after 2022.',q);
  assert.deepEqual(recent,{...q,publication_year_min:2023});
  assert.deepEqual(parse('Exclude review papers.',recent),{...recent,exclude_reviews:true});
  assert.equal(parse('Show papers published before 2000 that influenced this research.').direction,'references');
  assert.equal(parse('Find papers connecting this work to machine learning.').topic,'machine learning');
  assert.equal(parse('Find papers cited by this paper').author,'');
  assert.equal(parse('Papers by Ada Lovelace between 1800 and 1900').author,'Ada Lovelace');
  assert.equal(parse('Papers in the field of neuroscience').field,'neuroscience');
  assert.equal(parse('Show papers with over 100 citations').minimum_citations,101);
  for (const bad of [{sort:'filter'},{limit:200},{filter:'cites:W1'},{publication_year_min:2022,publication_year_max:2020}])
    assert.throws(()=>validate(bad));
});

test('related terminology matches metadata and citation counts cannot replace evidence',()=>{
  const q=parse('Find papers about preventing errors in quantum computers.');
  assert.match(rank(paper(2,[],{topic:'Quantum error correction'}),q,1).reason,/related term/);
  assert.equal(rank(paper(3,[],{citationCount:1000000}),q,1),undefined);
  const challenge=parse('Find research that challenges the conclusions of this paper.');
  assert.equal(rank(paper(4,[1]),challenge,1),undefined);
  assert.match(rank(paper(5,[1],{abstract:'We challenge this approach.'}),challenge,1).reason,/unverified/);
});

test('incoming search verifies each result, keeps branch cursor and stable positions',async()=>{
  const graph=new Network(paper(1));
  graph.merge(graph.root,'citing',{papers:[paper(2,[1])],next:'next',total:20});
  const pos=graph.nodes.get('W2').pos.clone();
  graph.closed.add(graph.root);
  const pages=[];
  const {rows}=await run(graph,{direction:'citing'},async ({page,cites})=>{
    assert.equal(cites,'W1');pages.push(page);
    return {papers:page===1?[paper(3,[1]),paper(4)]:[paper(3,[1]),paper(5,[1])],more:page===1};
  });
  assert.deepEqual(pages,[1,2]);
  reveal(graph,rows,5);
  assert.equal(graph.nodes.size,4);
  assert.equal(graph.status(graph.root,'citing').cursor,'next');
  assert.equal(graph.closed.size,0);
  assert.ok(!graph.nodes.has('W4'));
  assert.ok(graph.nodes.get('W3').pos.y>0);
  assert.deepEqual(graph.nodes.get('W2').pos,pos);
});

test('broad discoveries stay separate and two-hop shared references have both arrows',async()=>{
  const graph=new Network(paper(1,[2]));
  const papers=[paper(2),paper(3,[2]),paper(4)];
  const {rows}=await run(graph,{scope:'broad'},async()=>({papers}));
  assert.equal(rows.find(r=>r.id==='W4').path,undefined);
  reveal(graph,rows,5);
  assert.equal(graph.nodes.size,3);
  assert.ok(graph.nodes.get('W2').pos.y<0);
  const shared=await run(graph,{scope:'current',relationship:'shared references'});
  assert.deepEqual(shared.rows[0].path.map(e=>e.key),['W1>W2','W3>W2']);
  assert.equal(graph.nodes.has('W4'),false);
});

test('indirect search loads the bridge without applying endpoint filters to intermediates',async()=>{
  const graph=new Network(paper(1));
  const {rows}=await run(graph,{direction:'citing',relationship:'indirect',topic:'galaxy'},async req=>{
    if (req.cites==='W1') {assert.equal(req.query,undefined);return {papers:[paper(2,[1])]};}
    return {papers:[paper(3,[2],{title:'Galaxy'})]};
  });
  assert.deepEqual(rows.map(r=>r.id),['W3']);
  reveal(graph,rows,5);
  assert.equal(graph.nodes.get('W3').parent.id,'W2');
  assert.equal(graph.edges.size,2);
  assert.equal(graph.pages.size,0);
});

test('shared citing papers and common references use available metadata only',async()=>{
  const graph=new Network(paper(1,[5]));
  const a=paper(2,[1,3]),b=paper(3,[5]);
  graph.merge(graph.root,'citing',{papers:[a]});
  graph.merge(graph.nodes.get('W2'),'references',{papers:[b]});
  const {rows}=await run(graph,{scope:'current',relationship:'shared citers'});
  assert.deepEqual(rows[0].path.map(e=>e.key),['W2>W1','W2>W3']);
  const cmp=comparePapers([graph.root.paper,b]);
  assert.deepEqual(cmp.references,['W5']);
  assert.equal(cmp.terms,null);
});

test('rate limits retain partial results, cancellation prevents stale merges',async()=>{
  const graph=new Network(paper(1));
  let calls=0;
  const data=await run(graph,{direction:'citing'},async()=>{
    if (calls++) throw Object.assign(Error('Rate limited'),{status:429,retryAfter:60});
    return {papers:[paper(2,[1])],more:true};
  });
  assert.equal(data.rows.length,1);
  assert.match(data.notes.join(),/Rate limited/);
  const ctrl=new AbortController();
  await assert.rejects(run(graph,{},async()=>{ctrl.abort();return {papers:[paper(2,[1])]};},{signal:ctrl.signal}),{name:'AbortError'});
  assert.equal(graph.nodes.size,1);
});

test('large loaded-tree search yields, limits results and does not fetch or move existing nodes',async t=>{
  const graph=new Network(paper(1),500);
  graph.merge(graph.root,'citing',{papers:Array.from({length:499},(_,i)=>paper(i+2,[1],{
    abstract:'Study of observables and observational evidence. '.repeat(25)+'Galaxy survey.',
    topic:'Observational astronomy'
  }))});
  const start=performance.now();
  const result=await run(graph,{scope:'current',topic:'galaxy survey',limit:25,sort:'citations'});
  reveal(graph,result.rows,5);
  t.diagnostic('500 synthetic works, search and reveal '+(performance.now()-start).toFixed(1)+' ms including yields. No rendering or network.');
  assert.equal(result.rows.length,25);
  assert.equal(result.rows[0].id,'W500');
  assert.equal(graph.nodes.size,500);
  assert.match(result.notes.join(),/Top 25 of 499/);
});
