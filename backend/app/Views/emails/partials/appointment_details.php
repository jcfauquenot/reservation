<table class="appointment-card" role="presentation" cellpadding="0" cellspacing="0">
  <tr>
    <td class="appointment-label">Date</td>
    <td class="appointment-value"><?= esc(date('d/m/Y', strtotime($date))) ?></td>
  </tr>
  <tr>
    <td class="appointment-label">Heure</td>
    <td class="appointment-value"><?= esc($start) ?></td>
  </tr>
  <tr>
    <td class="appointment-label">Durée</td>
    <td class="appointment-value"><?= esc((string) $duration) ?> min</td>
  </tr>
</table>
