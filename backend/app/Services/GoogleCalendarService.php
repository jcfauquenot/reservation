<?php

namespace App\Services;

use App\Models\AdminModel;
use App\Models\BookingModel;
use App\Models\SettingsModel;
use CodeIgniter\HTTP\CURLRequest;
use DateTimeImmutable;
use DateTimeZone;
use RuntimeException;

class GoogleCalendarService
{
    private const TOKEN_SETTING = 'google_calendar_tokens';
    private const TOKEN_URL = 'https://oauth2.googleapis.com/token';
    private const API_URL = 'https://www.googleapis.com/calendar/v3/';
    private const OAUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
    private const SCOPE = 'https://www.googleapis.com/auth/calendar.events';

    public function isConfigured(): bool
    {
        return $this->clientId() !== ''
            && $this->clientSecret() !== ''
            && $this->redirectUri() !== ''
            && config('Encryption')->key !== '';
    }

    public function isConnected(): bool
    {
        return $this->isConfigured() && $this->storedTokens() !== null;
    }

    public function status(): array
    {
        return [
            'configured' => $this->isConfigured(),
            'connected' => $this->isConnected(),
        ];
    }

    public function authorizationUrl(int $adminId): string
    {
        $this->assertConfigured();

        $state = self::base64UrlEncode(random_bytes(32));
        $verifier = self::base64UrlEncode(random_bytes(32));
        $challenge = self::base64UrlEncode(hash('sha256', $verifier, true));

        db_connect()->table('google_calendar_oauth_states')->insert([
            'state_hash' => hash('sha256', $state),
            'admin_id' => $adminId,
            'code_verifier' => $verifier,
            'expires_at' => time() + 600,
        ]);
        db_connect()->table('google_calendar_oauth_states')
            ->where('expires_at <', time())
            ->delete();

        $query = http_build_query([
            'client_id' => $this->clientId(),
            'redirect_uri' => $this->redirectUri(),
            'response_type' => 'code',
            'scope' => self::SCOPE,
            'access_type' => 'offline',
            'prompt' => 'consent',
            'state' => $state,
            'code_challenge' => $challenge,
            'code_challenge_method' => 'S256',
        ], '', '&', PHP_QUERY_RFC3986);

        return self::OAUTH_URL . '?' . $query;
    }

    public function completeAuthorization(string $state, ?string $code, ?string $providerError): int
    {
        if ($state === '' || strlen($state) > 200) {
            throw new RuntimeException('Google Calendar authorization state is invalid.');
        }

        $db = db_connect();
        $stateRecord = $db->table('google_calendar_oauth_states')
            ->where('state_hash', hash('sha256', $state))
            ->where('expires_at >=', time())
            ->get()
            ->getRowArray();
        if ($stateRecord === null) {
            throw new RuntimeException('Google Calendar authorization has expired or was already used.');
        }
        $db->table('google_calendar_oauth_states')
            ->where('state_hash', hash('sha256', $state))
            ->delete();

        $adminId = (int) $stateRecord['admin_id'];
        if ((new AdminModel())->find($adminId) === null) {
            throw new RuntimeException('The administrator who initiated Google Calendar authorization no longer exists.');
        }
        if ($providerError !== null || $code === null || $code === '' || strlen($code) > 4096) {
            throw new RuntimeException('Google Calendar authorization was not completed.');
        }

        $tokens = $this->tokenRequest([
            'grant_type' => 'authorization_code',
            'code' => $code,
            'redirect_uri' => $this->redirectUri(),
            'client_id' => $this->clientId(),
            'client_secret' => $this->clientSecret(),
            'code_verifier' => $stateRecord['code_verifier'],
        ]);
        $previousTokens = $this->storedTokens();
        if (! isset($tokens['refresh_token']) && isset($previousTokens['refresh_token'])) {
            $tokens['refresh_token'] = $previousTokens['refresh_token'];
        }
        $this->saveTokens($tokens);

        return $adminId;
    }

    public function disconnect(): void
    {
        $tokens = $this->storedTokens();
        if ($tokens !== null && isset($tokens['refresh_token'])) {
            try {
                service('curlrequest')->request('POST', 'https://oauth2.googleapis.com/revoke', [
                    'form_params' => ['token' => $tokens['refresh_token']],
                    'http_errors' => false,
                    'timeout' => 15,
                ]);
            } catch (\Throwable $exception) {
                log_message('warning', 'Google Calendar access revocation failed: {exception}', [
                    'exception' => $exception,
                ]);
            }
        }

        (new SettingsModel())->delete(self::TOKEN_SETTING);
    }

    public function syncBooking(array $booking): void
    {
        if (! $this->isConnected()) {
            return;
        }

        $bookingModel = new BookingModel();
        $eventId = $booking['google_event_id'] ?? null;

        if ($booking['status'] !== 'confirmed') {
            if (is_string($eventId) && $eventId !== '') {
                $this->deleteEvent($eventId);
                $bookingModel->update((int) $booking['id'], ['google_event_id' => null]);
            }

            return;
        }

        $event = $this->eventPayload($booking);
        if (is_string($eventId) && $eventId !== '') {
            [$status] = $this->apiRequest(
                'PATCH',
                'calendars/' . rawurlencode($this->calendarId()) . '/events/' . rawurlencode($eventId),
                $event,
            );
            if ($status !== 404) {
                if ($status < 200 || $status >= 300) {
                    throw new RuntimeException('Google Calendar could not update a confirmed appointment.');
                }

                return;
            }
        }

        [, $createdEvent] = $this->apiRequest(
            'POST',
            'calendars/' . rawurlencode($this->calendarId()) . '/events',
            $event,
        );
        if (! isset($createdEvent['id']) || ! is_string($createdEvent['id'])) {
            throw new RuntimeException('Google Calendar did not return an event identifier.');
        }
        $bookingModel->update((int) $booking['id'], ['google_event_id' => $createdEvent['id']]);
    }

    private function deleteEvent(string $eventId): void
    {
        [$status] = $this->apiRequest(
            'DELETE',
            'calendars/' . rawurlencode($this->calendarId()) . '/events/' . rawurlencode($eventId),
        );
        if (($status < 200 || $status >= 300) && $status !== 404) {
            throw new RuntimeException('Google Calendar could not remove an appointment.');
        }
    }

    private function eventPayload(array $booking): array
    {
        $timezone = new DateTimeZone('Europe/Paris');
        $start = new DateTimeImmutable($booking['date'] . ' ' . $booking['start'], $timezone);
        $end = $start->modify('+' . (int) $booking['duration'] . ' minutes');

        return [
            'summary' => 'Rendez-vous avec ' . $booking['first_name'] . ' ' . $booking['last_name'],
            'description' => 'Durée : ' . (int) $booking['duration'] . ' minutes.',
            'start' => ['dateTime' => $start->format(DATE_ATOM), 'timeZone' => 'Europe/Paris'],
            'end' => ['dateTime' => $end->format(DATE_ATOM), 'timeZone' => 'Europe/Paris'],
            'visibility' => 'private',
        ];
    }

    private function apiRequest(string $method, string $path, ?array $payload = null): array
    {
        $tokens = $this->accessTokens();
        $options = [
            'headers' => [
                'Authorization' => 'Bearer ' . $tokens['access_token'],
                'Accept' => 'application/json',
            ],
            'http_errors' => false,
            'timeout' => 15,
        ];
        if ($payload !== null) {
            $options['json'] = $payload;
        }

        $response = $this->http()->request($method, self::API_URL . $path, $options);
        $status = $response->getStatusCode();
        $body = $response->getBody();
        $data = $body === '' ? [] : json_decode($body, true);
        if (! is_array($data)) {
            $data = [];
        }

        return [$status, $data];
    }

    private function accessTokens(): array
    {
        $tokens = $this->storedTokens();
        if ($tokens === null) {
            throw new RuntimeException('Google Calendar is not connected.');
        }

        if ((int) ($tokens['expires_at'] ?? 0) > time() + 60) {
            return $tokens;
        }
        if (! isset($tokens['refresh_token']) || ! is_string($tokens['refresh_token'])) {
            throw new RuntimeException('Google Calendar authorization must be renewed.');
        }

        $refreshed = $this->tokenRequest([
            'grant_type' => 'refresh_token',
            'refresh_token' => $tokens['refresh_token'],
            'client_id' => $this->clientId(),
            'client_secret' => $this->clientSecret(),
        ]);
        $refreshed['refresh_token'] = $tokens['refresh_token'];
        $this->saveTokens($refreshed);

        return $refreshed;
    }

    private function tokenRequest(array $parameters): array
    {
        $response = $this->http()->request('POST', self::TOKEN_URL, [
            'form_params' => $parameters,
            'http_errors' => false,
            'timeout' => 15,
        ]);
        $status = $response->getStatusCode();
        $tokens = json_decode($response->getBody(), true);
        if ($status < 200 || $status >= 300 || ! is_array($tokens)
            || ! isset($tokens['access_token'], $tokens['expires_in'])
            || ! is_string($tokens['access_token']) || ! is_numeric($tokens['expires_in'])) {
            throw new RuntimeException('Google Calendar authorization request failed.');
        }
        $tokens['expires_at'] = time() + (int) $tokens['expires_in'];

        return $tokens;
    }

    private function storedTokens(): ?array
    {
        $setting = (new SettingsModel())->find(self::TOKEN_SETTING);
        if ($setting === null) {
            return null;
        }

        $plaintext = service('encrypter')->decrypt(base64_decode($setting['value'], true) ?: '');
        $tokens = json_decode($plaintext, true);
        if (! is_array($tokens) || ! isset($tokens['access_token'], $tokens['expires_at'])) {
            throw new RuntimeException('Stored Google Calendar credentials are invalid.');
        }

        return $tokens;
    }

    private function saveTokens(array $tokens): void
    {
        $value = base64_encode(service('encrypter')->encrypt(json_encode($tokens, JSON_THROW_ON_ERROR)));
        $settings = new SettingsModel();
        if ($settings->find(self::TOKEN_SETTING) === null) {
            $settings->insert(['key' => self::TOKEN_SETTING, 'value' => $value]);
        } else {
            $settings->update(self::TOKEN_SETTING, ['value' => $value]);
        }
    }

    private function http(): CURLRequest
    {
        return service('curlrequest');
    }

    private function assertConfigured(): void
    {
        if (! $this->isConfigured()) {
            throw new RuntimeException('Google Calendar has not been configured.');
        }
    }

    private function clientId(): string
    {
        return trim((string) env('GOOGLE_CALENDAR_CLIENT_ID', ''));
    }

    private function clientSecret(): string
    {
        return trim((string) env('GOOGLE_CALENDAR_CLIENT_SECRET', ''));
    }

    private function redirectUri(): string
    {
        $configuredUri = trim((string) env('GOOGLE_CALENDAR_REDIRECT_URI', ''));
        if ($configuredUri !== '') {
            return $configuredUri;
        }

        $baseUrl = rtrim((string) config('App')->baseURL, '/');

        return $baseUrl . '/api/admin/google-calendar/callback';
    }

    private function calendarId(): string
    {
        $calendarId = trim((string) env('GOOGLE_CALENDAR_ID', ''));

        return $calendarId !== '' ? $calendarId : 'primary';
    }

    private static function base64UrlEncode(string $value): string
    {
        return rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
    }
}
