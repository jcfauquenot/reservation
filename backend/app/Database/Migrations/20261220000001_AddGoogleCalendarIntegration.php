<?php

namespace App\Database\Migrations;

use CodeIgniter\Database\Migration;

class AddGoogleCalendarIntegration extends Migration
{
    public function up(): void
    {
        $this->db->query('ALTER TABLE bookings ADD COLUMN google_event_id TEXT');
        $this->db->query(
            "CREATE TABLE IF NOT EXISTS google_calendar_oauth_states (
                state_hash TEXT PRIMARY KEY,
                admin_id INTEGER NOT NULL,
                code_verifier TEXT NOT NULL,
                expires_at INTEGER NOT NULL
            )",
        );
    }

    public function down(): void
    {
        $this->db->query('DROP TABLE IF EXISTS google_calendar_oauth_states');
        $this->db->query('ALTER TABLE bookings DROP COLUMN google_event_id');
    }
}
