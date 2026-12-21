<?= view('emails/partials/header', [
    'emailCss' => $emailCss,
    'title' => 'Annulation de votre rendez-vous',
    'brandName' => $brandName,
]) ?>
<p>Bonjour <?= esc($firstName) ?>,</p>
<p class="email-lead">Votre rendez-vous a été annulé.</p>
<?= view('emails/partials/appointment_details', [
    'date' => $date,
    'start' => $start,
    'duration' => $duration,
]) ?>
<?php if ($message !== ''): ?>
  <p class="email-cancellation-note"><strong>Message complémentaire :</strong><br><?= nl2br(esc($message)) ?></p>
<?php endif ?>
<?= view('emails/partials/footer', ['brandName' => $brandName]) ?>
