import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, longDate } from '../api.js';

const DATE_INPUT_CLASS = 'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100';

export default function Cancel() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [booking, setBooking] = useState(null);
  const [state, setState] = useState('loading');
  const [date, setDate] = useState('');
  const [slots, setSlots] = useState(null);
  const [pendingReschedule, setPendingReschedule] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const actionInProgress = useRef(false);

  useEffect(() => {
    api(`/bookings/cancel/${token}`)
      .then((response) => {
        setBooking(response);
        setState(response.status === 'cancelled' ? 'done' : 'ready');
      })
      .catch(() => setState('invalid'));
  }, [token]);

  useEffect(() => {
    if (state !== 'rescheduling' || !date) {
      setSlots(null);
      return undefined;
    }

    let active = true;
    api(`/slots?date=${date}&duration=${booking.duration}`)
      .then((response) => { if (active) setSlots(response.slots); })
      .catch((requestError) => { if (active) setError(requestError.message); });

    return () => { active = false; };
  }, [booking, date, state]);

  async function runMutation(action) {
    if (actionInProgress.current) return;

    actionInProgress.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      actionInProgress.current = false;
      setBusy(false);
    }
  }

  async function cancel() {
    await runMutation(async () => {
      await api(`/bookings/cancel/${token}`, { method: 'POST' });
      setState('done');
    });
  }

  async function reschedule(nextDate, start) {
    await runMutation(async () => {
      setMessage('');
      const response = await api(`/bookings/cancel/${token}/reschedule`, {
        method: 'POST',
        body: { date: nextDate, start },
      });
      setBooking({ ...booking, date: response.date, start: response.start, status: response.status });
      setPendingReschedule(null);
      setState('ready');
      setMessage('Votre demande de déplacement est enregistrée. L’ancien créneau est libéré et le nouveau est en attente de validation par l’administrateur. Vous recevrez un e-mail après confirmation.');
    });
  }

  return (
    <section className="panel narrow">
      <button type="button" className="back-button" onClick={() => navigate('/')}>Retour à l’accueil</button>
      <h1>Gérer mon rendez-vous</h1>
      {state === 'loading' && <p className="muted">Chargement…</p>}
      {state === 'invalid' && <p className="err" role="alert">Ce lien est invalide ou a déjà été utilisé.</p>}
      {state === 'done' && <p>Ce rendez-vous est annulé.</p>}

      {state === 'ready' && booking && (
        <>
          <p>{longDate(booking.date)} à {booking.start} ({booking.duration} min).</p>
          {booking.status === 'pending' && <p className="muted">En attente de validation par l’administrateur.</p>}
          {message && <p className="muted" role="status">{message}</p>}
          {error && <p className="err" role="alert">{error}</p>}
          <div className="row">
            <button type="button" disabled={busy} onClick={() => { setError(''); setMessage(''); setDate(''); setState('rescheduling'); }}>
              Déplacer le rendez-vous
            </button>
            <button type="button" className="danger" disabled={busy} onClick={cancel}>
              {busy ? 'Traitement…' : 'Annuler le rendez-vous'}
            </button>
          </div>
        </>
      )}

      {state === 'rescheduling' && (
        pendingReschedule ? (
          <div className="grid gap-4">
            <p>Confirmez votre demande de déplacement :</p>
            <p>{longDate(pendingReschedule.date)} à {pendingReschedule.start} ({booking.duration} min).</p>
            <p className="muted">En confirmant, l’ancien créneau sera libéré et le nouveau sera soumis à l’administrateur. L’e-mail de confirmation sera envoyé après validation.</p>
            {busy && <p className="muted" role="status">Traitement de votre demande…</p>}
            {error && <p className="err" role="alert">{error}</p>}
            <div className="row">
              <button type="button" className="primary" disabled={busy} onClick={() => reschedule(pendingReschedule.date, pendingReschedule.start)}>
                {busy ? 'Traitement…' : 'Confirmer le déplacement'}
              </button>
              <button type="button" disabled={busy} onClick={() => { setPendingReschedule(null); setError(''); }}>Choisir un autre créneau</button>
            </div>
          </div>
        ) : (
          <div className="grid gap-4">
            <p>Choisissez une nouvelle date, puis un créneau disponible.</p>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
              <span>Nouvelle date</span>
              <input className={DATE_INPUT_CLASS} type="date" value={date} disabled={busy} onChange={(event) => { setDate(event.target.value); setError(''); }} />
            </label>
            {date && slots === null && <p className="muted">Chargement des créneaux…</p>}
            {slots?.length === 0 && <p className="muted">Aucun créneau disponible à cette date.</p>}
            {busy && <p className="muted" role="status">Traitement de votre demande…</p>}
            {error && <p className="err" role="alert">{error}</p>}
            <div className="row">
              {slots?.map((slot) => (
                <button key={slot} type="button" className="choice small" disabled={busy} onClick={() => { setPendingReschedule({ date, start: slot }); setError(''); }}>
                  {slot}
                </button>
              ))}
            </div>
            <button type="button" disabled={busy} onClick={() => { setError(''); setState('ready'); }}>Retour</button>
          </div>
        )
      )}
    </section>
  );
}
