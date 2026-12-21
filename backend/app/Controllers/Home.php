<?php

namespace App\Controllers;

use CodeIgniter\HTTP\ResponseInterface;

class Home extends BaseController
{
    public function index(): ResponseInterface|string
    {
        $index = FCPATH . 'index.html';
        if (is_file($index)) {
            return $this->response->setBody((string) file_get_contents($index));
        }

        return $this->response
            ->setStatusCode(503)
            ->setBody('Frontend React manquant. Lancez le build de frontend.');
    }
}
