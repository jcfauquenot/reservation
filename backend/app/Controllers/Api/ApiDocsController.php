<?php

namespace App\Controllers\Api;

use App\Controllers\BaseController;
use CodeIgniter\HTTP\ResponseInterface;
use RuntimeException;

class ApiDocsController extends BaseController
{
    public function spec(): ResponseInterface
    {
        if (ENVIRONMENT !== 'development'
            || ! filter_var(env('API_DOCS_ENABLED', true), FILTER_VALIDATE_BOOLEAN)) {
            return $this->response->setStatusCode(404)->setJSON(['error' => 'Not found.']);
        }

        $path = ROOTPATH . 'docs/openapi.json';
        if (! is_file($path) || ! is_readable($path)) {
            throw new RuntimeException('OpenAPI specification is unavailable.');
        }

        $spec = file_get_contents($path);
        if ($spec === false) {
            throw new RuntimeException('Unable to read OpenAPI specification.');
        }

        return $this->response
            ->setHeader('Cache-Control', 'no-store')
            ->setHeader('Content-Type', 'application/json; charset=utf-8')
            ->setBody($spec);
    }
}
