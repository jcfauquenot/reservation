<?php

namespace App\Models;

use CodeIgniter\Model;

class AuditLogModel extends Model
{
    protected $table = 'audit_log';
    protected $primaryKey = 'id';
    protected $allowedFields = ['actor', 'action', 'detail', 'ip'];
    protected $useTimestamps = false;

    public function record(?string $actor, string $action, string $detail, string $ip): void
    {
        $this->insert([
            'actor' => $actor,
            'action' => $action,
            'detail' => mb_substr($detail, 0, 500),
            'ip' => $ip,
        ]);
    }
}
