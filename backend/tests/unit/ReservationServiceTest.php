<?php

use App\Models\BookingModel;
use App\Services\ReservationService;
use CodeIgniter\Database\Exceptions\DatabaseException;
use CodeIgniter\Test\CIUnitTestCase;

/**
 * @internal
 */
final class ReservationServiceTest extends CIUnitTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        service('migrations')->latest();
    }

    public function testAvailabilityExcludesOverlappingReservations(): void
    {
        $date = '2026-01-05';
        $this->insertBooking($date, '10:00', 60);
        $service = new ReservationService();
        $slots = $service->slots($date, 30, new DateTimeImmutable($date . ' 08:00:00'));

        $this->assertNotContains('10:00', $slots);
        $this->assertNotContains('10:30', $slots);
        $this->assertContains('11:00', $slots);
    }

    public function testSlotsCanIgnoreBookingBeingRescheduled(): void
    {
        $date = (new DateTimeImmutable('2070-01-01'))
            ->modify('+' . random_int(0, 36000) . ' days');
        while ((int) $date->format('N') > 5) {
            $date = $date->modify('+1 day');
        }
        $date = $date->format('Y-m-d');
        $this->insertBooking($date, '10:00', 30);
        $bookingId = (int) db_connect()->insertID();
        $slots = (new ReservationService())->slots(
            $date,
            30,
            new DateTimeImmutable($date . ' 08:00:00'),
            $bookingId,
        );

        $this->assertContains('10:00', $slots);
    }

    public function testSqliteTriggerRejectsOverlappingInsert(): void
    {
        $this->insertBooking('2026-01-12', '10:00', 60);

        $this->expectException(DatabaseException::class);
        $this->insertBooking('2026-01-12', '10:30', 30);
    }

    public function testCreateStoresUtcTimestampExplicitly(): void
    {
        $date = new DateTimeImmutable('+7 days');
        while ((int) $date->format('N') > 5) {
            $date = $date->modify('+1 day');
        }

        $booking = (new ReservationService())->create([
            'date' => $date->format('Y-m-d'),
            'start' => '10:00',
            'duration' => 30,
            'firstName' => 'Test',
            'lastName' => 'Client',
            'email' => 'client@example.com',
            'phone' => '0612345678',
            'message' => '',
        ]);
        $storedBooking = db_connect()->table('bookings')->where('id', $booking['id'])->get()->getRowArray();

        $this->assertIsArray($storedBooking);
        $this->assertMatchesRegularExpression('/\A\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\z/', $storedBooking['created_at']);
        $this->assertNotSame('CURRENT_TIMESTAMP', $storedBooking['created_at']);
    }

    public function testBookingModelPersistsExplicitCreatedAt(): void
    {
        $createdAt = '2026-12-18 18:00:00';
        $bookings = new BookingModel();
        $bookings->insert([
            'date' => '2027-01-15',
            'start' => '10:00',
            'duration' => 30,
            'first_name' => 'Test',
            'last_name' => 'Client',
            'email' => 'client@example.com',
            'phone' => '0612345678',
            'message' => '',
            'cancel_token_hash' => hash('sha256', 'created-at-regression'),
            'created_at' => $createdAt,
        ]);
        $storedBooking = db_connect()->table('bookings')
            ->where('id', $bookings->getInsertID())
            ->get()
            ->getRowArray();

        $this->assertIsArray($storedBooking);
        $this->assertSame($createdAt, $storedBooking['created_at']);
    }

    private function insertBooking(string $date, string $start, int $duration): void
    {
        db_connect()->table('bookings')->insert([
            'date' => $date,
            'start' => $start,
            'duration' => $duration,
            'first_name' => 'Jean',
            'last_name' => 'Dupont',
            'email' => 'jean@example.com',
            'phone' => '0612345678',
            'message' => '',
            'cancel_token_hash' => hash('sha256', $date . $start),
        ]);
    }
}
