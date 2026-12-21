<?= view('emails/partials/header', [
    'emailCss' => $emailCss,
    'title' => $title,
    'brandName' => $brandName,
]) ?>
<p>Bonjour <?= esc($firstName) ?>,</p>
<p class="email-lead"><?= esc($message) ?></p>
<?= view('emails/partials/appointment_details', [
    'date' => $date,
    'start' => $start,
    'duration' => $duration,
]) ?>
<p class="email-button-wrap">
  <a class="email-button" href="<?= esc($manageUrl, 'attr') ?>">Déplacer ou annuler le rendez-vous</a>
</p>
<p class="email-link-help">
  Ce lien personnel vous permet de gérer votre rendez-vous. Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :
  <br><a class="email-link" href="<?= esc($manageUrl, 'attr') ?>"><?= esc($manageUrl) ?></a>
</p>
<?= view('emails/partials/footer', ['brandName' => $brandName]) ?>
