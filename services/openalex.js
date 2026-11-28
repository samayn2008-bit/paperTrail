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

// Rebuild abstract text
// OpenAlex's abstract_inverted_index represents words and positions 
function reconstructAbstract(index) {
  if (!index || typeof index !== 'object') return null;

  const words = [];

  for (const [word, positions] of Object.entries(index)) {
    if (!Array.isArray(positions)) continue;

    for (const position of positions) {
      if (Number.isInteger(position) && position >= 0) {
        words.push({ word, position });
      }
    }
  }

  return words
    .sort((a, b) => a.position - b.position)
    .map((entry) => entry.word)
    .join(' ') || null;
}

// Retrieves URL
function getSourceUrl(work) {
  const candidates = [
    work.doi,
    work.primary_location?.landing_page_url,
    work.best_oa_location?.landing_page_url,
  ];

  return candidates.find(
    (url) => typeof url === 'string' && /^https?:\/\//i.test(url)
  ) || null;
}

function normalizeWork(work) {
  return {
    id: work.id,
    title: work.display_name || 'Untitled paper',
    authors: (work.authorships || []).map((entry) => entry.author?.display_name).filter(Boolean),
    year: work.publication_year ?? null,
    citationCount: work.cited_by_count ?? 0,
    citationCountKnown: Number.isInteger(work.cited_by_count) && work.cited_by_count >= 0,
    referencesKnown: Array.isArray(work.referenced_works),
    references: Array.isArray(work.referenced_works) ? work.referenced_works : [],
    abstract: reconstructAbstract(work.abstract_inverted_index),
    sourceUrl: getSourceUrl(work),
  };
}

// Small pages: references follow OpenAlex's reference order; citing papers rank by citations.
const workFields = 'id,display_name,publication_year,authorships,cited_by_count,referenced_works,abstract_inverted_index,doi,primary_location,best_oa_location';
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
