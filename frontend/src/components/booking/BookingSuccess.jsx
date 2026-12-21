import { longDate } from '../../api.js';

export default function BookingSuccess({ booking, onRestart }) {
  return (
    <section className="panel narrow">
      <h1>Demande envoyée</h1>
      <p>{longDate(booking.date)} à {booking.start} ({booking.duration} min).</p>
      <p className="muted">
        {booking.emailSent
          ? 'Un e-mail de suivi vous a été envoyé. Votre rendez-vous sera validé prochainement.'
          : 'Votre demande est enregistrée, mais l’e-mail de suivi n’a pas pu être envoyé.'}
      </p>
      {booking.cancelUrl && (
        <p className="muted">
          Test local — lien de gestion du rendez-vous : <a href={booking.cancelUrl}>{booking.cancelUrl.slice(0, 48)}…</a>
        </p>
      )}
      <button onClick={onRestart}>Nouvelle réservation</button>
    </section>
  );
}
 