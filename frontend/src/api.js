// Client API. Aucun token en localStorage : la session est dans un cookie httpOnly.
let mutationQueue = Promise.resolve();

export class ApiError extends Error {
  constructor(message, status, fields) { super(message); this.status = status; this.fields = fields; }
}

async function csrfToken() {
  const res = await fetch('/api/csrf', {
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data.token !== 'string') {
    throw new ApiError(data.error || 'Impossible de sécuriser la requête.', res.status);
  }
  return data.token;
}

async function request(path, method, body) {
  const headers = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    headers['X-CSRF-TOKEN'] = await csrfToken();
  }
  const res = await fetch(`/api${path}`, {
    method, headers, credentials: 'same-origin', body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = res.status === 403
      ? 'Votre demande a expiré ou a déjà été traitée. Actualisez la page et réessayez.'
      : data.error || 'Une erreur est survenue.';
    throw new ApiError(message, res.status, data.fields);
  }
  return data;
}

export function api(path, { method = 'GET', body } = {}) {
  const send = () => request(path, method, body);
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return send();

  const queuedRequest = mutationQueue.then(send, send);
  mutationQueue = queuedRequest.then(() => undefined, () => undefined);

  return queuedRequest;
}

export const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const longDate = (isoDate) =>
  new Date(`${isoDate}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
