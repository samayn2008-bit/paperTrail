export function recommend(text) {
  if (/\b(evol\w+|histor\w+|competing|hypoth\w+|trace|trends|contradict\w+|why|development over|multi.step)\b/i.test(text)) return 'deep';
  if (/\b(how|explain|analy[sz]\w*|compar\w*|improv\w*|assess|evidence|significant\w*|impact|methodolog\w+|limitations?|challenges?|differences?)\b/i.test(text)) return 'analysis';
  return 'quick';
}

export async function investigate(body,signal,onEvent) {
  const response=await fetch('/research',{method:'POST',signal,headers:{'Content-Type':'application/json','X-PaperTrail':'research'},body:JSON.stringify(body)});
  if (!response.ok) throw Error((await response.json().catch(()=>null))?.error||'Research service unavailable.');
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending='';
  try {
    while (true) {
      const {value,done}=await reader.read();
      signal.throwIfAborted();
      if (done) break;
      const lines=(pending+value).split('\n');
      pending=lines.pop();
      for (const line of lines) {
        if (!line) continue;
        const event=JSON.parse(line);
        if (event.type==='error') throw Error(event.message);
        if (event.type==='report') return event;
        onEvent(event);
      }
    }
    throw Error('Research stream ended before the report arrived.');
  } finally {await reader.cancel().catch(()=>{});}
}

const el=(tag,text)=>{
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
};
export function workspace({$,signal,onSource}) {
  const mode=$('mode'),question=$('question'),hint=$('mode-info'),answer=$('answer');
  const log=$('research-log'),plan=$('research-plan'),follow=$('follow');
  let enabled=false,session,anchor,priorMode,checking;
  mode.value='auto';
  const chosen=()=>mode.value==='auto'?recommend(question.value):mode.value;
  const active=()=>enabled && chosen()!=='quick';
  function update() {
    const agent=active();
    const name={analysis:'Research Analysis',deep:'Deep Research',quick:'Quick Search'}[chosen()];
    hint.textContent=enabled ? (agent?name+' · Sends this question and research evidence to the configured model.':'Quick Search · Filters only, no model call.') :
      'Quick Search only · No research model connected. Complex questions use filters only.';
    for (const id of ['scope-field','chips','advanced']) $(id).hidden=agent;
    $('run').textContent=agent?'Start research':'Search';
    $('cancel').textContent=agent?'Stop research':'Stop';
    question.maxLength=enabled && mode.value!=='quick'?1200:400;
  }
  function connect() {
    if (!checking) checking=fetch('/research',{signal:AbortSignal.any([signal,AbortSignal.timeout(5000)])}).then(r=>r.ok?r.json():null).then(data=>{
      enabled=data?.enabled===true;
      if (!signal.aborted) update();
    }).catch(()=>{checking=null;});
    return checking;
  }
  function clear() {
    session=anchor=priorMode=null;
    follow.hidden=true;
    $('follow-text').value='';
    answer.replaceChildren();
    log.replaceChildren();plan.replaceChildren();
    $('research-progress').hidden=true;
  }
  function event(e) {
    if (e.type==='plan') plan.replaceChildren(...e.plan.map(p=>el('li',p)));
    if (e.type==='tool') {
      const c=e.call;
      const detail=[c.tool,c.id,c.target,c.terms,c.ids?.join(', '),c.from&&'from '+c.from,c.to&&'to '+c.to].filter(Boolean).join(' · ');
      log.append(el('li',detail));
    }
    if (e.type==='observed' && log.lastElementChild) {
      log.lastElementChild.textContent+=' — '+(e.available===false?'text unavailable':e.count+' records');
    }
    if (e.type==='status') $('nav-status').textContent=e.message;
  }
  function show(report) {
    const u=report.usage;
    const items=[el('small',report.mode==='deep'?'DEEP RESEARCH':'RESEARCH ANALYSIS'),el('h4',report.question)];
    for (const claim of report.claims) {
      const card=el('article','');
      card.append(el('small',claim.section+' · '+claim.strength+' evidence'),el('p',claim.statement));
      const details=el('details','');
      details.append(el('summary','Check source passages'));
      for (const s of claim.supports) {
        const p=report.papers.find(x=>x.id===s.id);
        const button=el('button',(p.authors[0]||p.id)+' · '+(p.year||'undated')+' · '+s.section);
        button.title=p.title;
        button.onclick=()=>onSource(s.id);
        card.append(button);
        const link=el('a',s.id+' · '+s.section+' ↗');
        link.href=s.section==='Abstract'?p.url:p.fullSource||p.url;
        link.target='_blank';link.rel='noopener noreferrer';
        details.append(link,el('p','“'+s.quote+'”'));
        if (p.license && s.section!=='Abstract') details.append(el('small',p.title+' · '+p.authors.join(', ')+' · '+p.license));
      }
      card.append(details);items.push(card);
    }
    for (const path of report.connections||[]) {
      const chain=el('article','');
      chain.append(el('small','Verified connection · arrows point to cited works'));
      path.forEach((id,i)=>{
        const p=report.papers.find(x=>x.id===id);
        const from=report.papers.find(x=>x.id===path[i-1]);
        const b=el('button',(i?from.references.includes(id)?'→ ':'← ':'')+p.title);
        b.onclick=()=>onSource(id);
        chain.append(b);
      });
      items.push(chain);
    }
    if (report.gaps.length) items.push(el('p','Unresolved · '+report.gaps.join(', ')));
    for (const note of report.notes) items.push(el('p',note));
    items.push(el('small',u.tools+' tools · '+u.requests+' requests · '+u.modelCalls+' model calls · '+(u.tokens??'unreported')+' tokens · '+(u.ms/1000).toFixed(1)+' s'));
    answer.replaceChildren(...items);
    follow.hidden=false;
  }
  async function start(node,continuation,abort) {
    if (!continuation && chosen()==='quick') return null;
    await connect();
    abort.throwIfAborted();
    if (!continuation && !active()) return null;
    const text=(continuation?$('follow-text'):question).value.trim();
    if (!text || text.length>1200) throw Error('Enter a question of up to 1,200 characters.');
    const from=continuation?anchor:node;
    const selected=continuation && mode.value==='auto'?priorMode:chosen();
    if (!from || selected==='quick') throw Error('Choose Research Analysis or Deep Research for a follow-up.');
    $('research-progress').hidden=false;
    if (!continuation) {
      answer.replaceChildren();
      follow.hidden=true;
    }
    plan.replaceChildren();log.replaceChildren();
    $('nav-status').textContent='Starting investigation…';
    const timeout=AbortSignal.any([abort,AbortSignal.timeout(250000)]);
    const result=await investigate({question:text,mode:selected,anchor:from.id,session:continuation?session:undefined},timeout,event);
    abort.throwIfAborted();
    session=result.session;anchor=from;priorMode=selected;
    $('follow-text').value='';
    show(result.report);
    return {report:result.report,from};
  }
  clear();update();
  return {start,connect,update,active,clear};
}
