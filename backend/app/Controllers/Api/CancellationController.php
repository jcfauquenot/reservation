<?php

namespace App\Controllers\Api;

use App\Controllers\BaseController;
use App\Exceptions\ApiException;
use App\Models\BookingModel;
use App\Services\GoogleCalendarService;
use App\Services\ReservationService;
use CodeIgniter\HTTP\ResponseInterface;
use Throwable;

class CancellationController extends BaseController
{
    public function show(string $token): ResponseInterface
    {
        return $this->api(function () use ($token): ResponseInterface {
            $booking = (new ReservationService())->findByCancelToken($token);
            if ($booking === null) {
                throw new ApiException(404, 'Lien invalide ou expiré.');
            }

            return $this->response->setJSON([
                'date' => $booking['date'],
                'start' => $booking['start'],
                'duration' => (int) $booking['duration'],
                'status' => $booking['status'],
            ]);
        });
    }

    public function cancel(string $token): ResponseInterface
    {
        return $this->api(function () use ($token): ResponseInterface {
            $reservations = new ReservationService();
            $booking = $reservations->findByCancelToken($token);
            if ($booking === null || $booking['status'] === 'cancelled') {
                throw new ApiException(404, 'Lien invalide ou déjà utilisé.');
            }

            (new BookingModel())->update($booking['id'], ['status' => 'cancelled']);
            $booking['status'] = 'cancelled';
            $calendarSynced = $this->syncCalendar($booking);
            $reservations->audit(
                'public',
                'booking_cancelled_by_client',
                '#' . $booking['id'],
                $this->request->getIPAddress(),
            );

            return $this->response->setJSON(['ok' => true, 'calendarSynced' => $calendarSynced]);
        });
    }

    public function reschedule(string $token): ResponseInterface
    {
        return $this->api(function () use ($token): ResponseInterface {
            $input = $this->jsonBody();
            $this->rejectUnknownFields($input, ['date', 'start']);
            $date = $input['date'] ?? null;
            $start = $input['start'] ?? null;
            if (! is_string($date) || ! $this->isRealDate($date)
                || ! is_string($start) || ! preg_match('/\A(?:[01]\d|2[0-3]):[0-5]\d\z/', $start)) {
                throw new ApiException(400, 'Date ou heure invalide.');
            }

            $reservations = new ReservationService();
            $booking = $reservations->findByCancelToken($token);
            if ($booking === null || $booking['status'] === 'cancelled') {
                throw new ApiException(404, 'Lien invalide ou rendez-vous déjà annulé.');
            }
            if ($booking['date'] === $date && $booking['start'] === $start) {
                throw new ApiException(400, 'Choisissez un autre créneau.');
            }

            if (! in_array($start, $reservations->slots($date, (int) $booking['duration']), true)) {
                throw new ApiException(409, "Ce créneau n'est plus disponible.");
            }

            try {
                if (! (new BookingModel())->update((int) $booking['id'], [
                    'date' => $date,
                    'start' => $start,
                    'status' => 'pending',
                    'created_at' => gmdate('Y-m-d H:i:s'),
                ])) {
                    throw new \RuntimeException('Unable to update the booking time.');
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
            $booking['status'] = 'pending';
            $calendarSynced = $this->syncCalendar($booking);

            $reservations->audit(
                'public',
                'booking_rescheduled_by_client',
                '#' . $booking['id'] . ' ' . $date . ' ' . $start,
                $this->request->getIPAddress(),
            );

            return $this->response->setJSON([
                'ok' => true,
                'date' => $date,
                'start' => $start,
                'status' => 'pending',
                'calendarSynced' => $calendarSynced,
            ]);
        });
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

    private function isRealDate(string $date): bool
    {
        if (! preg_match('/\A\d{4}-\d{2}-\d{2}\z/', $date)) {
            return false;
        }
        $parsed = \DateTimeImmutable::createFromFormat('!Y-m-d', $date);

        return $parsed !== false && $parsed->format('Y-m-d') === $date;
    }
}
