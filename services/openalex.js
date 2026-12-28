import {reconstructAbstract,getSourceUrl,normalizeWork,workFields} from './work.mjs';
import { fetchOpenAlex } from './api';

// Connect to OpenAlex API and retrieve information about research papers
export async function searchPapers(query, signal) {
  const fields = 'id,display_name,publication_year,authorships,cited_by_count';
  const url = `/works?search=${encodeURIComponent(query.trim())}&per_page=20&select=${fields}`;
  const response = await fetchOpenAlex(url, signal);

  if (!response.ok) {
    if (response.status === 429) {
      throw new Error('OpenAlex is receiving too many requests. Please try again later.');
    }
    throw new Error('OpenAlex is unavailable right now. Please try again.');
  }

  const data = await response.json();
  if (!Array.isArray(data.results)) {
    throw new Error('OpenAlex returned an unexpected response. Please try again.');
  }

  return data.results.filter((work) => work.id).map((work) => ({
    id: work.id,
    title: work.display_name || 'Untitled paper',
    year: work.publication_year ?? 'Year unavailable',
    authors: (work.authorships || []).map((entry) => entry.author?.display_name).filter(Boolean),
    citationCount: work.cited_by_count ?? 0,
  }));
}

const cache = new Map();
async function citationJson(path, signal) {
  const cached = cache.get(path);
  if (cached && cached.until > Date.now()) return cached.data;
  const response = await fetchOpenAlex(path, signal);
  const data = await response.json();
  if (cache.size >= 250) cache.delete(cache.keys().next().value);
  cache.set(path, { data, until: Date.now() + 300000 });
  return data;
}
function shortWorkId(id) {
  const short = id?.split('/').pop();
  if (!/^W\d+$/i.test(short || '')) throw new Error('Invalid OpenAlex paper ID.');
  return short.toUpperCase();
}
export async function getGraphPaper(id, signal) {
  const raw = await citationJson(`/works/${shortWorkId(id)}?select=${workFields}`, signal);
  if (!raw.id) throw new Error('OpenAlex returned an unexpected paper.');
  return normalizeWork(raw);
}
export async function getCitationLinks(paper, direction, signal, cursor = null) {
  if (!['references', 'citing'].includes(direction)) throw new Error('Invalid citation direction.');
  const id = shortWorkId(paper.id);
  let path;
  let next;
  if (direction === 'references') {
    const offset = Number(cursor || 0);
    const ids = paper.references.slice(offset, offset + 8).map(shortWorkId);
    if (!ids.length) return { papers: [], next: null, total: paper.references.length };
    path = `/works?filter=${encodeURIComponent('openalex_id:' + ids.join('|'))}&per_page=8&select=${workFields}`;
    next = offset + 8 < paper.references.length ? offset + 8 : null;
  } else {
    path = `/works?filter=cites:${id}&sort=cited_by_count:desc&per_page=8&cursor=${encodeURIComponent(cursor || '*')}&select=${workFields}`;
  }
  const data = await citationJson(path, signal);
  if (!Array.isArray(data.results)) throw new Error('OpenAlex returned an unexpected list of papers.');
  return {
    papers: data.results.filter(p => p.id).map(normalizeWork),
    next: direction === 'references' ? next : (data.results.length ? data.meta?.next_cursor ?? null : null),
    total: direction === 'references' ? paper.references.length : data.meta?.count ?? null,
  };
}

// Retrieve one paper and its information from OpenAlex
// ^ - start of string, W - letter W, \d+  - one or more digits, $ - end of string
// i - ignore letter case of id
export async function getPaperDetails(id, signal) {
  if (typeof id !== 'string' || !/^W\d+$/i.test(id)) {
    throw new Error('This paper has an invalid OpenAlex ID.');
  }

  const response = await fetchOpenAlex(`/works/${encodeURIComponent(id)}`, signal);

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error('This paper could not be found.');
    }

    if (response.status === 429) {
      throw new Error(
        'OpenAlex is receiving too many requests. Please try again later.'
      );
    }

    throw new Error(
      'Could not load this paper. Please try again.'
    );
  }

  const work = await response.json();

  if (!work.id) {
    throw new Error('OpenAlex returned an unexpected response.');
  }

  return {
    id: work.id,
    title: work.display_name || 'Untitled paper',
    authors: (work.authorships || [])
      .map((entry) => entry.author?.display_name)
      .filter(Boolean),
    year: work.publication_year ?? 'Year unavailable',
    venue:
      work.primary_location?.source?.display_name ||
      'Publication venue unavailable',
    citationCount: work.cited_by_count ?? 0,
    abstract: reconstructAbstract(work.abstract_inverted_index),
    sourceUrl: getSourceUrl(work),
  };
}

// Navigator pages are independent of manual expand/collapse cursors.
export async function navigatorPage({author,authorIds=[],cites,ids,query,page=1,terms=''},signal) {
  const params=new URLSearchParams({per_page:'20'});
  if (author) {
    params.set('search',author);
    params.set('select','id,display_name');
    const data=await citationJson('/authors?'+params,signal);
    if (!Array.isArray(data.results)) throw Error('Invalid author response.');
    return {authors:data.results,more:data.meta?.count>data.results.length};
  }
  const filters=[];
  if (authorIds.length) {
    if (!authorIds.every(id=>/^A\d+$/.test(id))) throw Error('Invalid OpenAlex author.');
    filters.push('author.id:'+authorIds.join('|'));
  }
  if (ids) filters.push('openalex_id:'+ids.map(shortWorkId).join('|'));
  if (cites) filters.push('cites:'+shortWorkId(cites));
  if (query) {
    const {publication_year_min:min,publication_year_max:max,minimum_citations:count}=query;
    if (![min,max,count].every(Number.isSafeInteger)) throw Error('Invalid numeric filter.');
    if (min || max) filters.push('publication_year:'+(min||'')+'-'+(max||''));
    if (count) filters.push('cited_by_count:>'+(count-1));
    const sort={citations:'cited_by_count:desc',oldest:'publication_year:asc',newest:'publication_year:desc'}[query.sort];
    if (sort) params.set('sort',sort);
  }
  if (terms) params.set('search',terms);
  if (filters.length) params.set('filter',filters.join(','));
  params.set('page',String(page));
  params.set('select',workFields);
  const data=await citationJson('/works?'+params,signal);
  if (!Array.isArray(data.results)) throw Error('Invalid OpenAlex response.');
  return {papers:data.results.filter(p=>/^W\d+$/i.test(p.id?.split('/').pop())).map(normalizeWork),
    more:data.meta?.count!=null ? page*20<data.meta.count : data.results.length===20};
}
