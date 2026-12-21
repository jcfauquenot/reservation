<?php

use CodeIgniter\Test\CIUnitTestCase;
use CodeIgniter\Test\FeatureTestTrait;

/**
 * @internal
 */
final class AdminBookingFilterTest extends CIUnitTestCase
{
    use FeatureTestTrait;

    protected function setUp(): void
    {
        parent::setUp();
        service('migrations')->latest();

        $adminEmail = 'filter-admin-' . bin2hex(random_bytes(6)) . '@example.com';
        $db = db_connect();
        $db->table('admins')->insert([
            'email' => $adminEmail,
            'password_hash' => 'unused',
        ]);
        $adminId = (int) $db->insertID();

        $this->withSession([
            'admin_id' => $adminId,
            'admin_email' => $adminEmail,
            'role' => 'admin',
        ]);
    }

    public function testFiltersByLocalRequestDateAndConfirmedStatus(): void
    {
        $targetId = $this->insertBooking('confirmed', '2026-12-18 23:30:00', '12:00');
        $this->insertBooking('pending', '2026-12-19 10:00:00', '13:00');
        $this->insertBooking('confirmed', '2026-12-19 23:30:00', '14:00');

        $response = $this->get('/api/admin/bookings?status=confirmed&date=2026-12-19');

        $response->assertStatus(200);
        $payload = json_decode($response->getJSON(), true, 512, JSON_THROW_ON_ERROR);

        $this->assertSame(1, $payload['total']);
        $this->assertCount(1, $payload['items']);
        $this->assertSame($targetId, $payload['items'][0]['id']);
        $this->assertSame('confirmed', $payload['items'][0]['status']);
        $this->assertSame('2026-12-18 23:30:00', $payload['items'][0]['createdAt']);
    }

    public function testCalendarReturnsAppointmentsWithinInclusiveDateRange(): void
    {
        $firstDate = (new DateTimeImmutable('2100-01-01'))
            ->modify('+' . random_int(0, 36000) . ' days');
        $from = $firstDate->format('Y-m-d');
        $to = $firstDate->modify('+1 day')->format('Y-m-d');
        $outside = $firstDate->modify('+2 days')->format('Y-m-d');
        $firstId = $this->insertBooking('confirmed', '2026-12-18 10:00:00', '09:00', $from);
        $lastId = $this->insertBooking('pending', '2026-12-18 11:00:00', '10:00', $to);
        $this->insertBooking('cancelled', '2026-12-18 12:00:00', '11:00', $outside);

        $response = $this->get("/api/admin/calendar?from={$from}&to={$to}");

        $response->assertStatus(200);
        $payload = json_decode($response->getJSON(), true, 512, JSON_THROW_ON_ERROR);

        $this->assertSame([$firstId, $lastId], array_column($payload['items'], 'id'));
        $this->assertSame(['confirmed', 'pending'], array_column($payload['items'], 'status'));
    }

    public function testCalendarRejectsInvalidOrOversizedDateRange(): void
    {
        $this->get('/api/admin/calendar?from=2027-02-30&to=2027-03-01')->assertStatus(400);
        $this->get('/api/admin/calendar?from=2027-01-01&to=2027-02-12')->assertStatus(400);
    }

    public function testSortsBookingsBySelectedDateAndDefaultsToRequestReceived(): void
    {
        $appointmentDate = (new DateTimeImmutable('2100-01-01'))
            ->modify('+' . random_int(0, 36000) . ' days')
            ->format('Y-m-d');
        $receivedDate = (new DateTimeImmutable('2200-01-01'))
            ->modify('+' . random_int(0, 36000) . ' days')
            ->format('Y-m-d');
        $receivedFirstId = $this->insertBooking('confirmed', $receivedDate . ' 09:00:00', '13:00', $appointmentDate);
        $receivedSecondId = $this->insertBooking('pending', $receivedDate . ' 10:00:00', '09:00', $appointmentDate);

        $receivedResponse = $this->get('/api/admin/bookings?date=' . $receivedDate);
        $receivedResponse->assertStatus(200);
        $receivedPayload = json_decode($receivedResponse->getJSON(), true, 512, JSON_THROW_ON_ERROR);

        $this->assertSame([$receivedFirstId, $receivedSecondId], array_column(
            array_values(array_filter(
                $receivedPayload['items'],
                static fn (array $item): bool => in_array($item['id'], [$receivedFirstId, $receivedSecondId], true),
            )),
            'id',
        ));

        $appointmentResponse = $this->get('/api/admin/bookings?date=' . $receivedDate . '&sortBy=appointment');
        $appointmentResponse->assertStatus(200);
        $appointmentPayload = json_decode($appointmentResponse->getJSON(), true, 512, JSON_THROW_ON_ERROR);

        $this->assertSame([$receivedSecondId, $receivedFirstId], array_column(
            array_values(array_filter(
                $appointmentPayload['items'],
                static fn (array $item): bool => in_array($item['id'], [$receivedFirstId, $receivedSecondId], true),
            )),
            'id',
        ));
        $this->get('/api/admin/bookings?sortBy=invalid')->assertStatus(400);
    }

    public function testAdminCanConfirmWithoutSendingEmail(): void
    {
        $appointmentDate = (new DateTimeImmutable('2100-01-01'))
            ->modify('+' . random_int(0, 36000) . ' days')
            ->format('Y-m-d');
        $bookingId = $this->insertBooking('pending', '2026-12-18 10:00:00', '09:00', $appointmentDate);

        $response = $this->withHeaders(['X-CSRF-TOKEN' => service('security')->getHash()])
            ->withBodyFormat('json')
            ->patch('/api/admin/bookings/' . $bookingId, [
                'status' => 'confirmed',
                'sendEmail' => false,
            ]);

        $response->assertStatus(200);
        $payload = json_decode($response->getJSON(), true, 512, JSON_THROW_ON_ERROR);
        $this->assertArrayNotHasKey('emailSent', $payload);
        $booking = db_connect()->table('bookings')->where('id', $bookingId)->get()->getRowArray();
        $this->assertSame('confirmed', $booking['status']);
    }

    public function testAdminCanRescheduleBookingAndKeepItsStatus(): void
    {
        $date = $this->nextUnbookedWeekday();
        $bookingId = $this->insertBooking('pending', gmdate('Y-m-d H:i:s'), '10:00', $date);

        $response = $this->withHeaders(['X-CSRF-TOKEN' => service('security')->getHash()])
            ->withBodyFormat('json')
            ->patch('/api/admin/bookings/' . $bookingId . '/reschedule', [
                'date' => $date,
                'start' => '11:00',
            ]);

        $response->assertStatus(200);
        $booking = db_connect()->table('bookings')->where('id', $bookingId)->get()->getRowArray();
        $this->assertSame('pending', $booking['status']);
        $this->assertSame($date, $booking['date']);
        $this->assertSame('11:00', $booking['start']);
    }

    public function testAdminCannotMoveBookingIntoAnOccupiedSlot(): void
    {
        $date = $this->nextUnbookedWeekday();
        $bookingId = $this->insertBooking('pending', gmdate('Y-m-d H:i:s'), '10:00', $date);
        $this->insertBooking('confirmed', gmdate('Y-m-d H:i:s'), '11:00', $date);

        $response = $this->withHeaders(['X-CSRF-TOKEN' => service('security')->getHash()])
            ->withBodyFormat('json')
            ->patch('/api/admin/bookings/' . $bookingId . '/reschedule', [
                'date' => $date,
                'start' => '11:00',
            ]);

        $response->assertStatus(409);
        $booking = db_connect()->table('bookings')->where('id', $bookingId)->get()->getRowArray();
        $this->assertSame('10:00', $booking['start']);
    }

    private function nextUnbookedWeekday(): string
    {
        $date = new DateTimeImmutable('+10 days');
        for ($offset = 0; $offset < 90; $offset++) {
            $dateString = $date->format('Y-m-d');
            $hasBooking = db_connect()->table('bookings')->where('date', $dateString)->countAllResults() > 0;
            if ((int) $date->format('N') <= 5 && ! $hasBooking) {
                return $dateString;
            }
            $date = $date->modify('+1 day');
        }

        throw new RuntimeException('Unable to find an unbooked weekday for the test.');
    }

    private function insertBooking(
        string $status,
        string $createdAt,
        string $start,
        string $date = '2027-01-15',
    ): int
    {
        $db = db_connect();
        $db->table('bookings')->insert([
            'date' => $date,
            'start' => $start,
            'duration' => 30,
            'first_name' => 'Test',
            'last_name' => 'Client',
            'email' => 'client@example.com',
            'phone' => '0612345678',
            'message' => '',
            'status' => $status,
            'cancel_token_hash' => hash('sha256', $status . $createdAt),
            'created_at' => $createdAt,
        ]);

        return (int) $db->insertID();
    }
}
