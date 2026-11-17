// Connect to OpenAlex API and retrieve information about research papers
export async function searchPapers(query, signal) {
  const fields = 'id,display_name,publication_year,authorships,cited_by_count';
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query.trim())}&per_page=20&select=${fields}`;
  const response = await fetch(url, { signal });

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

// Retrieve one paper and its information from OpenAlex
// ^ - start of string, W - letter W, \d+  - one or more digits, $ - end of string
// i - ignore letter case of id
export async function getPaperDetails(id, signal) {
  if (typeof id !== 'string' || !/^W\d+$/i.test(id)) {
    throw new Error('This paper has an invalid OpenAlex ID.');
  }

  const response = await fetch(
    `https://api.openalex.org/works/${encodeURIComponent(id)}`,
    { signal }
  );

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
