import SwaggerUI from 'swagger-ui-react';
import 'swagger-ui-react/swagger-ui.css';

async function requestInterceptor(request) {
  request.credentials = 'same-origin';

  if (!['GET', 'HEAD', 'OPTIONS'].includes((request.method || 'GET').toUpperCase())) {
    const response = await fetch('/api/csrf', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    });
    const data = await response.json();
    if (!response.ok || typeof data.token !== 'string') {
      throw new Error(data.error || 'Impossible de récupérer le jeton CSRF.');
    }

    request.headers = { ...request.headers, 'X-CSRF-TOKEN': data.token };
  }

  return request;
}

export default function ApiDocs() {
  return (
    <div className="wrap wide-wrap api-docs">
      <h1>Documentation de l’API</h1>
      <p className="muted">
        Documentation des routes et contrôleurs du backend. Swagger récupère automatiquement un jeton CSRF pour les requêtes d’écriture.
      </p>
      <SwaggerUI
        url="/api/openapi.json"
        docExpansion="list"
        displayOperationId
        filter
        tryItOutEnabled
        withCredentials
        persistAuthorization={false}
        requestInterceptor={requestInterceptor}
      />
    </div>
  );
}
