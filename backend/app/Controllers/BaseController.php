<?php

namespace App\Controllers;

use CodeIgniter\Controller;
use CodeIgniter\HTTP\CLIRequest;
use CodeIgniter\HTTP\IncomingRequest;
use CodeIgniter\HTTP\RequestInterface;
use CodeIgniter\HTTP\ResponseInterface;
use Psr\Log\LoggerInterface;
use App\Exceptions\ApiException;
use Throwable;

/**
 * BaseController provides a convenient place for loading components
 * and performing functions that are needed by all your controllers.
 *
 * Extend this class in any new controllers:
 * ```
 *     class Home extends BaseController
 * ```
 *
 * For security, be sure to declare any new methods as protected or private.
 */
abstract class BaseController extends Controller
{
    /**
     * Be sure to declare properties for any property fetch you initialized.
     * The creation of dynamic property is deprecated in PHP 8.2.
     */

    // protected $session;

    /**
     * @param CLIRequest|IncomingRequest $request
     *
     * @return void
     */
    public function initController(RequestInterface $request, ResponseInterface $response, LoggerInterface $logger)
    {
        // Load here all helpers you want to be available in your controllers that extend BaseController.
        // Caution: Do not put the this below the parent::initController() call below.
        // $this->helpers = ['form', 'url'];

        // Caution: Do not edit this line.
        parent::initController($request, $response, $logger);

        // Preload any models, libraries, etc, here.
        // $this->session = service('session');
    }

    protected function api(callable $callback): ResponseInterface
    {
        try {
            return $callback();
        } catch (ApiException $exception) {
            return $this->response
                ->setStatusCode($exception->statusCode)
                ->setJSON([
                    'error' => $exception->getMessage(),
                    ...($exception->fields === [] ? [] : ['fields' => $exception->fields]),
                ]);
        } catch (Throwable $exception) {
            log_message('error', 'Unhandled API exception: {exception}', ['exception' => $exception]);

            return $this->response
                ->setStatusCode(500)
                ->setJSON(['error' => 'Erreur interne.']);
        }
    }

    protected function jsonBody(): array
    {
        $body = $this->request->getJSON(true);
        if (! is_array($body)) {
            throw new ApiException(400, 'Requête JSON invalide.');
        }

        return $body;
    }

    protected function rejectUnknownFields(array $data, array $allowed): void
    {
        $unknown = array_diff(array_keys($data), $allowed);
        if ($unknown !== []) {
            throw new ApiException(400, 'Données invalides.');
        }
    }
}
