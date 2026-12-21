<?php

use CodeIgniter\Router\RouteCollection;

/** @var RouteCollection $routes */
$routes->setAutoRoute(false);

$routes->get('/', 'Home::index');
$routes->get('admin', 'Home::index');
$routes->get('annuler/(:segment)', 'Home::index/$1');

if (ENVIRONMENT === 'development'
    && filter_var(env('API_DOCS_ENABLED', true), FILTER_VALIDATE_BOOLEAN)) {
    $routes->get('api/openapi.json', 'Api\ApiDocsController::spec');
}

$routes->group('api', ['filter' => 'apiThrottle'], static function (RouteCollection $routes): void {
    $routes->get('csrf', 'Api\CsrfController::token');
    $routes->get('config', 'Api\BookingController::config');
    $routes->get('slots', 'Api\BookingController::slots');
    $routes->post('bookings', 'Api\BookingController::create');
    $routes->get('bookings/cancel/(:segment)', 'Api\CancellationController::show/$1');
    $routes->post('bookings/cancel/(:segment)', 'Api\CancellationController::cancel/$1');
    $routes->post('bookings/cancel/(:segment)/reschedule', 'Api\CancellationController::reschedule/$1');

    $routes->post('auth/login', 'Api\AuthController::login');
    $routes->post('auth/logout', 'Api\AuthController::logout');
    $routes->get('auth/me', 'Api\AuthController::me');
    $routes->get('admin/google-calendar/callback', 'Api\AdminController::googleCalendarCallback');

    $routes->group('admin', ['filter' => 'adminAuth'], static function (RouteCollection $routes): void {
        $routes->get('bookings', 'Api\AdminController::bookings');
        $routes->get('calendar', 'Api\AdminController::calendar');
        $routes->get('google-calendar', 'Api\AdminController::googleCalendarStatus');
        $routes->post('google-calendar/connect', 'Api\AdminController::googleCalendarConnect');
        $routes->post('google-calendar/disconnect', 'Api\AdminController::googleCalendarDisconnect');
        $routes->post('bookings/(:num)/calendar-sync', 'Api\AdminController::syncBookingCalendar/$1');
        $routes->patch('bookings/(:num)/reschedule', 'Api\AdminController::rescheduleBooking/$1');
        $routes->patch('bookings/(:num)', 'Api\AdminController::updateBooking/$1');
        $routes->delete('bookings/(:num)', 'Api\AdminController::deleteBooking/$1');
        $routes->get('availability', 'Api\AdminController::availability');
        $routes->put('availability', 'Api\AdminController::updateAvailability');
        $routes->get('export.csv', 'Api\AdminController::exportCsv');
    });
});
