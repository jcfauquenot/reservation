<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\AuditLogModel;
use App\Models\BookingModel;
use App\Models\SettingsModel;
use CodeIgniter\Database\BaseConnection;
use DateTimeImmutable;
use Throwable;

class ReservationService
{
    public const SERVICES = [
        ['duration' => 30, 'label' => 'Rendez-vous 30 min'],
        ['duration' => 60, 'label' => 'Rendez-vous 60 min'],
    ];

    private BaseConnection $db;
    private BookingModel $bookings;
    private SettingsModel $settings;

    public function __construct()
    {
        $this->db = db_connect();
        $this->bookings = new BookingModel();
        $this->settings = new SettingsModel();
    }

    public function availability(): array
    {
        $setting = $this->settings->find('availability');
        if ($setting === null) {
            throw new \RuntimeException('Availability settings have not been initialized.');
        }

        $availability = json_decode($setting['value'], true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($availability)) {
            throw new \RuntimeException('Availability settings are invalid.');
        }

        return $availability;
    }

    public function saveAvailability(array $availability): void
    {
        $this->settings->update('availability', ['value' => json_encode($availability, JSON_THROW_ON_ERROR)]);
    }

    public function openWeekdays(): array
    {
        $availability = $this->availability();

        return array_map('intval', array_keys($availability['days']));
    }

    public function slots(
        string $date,
        int $duration,
        ?DateTimeImmutable $now = null,
        ?int $ignoreBookingId = null,
    ): array
    {
        if (! in_array($duration, [30, 60], true) || ! $this->isRealDate($date)) {
            return [];
        }

        $now ??= new DateTimeImmutable();
        $availability = $this->availability();
        if (in_array($date, $availability['closedDates'], true)) {
            return [];
        }

        $dayDate = new DateTimeImmutable($date . ' 12:00:00');
        $latestDate = $now->modify('+' . (int) $availability['maxDaysAhead'] . ' days');
        if ($dayDate > $latestDate) {
            return [];
        }

        $weekday = $dayDate->format('w');
        $hours = $availability['days'][$weekday] ?? null;
        if (! is_array($hours)) {
            return [];
        }

        $bookingsQuery = $this->db->table('bookings')
            ->select('start, duration')
            ->where('date', $date)
            ->where('status !=', 'cancelled');
        if ($ignoreBookingId !== null) {
            $bookingsQuery->where('id !=', $ignoreBookingId);
        }
        $booked = $bookingsQuery->get()->getResultArray();
        $busy = array_map(
            static fn (array $booking): array => [
                self::toMinutes($booking['start']),
                self::toMinutes($booking['start']) + (int) $booking['duration'],
            ],
            $booked,
        );

        $startOfDay = self::toMinutes($hours['open']);
        $endOfDay = self::toMinutes($hours['close']);
        $step = (int) $availability['slotMinutes'];
        $minimumStart = $now->modify('+' . (int) $availability['minNoticeHours'] . ' hours');
        $slots = [];

        for ($minute = $startOfDay; $minute + $duration <= $endOfDay; $minute += $step) {
            $time = sprintf('%02d:%02d', intdiv($minute, 60), $minute % 60);
            if (new DateTimeImmutable($date . ' ' . $time) < $minimumStart) {
                continue;
            }

            $end = $minute + $duration;
            $overlaps = array_filter(
                $busy,
                static fn (array $interval): bool => $minute < $interval[1] && $end > $interval[0],
            );
            if ($overlaps === []) {
                $slots[] = $time;
            }
        }

        return $slots;
    }

    public function create(array $data): array
    {
        $this->db->transBegin();

        try {
            if (! in_array($data['start'], $this->slots($data['date'], $data['duration']), true)) {
                throw new ApiException(409, "Ce créneau n'est plus disponible.");
            }

            $token = bin2hex(random_bytes(32));
            $this->bookings->insert([
                'date' => $data['date'],
                'start' => $data['start'],
                'duration' => $data['duration'],
                'first_name' => $data['firstName'],
                'last_name' => $data['lastName'],
                'email' => $data['email'],
                'phone' => $data['phone'],
                'message' => $data['message'],
                'cancel_token_hash' => hash('sha256', $token),
                'created_at' => gmdate('Y-m-d H:i:s'),
            ]);

            if ($this->db->transStatus() === false) {
                throw new \RuntimeException('Booking transaction failed.');
            }

            $id = (int) $this->bookings->getInsertID();
            $this->db->transCommit();

            return ['id' => $id, 'token' => $token];
        } catch (Throwable $exception) {
            $this->db->transRollback();
            if (str_contains($exception->getMessage(), 'booking_overlap')
                || str_contains($exception->getMessage(), 'uniq_active_slot')) {
                throw new ApiException(409, "Ce créneau n'est plus disponible.");
            }

            throw $exception;
        }
    }

    public function findByCancelToken(string $token): ?array
    {
        if (! preg_match('/\A[a-f0-9]{64}\z/i', $token)) {
            return null;
        }

        return $this->db->table('bookings')
            ->where('cancel_token_hash', hash('sha256', strtolower($token)))
            ->get()
            ->getRowArray();
    }

    public function audit(?string $actor, string $action, string $detail, string $ip): void
    {
        (new AuditLogModel())->record($actor, $action, $detail, $ip);
    }

    private function isRealDate(string $date): bool
    {
        $value = DateTimeImmutable::createFromFormat('!Y-m-d', $date);

        return $value !== false && $value->format('Y-m-d') === $date;
    }

    private static function toMinutes(string $time): int
    {
        [$hour, $minute] = array_map('intval', explode(':', $time));

        return $hour * 60 + $minute;
    }
}
