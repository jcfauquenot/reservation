<?php

use CodeIgniter\Test\CIUnitTestCase;

/**
 * @internal
 */
final class BookingEmailTemplateTest extends CIUnitTestCase
{
    public function testNotificationEmailUsesSharedTemplateAndEscapesDynamicContent(): void
    {
        $html = view('emails/booking_notification', [
            'emailCss' => file_get_contents(APPPATH . 'Views/emails/email.css'),
            'brandName' => 'Cabinet de réservation',
            'title' => 'Votre rendez-vous est confirmé',
            'firstName' => 'Camille <Client>',
            'message' => 'Votre rendez-vous est confirmé.',
            'date' => '2027-01-15',
            'start' => '10:00',
            'duration' => 30,
            'manageUrl' => 'https://example.com/annuler/token',
        ]);

        $this->assertStringContainsString('email-header', $html);
        $this->assertStringContainsString('email-content', $html);
        $this->assertStringContainsString('email-footer', $html);
        $this->assertStringContainsString('.email-button', $html);
        $this->assertStringContainsString('Camille &lt;Client&gt;', $html);
        $this->assertStringNotContainsString('Camille <Client>', $html);
    }

    public function testCancellationEmailUsesSharedTemplateAndEscapesMessage(): void
    {
        $html = view('emails/booking_cancelled', [
            'emailCss' => file_get_contents(APPPATH . 'Views/emails/email.css'),
            'brandName' => 'Cabinet de réservation',
            'firstName' => 'Camille',
            'date' => '2027-01-15',
            'start' => '10:00',
            'duration' => 30,
            'message' => '<script>alert(1)</script>',
        ]);

        $this->assertStringContainsString('email-header', $html);
        $this->assertStringContainsString('email-content', $html);
        $this->assertStringContainsString('email-footer', $html);
        $this->assertStringContainsString('&lt;script&gt;alert(1)&lt;/script&gt;', $html);
        $this->assertStringNotContainsString('<script>alert(1)</script>', $html);
    }
}
