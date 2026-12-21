<?php

namespace App\Controllers\Api;

use App\Controllers\BaseController;
use App\Exceptions\ApiException;
use App\Models\AdminModel;
use App\Models\BookingModel;
use App\Services\BookingEmailService;
use App\Services\GoogleCalendarService;
use App\Services\ReservationService;
use CodeIgniter\HTTP\ResponseInterface;
use Throwable;

class AdminController extends BaseController
{
    private const PAGE_SIZE = 10;

    public function bookings(): ResponseInterface
    {
        return $this->api(function (): ResponseInterface {
            $status = $this->request->getGet('status');
            $date = $this->request->getGet('date');
            $sortBy = $this->request->getGet('sortBy') ?? 'received';
            $query = $this->request->getGet('q');
            $page = filter_var($this->request->getGet('page') ?? '1', FILTER_VALIDATE_INT);

            if (($status !== null && ! in_array($status, ['pending', 'confirmed', 'cancelled'], true))
                || ($date !== null && (! is_string($date) || ! preg_match('/\A\d{4}-\d{2}-\d{2}\z/', $date)
                    || ! $this->isRealDate($date)))
                || ! is_string($sortBy) || ! in_array($sortBy, ['received', 'appointment'], true)
                || ($query !== null && (! is_string($query) || mb_strlen($query) > 100))
                || $page === false || $page < 1) {
                throw new ApiException(400, 'Paramètres invalides.');
            }

            $totalQuery = $this->filteredBookings($status, $date, $query);
            $total = $totalQuery->countAllResults();
            $rowsQuery = $this->filteredBookings($status, $date, $query);
            if ($sortBy === 'received') {
                $rowsQuery->orderBy('created_at', 'ASC')
                    ->orderBy('date', 'ASC')
                    ->orderBy('start', 'ASC');
            } else {
                $rowsQuery->orderBy('date', 'ASC')
                    ->orderBy('start', 'ASC')
                    ->orderBy('created_at', 'ASC');
            }
            $rows = $rowsQuery
                ->limit(self::PAGE_SIZE, ($page - 1) * self::PAGE_SIZE)
                ->get()
                ->getResultArray();

            return $this->response->setJSON([
                'items' => array_map($this->mapBooking(...), $rows),
                'total' => $total,
                'page' => $page,
                'pages' => max(1, (int) ceil($total / self::PAGE_SIZE)),
            ]);
        });
    }

    public function calendar(): ResponseInterface
    {
        return $this->api(function (): ResponseInterface {
            $from = $this->request->getGet('from');
            $to = $this->request->getGet('to');

            if (! is_string($from) || ! $this->isRealDate($from)
                || ! is_string($to) || ! $this->isRealDate($to)) {
                throw new ApiException(400, 'Période invalide.');
            }

            $start = \DateTimeImmutable::createFromFormat('!Y-m-d', $from);
            $end = \DateTimeImmutable::createFromFormat('!Y-m-d', $to);
            if ($start === false || $end === false || $end < $start
                || $start->diff($end)->days > 41) {
                throw new ApiException(400, 'La période doit contenir au maximum 42 jours.');
            }

            $rows = (new BookingModel())
                ->where('date >=', $from)
                ->where('date <=', $to)
                ->orderBy('date')
                ->orderBy('start')
                ->findAll();

            return $this->response->setJSON([
                'items' => array_map($this->mapBooking(...), $rows),
            ]);
        });
    }

    public function googleCalendarStatus(): ResponseInterface
    {
        return $this->api(fn (): ResponseInterface => $this->response->setJSON(
            (new GoogleCalendarService())->status(),
        ));
    }

    public function googleCalendarConnect(): ResponseInterface
    {
        return $this->api(function (): ResponseInterface {
            $googleCalendar = new GoogleCalendarService();
            if (! $googleCalendar->isConfigured()) {
                throw new ApiException(409, 'Google Calendar n’est pas configuré sur le serveur.');
            }

            return $this->response->setJSON([
                'url' => $googleCalendar->authorizationUrl((int) session()->get('admin_id')),
            ]);
        });
    }

    public function googleCalendarCallback(): ResponseInterface
    {
        $frontendUrl = rtrim((string) env('FRONTEND_URL', config('App')->baseURL), '/');
        try {
            $state = $this->request->getGet('state');
            if (! is_string($state)) {
                throw new \RuntimeException('Google Calendar callback is missing its state.');
            }
            $adminId = (new GoogleCalendarService())->completeAuthorization(
                $state,
                $this->request->getGet('code'),
                $this->request->getGet('error'),
            );
            $admin = (new AdminModel())->find($adminId);
            (new ReservationService())->audit(
                $admin['email'] ?? null,
                'google_calendar_connected',
                '#' . $adminId,
                $this->request->getIPAddress(),
            );

            return redirect()->to($frontendUrl . '/admin?googleCalendar=connected');
        } catch (Throwable $exception) {
            log_message('error', 'Google Calendar connection failed: {exception}', ['exception' => $exception]);

            return redirect()->to($frontendUrl . '/admin?googleCalendar=error');
        }
    }

    public function googleCalendarDisconnect(): ResponseInterface
    {
        return $this->api(function (): ResponseInterface {
            (new GoogleCalendarService())->disconnect();
            $this->auditAdmin('google_calendar_disconnected', '');

            return $this->response->setJSON(['ok' => true]);
        });
    }

    public function syncBookingCalendar(string $id): ResponseInterface
    {
        return $this->api(function () use ($id): ResponseInterface {
            $booking = (new BookingModel())->find((int) $id);
            if ($booking === null) {
                throw new ApiException(404, 'Réservation introuvable.');
            }
            $googleCalendar = new GoogleCalendarService();
            if (! $googleCalendar->isConnected()) {
                throw new ApiException(409, 'Connectez d’abord un calendrier Google.');
            }
            $googleCalendar->syncBooking($booking);
            $this->auditAdmin('booking_calendar_synced', '#' . $id);

            return $this->response->setJSON(['ok' => true]);
        });
    }

    public function updateBooking(string $id): ResponseInterface
    {
        return $this->api(function () use ($id): ResponseInterface {
            $input = $this->jsonBody();
            $this->rejectUnknownFields($input, ['status', 'sendEmail', 'message']);
            $status = $input['status'] ?? null;
            if (! is_string($status) || ! in_array($status, ['pending', 'confirmed', 'cancelled'], true)) {
                throw new ApiException(400, 'Statut invalide.');
            }
            if (($status === 'pending' && (array_key_exists('sendEmail', $input) || array_key_exists('message', $input)))
                || ($status === 'confirmed' && array_key_exists('message', $input))) {
                throw new ApiException(400, "Options d'annulation invalides.");
            }

            $sendEmail = $input['sendEmail'] ?? ($status === 'confirmed');
            $cancellationMessage = $input['message'] ?? '';
            if (! is_bool($sendEmail) || ! is_string($cancellationMessage)
                || mb_strlen($cancellationMessage) > 500) {
                throw new ApiException(400, "Options d'annulation invalides.");
            }
            $cancellationMessage = trim($cancellationMessage);

            $bookings = new BookingModel();
            $booking = $bookings->find((int) $id);
            if ($booking === null) {
                throw new ApiException(404, 'Réservation introuvable.');
            }
            $wasCancelled = $booking['status'] === 'cancelled';

            try {
                $bookings->update((int) $id, ['status' => $status]);
            } catch (Throwable $exception) {
                if (str_contains($exception->getMessage(), 'booking_overlap')
                    || str_contains($exception->getMessage(), 'uniq_active_slot')) {
                    throw new ApiException(409, "Ce créneau n'est plus disponible.");
                }
                throw $exception;
            }

            $reservations = new ReservationService();
            $reservations->audit(
                (string) session()->get('admin_email'),
                'booking_' . $status,
                '#' . $id,
                $this->request->getIPAddress(),
            );
            $response = ['ok' => true];
            if ($status === 'confirmed' && $sendEmail) {
                $response['emailSent'] = $this->sendConfirmation($booking);
            } elseif ($status === 'cancelled' && ! $wasCancelled && $sendEmail) {
                $response['emailSent'] = (new BookingEmailService())->sendCancellationNotification(
                    $booking,
                    $cancellationMessage,
                );
            }
            $booking['status'] = $status;
            $response['calendarSynced'] = $this->syncCalendar($booking);

            return $this->response->setJSON($response);
        });
    }

    public function rescheduleBooking(string $id): ResponseInterface
    {
        return $this->api(function () use ($id): ResponseInterface {
            $input = $this->jsonBody();
            $this->rejectUnknownFields($input, ['date', 'start', 'sendEmail']);
            $date = $input['date'] ?? null;
            $start = $input['start'] ?? null;
            $sendEmail = $input['sendEmail'] ?? null;
            if (! is_string($date) || ! $this->isRealDate($date)
                || ! is_string($start) || ! preg_match('/\A(?:[01]\d|2[0-3]):[0-5]\d\z/', $start)
                || ($sendEmail !== null && ! is_bool($sendEmail))) {
                throw new ApiException(400, 'Date, heure ou option d’envoi invalide.');
            }

            $bookings = new BookingModel();
            $booking = $bookings->find((int) $id);
            if ($booking === null) {
                throw new ApiException(404, 'Réservation introuvable.');
            }
            if ($booking['status'] === 'cancelled') {
                throw new ApiException(409, 'Une réservation annulée ne peut pas être déplacée.');
            }
            if ($booking['date'] === $date && $booking['start'] === $start) {
                throw new ApiException(400, 'Choisissez un autre créneau.');
            }

            $reservations = new ReservationService();
            if (! in_array($start, $reservations->slots($date, (int) $booking['duration'], null, (int) $id), true)) {
                throw new ApiException(409, "Ce créneau n'est pas disponible.");
            }

            try {
                if (! $bookings->update((int) $id, ['date' => $date, 'start' => $start])) {
                    throw new \RuntimeException('Unable to reschedule the booking.');
                }
            } catch (Throwable $exception) {
                if (str_contains($exception->getMessage(), 'booking_overlap')
                    || str_contains($exception->getMessage(), 'uniq_active_slot')) {
                    throw new ApiException(409, "Ce créneau n'est plus disponible.");
                }
                throw $exception;
            }

            $booking['date'] = $date;
            $booking['start'] = $start;
            $response = ['ok' => true];
            if ($booking['status'] === 'confirmed' && ($sendEmail ?? true)) {
                $response['emailSent'] = $this->sendConfirmation(
                    $booking,
                    'Votre rendez-vous a été déplacé',
                    'Votre rendez-vous a été déplacé.',
                );
            }
            $response['calendarSynced'] = $this->syncCalendar($booking);
            $reservations->audit(
                (string) session()->get('admin_email'),
                'booking_rescheduled_by_admin',
                '#' . $id . ' ' . $date . ' ' . $start,
                $this->request->getIPAddress(),
            );

            return $this->response->setJSON($response);
        });
    }

    public function deleteBooking(string $id): ResponseInterface
    {
        return $this->api(function () use ($id): ResponseInterface {
            $booking = new BookingModel();
            $record = $booking->find((int) $id);
            if ($record === null) {
                throw new ApiException(404, 'Réservation introuvable.');
            }
            $record['status'] = 'cancelled';
            if ($this->syncCalendar($record) === false) {
                throw new ApiException(502, 'Suppression impossible dans Google Calendar. Réessayez avant de supprimer la réservation.');
            }
            $booking->delete((int) $id);

            $this->auditAdmin('booking_deleted', '#' . $id);

            return $this->response->setJSON(['ok' => true]);
        });
    }

    public function availability(): ResponseInterface
    {
        return $this->api(fn (): ResponseInterface => $this->response->setJSON(
            (new ReservationService())->availability(),
        ));
    }

    public function updateAvailability(): ResponseInterface
    {
        return $this->api(function (): ResponseInterface {
            $availability = $this->validateAvailability($this->jsonBody());
            $reservations = new ReservationService();
            $reservations->saveAvailability($availability);
            $this->auditAdmin('availability_updated', '');

            return $this->response->setJSON($availability);
        });
    }

    public function exportCsv(): ResponseInterface
    {
        return $this->api(function (): ResponseInterface {
            $rows = (new BookingModel())->orderBy('date')->orderBy('start')->findAll();
            $headers = ['id', 'date', 'heure', 'durée', 'statut', 'prénom', 'nom', 'email', 'téléphone', 'message'];
            $lines = [implode(',', array_map($this->csvCell(...), $headers))];
            foreach ($rows as $booking) {
                $lines[] = implode(',', array_map($this->csvCell(...), [
                    $booking['id'],
                    $booking['date'],
                    $booking['start'],
                    $booking['duration'],
                    $booking['status'],
                    $booking['first_name'],
                    $booking['last_name'],
                    $booking['email'],
                    $booking['phone'],
                    $booking['message'],
                ]));
            }

            $this->auditAdmin('export_csv', count($rows) . ' lignes');

            return $this->response
                ->setHeader('Content-Type', 'text/csv; charset=utf-8')
                ->setHeader('Content-Disposition', 'attachment; filename="reservations.csv"')
                ->setBody("\xEF\xBB\xBF" . implode("\n", $lines));
        });
    }

    private function filteredBookings(?string $status, ?string $date, ?string $query)
    {
        $builder = db_connect()->table('bookings');
        if ($status !== null) {
            $builder->where('status', $status);
        }
        if ($date !== null) {
            $localStart = new \DateTimeImmutable(
                $date . ' 00:00:00',
                new \DateTimeZone(config('App')->appTimezone),
            );
            $utc = new \DateTimeZone('UTC');
            $builder->where('created_at >=', $localStart->setTimezone($utc)->format('Y-m-d H:i:s'))
                ->where('created_at <', $localStart->modify('+1 day')->setTimezone($utc)->format('Y-m-d H:i:s'));
        }
        if ($query !== null && $query !== '') {
            $builder->groupStart()
                ->like('first_name', $query, 'both', null, true)
                ->orLike('last_name', $query, 'both', null, true)
                ->orLike('email', $query, 'both', null, true)
                ->groupEnd();
        }

        return $builder;
    }

    private function mapBooking(array $booking): array
    {
        return [
            'id' => (int) $booking['id'],
            'date' => $booking['date'],
            'start' => $booking['start'],
            'duration' => (int) $booking['duration'],
            'status' => $booking['status'],
            'firstName' => $booking['first_name'],
            'lastName' => $booking['last_name'],
            'email' => $booking['email'],
            'phone' => $booking['phone'],
            'message' => $booking['message'],
            'createdAt' => $booking['created_at'],
        ];
    }

    private function validateAvailability(array $input): array
    {
        $this->rejectUnknownFields($input, ['slotMinutes', 'minNoticeHours', 'maxDaysAhead', 'closedDates', 'days']);
        $errors = [];
        $slot = filter_var($input['slotMinutes'] ?? null, FILTER_VALIDATE_INT);
        $notice = filter_var($input['minNoticeHours'] ?? null, FILTER_VALIDATE_INT);
        $maxDays = filter_var($input['maxDaysAhead'] ?? null, FILTER_VALIDATE_INT);
        if ($slot === false || ! in_array($slot, [15, 30, 60], true)) {
            $errors['slotMinutes'][] = 'Pas de créneaux invalide.';
        }
        if ($notice === false || $notice < 0 || $notice > 168) {
            $errors['minNoticeHours'][] = 'Délai invalide.';
        }
        if ($maxDays === false || $maxDays < 1 || $maxDays > 365) {
            $errors['maxDaysAhead'][] = 'Période invalide.';
        }

        $closedDates = $input['closedDates'] ?? null;
        if (! is_array($closedDates) || count($closedDates) > 366) {
            $errors['closedDates'][] = 'Liste de dates invalide.';
            $closedDates = [];
        } else {
            foreach ($closedDates as $date) {
                if (! is_string($date) || ! $this->isRealDate($date)) {
                    $errors['closedDates'][] = 'Date de fermeture invalide.';
                    break;
                }
            }
        }

        $days = $input['days'] ?? null;
        if (! is_array($days) || array_diff(array_keys($days), ['0', '1', '2', '3', '4', '5', '6']) !== []) {
            $errors['days'][] = 'Horaires invalides.';
            $days = [];
        } else {
            foreach ($days as $weekday => $hours) {
                if (! is_array($hours) || array_diff(array_keys($hours), ['open', 'close']) !== []
                    || ! isset($hours['open'], $hours['close'])
                    || ! is_string($hours['open']) || ! is_string($hours['close'])
                    || ! preg_match('/\A(?:[01]\d|2[0-3]):[0-5]\d\z/', $hours['open'])
                    || ! preg_match('/\A(?:[01]\d|2[0-3]):[0-5]\d\z/', $hours['close'])
                    || $hours['open'] >= $hours['close']) {
                    $errors['days'][] = 'Plage horaire invalide.';
                    break;
                }
            }
        }

        if ($errors !== []) {
            throw new ApiException(400, 'Données invalides.', $errors);
        }

        ksort($closedDates);

        return [
            'slotMinutes' => $slot,
            'minNoticeHours' => $notice,
            'maxDaysAhead' => $maxDays,
            'closedDates' => array_values(array_unique($closedDates)),
            'days' => $days,
        ];
    }

    private function isRealDate(string $date): bool
    {
        if (! preg_match('/\A\d{4}-\d{2}-\d{2}\z/', $date)) {
            return false;
        }
        $parsed = \DateTimeImmutable::createFromFormat('!Y-m-d', $date);

        return $parsed !== false && $parsed->format('Y-m-d') === $date;
    }

    private function csvCell(mixed $value): string
    {
        $value = (string) ($value ?? '');
        if (preg_match('/\A[=+\-@\t\r]/', $value)) {
            $value = "'" . $value;
        }

        return '"' . str_replace('"', '""', $value) . '"';
    }

    private function auditAdmin(string $action, string $detail): void
    {
        (new ReservationService())->audit(
            (string) session()->get('admin_email'),
            $action,
            $detail,
            $this->request->getIPAddress(),
        );
    }

    private function syncCalendar(array $booking): ?bool
    {
        $googleCalendar = new GoogleCalendarService();
        if (! $googleCalendar->isConnected()) {
            return null;
        }

        try {
            $googleCalendar->syncBooking($booking);

            return true;
        } catch (Throwable $exception) {
            log_message('error', 'Google Calendar appointment synchronization failed: {exception}', [
                'exception' => $exception,
            ]);

            return false;
        }
    }

    private function sendConfirmation(
        array $booking,
        string $subject = 'Votre rendez-vous est confirmé',
        string $message = 'Votre rendez-vous est confirmé.',
    ): bool
    {
        $token = bin2hex(random_bytes(32));
        $bookings = new BookingModel();
        $previousTokenHash = $booking['cancel_token_hash'];
        if (! $bookings->update((int) $booking['id'], ['cancel_token_hash' => hash('sha256', $token)])) {
            throw new \RuntimeException('Unable to generate a new booking management link.');
        }

        $emailSent = (new BookingEmailService())->sendNotification(
            [
                'email' => $booking['email'],
                'firstName' => $booking['first_name'],
                'date' => $booking['date'],
                'start' => $booking['start'],
                'duration' => (int) $booking['duration'],
            ],
            $token,
            $subject,
            $message,
        );
        if (! $emailSent && ! $bookings->update((int) $booking['id'], ['cancel_token_hash' => $previousTokenHash])) {
            throw new \RuntimeException('Unable to restore the previous booking management link.');
        }

        return $emailSent;
    }
}
