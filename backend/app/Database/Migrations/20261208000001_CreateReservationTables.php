<?php

namespace App\Database\Migrations;

use CodeIgniter\Database\Migration;

class CreateReservationTables extends Migration
{
    private const DEFAULT_AVAILABILITY = [
        'slotMinutes' => 30,
        'minNoticeHours' => 2,
        'maxDaysAhead' => 90,
        'closedDates' => [],
        'days' => [
            1 => ['open' => '09:00', 'close' => '18:00'],
            2 => ['open' => '09:00', 'close' => '18:00'],
            3 => ['open' => '09:00', 'close' => '18:00'],
            4 => ['open' => '09:00', 'close' => '18:00'],
            5 => ['open' => '09:00', 'close' => '17:00'],
        ],
    ];

    public function up(): void
    {
        $this->db->query(
            "CREATE TABLE IF NOT EXISTS bookings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                date TEXT NOT NULL,
                start TEXT NOT NULL,
                duration INTEGER NOT NULL,
                first_name TEXT NOT NULL,
                last_name TEXT NOT NULL,
                email TEXT NOT NULL,
                phone TEXT NOT NULL,
                message TEXT,
                status TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'confirmed', 'cancelled')),
                cancel_token_hash TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )",
        );
        $this->db->query(
            "CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_slot
             ON bookings(date, start) WHERE status != 'cancelled'",
        );
        $this->db->query('CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(date)');

        $this->db->query(
            "CREATE TABLE IF NOT EXISTS admins (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                failed_attempts INTEGER NOT NULL DEFAULT 0,
                locked_until INTEGER NOT NULL DEFAULT 0
            )",
        );
        $this->db->query(
            'CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
        );
        $this->db->query(
            "CREATE TABLE IF NOT EXISTS audit_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                actor TEXT,
                action TEXT NOT NULL,
                detail TEXT,
                ip TEXT
            )",
        );

        $this->db->query(
            "INSERT OR IGNORE INTO settings(key, value) VALUES ('availability', ?)",
            [json_encode(self::DEFAULT_AVAILABILITY, JSON_THROW_ON_ERROR)],
        );

        $this->db->query(
            "CREATE TRIGGER IF NOT EXISTS bookings_no_overlap_insert
             BEFORE INSERT ON bookings
             WHEN NEW.status != 'cancelled' AND EXISTS (
                 SELECT 1 FROM bookings existing
                 WHERE existing.date = NEW.date AND existing.status != 'cancelled'
                   AND (
                       CAST(substr(NEW.start, 1, 2) AS INTEGER) * 60
                       + CAST(substr(NEW.start, 4, 2) AS INTEGER)
                   ) < (
                       CAST(substr(existing.start, 1, 2) AS INTEGER) * 60
                       + CAST(substr(existing.start, 4, 2) AS INTEGER) + existing.duration
                   )
                   AND (
                       CAST(substr(NEW.start, 1, 2) AS INTEGER) * 60
                       + CAST(substr(NEW.start, 4, 2) AS INTEGER) + NEW.duration
                   ) > (
                       CAST(substr(existing.start, 1, 2) AS INTEGER) * 60
                       + CAST(substr(existing.start, 4, 2) AS INTEGER)
                   )
             )
             BEGIN SELECT RAISE(ABORT, 'booking_overlap'); END",
        );
        $this->db->query(
            "CREATE TRIGGER IF NOT EXISTS bookings_no_overlap_update
             BEFORE UPDATE OF date, start, duration, status ON bookings
             WHEN NEW.status != 'cancelled' AND EXISTS (
                 SELECT 1 FROM bookings existing
                 WHERE existing.id != NEW.id AND existing.date = NEW.date
                   AND existing.status != 'cancelled'
                   AND (
                       CAST(substr(NEW.start, 1, 2) AS INTEGER) * 60
                       + CAST(substr(NEW.start, 4, 2) AS INTEGER)
                   ) < (
                       CAST(substr(existing.start, 1, 2) AS INTEGER) * 60
                       + CAST(substr(existing.start, 4, 2) AS INTEGER) + existing.duration
                   )
                   AND (
                       CAST(substr(NEW.start, 1, 2) AS INTEGER) * 60
                       + CAST(substr(NEW.start, 4, 2) AS INTEGER) + NEW.duration
                   ) > (
                       CAST(substr(existing.start, 1, 2) AS INTEGER) * 60
                       + CAST(substr(existing.start, 4, 2) AS INTEGER)
                   )
             )
             BEGIN SELECT RAISE(ABORT, 'booking_overlap'); END",
        );
    }

    public function down(): void
    {
        $this->db->query('DROP TRIGGER IF EXISTS bookings_no_overlap_update');
        $this->db->query('DROP TRIGGER IF EXISTS bookings_no_overlap_insert');
        $this->db->query('DROP TABLE IF EXISTS audit_log');
        $this->db->query('DROP TABLE IF EXISTS settings');
        $this->db->query('DROP TABLE IF EXISTS admins');
        $this->db->query('DROP TABLE IF EXISTS bookings');
    }
}
