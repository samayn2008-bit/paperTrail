export const clean=s=>(s||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const stop=new Set('an about with from into that and this these their which are for the using based have has were our its can more than show only'.split(' '));
export const words=s=>[...new Set(clean(s).split(' ').filter(x=>x.length>1 && !stop.has(x)).map(x=>x.length>4 ? x.replace(/s$/,'') : x))];
export function variants(topic) {
  const plain=clean(topic);
  const terms=[plain];
  if (/quantum/.test(plain) && /error|fault toler/.test(plain))
    terms.push('quantum error correction','fault tolerant quantum computing');
  if (/\b(machine learning|ml)\b/.test(plain)) terms.push(plain.replace(/\b(ml|machine learning)\b/,'machine learning'));
  if (/\bqec\b/.test(plain)) terms.push(plain.replace(/\bqec\b/,'quantum error correction'));
  return [...new Set(terms)];
}
export function rank(p,q,distance) {
  const reasons=[];
  const {publication_year_min:min,publication_year_max:max}=q;
  if ((min||max) && (!p.year || p.year<min || (max && p.year>max))) return;
  if (q.minimum_citations && (!p.citationCountKnown || p.citationCount<q.minimum_citations)) return;
  if (q.exclude_reviews && (!p.type || p.type==='review')) return;
  if (q.author && !p.authors.some(a=>(' '+clean(a)+' ').includes(' '+clean(q.author)+' '))) return;
  if (q.field && !clean(p.field).includes(clean(q.field))) return;
  if (q.author) reasons.push('Author name');
  if (q.field) reasons.push('Field');
  if (min||max) reasons.push('Year');
  if (q.minimum_citations) reasons.push('Citation threshold');
  if (q.challenge) {
    const evidence=p.abstract?.split(/(?<=[.!?])\s+/).find(s=>/\b(challeng\w*|refut\w*|contradict\w*|disagree\w*|fail(?:ed)? to replicat\w*|inconsistent with)\b/i.test(s));
    if (!evidence) return;
    reasons.push('Possible critique language only. Target unverified. “'+evidence.slice(0,240)+'”');
  }
  let relevance=0,why='';
  if (q.topic) {
    const sources=[['Title',p.title,1],['Topic',p.topic,.94],['Field',p.field,.78],['Abstract',p.abstract,.85]]
      .map(([label,text,weight])=>({label,text:clean(text),tokens:new Set(words(text)),weight:Number(weight)}));
    const all=new Set(sources.flatMap(s=>[...s.tokens]));
    for (const [i,v] of variants(q.topic).entries()) {
      const terms=words(v);
      if (!terms.length || terms.filter(t=>all.has(t)).length<Math.ceil(terms.length*.76)) continue;
      for (const source of sources) {
        const fraction=terms.filter(t=>source.tokens.has(t)).length/terms.length;
        const score=(source.text.includes(v) ? 1 : .9*fraction)*source.weight*(i ? .86 : 1);
        if (score>relevance) { relevance=score;why=source.label+' · '+(i?'related term ':'')+v; }
      }
    }
    if (!why) return;
    reasons.unshift(why);
  }
  const influence=p.citationCountKnown ? Math.min(1,Math.log10(1+p.citationCount)/5) : 0;
  const recent=p.year ? Math.max(0,1-(new Date().getFullYear()-p.year)/30) : 0;
  const score=relevance*.68 + influence*.15 + recent*.08 + .09/(distance+1);
  return {score,reason:reasons.join(' · ') || (distance?'Verified connection':'In search scope')};
}
export function comparePapers(papers) {
  const common=sets=>[...sets[0]].filter(x=>sets.every(s=>s.has(x)));
  const topics=papers.map(p=>p.topic);
  const abstracts=papers.map(p=>new Set(words(p.abstract).filter(w=>w.length>4)));
  return {
    topic:topics.every(Boolean) ? (topics.every(t=>t===topics[0]) ? topics[0] : 'Different primary topics') : 'Topic data incomplete',
    references:papers.every(p=>p.referencesKnown) ? common(papers.map(p=>new Set(p.references.map(x=>x.split('/').pop().toUpperCase())))) : null,
    terms:papers.every(p=>p.abstract) ? common(abstracts).slice(0,10) : null,
    unique:abstracts.map((set,i)=>[...set].filter(w=>abstracts.every((s,j)=>i===j || !s.has(w))).slice(0,6))
  };
}
