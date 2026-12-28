// The same boundary applies to the deterministic parser and any future interpreter.
export const defaults = {
  scope:'connected', direction:'both', relationship:'direct', sort:'relevance',
  publication_year_min:0, publication_year_max:0, minimum_citations:0,
  topic:'', author:'', field:'', exclude_reviews:false, challenge:false, limit:25
};
const choices = {
  scope:['connected','current','broad'],direction:['both','citing','references'],
  relationship:['direct','indirect','paths','shared references','shared citers'],
  sort:['relevance','citations','newest','oldest']
};
export function validate(input) {
  const q={...defaults,...input};
  for (const [k,v] of Object.entries(q)) {
    if (!Object.hasOwn(defaults,k) || typeof v!==typeof defaults[k] ||
      (choices[k] && !choices[k].includes(v)) ||
      (typeof v==='string' && (v.length>180 || /[\x00-\x1f]/.test(v))) ||
      (typeof v==='number' && (!Number.isSafeInteger(v) || v<0 ||
        (k==='limit' && (v<1 || v>50)) || (k.includes('year') && v>9999))))
      throw Error('Check the '+k.replaceAll('_',' ')+' filter.');
  }
  if (['topic','field','author'].some(key=>q[key] && !/[\p{L}\p{N}]/u.test(q[key]))) throw Error('Enter a name or topic.');
  if (q.publication_year_max && q.publication_year_max<q.publication_year_min) throw Error('Check the year range.');
  return q;
}
export const refinement=text=>/^(only|sort|exclude|focus on|refine|filter|now|also|limit|just|these|narrow)\b/i.test(text.trim());
export function parse(text, previous=null) {
  if (!text.trim() || text.length>400) throw Error('Enter a question of up to 400 characters.');
  const refine=previous && refinement(text);
  const q={...(refine ? previous : defaults)};
  let s=text.trim().replace(/[?.!]+$/,'').replace(/\s+/g,' ');
  const take=(re,fn)=>{s=s.replace(re,(...args)=>{fn(...args);return ' ';});};
  take(/\b(?:between|from) (\d{4}) (?:and|to|through) (\d{4})\b/i,(_,a,b)=>{q.publication_year_min=+a;q.publication_year_max=+b;});
  take(/\b(after|since|from|before|until|through|in) (\d{4})\b/ig,(_,mode,n)=>{
    mode=mode.toLowerCase();
    if (!['before','until','through'].includes(mode)) q.publication_year_min=+n+Number(mode==='after');
    if (['before','until','through','in'].includes(mode)) q.publication_year_max=+n-Number(mode==='before');
  });
  take(/\b(?:with )?(at least|over|more than|minimum of)?\s*([\d,]+)\+? citations?\b/i,(_,m,n)=>q.minimum_citations=Number(n.replaceAll(',',''))+Number(/over|more/i.test(m)));
  take(/\b(?:top|limit(?: to)?) (\d+)\b/i,(_,n)=>q.limit=+n);
  take(/\b(?:exclude|excluding|without) reviews?(?: papers?)?\b/i,()=>q.exclude_reviews=true);
  take(/\b(?:sort (?:these |them )?by citation count|highly cited|most cited|most influential|influential|foundational|most citations)\b/i,()=>q.sort='citations');
  take(/\b(?:most recent|recent|latest|newest|oldest|earliest|sort (?:these )?by year)\b/i,m=>q.sort=/old|earliest/i.test(m)?'oldest':'newest');
  take(/(?<!cited )(?<!referenced )\b(?:written |authored )?by ([\p{L} .’'-]+?)(?=\s+(?:and|about|on|in|with|that|who|published|from|after|before)\b|$)/iu,(_,a)=>q.author=a.trim());
  take(/\b(?:in the field of|field:|(?:papers|research|studies) in) ([\p{L} -]+?)(?=\s+(?:and|about|on|with|that|published)\b|$)/iu,(m,a)=>{
    q.field=a.trim().replace(/^the field of /i,"");
  });
  take(/\b(?:how is |find papers )?(?:connecting|connected to|paths? to|links? to|connection to|related to)\b/i,()=>q.relationship='paths');
  take(/\b(?:shared|common) (references|citing papers|citers)\b/i,(_,m)=>{q.relationship=/references/i.test(m)?'shared references':'shared citers';q.direction='both';});
  take(/\b(indirect(?:ly)?|direct(?:ly)?|multi[- ]hop)\b/i,m=>q.relationship=/^direct/i.test(m)?'direct':'indirect');
  take(/\b(?:challenges?|challenging|disputes?|contradicts?|refutes?)(?: the conclusions of)?\b/i,()=>{q.challenge=true;q.direction='citing';});
  take(/\b(?:this|the selected|the central) (?:paper|work|study) (?:cites|references|builds on)\b/i,()=>q.direction='references');
  take(/\b(?:cited by|referenced by|references(?: of| for| to)?|influenced|underpinning|that inspired)\b/i,()=>q.direction='references');
  take(/\b(?:cites?|citing|citations(?: of| to)?|builds? (?:upon|on)|building (?:upon|on)|follows? up on)\b/i,()=>q.direction='citing');
  s=s.replace(/\b(?:this|the selected|the central|the original) (?:paper|work|research|study|article)\b/gi,' ')
    .replace(/\b(?:only|also|now|just|refine|filter|narrow|find|show|me|give|list|search for|how is|these|them|that|which|who|published|papers?|publications?|studies|works?|focus(?:ing)? on|discuss(?:ing)?|about|concerning)\b/gi,' ')
    .replace(/\s+/g,' ').trim().replace(/^(?:(?:and|the|to|on|research|for|of|with)\b\s*)+/i,'').replace(/\s+(and|on|to|of|with)$/i,'').trim();
  if (s) q.topic=s;
  return validate(q);
}
