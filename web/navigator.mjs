import {parse,validate,defaults,refinement} from './intent.mjs';
import {workspace} from './investigation.mjs';
import {discover,reveal,evidenceRows} from './discovery.mjs';
import {comparePapers} from './relevance.mjs';

const examples=['Highly cited papers after 2015 that build upon this research and focus on quantum error correction',
  'How is this paper connected to quantum machine learning?', 'Show papers published before 2000 that influenced this research',
  'Find papers about preventing errors in quantum computers','Only show papers after 2022','Exclude review papers'];
const labels={direction:'Direction',relationship:'Connection',topic:'Topic',author:'Author',field:'Field',
  publication_year_min:'From',publication_year_max:'Through',minimum_citations:'Min citations',sort:'Rank by',
  limit:'Result limit',exclude_reviews:'Exclude reviews',challenge:'Possible critique'};
const choices={direction:['both','citing','references'],relationship:['direct','indirect','paths','shared references','shared citers'],sort:['relevance','citations','newest','oldest']};
const controls=Object.entries(labels).map(([key,label])=>{
  const id='nav-'+key;
  const type=typeof defaults[key];
  const field=choices[key]?'<select id="'+id+'">'+choices[key].map(x=>'<option>'+x+'</option>').join('')+'</select>':
    '<input id="'+id+'" type="'+(type==='boolean'?'checkbox':type==='number'?'number':'text')+'">';
  return '<label>'+label+field+'</label>';
}).join('');
export const overlay=`
<section id="navigator" class="glass drawer" hidden aria-label="Research Navigator">
  <div class="row"><h3>Research Navigator</h3><button id="nav-exit" aria-label="Close Research Navigator">×</button></div>
  <label>Research mode<select id="mode"><option value="auto">Automatic</option><option value="quick">Quick Search</option><option value="analysis">Research Analysis</option><option value="deep">Deep Research</option></select></label>
  <small id="mode-info"></small>
  <div class="nav-grid">
    <label id="scope-field">Scope<select id="scope"><option value="connected">Connected research</option><option value="current">Current tree</option><option value="broad">Discover broadly</option></select></label>
    <label>Start from<select id="anchor"><option value="selected">Selected paper</option><option value="central">Central paper</option></select></label>
  </div>
  <textarea id="question" rows="3" maxlength="400" aria-label="Research question" placeholder="Which papers after 2020 cite this work?"></textarea>
  <select id="suggest" aria-label="Examples and recent questions"></select>
  <div id="chips"></div>
  <details id="advanced"><summary>Adjust interpretation</summary><div class="nav-grid">${controls}</div>
    <small>Direct checks one hop. Indirect checks two. Paths checks both, including shared neighbors. Broad and current searches include all candidates unless a direction or path is requested. Author matches use names, which can coincide.</small>
  </details>
  <div class="nav-actions"><button id="run">Search</button><button id="cancel" hidden>Stop</button><button id="erase">Clear</button></div>
  <output id="nav-status" role="status"></output>
  <details id="research-progress" hidden><summary>Research plan and activity</summary><ol id="research-plan"></ol><ul id="research-log"></ul></details>
  <div id="answer"></div>
  <div id="follow" hidden><textarea id="follow-text" aria-label="Follow-up question" rows="2" maxlength="1200" placeholder="Ask about this investigation…"></textarea><button id="follow-run">Ask follow-up</button></div>
  <div id="nav-tools" class="nav-actions"></div><div id="comparison"></div><div id="results"></div>
</section>`;
function element(tag,text) {
  const e=document.createElement(tag);
  e.textContent=text;
  return e;
}
function button(text,fn) {
  const b=element('button',text);
  b.onclick=fn;
  return b;
}
function link(text,href) {
  const a=element('a',text);
  a.href=href;
  if (href.startsWith('https:')) {a.target='_blank';a.rel='noopener noreferrer';}
  return a;
}
function facts(p) {
  return [p.year||'Undated',p.citationCountKnown?p.citationCount.toLocaleString()+' citations':'Citations unknown',p.topic||p.field||'Topic unknown'].join(' · ');
}
function relation(path) {
  if (!path) return 'No verified path found';
  if (!path.length) return 'Starting paper';
  if (path.length===1) return path[0].dir==='references'?'Referenced by start':'Cites start';
  if (path.length===2 && path[0].dir!==path[1].dir) return path[0].dir==='references'?'Shared reference':'Shared citing paper';
  return path.length+' hops';
}

export function navigatorUI({$,graph,request,signal,refresh,camera,select,current,visible,depth,prepare,expand}) {
  const box=$('navigator'), status=$('nav-status'), input=$('question'), scope=$('scope');
  const compare=new Map(), history=[], cards=new Map();
  let job,previous,anchor,rows=[],draft,notes=[],typed='',pendingAnchor;
  const marks={version:0,ranks:new Map(),trail:new Set(),links:new Set()};
  box.hidden=true;
  scope.value='connected';
  const research=workspace({$,signal,onSource:id=>{
    const n=graph.nodes.get(id);
    if (n && visible(n)) {select(n,true,true);open(false);}
    else {
      cards.get(id)?.scrollIntoView?.({block:'center'});
      cards.get(id)?.querySelector?.('button')?.focus();
    }
  }});
  function open(show) {
    box.hidden=!show;
    $('navigate').setAttribute('aria-expanded',String(show));
    if (show) {research.connect();prepare();input.focus?.();}
    camera.overlays();
  }
  function suggestions() {
    const items=[...history.map(h=>'Recent · '+h.text),...examples];
    $('suggest').replaceChildren(...['Try an example or recent question…',...items].map((x,i)=>{
      const opt=element('option',x);opt.value=String(i);return opt;
    }));
  }
  function display(q) {
    draft=q;
    scope.value=q.scope;
    const chips=$('chips');
    chips.replaceChildren();
    for (const key of Object.keys(labels)) {
      const field=$('nav-'+key);
      if (typeof q[key]==='boolean') field.checked=q[key];
      else field.value=String(q[key]||'');
      if (q[key]!==defaults[key]) chips.append(button(labels[key]+' · '+q[key]+' ×',()=>display({...draft,[key]:defaults[key]})));
    }
    if (!chips.childElementCount) chips.append(element('small',q.scope==='connected'?'Both directions · Direct · Relevance':'All candidates · Relevance'));
  }
  function interpret() {
    if (job) stop();
    typed=input.value;
    research.update();
    if (research.active()) {pendingAnchor=null;return;}
    pendingAnchor=previous && refinement(typed) ? anchor : null;
    try {
      display({...parse(typed,previous),scope:scope.value});
      if (!job) status.textContent='Review filters, then search. Refinements keep previous filters.';
    } catch(e) {draft=null;status.textContent=e.message;}
  }
  function read() {
    const q={...defaults,scope:scope.value};
    for (const key of Object.keys(labels)) {
      const field=$('nav-'+key);
      q[key]=typeof defaults[key]==='boolean'?field.checked:typeof defaults[key]==='number'?Number(field.value):field.value.trim();
    }
    return validate(q);
  }
  function resetMarks() { marks.version++;marks.ranks.clear();marks.trail.clear();marks.links.clear(); }
  function updateSelection(node) {
    const chosen=node?.id;
    for (const [id,card] of cards) card.setAttribute('aria-current',String(id===chosen));
  }
  function comparison() {
    const panel=$('comparison');
    panel.replaceChildren();
    if (!compare.size) return;
    const entries=[...compare], data=comparePapers(entries.map(([,p])=>p));
    panel.append(button('Clear comparison ('+compare.size+')',()=>{compare.clear();render();}));
    if (compare.size<2) {panel.append(element('p','Choose another result or compare with the starting work.'));return;}
    panel.append(element('p',data.topic),element('p','Common references · '+
      (data.references?data.references.join(', ')||'None listed':'Incomplete metadata')),
      element('p','Shared abstract terms · '+(data.terms?data.terms.join(', ')||'None':'Abstract missing')));
    entries.forEach(([id,p],i)=>{
      panel.append(element('b',id+' · '+p.title),element('p',facts(p)));
      if (data.terms) panel.append(element('p','Distinct terms · '+(data.unique[i].join(', ')||'None')));
      for (const [other] of entries) if (other!==id && (graph.edges.has(id+'>'+other)||p.references?.some(x=>x.split('/').pop()===other)))
        panel.append(element('p',id+' cites '+other));
    });
  }
  function toggleCompare(id,p) {
    if (compare.has(id)) compare.delete(id);
    else if (compare.size<4) compare.set(id,p);
    else {status.textContent='Compare up to four papers at once.';return;}
    render();
  }
  function render() {
    cards.clear();
    const tools=$('nav-tools'),list=$('results');
    tools.replaceChildren();list.replaceChildren();
    comparison();
    $('navigate').classList.toggle('has-matches',marks.ranks.size>0);
    if (!rows.length) return;
    const nodes=()=>[...marks.ranks.keys()].filter(visible);
    function move(step) {
      const ns=nodes(),i=ns.indexOf(current());
      if (ns.length) select(ns[i<0?0:(i+step+ns.length)%ns.length],true,true);
      else status.textContent='Matches hidden by tree settings or timeline.';
    }
    if (nodes().length) tools.append(button('Focus results',()=>{const ns=nodes();if(ns.length){camera.cluster(ns);open(false);}}),
      button('Previous',()=>move(-1)),button('Next',()=>move(1)));
    tools.append(button(compare.has(anchor.id)?'Remove start':'Compare start',()=>toggleCompare(anchor.id,anchor.paper)));
    const groups=[element('section',''),element('section','')];
    for (const [i,row] of rows.entries()) {
      const {paper:p,id,path}=row,node=graph.nodes.get(id);
      const card=element('article',''), actions=element('div','');
      cards.set(id,card);
      actions.className='nav-actions';
      const source=link('OpenAlex ↗','https://openalex.org/'+id);
      const central=id===graph.root.id?'Central work':graph.edges.has(id+'>'+graph.root.id)?'Cites center':
        graph.edges.has(graph.root.id+'>'+id)?'Referenced by center':node?'Tree depth '+node.depth:'';
      card.append(element('small',(i+1)+'  /  '+[relation(path),anchor!==graph.root?central:''].filter(Boolean).join(' · ')),element('h4',p.title),
        element('p',p.authors.join(', ')||'Authors unavailable'),element('p',facts(p)),element('strong',row.reason));
      if (p.provenance) card.append(element('small',(p.sections?.length?'Article excerpts':p.abstract?'Abstract available':'Metadata only')+
        ' · '+p.provenance.map(x=>x.tool).join(' → ')));
      if (path?.length) {
        const chain=element('details','');
        chain.append(element('summary','Verified path · arrows point to cited works'),element('p',anchor.id+' · '+anchor.paper.title));
        for (const step of path) chain.append(element('p',(step.dir==='citing'?'← ':'→ ')+step.id+' · '+step.paper.title));
        card.append(chain);
      }
      if (node && visible(node)) {
        actions.append(button('Locate',()=>select(node,false,true)),button('Focus',()=>{select(node,true,true);open(false);}),
          button('Details',()=>select(node,true)),button('Citations',()=>expand(node,'citing')),button('References',()=>expand(node,'references')));
      } else {
        if (path && !node && row.support===false) {
          actions.append(button('Reveal path',()=>{
            reveal(graph,[row],depth());refresh();render();
            const added=graph.nodes.get(id);
            if (added && visible(added)) select(added,true,true);
            else status.textContent='Check the tree depth, filters and node budget.';
          }));
        } else if (path) card.append(element('p','Outside visible tree. Check depth, node limit, filters or timeline.'));
        const detail=element('details','');
        detail.append(element('summary','Paper details'),element('p',p.abstract||'Abstract unavailable'),
          element('p',p.referencesKnown?p.references.length+' references':'Reference count unknown'));
        card.append(detail);
      }
      actions.append(button(compare.has(id)?'Remove comparison':'Compare',()=>toggleCompare(id,p)),source,link('Make central','#tree/'+id));
      card.append(actions);
      groups[Number(!path)].append(card);
    }
    groups.forEach((group,i)=>{if(group.childElementCount)list.append(element('h4',i?'Discovery · no verified path':'In the network'),group);});
    updateSelection(current());
  }
  function stop() {
    if (job) {job.abort();status.textContent='Search stopped.';}
    job=null;
    $('follow-run').disabled=false;
    $('run').disabled=false;$('cancel').hidden=true;
  }
  async function run(continuation=false) {
    if (typed!==input.value) interpret();
    stop();
    const controller=new AbortController();
    job=controller;
    $('follow-run').disabled=true;
    $('run').disabled=true;$('cancel').hidden=false;
    const progress=text=>{if(job===controller)status.textContent=text;};
    try {
      let start=pendingAnchor||($('anchor').value==='central'?graph.root:current());
      const investigation=await research.start(start,continuation,controller.signal);
      if (job!==controller) return;
      let query;
      if (investigation) {
        anchor=investigation.from;
        previous=pendingAnchor=null;
        rows=evidenceRows(graph,anchor,investigation.report);
        notes=[];
      } else {
        if (!draft) throw Error('Check your question or adjust the filters.');
        query=read();
        if (query.scope==='broad' && !query.topic && !query.field && !query.author && !query.publication_year_min && !query.publication_year_max && !query.minimum_citations)
          throw Error('Add a topic, author, field, year or citation threshold for broad discovery.');
        progress('Interpreting filters…');
        const data=await discover({graph,anchor:start,query,request,signal:controller.signal,progress});
        if (job!==controller) return;
        research.clear();
        rows=data.rows;notes=data.notes;anchor=start;previous=query;
        history.unshift({text:input.value,query,anchor});history.splice(8);suggestions();
      }
      progress('Revealing verified relationships…');
      resetMarks();
      const highlighted=investigation ? rows.filter(r=>r.support) : rows;
      reveal(graph,highlighted,depth());
      for (const [i,r] of highlighted.entries()) {
        const n=graph.nodes.get(r.id);
        if (!n) continue;
        marks.ranks.set(n,i+1);
        for (const a of graph.path(n)) marks.trail.add(a);
        for (const e of r.path||[]) {
          marks.links.add(e.key);
          for (const a of graph.path(graph.nodes.get(e.parent))) marks.trail.add(a);
        }
      }
      for (const path of investigation?.report.connections||[]) {
        for (let i=1;i<path.length;i++) {
          const a=path[i-1],b=path[i];
          const key=graph.edges.has(a+'>'+b)?a+'>'+b:b+'>'+a;
          if (graph.edges.has(key)) marks.links.add(key);
        }
      }
      refresh();
      render();
      const count=[...marks.ranks.keys()].filter(visible).length;
      if (investigation) {
        progress(rows.length+(rows.length===1?' paper retrieved · ':' papers retrieved · ')+count+(count===1?' source highlighted · ':' sources highlighted · ')+anchor.id);
        return;
      }
      const msg=rows.length?rows.length+(rows.length===1?' match · ':' matches · ')+count+' highlighted':query.relationship==='direct'?'No matches in the searched records.':'No verified path in the explored network.';
      const scopeName={current:'Current tree',connected:'Connected research',broad:'Broad discovery'}[query.scope];
      progress([msg,scopeName+' · '+anchor.id+' · '+anchor.paper.title,
        ...(notes.length?['Limited results · '+notes.join('. ')]:[])].join('\n'));
    } catch(e) {progress(e.message);}
    finally {if(job===controller) {job=null;stop();}}
  }
  $('navigate').setAttribute('aria-controls','navigator');
  $('navigate').setAttribute('aria-expanded','false');
  $('navigate').onclick=()=>open(box.hidden);
  $('nav-exit').onclick=()=>{open(false);$('navigate').focus?.();};
  $('run').onclick=()=>run();
  $('follow-run').onclick=()=>run(true);
  $('mode').onchange=()=>{stop();interpret();research.update();};
  $('follow-text').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();run(true);}};
  $('cancel').onclick=()=>{stop();status.textContent='Search stopped.';};
  $('erase').onclick=()=>{
    stop();research.clear();input.value=typed='';research.update();previous=pendingAnchor=null;rows=[];compare.clear();
    display({...defaults});resetMarks();refresh();render();status.textContent='';input.focus?.();
  };
  $('suggest').onchange=()=>{
    if (job) stop();
    const i=Number($('suggest').value)-1;
    if (i<0) return;
    const h=history[i];
    input.value=h?.text||examples[i-history.length];
    if (h) {$('mode').value='quick';research.update();typed=input.value;pendingAnchor=h.anchor;display(h.query);}
    else interpret();
    $('suggest').value='0';
  };
  $('anchor').onchange=()=>{pendingAnchor=null;if(job) stop();};
  $('advanced').onchange=scope.onchange=()=>{
    if (job) stop();
    try {display(read());} catch(e){status.textContent=e.message;}
  };
  input.oninput=interpret;
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();run();}};
  signal.addEventListener('abort',stop,{once:true});
  suggestions();display({...defaults});
  return {marks,close:()=>open(false),updateSelection,render};
}
