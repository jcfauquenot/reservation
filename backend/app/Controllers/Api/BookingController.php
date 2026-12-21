<?php

namespace App\Controllers\Api;

use App\Controllers\BaseController;
use App\Exceptions\ApiException;
use App\Services\BookingEmailService;
use App\Services\ReservationService;
use CodeIgniter\HTTP\ResponseInterface;

class BookingController extends BaseController
{
    private ReservationService $reservations;

    public function __construct()
    {
        $this->reservations = new ReservationService();
    }

    public function config(): ResponseInterface
    {
        return $this->api(function (): ResponseInterface {
            $availability = $this->reservations->availability();

            return $this->response->setJSON([
                'services' => ReservationService::SERVICES,
                'openWeekdays' => $this->reservations->openWeekdays(),
                'closedDates' => $availability['closedDates'],
                'maxDaysAhead' => $availability['maxDaysAhead'],
            ]);
        });
    }

    public function slots(): ResponseInterface
    {
        return $this->api(function (): ResponseInterface {
            $date = $this->request->getGet('date');
            $duration = filter_var($this->request->getGet('duration'), FILTER_VALIDATE_INT);
            if (! is_string($date) || ! preg_match('/\A\d{4}-\d{2}-\d{2}\z/', $date) || $duration === false
                || ! in_array($duration, [30, 60], true)) {
                throw new ApiException(400, 'Paramètres invalides.');
            }

            return $this->response->setJSON([
                'date' => $date,
                'slots' => $this->reservations->slots($date, $duration),
            ]);
        });
    }

    public function create(): ResponseInterface
    {
        return $this->api(function (): ResponseInterface {
            $input = $this->jsonBody();
            if (isset($input['website']) && is_string($input['website']) && $input['website'] !== '') {
                $this->reservations->audit('bot', 'honeypot', '', $this->request->getIPAddress());

                return $this->response->setStatusCode(201)->setJSON(['ok' => true]);
            }

            $data = $this->validateBooking($input);
            $booking = $this->reservations->create($data);
            $cancelUrl = rtrim((string) env('FRONTEND_URL', 'http://localhost:5173'), '/')
                . '/annuler/' . $booking['token'];
            $emailSent = (new BookingEmailService())->sendNotification(
                [
                    ...$data,
                    'firstName' => $data['firstName'],
                ],
                $booking['token'],
                'Votre demande de réservation',
                'Nous avons bien reçu votre demande. Elle sera confirmée prochainement.',
            );
            $this->reservations->audit(
                'public',
                'booking_created',
                "#{$booking['id']} {$data['date']} {$data['start']}",
                $this->request->getIPAddress(),
            );

            return $this->response->setStatusCode(201)->setJSON([
                'ok' => true,
                'id' => $booking['id'],
                'date' => $data['date'],
                'start' => $data['start'],
                'duration' => $data['duration'],
                'emailSent' => $emailSent,
                ...(ENVIRONMENT === 'production' ? [] : ['cancelUrl' => $cancelUrl]),
            ]);
        });
    }

    private function validateBooking(array $input): array
    {
        $this->rejectUnknownFields($input, [
            'date', 'start', 'duration', 'firstName', 'lastName', 'email',
            'phone', 'message', 'consent', 'website',
        ]);

        $errors = [];
        $date = $input['date'] ?? null;
        if (! is_string($date) || ! preg_match('/\A\d{4}-\d{2}-\d{2}\z/', $date)
            || ! $this->isRealDate($date)) {
            $errors['date'][] = 'Date invalide.';
        }

        $start = $input['start'] ?? null;
        if (! is_string($start) || ! preg_match('/\A(?:[01]\d|2[0-3]):[0-5]\d\z/', $start)) {
            $errors['start'][] = 'Heure invalide.';
        }

        $duration = $input['duration'] ?? null;
        if (! is_int($duration) || ! in_array($duration, [30, 60], true)) {
            $errors['duration'][] = 'Durée invalide.';
        }

        $firstName = $this->cleanText($input['firstName'] ?? null);
        $lastName = $this->cleanText($input['lastName'] ?? null);
        foreach (['firstName' => $firstName, 'lastName' => $lastName] as $field => $name) {
            if ($name === null || mb_strlen($name) < 2 || mb_strlen($name) > 50
                || ! preg_match("/\\A\\p{L}[\\p{L} '’\\-]*\\z/u", $name)) {
                $errors[$field][] = 'Nom invalide.';
            }
        }

        $email = $input['email'] ?? null;
        if (! is_string($email) || mb_strlen(trim($email)) > 100
            || filter_var(trim($email), FILTER_VALIDATE_EMAIL) === false) {
            $errors['email'][] = 'Adresse email invalide.';
        } else {
            $email = mb_strtolower(trim($email));
        }

        $phone = $input['phone'] ?? null;
        if (! is_string($phone)
            || ! preg_match('/\A(?:(?:\+|00)33|0)\s*[1-9](?:[\s.-]*\d{2}){4}\z/', trim($phone))) {
            $errors['phone'][] = 'Numéro français invalide.';
        } else {
            $phone = trim($phone);
        }

        $message = $this->cleanText($input['message'] ?? '');
        if ($message === null || mb_strlen($message) > 500) {
            $errors['message'][] = '500 caractères maximum.';
        }

        if (($input['consent'] ?? null) !== true) {
            $errors['consent'][] = 'Consentement obligatoire.';
        }
        if (isset($input['website']) && (! is_string($input['website']) || mb_strlen($input['website']) > 200)) {
            $errors['website'][] = 'Donnée invalide.';
        }

        if ($errors !== []) {
            throw new ApiException(400, 'Données invalides.', $errors);
        }

        return [
            'date' => $date,
            'start' => $start,
            'duration' => $duration,
            'firstName' => $firstName,
            'lastName' => $lastName,
            'email' => $email,
            'phone' => $phone,
            'message' => $message,
        ];
    }

    private function cleanText(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $clean = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F<>]/u', '', $value);

        return trim($clean ?? '');
    }

    private function isRealDate(string $date): bool
    {
        $parsed = \DateTimeImmutable::createFromFormat('!Y-m-d', $date);

        return $parsed !== false && $parsed->format('Y-m-d') === $date;
    }

}
