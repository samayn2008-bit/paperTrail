import {normalizeWork,workFields} from '../services/work.mjs';
import {clean,words,comparePapers} from '../web/relevance.mjs';
import {fetchBounded} from './provider.mjs';

const compact=s=>s.replace(/\s+/g,' ').trim();
const key=id=>String(id).split('/').pop().toUpperCase();
const valid=id=>typeof id==='string' && /^W\d{1,16}$/.test(id);
const doiOf=s=>String(s||'').replace(/^https?:\/\/(?:dx\.)?doi.org\//i,'').toLowerCase();
const text=s=>compact(s.replace(/<[^>]*>/g,' ').replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>'));

// Only public JATS body paragraphs from a matching DOI and a supported
// article-level license. Never follow links or expand XML entities.
export function passages(xml,doi) {
  const front=xml.match(/<front\b[^>]*>([\s\S]*?)<\/front>/)?.[1]||'';
  const id=front.match(/<article-id\b[^>]*pub-id-type=["']doi["'][^>]*>([^<]+)</i)?.[1];
  const license=front.match(/<permissions\b[^>]*>[\s\S]*?<license\b[^>]*href=["'](https?:\/\/creativecommons\.org\/(?:licenses\/by|publicdomain\/zero)\/[\d.]+\/?)["']/i)?.[1];
  if (!id || doiOf(id.trim())!==doi || !license) return null;
  const body=xml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/)?.[1]||'';
  let section='Body';
  const parts=[];
  for (const match of body.matchAll(/<(title|p)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    const value=text(match[2]);
    if (match[1]==='title') section=value.slice(0,100);
    else if (value.length>60) parts.push({section,value:value.slice(0,2000)});
    if (parts.length>=240) break;
  }
  return parts.length?{license,parts}:null;
}

export function academicClient(apiKey,fetchImpl=fetch) {
  const cache=new Map();
  return async (path,signal,usage)=>{
    const pmc=path.startsWith('/PMC');
    if (!/^\/PMC\d+\/fullTextXML$/.test(path) && !/^\/(works|authors)(\/W\d+)?\?/.test(path)) throw Error('Invalid endpoint');
    const cached=cache.get(path);
    if (cached?.until>Date.now()) return cached.value;
    const base=pmc?'https://www.ebi.ac.uk/europepmc/webservices/rest':'https://api.openalex.org';
    const headers=pmc?{}:{Authorization:'Bearer '+apiKey};
    const raw=await fetchBounded(fetchImpl,base+path,{headers},signal,3000000,9500,()=>{
      if (usage.requests>=usage.requestCap) throw Error('Request limit reached');
      usage.requests++;
    });
    const value=pmc?raw:JSON.parse(raw);
    if (!pmc && (!value || typeof value!=='object')) throw Error('Invalid academic response');
    if (cache.size>=60) cache.delete(cache.keys().next().value);
    cache.set(path,{value,until:Date.now()+300000});
    return value;
  };
}

const schema={
  search:['terms','from','to','page','sort'],author:['terms','from','to','page'],
  paper:['id'],citing:['id','terms','from','to','page'],references:['id','page'],
  text:['id','terms'],compare:['ids'],rank:['terms'],path:['id','target']
};
export function checkTool(call) {
  const shape=schema[call?.tool];
  if (!Array.isArray(shape) || Object.keys(call).some(k=>k!=='tool'&&!shape.includes(k))) throw Error('Invalid tool');
  const {id,target,ids,terms,page=1,from=1,to=9999,sort='relevance'}=call;
  if ((shape.includes('id')&&!valid(id)) || (shape.includes('target')&&!valid(target)) ||
    (call.tool==='compare' && (!Array.isArray(ids)||ids.length<2||ids.length>5||!ids.every(valid))) ||
    ![from,to,page].every(Number.isInteger) || from<1 || from>to || to>9999 || page<1 || page>5 ||
    !['relevance','recent','citations'].includes(sort) ||
    ((terms!==undefined || ['search','author','rank'].includes(call.tool)) &&
      (typeof terms!=='string'||terms.length>150||!clean(terms)))) throw Error('Invalid tool parameters');
  return call;
}

function record(raw,source) {
  const id=key(raw?.id);
  if (!valid(id) || typeof raw.display_name!=='string' || !raw.display_name.trim()) return null;
  const p=normalizeWork(raw);
  const pmc=String(raw.ids?.pmcid||'').match(/(?:^|\/)(PMC\d+)\/?$/i)?.[1]?.toUpperCase();
  return {...p,id,title:p.title.slice(0,600),authors:p.authors.filter(a=>typeof a==='string').slice(0,100),
    year:Number.isInteger(p.year)?p.year:null,citationCount:p.citationCountKnown?p.citationCount:0,
    references:[...new Set(p.references.map(key).filter(x=>valid(x)&&x!==id))],
    abstract:p.abstract?.slice(0,14000)||null,doi:doiOf(raw.doi),pmc,venue:raw.primary_location?.source?.display_name||null,
    url:'https://openalex.org/'+id,provenance:[source],extracts:[]};
}
export function edges(papers) {
  return [...papers.values()].flatMap(p=>p.references.filter(id=>papers.has(id)).map(id=>[p.id,id]));
}
// Breadth first, breaking ties within the same depth by question overlap.
export function pathBetween(papers,start,target,depth,question) {
  const terms=new Set(words(question)),adj=new Map();
  const score=id=>words(papers.get(id).title).filter(t=>terms.has(t)).length;
  for (const [a,b] of edges(papers)) for (const [x,y] of [[a,b],[b,a]]) {
    if (!adj.has(x)) adj.set(x,[]);
    adj.get(x).push(y);
  }
  const queue=new Map([[start,[start]]]);
  for (const [id,path] of queue) {
    if (id===target) return path;
    if (path.length>depth) continue;
    for (const next of (adj.get(id)||[]).sort((a,b)=>score(b)-score(a)))
      if (!queue.has(next)) queue.set(next,[...path,next]);
  }
  return null;
}

export function tools({papers,client,signal,usage,budget,question,notes}) {
  const get=path=>client(path,signal,usage);
  const paper=id=>{
    const p=papers.get(id);
    if (!p) throw Error('Fetch paper first');
    return p;
  };
  async function load(call,source) {
    const {tool,id,page=1,terms,from,to,sort}=call;
    const params=new URLSearchParams({select:workFields+',ids'});
    const filters=[];
    let path='/works',wanted;
    if (tool==='paper') {
      if (papers.has(id)) return [id];
      path+='/'+id;
    } else {
      params.set('per_page','6');
      params.set('page',String(page));
      if (tool==='author') {
        const list=await get('/authors?'+new URLSearchParams({search:clean(terms),select:'id,display_name',per_page:'5'}));
        const authors=list.results.filter(a=>clean(a.display_name).includes(clean(terms))).map(a=>key(a.id)).filter(x=>/^A\d+$/.test(x));
        if (!authors.length) return [];
        if (authors.length>1) notes.add('Author name matched multiple profiles.');
        filters.push('author.id:'+authors.join('|'));
      } else if (terms) params.set('search',clean(terms));
      if (from||to) filters.push('publication_year:'+(from||'')+'-'+(to||''));
      if (tool==='citing') filters.push('cites:'+paper(id).id);
      if (tool==='references') {
        wanted=paper(id).references.slice((page-1)*6,page*6);
        if (!wanted.length) return [];
        params.set('page','1');
        filters.push('openalex_id:'+wanted.join('|'));
      }
      if (filters.length) params.set('filter',filters.join(','));
      if (sort && sort!=='relevance') params.set('sort',sort==='recent'?'publication_year:desc':'cited_by_count:desc');
    }
    const data=await get(path+'?'+params);
    const list=tool==='paper'?[data]:data.results;
    if (!Array.isArray(list)) throw Error('Invalid work list');
    const ids=new Set();
    for (const raw of list.slice(0,6)) {
      const p=record(raw,source);
      if (!p || (wanted && !wanted.includes(p.id)) || (tool==='paper' && p.id!==id) ||
        (tool==='citing'&&!p.references.includes(id)) || (from && !(p.year>=from)) || (to && (!p.year || p.year>to))) continue;
      if (papers.has(p.id)) papers.get(p.id).provenance.push(source);
      else if (papers.size<budget.papers) papers.set(p.id,p);
      else {notes.add('Paper budget reached.');break;}
      ids.add(p.id);
    }
    return [...ids];
  }
  return async raw=>{
    const call=checkTool(raw);
    const {tool,id,terms}=call;
    const source={...call};
    if (tool==='compare') return {ids:call.ids,comparison:comparePapers(call.ids.map(paper))};
    if (tool==='rank') {
      const tokens=new Set(words(terms));
      const score=p=>words([p.title,p.topic,p.abstract].join(' ')).filter(w=>tokens.has(w)).length;
      return {ids:[...papers.values()].map(p=>[p.id,score(p)]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1]).slice(0,8).map(x=>x[0])};
    }
    if (tool==='path') {
      paper(id);paper(call.target);
      return {ids:pathBetween(papers,id,call.target,budget.depth,question)||[],depth:budget.depth};
    }
    if (tool==='text') {
      const p=paper(id);
      if (!p.pmc || !p.doi) return {ids:[id],available:false};
      const path='/'+p.pmc+'/fullTextXML';
      const body=passages(await get(path),p.doi);
      if (!body) return {ids:[id],available:false};
      const keywords=new Set(words(terms||question));
      const score=x=>words(x.section+' '+x.value).filter(w=>keywords.has(w)).length;
      const ordered=body.parts.sort((a,b)=>score(b)-score(a));
      const picks=new Set();
      for (const label of [/method/i,/result/i,/limitation/i,/discussion/i]) {
        const part=ordered.find(x=>label.test(x.section));
        if (part) picks.add(part);
      }
      p.extracts=[...new Set([...picks,...ordered])].slice(0,7);
      p.license=body.license;
      p.fullSource='https://europepmc.org/articles/'+p.pmc;
      p.provenance.push(source);
      return {ids:[id],available:true};
    }
    return {ids:await load(call,source)};
  };
}
