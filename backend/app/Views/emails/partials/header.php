<!doctype html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="x-apple-disable-message-reformatting">
  <title><?= esc($title) ?></title>
  <style><?= $emailCss ?></style>
</head>
<body>
  <table class="email-background" role="presentation" cellpadding="0" cellspacing="0">
    <tr>
      <td align="center">
        <table class="email-card" role="presentation" cellpadding="0" cellspacing="0">
          <tr>
            <td class="email-header">
              <span class="email-brand"><?= esc($brandName) ?></span>
            </td>
          </tr>
          <tr>
            <td class="email-content">
              <p class="email-eyebrow">Rendez-vous</p>
              <h1 class="email-title"><?= esc($title) ?></h1>
