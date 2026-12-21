<?php

use App\Services\ReservationService;
use CodeIgniter\Test\CIUnitTestCase;
use CodeIgniter\Test\FeatureTestTrait;

/**
 * @internal
 */
final class ClientRescheduleTest extends CIUnitTestCase
{
    use FeatureTestTrait;

    protected function setUp(): void
    {
        parent::setUp();
        service('migrations')->latest();
    }

    public function testClientRescheduleReleasesOldSlotAndWaitsForAdminApproval(): void
    {
        $date = new DateTimeImmutable('+30 days');
        while ((int) $date->format('N') > 5) {
            $date = $date->modify('+1 day');
        }
        $date = $date->format('Y-m-d');
        $token = str_repeat('a', 64);
        $oldCreatedAt = '2026-12-18 17:00:00';

        db_connect()->table('bookings')->insert([
            'date' => $date,
            'start' => '10:00',
            'duration' => 30,
            'first_name' => 'Test',
            'last_name' => 'Client',
            'email' => 'client@example.com',
            'phone' => '0612345678',
            'message' => '',
            'status' => 'confirmed',
            'cancel_token_hash' => hash('sha256', $token),
            'created_at' => $oldCreatedAt,
        ]);
        $bookingId = (int) db_connect()->insertID();

        $response = $this->withHeaders(['X-CSRF-TOKEN' => service('security')->getHash()])
            ->withBodyFormat('json')
            ->post(
                '/api/bookings/cancel/' . $token . '/reschedule',
                ['date' => $date, 'start' => '11:00'],
            );

        $response->assertStatus(200);
        $payload = json_decode($response->getJSON(), true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame($date, $payload['date']);
        $this->assertSame('11:00', $payload['start']);
        $this->assertSame('pending', $payload['status']);
        $this->assertArrayNotHasKey('emailSent', $payload);

        $booking = db_connect()->table('bookings')->where('id', $bookingId)->get()->getRowArray();
        $this->assertIsArray($booking);
        $this->assertSame('pending', $booking['status']);
        $this->assertSame('11:00', $booking['start']);
        $this->assertNotSame($oldCreatedAt, $booking['created_at']);

        $slots = (new ReservationService())->slots($date, 30, new DateTimeImmutable($date . ' 08:00:00'));
        $this->assertContains('10:00', $slots);
        $this->assertNotContains('11:00', $slots);
    }
}
