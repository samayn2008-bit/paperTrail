// Rebuild abstract text
// OpenAlex's abstract_inverted_index represents words and positions 
export function reconstructAbstract(index) {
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
export function getSourceUrl(work) {
  const candidates = [
    work.doi,
    work.primary_location?.landing_page_url,
    work.best_oa_location?.landing_page_url,
  ];

  return candidates.find(
    (url) => typeof url === 'string' && /^https?:\/\//i.test(url)
  ) || null;
}

export function normalizeWork(work) {
  return {
    id: work.id,
    title: work.display_name || 'Untitled paper',
    authors: (work.authorships || []).map((entry) => entry.author?.display_name).filter(Boolean),
    year: work.publication_year ?? null,
    citationCount: work.cited_by_count ?? 0,
    type: work.type || null,
    field: work.primary_topic?.field?.display_name || null,
    topic: work.primary_topic?.display_name || null,
    citationCountKnown: Number.isInteger(work.cited_by_count) && work.cited_by_count >= 0,
    referencesKnown: Array.isArray(work.referenced_works),
    references: Array.isArray(work.referenced_works) ? work.referenced_works : [],
    abstract: reconstructAbstract(work.abstract_inverted_index),
    sourceUrl: getSourceUrl(work),
  };
}

// Small pages: references follow OpenAlex's reference order; citing papers rank by citations.
export const workFields = 'id,display_name,publication_year,authorships,cited_by_count,referenced_works,abstract_inverted_index,doi,primary_location,best_oa_location,primary_topic,type';
