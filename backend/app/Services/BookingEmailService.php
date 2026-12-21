<?php

namespace App\Services;

use Throwable;

class BookingEmailService
{
    public function sendCancellationNotification(array $booking, string $message): bool
    {
        if (env('SMTP_HOST') === '') {
            log_message('info', 'Email simulated: {subject}', ['subject' => 'Annulation de votre rendez-vous']);

            return false;
        }

        try {
            $email = service('email');
            $email->clear(true);
            $email->setFrom(
                (string) env('MAIL_FROM_EMAIL', 'no-reply@example.com'),
                (string) env('MAIL_FROM_NAME', 'Réservations'),
            );
            $email->setTo($booking['email']);
            $email->setSubject('Annulation de votre rendez-vous');
            $email->setMailType('html');
            $email->setMessage(view('emails/booking_cancelled', [
                'emailCss' => $this->emailCss(),
                'brandName' => $this->brandName(),
                'firstName' => $booking['first_name'],
                'date' => $booking['date'],
                'start' => $booking['start'],
                'duration' => $booking['duration'],
                'message' => $message,
            ]));

            $altMessage = "Bonjour {$booking['first_name']},\n\n"
                . "Votre rendez-vous du {$booking['date']} à {$booking['start']} "
                . "({$booking['duration']} min) a été annulé.";
            if ($message !== '') {
                $altMessage .= "\n\nMessage complémentaire :\n{$message}";
            }
            $email->setAltMessage($altMessage);

            if (! $email->send()) {
                log_message('error', 'Cancellation email delivery failed.');

                return false;
            }

            return true;
        } catch (Throwable $exception) {
            log_message('error', 'Cancellation email delivery failed: {exception}', ['exception' => $exception]);

            return false;
        }
    }

    public function sendNotification(
        array $booking,
        string $token,
        string $subject,
        string $message,
    ): bool {
        if (env('SMTP_HOST') === '') {
            log_message('info', 'Email simulated: {subject}', ['subject' => $subject]);

            return false;
        }

        $manageUrl = rtrim((string) env('FRONTEND_URL', 'http://localhost:5173'), '/')
            . '/annuler/' . rawurlencode($token);

        try {
            $email = service('email');
            $email->clear(true);
            $email->setFrom(
                (string) env('MAIL_FROM_EMAIL', 'no-reply@example.com'),
                (string) env('MAIL_FROM_NAME', 'Réservations'),
            );
            $email->setTo($booking['email']);
            $email->setSubject($subject);
            $email->setMailType('html');
            $email->setMessage(view('emails/booking_notification', [
                'emailCss' => $this->emailCss(),
                'brandName' => $this->brandName(),
                'title' => $subject,
                'firstName' => $booking['firstName'],
                'date' => $booking['date'],
                'start' => $booking['start'],
                'duration' => $booking['duration'],
                'message' => $message,
                'manageUrl' => $manageUrl,
            ]));
            $email->setAltMessage(
                "Bonjour {$booking['firstName']},\n\n"
                . "{$message}\n"
                . "Rendez-vous : {$booking['date']} à {$booking['start']} ({$booking['duration']} min).\n\n"
                . "Pour déplacer ou annuler votre rendez-vous : {$manageUrl}\n",
            );

            if (! $email->send()) {
                log_message('error', 'Reservation email delivery failed.');

                return false;
            }

            return true;
        } catch (Throwable $exception) {
            log_message('error', 'Reservation email delivery failed: {exception}', ['exception' => $exception]);

            return false;
        }
    }

    private function emailCss(): string
    {
        $path = APPPATH . 'Views/emails/email.css';
        if (! is_readable($path)) {
            throw new \RuntimeException('Email stylesheet is unavailable.');
        }

        $css = file_get_contents($path);
        if ($css === false) {
            throw new \RuntimeException('Unable to read email stylesheet.');
        }

        return $css;
    }

    private function brandName(): string
    {
        $name = trim((string) env('MAIL_FROM_NAME', ''));

        return $name !== '' ? $name : 'Rendez-vous';
    }
}
