<?php

namespace App\Controllers\Api;

use App\Controllers\BaseController;
use App\Exceptions\ApiException;
use App\Models\AdminModel;
use App\Services\ReservationService;
use CodeIgniter\HTTP\ResponseInterface;

class AuthController extends BaseController
{
    private const DUMMY_HASH = '$2y$12$vzw8vWbaNMm5FZi5YksTI.twr4Xtm.U5vaMJ8oIYo05kHc8AsnNcO';
    private const MAX_ATTEMPTS = 5;
    private const LOCK_SECONDS = 900;

    public function login(): ResponseInterface
    {
        return $this->api(function (): ResponseInterface {
            $input = $this->jsonBody();
            $this->rejectUnknownFields($input, ['email', 'password']);
            $email = $input['email'] ?? null;
            $password = $input['password'] ?? null;
            if (! is_string($email) || ! is_string($password)
                || mb_strlen(trim($email)) > 100 || mb_strlen($password) > 200
                || filter_var(trim($email), FILTER_VALIDATE_EMAIL) === false
                || $password === '') {
                throw new ApiException(400, 'Identifiants invalides.');
            }

            $email = mb_strtolower(trim($email));
            $admins = new AdminModel();
            $admin = $admins->where('email', $email)->first();
            $now = time();
            $hash = $admin['password_hash'] ?? self::DUMMY_HASH;
            $passwordMatches = password_verify($password, $hash);
            $locked = $admin !== null && (int) $admin['locked_until'] > $now;

            $reservations = new ReservationService();
            if ($admin === null || ! $passwordMatches || $locked) {
                if ($admin !== null) {
                    if ($locked) {
                        $reservations->audit($email, 'login_locked', '', $this->request->getIPAddress());
                    } else {
                        $attempts = (int) $admin['failed_attempts'] + 1;
                        $admins->update($admin['id'], [
                            'failed_attempts' => $attempts >= self::MAX_ATTEMPTS ? 0 : $attempts,
                            'locked_until' => $attempts >= self::MAX_ATTEMPTS ? $now + self::LOCK_SECONDS : 0,
                        ]);
                        $reservations->audit($email, 'login_failed', '', $this->request->getIPAddress());
                    }
                } else {
                    $reservations->audit($email, 'login_failed', '', $this->request->getIPAddress());
                }

                throw new ApiException(401, 'Identifiants incorrects.');
            }

            $admins->update($admin['id'], ['failed_attempts' => 0, 'locked_until' => 0]);
            $session = session();
            $session->regenerate(true);
            $session->set([
                'admin_id' => (int) $admin['id'],
                'admin_email' => $admin['email'],
                'role' => 'admin',
            ]);
            $reservations->audit($email, 'login_ok', '', $this->request->getIPAddress());

            return $this->response->setJSON(['email' => $admin['email']]);
        });
    }

    public function logout(): ResponseInterface
    {
        session()->destroy();

        return $this->response->setJSON(['ok' => true]);
    }

    public function me(): ResponseInterface
    {
        $session = session();
        $adminId = $session->get('admin_id');
        $admin = is_numeric($adminId) ? (new AdminModel())->find((int) $adminId) : null;

        if ($admin === null || $session->get('role') !== 'admin') {
            return $this->response->setStatusCode(401)->setJSON(['error' => 'Non authentifié.']);
        }

        return $this->response->setJSON(['email' => $admin['email']]);
    }
}
