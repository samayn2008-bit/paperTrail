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

function normalizeWorkId(value) {
  if (typeof value !== 'string') return null;

  const id = value.replace(/\/$/, '').split('/').pop();
  return /^W\d+$/i.test(id) ? id.toUpperCase() : null;
}

function toGraphNode(work) {
  return {
    id: normalizeWorkId(work.id),
    title: work.display_name || 'Untitled paper',
    year: work.publication_year ?? null,
    citationCount: work.cited_by_count ?? 0,
  };
}

async function fetchGraphData(path, signal) {
  const response = await fetch(
    `https://api.openalex.org${path}`,
    { signal }
  );

  if (!response.ok) {
    if (response.status === 429) {
      throw new Error(
        'OpenAlex is receiving too many requests. Try again later.'
      );
    }

    throw new Error('Could not load citation connections.');
  }

  return response.json();
}

async function fetchGraphWorks(filter, signal) {
  const fields = 'id,display_name,publication_year,cited_by_count';

  const data = await fetchGraphData(
    `/works?filter=${encodeURIComponent(filter)}` +
      `&per_page=5&select=${fields}&sort=cited_by_count:desc`,
    signal
  );

  if (!Array.isArray(data.results)) {
    throw new Error('OpenAlex returned unexpected citation data.');
  }

  return data.results;
}

export async function getCitationGraph(paperId, signal) {
  const requestedId = normalizeWorkId(paperId);

  if (!requestedId) {
    throw new Error('This paper has an invalid OpenAlex ID.');
  }

  const controller = new AbortController();
  const cancel = () => controller.abort();

  if (signal?.aborted) {
    controller.abort();
  } else {
    signal?.addEventListener('abort', cancel, { once: true });
  }

  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const fields =
      'id,display_name,publication_year,cited_by_count,referenced_works';

    const selected = await fetchGraphData(
      `/works/${requestedId}?select=${fields}`,
      controller.signal
    );

    const center = toGraphNode(selected);

    if (!center.id) {
      throw new Error('OpenAlex returned an invalid paper.');
    }

    const referenceIds = [
      ...new Set(
        (selected.referenced_works || [])
          .map(normalizeWorkId)
          .filter((id) => id && id !== center.id)
      ),
    ].slice(0, 5);

    // Fetch both directions independently, at the same time.
    const [references, citingWorks] = await Promise.all([
      referenceIds.length
        ? fetchGraphWorks(
            `openalex:${referenceIds.join('|')}`,
            controller.signal
          )
        : Promise.resolve([]),

      fetchGraphWorks(
        `cites:${center.id}`,
        controller.signal
      ),
    ]);

    const nodes = new Map([[center.id, center]]);
    const edges = new Map();

    function addConnection(work, isReference) {
      const node = toGraphNode(work);

      if (!node.id || node.id === center.id) return;

      nodes.set(node.id, node);

      const source = isReference ? center.id : node.id;
      const target = isReference ? node.id : center.id;
      const key = `${source}->${target}`;

      edges.set(key, {
        source,
        target,
        type: 'cites',
      });
    }

    references.forEach((work) => addConnection(work, true));
    citingWorks.forEach((work) => addConnection(work, false));

    return {
      centerId: center.id,
      nodes: [...nodes.values()],
      edges: [...edges.values()],
    };
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) {
      throw new Error(
        'Loading citation connections took too long. Try again.'
      );
    }

    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
    controller.abort();
  }
}