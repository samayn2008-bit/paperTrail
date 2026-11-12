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
