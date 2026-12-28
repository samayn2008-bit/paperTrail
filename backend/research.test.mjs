import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {EventEmitter} from 'node:events';
import {limits,investigate,validateClaims} from './research.mjs';
import {providerConfig,createModel} from './provider.mjs';
import {academicClient,checkTool,passages} from './literature.mjs';
import {researchEndpoint} from './investigations.mjs';
import {Network} from '../web/network.mjs';
import {evidenceRows,reveal} from '../web/discovery.mjs';
import {recommend} from '../web/investigation.mjs';

// Controlled literature and provider fixtures. No credentials or external calls.
const positive='The intervention improved accuracy in the laboratory sample.';
const negative='The intervention did not improve accuracy in the field sample.';
const fixture=(id,refs=[],abstract='')=>({
  id:'https://openalex.org/W'+id,display_name:'Test study '+id,publication_year:2000+id,
  referenced_works:refs.map(n=>'W'+n),cited_by_count:100-id,authorships:[],
  abstract_inverted_index:abstract?{[abstract]:[0]}:null
});
const records=[fixture(1,[2]),fixture(2,[],positive),fixture(3,[1]),fixture(4,[3],negative),fixture(5,[],negative)];
const conflict={section:'Conflict',strength:'conflicting',statement:'Accuracy improved in the lab but not in the field.',
  supports:[{id:'W2',quote:positive},{id:'W4',quote:negative}]};
const request=async path=>{
  const url=new URL(path,'https://example.invalid');
  if (url.pathname.startsWith('/works/')) return records.find(r=>r.id.endsWith(url.pathname.slice(7)));
  const f=url.searchParams.get('filter');
  if (f?.startsWith('openalex_id:')) return {results:records.filter(r=>f.split(':')[1].split('|').includes(r.id.split('/').pop()))};
  if (f?.startsWith('cites:')) return {results:records.filter(r=>r.referenced_works.includes(f.slice(6)))};
  return {results:url.searchParams.get('search')==='alternative'?[records[4]]:[]};
};
const base={anchor:'W1',mode:'analysis',client:request,signal:new AbortController().signal,emit:()=>{}};
test('adaptive mode recommendation covers simple searches, comparisons and competing explanations',()=>{
  assert.equal(recommend('Find papers after 2020 that cite this work.'),'quick');
  assert.equal(recommend('Which papers significantly improved this approach?'),'analysis');
  assert.equal(recommend('Trace competing approaches and their evolution.'),'deep');
});
test('investigation revises a failed strategy, compares conflicting findings and reveals only verified paths',async t=>{
  const events=[],calls=[];
  const model=async (system,input)=>{
    calls.push(input);
    if (input.claims) {assert.equal(input.claims.length,1);return {accepted:[0]};}
    if (input.remainingRounds===3) return {plan:['Test competing interpretations'],calls:[{tool:'search',terms:'first strategy'}]};
    if (input.remainingRounds===2) {
      assert.deepEqual(input.activity.at(-1).ids,[]);
      return {calls:[{tool:'search',terms:'alternative'},{tool:'references',id:'W1'},{tool:'citing',id:'W1'}]};
    }
    if (input.remainingRounds===1) return {calls:[{tool:'citing',id:'W3'},{tool:'compare',ids:['W2','W4']},{tool:'path',id:'W1',target:'W4'}]};
    assert.deepEqual(input.activity.at(-1).ids,['W1','W3','W4']);
    assert.ok(input.activity.at(-2).comparison);
    return {claims:[conflict,{...conflict,statement:'Accuracy rose 97%.'}],gaps:['replication']};
  };
  const result=await investigate({...base,model,question:'Compare competing explanations for accuracy changes',emit:e=>events.push(e)});
  const {report}=result;
  assert.equal(calls.length,5);
  assert.equal(report.usage.tools,8);
  assert.equal(report.claims.length,1);
  assert.equal(report.claims[0].statement,conflict.statement);
  assert.ok(events.some(e=>e.type==='plan'));
  assert.deepEqual(report.gaps,['replication']);
  assert.ok(report.notes.includes('Unverified statements were withheld.'));
  const graph=new Network(report.papers.find(p=>p.id==='W1'));
  const rows=evidenceRows(graph,graph.root,report);
  assert.equal(rows.find(r=>r.id==='W5').path,undefined);
  reveal(graph,rows.filter(r=>r.support),5);
  assert.deepEqual([...graph.edges.keys()].sort(),['W1>W2','W3>W1','W4>W3']);
  assert.ok(graph.nodes.get('W2').pos.y<0 && graph.nodes.get('W4').pos.y>0);
  t.diagnostic('Fixture run '+report.usage.ms+' ms, '+report.usage.tools+' tool calls, 2/2 relevant sources, 3/3 correct edges.');
  const follow=await investigate({...base,previous:result.session,question:'Explain the second study',model:async (_,input)=>{
    assert.equal(input.history.at(-1).findings[0][0],conflict.statement);
    assert.ok(input.documents.some(d=>d.id==='W4'));
    return input.remainingRounds?{calls:[]}:{claims:[],gaps:['methods']};
  }});
  assert.deepEqual(follow.report.gaps,['methods']);
});
test('ambiguous question without evidence yields no conclusions, even with citation counts',async()=>{
  const result=await investigate({...base,question:'Why did this change?',model:async()=>({plan:['Identify what changed'],calls:[]})});
  assert.deepEqual(result.report.claims,[]);
  assert.match(result.report.notes.join(' '),/Insufficient/);
});
test('exact evidence gates reject unknown sources, fabricated text, numbers and one-sided disputes',()=>{
  const docs=[{id:'W2',passages:[{section:'Abstract',text:positive}]},{id:'W4',passages:[{section:'Results',text:negative}]}];
  const broken=[{...conflict,supports:[conflict.supports[0]]},{...conflict,statement:'Accuracy rose by 90%.'},
    {...conflict,supports:[conflict.supports[0],{id:'W99',quote:negative}]},
    {...conflict,supports:[conflict.supports[0],{id:'W4',quote:positive}]}];
  assert.deepEqual(validateClaims({claims:broken},docs),[]);
  assert.equal(validateClaims({claims:[conflict]},docs)[0].supports[1].section,'Results');
});
test('a valid quotation cannot bypass the separate entailment review',async()=>{
  const report=await investigate({...base,question:'Assess accuracy',model:async (_,input)=>{
    if (input.remainingRounds===3) return {calls:[{tool:'references',id:'W1'}]};
    if (input.remainingRounds) return {calls:[]};
    if (input.claims) return {accepted:[]};
    return {claims:[{section:'Finding',statement:'Everyone benefits.',strength:'direct',supports:[conflict.supports[0]]}]};
  }});
  assert.equal(report.report.claims.length,0);
});
test('tool schemas, budgets, rate limits, endpoint restrictions and cancellation',async()=>{
  for (const call of [{tool:'exec'},{tool:'search',terms:'x',url:'https://bad'},{tool:'paper',id:'../../'},{tool:'search',terms:'sample',page:6}])
    assert.throws(()=>checkTool(call));
  const budget={...limits('analysis'),calls:2};
  const result=await investigate({...base,question:'Investigate',budget,model:async()=>({calls:Array(3).fill({tool:'search',terms:'sample'})})});
  assert.equal(result.report.usage.tools,2);
  const rate=await investigate({...base,question:'Investigate',client:async()=>{throw Object.assign(Error(),{status:429});},model:async()=>assert.fail()});
  assert.match(rate.report.notes.join(' '),/rate limit/);
  const controller=new AbortController();
  controller.abort();
  await assert.rejects(investigate({...base,question:"Cancel",signal:controller.signal}),{name:'AbortError'});
  assert.equal(providerConfig({RESEARCH_MODEL:'m',RESEARCH_ENDPOINT:'http://external.test',RESEARCH_API_KEY:'key'}),null);
});
test('both provider protocols parse JSON, account for reported tokens and bound charges',async()=>{
  for (const protocol of ['messages','chat']) {
    const model=createModel({url:new URL('https://model.test/'),protocol,key:'secret',model:'fixture'},async (_,init)=>{
      assert.equal(JSON.parse(init.body).model,'fixture');
      assert.equal(init.headers.Authorization||init.headers['x-api-key'],protocol==='chat'?'Bearer secret':'secret');
      return Response.json({choices:[{message:{content:'{"calls":[]}'}}],content:[{type:'text',text:'{"calls":[]}'}],usage:{total_tokens:107}});
    });
    const usage={remaining:2000,reportedTokens:0,modelCalls:0};
    assert.deepEqual(await model('test',{},300,base.signal,usage),{calls:[]});
    assert.equal(usage.reportedTokens,107);
    assert.equal(usage.modelCalls,1);
    await assert.rejects(model('test',{},2000,base.signal,usage),/budget/);
  }
});
test('full text requires matching DOI, supported permissions and a fixed Europe PMC origin',async()=>{
  const xml='<front><article-id pub-id-type="doi">10.1/test</article-id><permissions><license xlink:href="https://creativecommons.org/licenses/by/4.0/"/></permissions></front><body><title>Methods</title><p>We compared two randomly assigned groups and measured baseline scores.</p></body>';
  assert.equal(passages(xml,'10.1/test').parts[0].section,'Methods');
  assert.equal(passages(xml.replace('by/','by-nc/'),'10.1/test'),null);
  assert.equal(passages(xml,'different'),null);
  const client=academicClient('private',async (url,init)=>{
    assert.ok(url.startsWith('https://www.ebi.ac.uk/'));
    assert.equal(init.headers.Authorization,undefined);
    return new Response(xml);
  });
  const usage={requests:0,requestCap:1};
  await client('/PMC123/fullTextXML',base.signal,usage);
  await client('/PMC123/fullTextXML',base.signal,usage);
  assert.equal(usage.requests,1);
  await assert.rejects(client('https://bad.test/',base.signal,usage));
});
test('local streaming route hides credentials, rejects foreign origins and emits progress',async()=>{
  const config={RESEARCH_ENDPOINT:'https://model.test/chat',RESEARCH_MODEL:'fixture',RESEARCH_API_KEY:'private-model'};
  const handle=researchEndpoint('private-academic',config,async url=>String(url).startsWith('https://model.test')?
    Response.json({choices:[{message:{content:'{"calls":[]}'}}]}):Response.json(records[0]));
  const req=Readable.from([Buffer.from(JSON.stringify({mode:'analysis',question:'Why?',anchor:'W1'}))]);
  Object.assign(req,{method:'POST',headers:{host:'localhost:3000',origin:'https://foreign.test','content-type':'application/json','x-papertrail':'research'}});
  let raw='';
  const res=Object.assign(new EventEmitter(),{writeHead(){},write(chunk){raw+=chunk;},end(){}});
  assert.equal(await handle(req,res,(_,status)=>status),403);
  req.headers.origin='http://localhost:3000';
  await handle(req,res,()=>assert.fail());
  assert.ok(!raw.includes('private-'));
  const events=raw.trim().split('\n').map(line=>JSON.parse(line));
  assert.ok(events.some(e=>e.type==='tool'));
  assert.equal(events.at(-1).type,'report');
  assert.ok(events.at(-1).session);
});

test('depth cap prevents the next retrieval, and zero exposure when no provider is configured',async()=>{
  const queries=[];
  const result=await investigate({...base,question:'Trace these studies',budget:{...limits('deep'),depth:1},
    client:async path=>{queries.push(decodeURIComponent(path));return request(path);},
    model:async (_,input)=>input.remainingRounds===6?{calls:[{tool:'citing',id:'W1'}]}:
      input.remainingRounds===5?{calls:[{tool:'citing',id:'W3'}]}:{calls:[]}});
  assert.ok(!queries.some(s=>s.includes('cites:W3')));
  assert.ok(result.report.notes.includes('Citation depth limit reached.'));
  const handle=researchEndpoint('private',{},()=>assert.fail());
  assert.deepEqual(await handle({method:'GET'},{},(_,code,data)=>data),{enabled:false});
  assert.equal(await handle({method:'POST'},{},(_,code)=>code),503);
});

test('the full-text tool grounds a methods claim in a licensed paragraph and keeps XML off the browser',async()=>{
  const quote='We compared two randomly assigned groups and measured baseline scores.';
  const xml='<front><article-id pub-id-type="doi">10.1/test</article-id><permissions><license xlink:href="https://creativecommons.org/licenses/by/4.0/"/></permissions></front><body><title>Methods</title><p>'+quote+'</p></body>';
  const result=await investigate({...base,question:'Which method was used?',
    client:async path=>path.startsWith('/PMC')?xml:{...records[0],ids:{pmcid:'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC87/'},doi:'https://doi.org/10.1/test'},
    model:async (_,input)=>{
      if (input.remainingRounds) return {calls:input.remainingRounds===3?[{tool:'text',id:'W1'}]:[]};
      if (input.claims) return {accepted:[0]};
      assert.equal(input.documents[0].passages[0].text,quote);
      return {claims:[{section:'Finding',statement:'The groups were randomly assigned.',strength:'direct',supports:[{id:'W1',quote}]}]};
    }});
  assert.equal(result.report.claims[0].supports[0].section,'Methods');
  assert.equal(result.report.papers[0].extracts,undefined);
  assert.ok(result.report.papers[0].license);
});
