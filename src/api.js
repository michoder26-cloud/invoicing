export async function api(path, { method = 'GET', body, headers = {}, signal } = {}) {
  const file = body instanceof Blob;
  let response;
  try {
    response = await fetch('/api' + path, {
      method,
      headers: body === undefined ? headers : { 'Content-Type': file ? 'application/octet-stream' : 'application/json', ...headers },
      body: file || body === undefined ? body : JSON.stringify(body),
      credentials: 'same-origin',
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error('Billnote could not be reached. Check your internet connection and try again.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const error = new Error(data?.error || 'That did not work. Try again.');
    error.status = response.status;
    error.code = data?.code;
    throw error;
  }
  return data;
}
