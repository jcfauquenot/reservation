<?php

namespace App\Filters;

use App\Models\AdminModel;
use CodeIgniter\Filters\FilterInterface;
use CodeIgniter\HTTP\RequestInterface;
use CodeIgniter\HTTP\ResponseInterface;

class AdminAuthFilter implements FilterInterface
{
    public function before(RequestInterface $request, $arguments = null)
    {
        $session = session();
        $adminId = $session->get('admin_id');
        if (! is_int($adminId) && ! ctype_digit((string) $adminId)) {
            return service('response')->setStatusCode(401)->setJSON(['error' => 'Non authentifié.']);
        }

        $admin = (new AdminModel())->find((int) $adminId);
        if ($admin === null || $session->get('role') !== 'admin') {
            $session->destroy();

            return service('response')->setStatusCode(401)->setJSON(['error' => 'Non authentifié.']);
        }

        return null;
    }

    public function after(RequestInterface $request, ResponseInterface $response, $arguments = null)
    {
    }
}
