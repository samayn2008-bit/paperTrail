export async function fetchOpenAlex(path, signal) {
  const response = await fetch('/openalex' + path, { signal });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw Object.assign(new Error(body.error || 'Could not load papers. Please try again.'), {
      status:response.status, retryAfter:Number(response.headers?.get('retry-after')) || 0
    });
  }
  return response;
}
