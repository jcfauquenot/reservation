import { iso, longDate } from '../../api.js';

export default function BookingReview({
  day,
  start,
  duration,
  review,
  serverError,
  isConfirming,
  onEdit,
  onConfirm,
}) {
  return (
    <section className="panel">
      <h2>Vérifiez votre rendez-vous</h2>
      <p><strong>Date et heure :</strong> {longDate(iso(day))} à {start}</p>
      <p><strong>Durée :</strong> {duration} min</p>
      <p><strong>Nom :</strong> {review.firstName} {review.lastName}</p>
      <p><strong>Email :</strong> {review.email}</p>
      <p><strong>Téléphone :</strong> {review.phone}</p>
      {review.message && <p><strong>Message :</strong> {review.message}</p>}
      {serverError && <p className="err" role="alert">{serverError}</p>}
      <div className="row">
        <button type="button" onClick={onEdit}>Modifier</button>
        <button type="button" className="primary" onClick={onConfirm} disabled={isConfirming}>
          {isConfirming ? 'Confirmation…' : 'Confirmer la réservation'}
        </button>
      </div>
    </section>
  );
}
