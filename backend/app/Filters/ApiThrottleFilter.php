<?php

namespace App\Filters;

use CodeIgniter\Filters\FilterInterface;
use CodeIgniter\HTTP\RequestInterface;
use CodeIgniter\HTTP\ResponseInterface;

class ApiThrottleFilter implements FilterInterface
{
    public function before(RequestInterface $request, $arguments = null)
    {
        $length = $request->getHeaderLine('Content-Length');
        if ($length !== '' && (int) $length > 10_240) {
            return service('response')
                ->setStatusCode(413)
                ->setJSON(['error' => 'Requête trop volumineuse.']);
        }

        if (strlen($request->getBody()) > 10_240) {
            return service('response')
                ->setStatusCode(413)
                ->setJSON(['error' => 'Requête trop volumineuse.']);
        }

        $uri = '/' . trim($request->getUri()->getPath(), '/');
        $method = strtoupper($request->getMethod());
        $limit = match (true) {
            $uri === '/api/auth/login' => ['login', 10, 900],
            $uri === '/api/bookings' && $method === 'POST' => ['booking', 10, 3600],
            str_starts_with($uri, '/api/bookings/cancel/') => ['cancel', 20, 900],
            default => ['api', 120, 60],
        };
        $ip = $request->getIPAddress();
        $key = $limit[0] . '_' . hash('sha256', $ip);

        if (! service('throttler')->check($key, $limit[1], $limit[2])) {
            return service('response')
                ->setStatusCode(429)
                ->setHeader('Retry-After', (string) service('throttler')->getTokenTime())
                ->setJSON(['error' => 'Trop de requêtes, réessayez plus tard.']);
        }

        return null;
    }

    public function after(RequestInterface $request, ResponseInterface $response, $arguments = null)
    {
        if (str_starts_with($request->getUri()->getPath(), '/api/')) {
            $response->setHeader('Cache-Control', 'no-store');
            $response->setHeader('Pragma', 'no-cache');
        }
    }
}
