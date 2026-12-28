import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

// Resolve the web server's extensionless API alias in Node without starting a listener.
function moduleUrl(path, imports) {
  let code = readFileSync(new URL(path,import.meta.url),'utf8');
  for (const [from,to] of Object.entries(imports)) code = code.replace("'" + from + "'", "'" + to + "'");
  return 'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
}
const service = moduleUrl('../services/openalex.js',{'./work.mjs':new URL('../services/work.mjs',import.meta.url).href,'./api':new URL('./api.mjs',import.meta.url).href});
const { searchPapers, getGraphPaper, getCitationLinks } = await import(service);
const { showTree } = await import(moduleUrl('./tree.mjs',{
  '../services/openalex.js':service,
  './network.mjs':new URL('./network.mjs',import.meta.url).href,
  './navigator.mjs':new URL('./navigator.mjs',import.meta.url).href,
  './scene.mjs':new URL('./scene.mjs',import.meta.url).href,
}));

// Small DOM and canvas test doubles. The WebGL driver is not involved.
class Element extends EventTarget {
  constructor() {
    super();
    this.children = [];
    this.style = {};
    this.classList = { add(){}, toggle(){} };
    this.value = '';
  }
  append(...items) { this.children.push(...items); }
  prepend(item) { this.children.unshift(item); }
  replaceChildren(...items) { this.children = items; }
  get childElementCount() { return this.children.length; }
  setAttribute() {}
}
function fixtureDom() {
  const elements = new Map();
  const content = new Element();
  const stage = new Element();
  const canvas = new Element();
  let arcs = 0, nextFrame;
  canvas.getContext = type => type === 'webgl2' ? null : {
    canvas, clearRect(){}, setTransform(){}, setLineDash(){}, beginPath(){}, stroke(){},
    moveTo(){}, lineTo(){}, quadraticCurveTo(){}, roundRect(){}, fill(){}, fillText(){},
    arc(){ arcs++; }, measureText(){ return {width:50}; },
    createRadialGradient(){ return {addColorStop(){}}; }
  };
  stage.clientWidth = 900;
  stage.clientHeight = 600;
  stage.querySelectorAll = () => [canvas,canvas,canvas];
  content.querySelector = selector => {
    if (selector === '.stage') return stage;
    if (!elements.has(selector)) {
      const node = new Element();
      const id = selector.slice(1);
      const tag = content.innerHTML.match(new RegExp('id="'+id+'"[^>]*'))?.[0];
      if (selector.startsWith('#')) assert.ok(tag, 'missing '+selector);
      node.value = tag?.match(/value="([^"]+)"/)?.[1] || '';
      node.checked = tag?.includes('checked');
      elements.set(selector,node);
    }
    return elements.get(selector);
  };
  Object.assign(globalThis,{
    document:{ body:new Element(), createElement:()=>new Element(), createDocumentFragment:()=>new Element() },
    devicePixelRatio:1, matchMedia:()=>({matches:true}),
    ResizeObserver:class { observe(){} disconnect(){} },
    requestAnimationFrame(fn){ nextFrame=fn; return 1; }, cancelAnimationFrame(){}
  });
  return {content, $:content.querySelector, render(){ nextFrame(performance.now()); return arcs; }};
}

test('mock OpenAlex search through tree, panel, expansion, cached restore and filters', async () => {
  const mock = i => ({id:'https://openalex.org/W'+i,display_name:'Test paper '+i,
    authorships:[{author:{display_name:'Test author'}}],publication_year:i===3 ? 1999 : i===1 ? 2010 : 2020,
    cited_by_count:1,referenced_works:['W3'],primary_topic:{field:{display_name:'Test field'}},
    abstract_inverted_index:{abstract:[1],Mock:[0]}});
  const requests = [];
  globalThis.fetch = async path => {
    if(path==='/research')return Response.json({enabled:false});
    const url = new URL(path,'http://localhost');
    requests.push(url);
    const filter = url.searchParams.get('filter');
    if (url.pathname.endsWith('/W1')) return Response.json(mock(1));
    if (filter === 'cites:W3') return Response.json({error:'Rate limited'},{status:429});
    const id = filter === 'cites:W1' ? 2 : filter === 'cites:W2' ? 4 : filter ? 3 : 1;
    return Response.json({results:[mock(id)],meta:{count:1}});
  };
  const controller = new AbortController();
  const [result] = await searchPapers('test & query',controller.signal);
  assert.equal(requests[0].searchParams.get('search'),'test & query');
  assert.equal(result.title,'Test paper 1');
  const root = await getGraphPaper(result.id,controller.signal);
  assert.equal(root.abstract,'Mock abstract');
  assert.equal(root.field,'Test field');
  const {content,$,render} = fixtureDom();
  showTree(content,root,controller.signal);
  const settle = () => new Promise(resolve=>setImmediate(resolve));
  await settle();
  assert.ok(render()>=3);
  assert.match($('#stats').textContent,/3 visible/);
  assert.equal($('#inspector').hidden,true);
  $('#time').onclick();
  assert.equal($('#timeline').hidden,false);
  $('#years').value='1999';
  $('#years').oninput();
  render();
  assert.match($('#stats').textContent,/1 visible/);
  assert.equal($('#home').disabled,true);
  $('#papers').value='W3';
  $('#papers').onchange();
  assert.equal($('#inspector').hidden,false);
  assert.equal($('#back').disabled,true);
  $('#close').onclick();
  assert.equal($('#inspector').hidden,true);
  $('#time').onclick();
  render();
  assert.match($('#stats').textContent,/3 visible/);
  $('#tune').onclick();
  assert.equal($('#filters').hidden,false);
  $('#roots').checked=false;
  $('#filters').oninput();
  render();
  assert.match($('#stats').textContent,/2 visible/);
  $('#clear').onclick();
  $('#papers').value='W1';
  $('#papers').onchange();
  assert.equal($('#filters').hidden,true);
  assert.equal($('#info').children[1].textContent,'Test paper 1');
  assert.equal($('#abstract').children[1].textContent,'Mock abstract');
  assert.deepEqual(requests.slice(2).map(u=>u.searchParams.get('filter')),['cites:W1','openalex_id:W3']);
  $('#papers').value='W2';
  $('#papers').onchange();
  $('#citing').onclick();
  await settle();
  assert.match($('#stats').textContent,/4 visible/);
  $('#collapse').onclick();
  assert.match($('#stats').textContent,/3 visible/);
  $('#collapse').onclick();
  assert.match($('#stats').textContent,/4 visible/);
  await getCitationLinks(root,'citing',controller.signal);
  assert.equal(requests.length,5);
  $('#query').value='paper 4';
  $('#filters').oninput();
  assert.match($('#stats').textContent,/1 match · 3 visible/);
  $('#clear').onclick();
  $('#papers').value='W3';
  $('#papers').onchange();
  $('#citing').onclick();
  await settle();
  assert.match($('#notice').textContent,/Rate limited/);
  assert.equal($('#citing').disabled,false);
  controller.abort();
});

test('Research Navigator searches beyond the first page, selects, compares, refines and clears without losing nodes',async()=>{
  const {content,$,render}=fixtureDom();
  const controller=new AbortController();
  const requests=[];
  globalThis.fetch=async path=>{
    if(path==='/research')return Response.json({enabled:false});
    const url=new URL(path,'http://localhost');
    requests.push(url);
    const query=url.searchParams.get('search');
    const id=query==='disconnected'?90:query?82:81;
    return Response.json({results:[{id:'W'+id,display_name:query||'Initial record',publication_year:2021,
      cited_by_count:10,authorships:[],referenced_works:id===90?[]:['W80']}],meta:{count:1}});
  };
  showTree(content,{id:'W80',authors:[],references:[],referencesKnown:true,title:'Anchor',year:2000,citationCount:5},controller.signal);
  await new Promise(resolve=>setImmediate(resolve));
  $('#navigate').onclick();
  assert.equal($('#navigator').hidden,false);
  $('#question').value='Show papers after 2019 that cite this work and discuss entropy.';
  $('#question').oninput();
  await $('#run').onclick();
  assert.match($('#nav-status').textContent,/1 match · 1 highlighted/);
  assert.equal(requests[1].searchParams.get('filter'),'cites:W80,publication_year:2020-');
  assert.equal(requests[1].searchParams.get('search'),'entropy');
  assert.match($('#stats').textContent,/3 visible/);
  render();
  const tools=$('#nav-tools').children;
  tools[0].onclick();
  $('#navigate').onclick();
  $('#nav-tools').children[2].onclick();
  assert.equal($('#info').children[1].textContent,'entropy');
  assert.equal($('#navigator').hidden,false);
  const actions=$('#results').children[1].children[0].children.at(-1);
  actions.children.find(x=>x.textContent==='Compare').onclick();
  $('#nav-tools').children.at(-1).onclick();
  assert.ok($('#comparison').children.some(x=>x.textContent==='W82 cites W80'));
  $('#question').value='Only show papers after 2022';
  await $('#run').onclick();
  assert.match($('#nav-status').textContent,/No matches/);
  assert.equal(requests.at(-1).searchParams.get('filter'),'cites:W80,publication_year:2023-');
  $('#erase').onclick();
  assert.match($('#stats').textContent,/3 visible/);
  $('#scope').value='broad';
  $('#question').value='Find papers about disconnected';
  await $('#run').onclick();
  assert.match($('#nav-status').textContent,/0 highlighted/);
  assert.match($('#stats').textContent,/3 visible/);
  assert.match($('#results').children[0].textContent,/Discovery/);
  $('#nav-exit').onclick();
  assert.equal($('#navigator').hidden,true);
  controller.abort();
});

test('agent report streams to the mounted tree, focuses evidence, keeps the conversation and clears it',async()=>{
  const {content,$,render}=fixtureDom();
  const route=new AbortController();
  const root={id:'W701',title:'Fixture anchor',year:2010,authors:[],referencesKnown:true,references:[],citationCountKnown:true,citationCount:0};
  const p={...root,id:'W702',title:'Fixture follow-up',year:2019,references:['W701'],abstract:'The treatment improved accuracy in this dataset.'};
  const bodies=[];
  globalThis.fetch=async (path,init)=>{
    assert.equal(path,'/research');
    if (!init.body) return Response.json({enabled:true});
    const body=JSON.parse(init.body);
    bodies.push(body);
    const report={papers:[p,root],depth:2,mode:body.mode,question:body.question,notes:[],gaps:[],usage:{tools:2,requests:1,modelCalls:3,tokens:42,ms:4},
      claims:[{section:'Finding',strength:'direct',statement:'Test observation',supports:[{id:p.id,year:p.year,section:'Abstract',quote:p.abstract}]}]};
    const stream=[{type:'plan',plan:['Inspect results']},{type:'tool',call:{tool:'citing',id:root.id}},
      {type:'report',report,session:'test-session'}].map(x=>JSON.stringify(x)+'\n').join('');
    return new Response(stream);
  };
  showTree(content,root,route.signal);
  $('#navigate').onclick();
  $('#mode').value='deep';
  $('#question').value='Compare competing approaches.';
  await $('#run').onclick();
  assert.equal(bodies[0].mode,'deep');
  assert.match($('#nav-status').textContent,/1 source highlighted/);
  assert.equal($('#research-plan').children[0].textContent,'Inspect results');
  assert.equal($('#follow').hidden,false);
  assert.match($('#stats').textContent,/2 visible/);
  render();
  $('#answer').children[2].children[2].onclick();
  assert.equal($('#info').children[1].textContent,p.title);
  $('#navigate').onclick();
  $('#follow-text').value='What about limitations?';
  await $('#follow-run').onclick();
  assert.equal(bodies[1].session,'test-session');
  assert.equal(bodies[1].anchor,'W701');
  $('#erase').onclick();
  assert.equal($('#follow').hidden,true);
  assert.equal($('#answer').children.length,0);
  assert.match($('#stats').textContent,/2 visible/);
  route.abort();
});
