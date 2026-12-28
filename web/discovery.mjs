import {workId} from './network.mjs';
import {validate} from './intent.mjs';
import {rank,variants,clean} from './relevance.mjs';

// Search an index of *directed* evidence. A similarity score never supplies an edge.
function indexOf(graph) {
  const papers=new Map(), adjacency=new Map(), links=new Set();
  function link(from,to) {
    const key=from+'>'+to;
    if (from===to || links.has(key)) return;
    links.add(key);
    for (const [a,b,dir] of [[from,to,'references'],[to,from,'citing']]) {
      if (!adjacency.has(a)) adjacency.set(a,[]);
      adjacency.get(a).push({id:b,dir,key});
    }
  }
  function add(p) {
    const id=workId(p.id);
    if (papers.has(id)) return id;
    papers.set(id,p);
    for (const citing of graph.citedBy.get(id)||[]) link(citing.id,id);
    for (const ref of p.references || []) {
      const other=workId(ref);
      if (/^W\d+$/.test(other)) link(id,other);
    }
    return id;
  }
  for (const n of graph.nodes.values()) papers.set(n.id,n.paper);
  for (const e of graph.edges.values()) link(e.from.id,e.to.id);
  return {papers,adjacency,add};
}
function routes(index,start,q,depth) {
  const paths=new Map([[start,[]]]);
  const shared=q.relationship.startsWith('shared');
  const first=q.relationship==='shared references'?'references':'citing';
  for (const [id,path] of paths) {
    if (path.length>=depth) continue;
    for (const edge of index.adjacency.get(id)||[]) {
      if (!index.papers.has(edge.id) || paths.has(edge.id)) continue;
      if (shared) {
        const outward=edge.dir===first;
        if (outward!==(path.length===0)) continue;
      } else if (q.direction!=='both' && edge.dir!==q.direction) continue;
      paths.set(edge.id,[...path,{...edge,parent:id,paper:index.papers.get(edge.id)}]);
    }
  }
  return paths;
}
function pause(ms,signal) {
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(resolve,ms);
    signal.addEventListener('abort',()=>{clearTimeout(timer);reject(signal.reason);},{once:true});
  });
}
export async function discover({graph,anchor,query,request,signal,progress=(_text)=>{},budget=14}) {
  const q=validate(query), index=indexOf(graph), candidates=new Set(), notes=new Set();
  const broad=q.scope==='broad', local=q.scope==='current';
  const shared=q.relationship.startsWith('shared');
  const multi=q.relationship!=='direct';
  const constrained=q.direction!=='both'||multi;
  const terms=variants(q.topic || (broad?q.field:''));
  if (terms[0] && !broad) terms.push(''); // Include candidates matched only by local topic metadata.
  const dirs=shared ? [q.relationship==='shared references'?'references':'citing'] :
    q.direction==='both'?['citing','references']:[q.direction];
  let left=Math.min(24,budget), stopped=false, authorIds=[];
  const deadline=Date.now()+28000;
  async function fetchPage(params) {
    if (stopped || left<=0 || Date.now()>=deadline) {notes.add('Search limit reached');return;}
    for (let attempt=0;attempt<2;attempt++) {
      signal.throwIfAborted();
      left--;
      try {
        const timeout=AbortSignal.timeout(Math.min(9000,Math.max(1,deadline-Date.now())));
        const result=await request(params,AbortSignal.any([signal,timeout]));
        signal.throwIfAborted();
        return result;
      } catch(e) {
        signal.throwIfAborted();
        const retryable=!e.status || e.status===429 || e.status>=500;
        if (!attempt && retryable && left>0 && !(e.retryAfter>2) && Date.now()+2500<deadline) {
          await pause(Math.max(550,(e.retryAfter||0)*1000),signal);
          continue;
        }
        notes.add(e.name==='TimeoutError'?'OpenAlex timed out':e.message);
        if ([401,403,429].includes(e.status)) stopped=true;
        return;
      }
    }
  }
  async function scan(parent,dir,intermediate=false) {
    const refs=dir==='references'?parent.references:null;
    if (refs && !parent.referencesKnown) notes.add('Reference metadata incomplete');
    if (refs && !refs.length) return;
    const pages=intermediate?1:parent && parent!==anchor.paper?1:Math.min(4,Math.ceil(q.limit/20)+1);
    const filters=intermediate?{}:{query:q,authorIds};
    const searches=intermediate||refs?['']:terms;
    for (const term of searches) {
      const maxPages=!term && terms[0] && !refs ? 1 : pages;
      for (let i=0;i<maxPages;i++) {
        const ids=refs?.slice(i*20,i*20+20);
        const batch=await fetchPage({...filters,cites:dir==='citing'?parent.id:null,ids,terms:term,page:refs?1:i+1});
        if (!batch) return;
        for (const p of batch.papers) {
          const id=index.add(p);
          if (broad) candidates.add(id);
        }
        if (refs ? refs.length<=(i+1)*20 : !batch.more) break;
        if (i===maxPages-1) notes.add('Page limit reached');
      }
    }
  }
  if (!local) {
    progress('Searching OpenAlex…');
    if (q.author) {
      const data=await fetchPage({author:q.author});
      authorIds=(data?.authors||[]).filter(a=>clean(a.display_name).includes(clean(q.author))).map(a=>workId(a.id)).filter(a=>/^A\d+$/.test(a));
      if (data?.more || authorIds.length>1) notes.add('Author names may match multiple records');
      if (!authorIds.length) notes.add('No author ID resolved');
    }
    if (broad && (!q.author || authorIds.length)) await scan(null,'');
    if (!broad || constrained) {
      for (const dir of dirs) {
        if (!shared && q.relationship!=='indirect') await scan(anchor.paper,dir);
        if (multi) await scan(anchor.paper,dir,true);
      }
      if (multi) {
        progress('Checking two-hop relationships…');
        const pivots=routes(index,anchor.id,q,1);
        pivots.delete(anchor.id);
        const top=[...pivots.keys()].sort((a,b)=>index.papers.get(b).citationCount-index.papers.get(a).citationCount);
        const second=shared?[dirs[0]==='citing'?'references':'citing']:dirs;
        if (top.length>4) notes.add('Checked four intermediate papers');
        for (const id of top.slice(0,4)) for (const dir of second) await scan(index.papers.get(id),dir);
      }
    }
  }
  signal.throwIfAborted();
  progress('Ranking metadata and verifying paths…');
  const depth=multi?2:constrained||q.scope==='connected'?1:12;
  const paths=routes(index,anchor.id,q,depth);
  const rows=[];
  let slice=performance.now();
  for (const [id,paper] of index.papers) {
    if (performance.now()-slice>10) {
      await new Promise(resolve=>setTimeout(resolve,0));
      signal.throwIfAborted();
      slice=performance.now();
    }
    if (broad && !candidates.has(id)) continue;
    const path=paths.get(id);
    if ((!local || constrained) && id===anchor.id) continue;
    if ((constrained || q.scope==='connected') && !path?.length) continue;
    if ((shared || q.relationship==='indirect') && path?.length!==2) continue;
    const match=rank(paper,q,path?.length??12);
    if (match) rows.push({id,paper,path,...match});
  }
  const value=r=>q.sort==='citations'?r.paper.citationCount:q.sort==='newest'?r.paper.year||0:
    q.sort==='oldest'?-(r.paper.year||99999):r.score;
  rows.sort((a,b)=>value(b)-value(a)||b.score-a.score||a.id.localeCompare(b.id));
  if (rows.length>q.limit) notes.add('Top '+q.limit+' of '+rows.length+' matches');
  return {rows:rows.slice(0,q.limit),notes:[...notes]};
}

// Only replay paths returned by the evidence index. Never advance manual page state.
export function reveal(graph,rows,depth) {
  for (const {path} of rows) {
    for (const step of path||[]) {
      const parent=graph.nodes.get(step.parent);
      if (!parent || (!graph.nodes.has(step.id) && parent.depth>=depth)) break;
      if (!graph.edges.has(step.key)) {
        const source=step.dir==='references'?parent.paper:step.paper;
        const target=step.dir==='references'?step.id:parent.id;
        if (!source.references?.some(r=>workId(r)===target)) break;
        graph.merge(parent,step.dir,{papers:[step.paper]},false);
      }
    }
  }
  for (const row of rows) {
    for (const step of row.path||[]) {
      for (const a of graph.path(graph.nodes.get(step.parent))) if (a.id!==step.parent) graph.closed.delete(a);
    }
    const node=graph.nodes.get(row.id);
    if (node) for (const a of graph.path(node)) if (a!==node) graph.closed.delete(a);
  }
}

// Rebuild evidence routes locally using the same directed index as Quick Search.
// The model can nominate publications but cannot supply graph edges.
export function evidenceRows(graph,anchor,report) {
  const index=indexOf(graph);
  for (const paper of report.papers) index.add(paper);
  const paths=routes(index,anchor.id,{direction:'both',relationship:'paths'},report.depth);
  const cited=new Set(report.claims.flatMap(c=>c.supports.map(s=>s.id)));
  const connections=new Set((report.connections||[]).flat());
  const bridges=new Set();
  for (const id of cited) for (const step of paths.get(id)||[]) bridges.add(step.parent);
  return report.papers.map(paper=>{
    const id=paper.id;
    const support=cited.has(id);
    const reason=support?'Cited evidence':connections.has(id)?'Verified connection':bridges.has(id)?'Verified path context':'Retrieved for review';
    return {paper,id,path:paths.get(id),reason,support:support||connections.has(id)};
  });
}
