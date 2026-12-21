<?php

namespace App\Models;

use CodeIgniter\Model;

class BookingModel extends Model
{
    protected $table = 'bookings';
    protected $primaryKey = 'id';
    protected $returnType = 'array';
    protected $allowedFields = [
        'date',
        'start',
        'duration',
        'first_name',
        'last_name',
        'email',
        'phone',
        'message',
        'status',
        'cancel_token_hash',
        'created_at',
        'google_event_id',
    ];
    protected $useTimestamps = false;
}
