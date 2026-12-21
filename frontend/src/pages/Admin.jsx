import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, iso, longDate } from '../api.js';

const STATUS = { pending: 'En attente', confirmed: 'Confirmée', cancelled: 'Annulée' };
const DAYS = [['1', 'Lundi'], ['2', 'Mardi'], ['3', 'Mercredi'], ['4', 'Jeudi'], ['5', 'Vendredi'], ['6', 'Samedi'], ['0', 'Dimanche']];
const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

function requestDateTime(createdAt) {
  if (typeof createdAt !== 'string') return 'Date indisponible';

  const timestamp = createdAt.trim().replace(' ', 'T');
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(timestamp);
  const date = new Date(hasTimezone ? timestamp : `${timestamp}Z`);
  if (Number.isNaN(date.getTime())) return 'Date indisponible';

  return date.toLocaleString('fr-FR', {
    timeZone: 'Europe/Paris',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function Admin() {
  const [me, setMe] = useState(undefined); // undefined = chargement, null = déconnecté
  const [tab, setTab] = useState('bookings');

  useEffect(() => { api('/auth/me').then((r) => setMe(r.email)).catch(() => setMe(null)); }, []);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('googleCalendar')) setTab('settings');
  }, []);

  if (me === undefined) return <p className="panel narrow muted">Chargement…</p>;
  if (me === null) return <Login onLogin={setMe} />;

  return (
    <div className="wrap wide-wrap">
      <div className="bar">
        <h1>Back-office</h1>
        <div className="row">
          <span className="muted">{me}</span>
          <button onClick={async () => { await api('/auth/logout', { method: 'POST' }); setMe(null); }}>Se déconnecter</button>
        </div>
      </div>
      <div className="tabs">
        <button className={tab === 'bookings' ? 'on' : ''} onClick={() => setTab('bookings')}>Réservations</button>
        <button className={tab === 'calendar' ? 'on' : ''} onClick={() => setTab('calendar')}>Calendrier</button>
        <button className={tab === 'settings' ? 'on' : ''} onClick={() => setTab('settings')}>Paramétrage</button>
      </div>
      {tab === 'bookings'
        ? <Bookings onExpired={() => setMe(null)} />
        : tab === 'calendar'
          ? <Calendar onExpired={() => setMe(null)} />
          : <Settings onExpired={() => setMe(null)} />}
    </div>
  );
}

function Login({ onLogin }) {
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault(); setError('');
    const f = new FormData(e.target);
    try { const r = await api('/auth/login', { method: 'POST', body: { email: f.get('email'), password: f.get('password') } }); onLogin(r.email); }
    catch (err) { setError(err.status === 429 ? 'Trop de tentatives, réessayez plus tard.' : 'Identifiants incorrects.'); }
  }
  return (
    <form className="panel narrow grid grid-cols-1 gap-4" onSubmit={submit}>
      <h1>Connexion</h1>
      <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700"><span>Email</span><input className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" name="email" type="email" required autoComplete="username" /></label>
      <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700"><span>Mot de passe</span><input className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" name="password" type="password" required autoComplete="current-password" /></label>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="primary">Se connecter</button>
    </form>
  );
}

function Bookings({ onExpired }) {
  const [f, setF] = useState({ status: '', sortBy: 'received', q: '', page: 1 });
  const [data, setData] = useState({ items: [], total: 0, pages: 1 });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const latestLoad = useRef(0);
  const [notice, setNotice] = useState('');
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [sendConfirmationEmail, setSendConfirmationEmail] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [sendCancellationEmail, setSendCancellationEmail] = useState(true);
  const [cancellationMessage, setCancellationMessage] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!confirmTarget && !cancelTarget && !deleteTarget) return undefined;

    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (confirming || cancelling || deleting) return;
      setConfirmTarget(null);
      setCancelTarget(null);
      setDeleteTarget(null);
    };

    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [confirmTarget, cancelTarget, deleteTarget, confirming, cancelling, deleting]);

  const load = useCallback(() => {
    const requestId = ++latestLoad.current;
    const p = new URLSearchParams();
    Object.entries(f).forEach(([k, v]) => v && p.set(k, v));
    setLoading(true);
    api(`/admin/bookings?${p}`)
      .then((response) => {
        if (requestId === latestLoad.current) setData(response);
      })
      .catch((e) => {
        if (requestId === latestLoad.current) {
          if (e.status === 401) onExpired();
          else setError(e.message);
        }
      })
      .finally(() => {
        if (requestId === latestLoad.current) setLoading(false);
      });
  }, [f, onExpired]);
  useEffect(load, [load]);

  const openConfirmation = (booking) => {
    setError('');
    setNotice('');
    setConfirmTarget(booking);
    setSendConfirmationEmail(true);
  };

  const submitConfirmation = async (event) => {
    event.preventDefault();
    if (!confirmTarget || confirming) return;

    setConfirming(true);
    setError('');
    try {
      const result = await api(`/admin/bookings/${confirmTarget.id}`, {
        method: 'PATCH',
        body: { status: 'confirmed', sendEmail: sendConfirmationEmail },
      });
      setConfirmTarget(null);
      const messages = [result.emailSent === true
        ? 'L’e-mail de confirmation a été envoyé.'
        : result.emailSent === false
          ? 'Le rendez-vous est confirmé, mais l’e-mail n’a pas pu être envoyé.'
          : 'Aucun e-mail n’a été envoyé.'];
      if (result.calendarSynced === false) messages.push('La synchronisation Google Calendar a échoué.');
      setNotice(`Rendez-vous confirmé. ${messages.join(' ')}`);
      load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setConfirming(false);
    }
  };

  const openCancellation = (booking) => {
    setError('');
    setNotice('');
    setCancelTarget(booking);
    setSendCancellationEmail(true);
    setCancellationMessage('');
  };

  const submitCancellation = async (event) => {
    event.preventDefault();
    if (!cancelTarget || cancelling) return;

    setCancelling(true);
    setError('');
    try {
      const result = await api(`/admin/bookings/${cancelTarget.id}`, {
        method: 'PATCH',
        body: {
          status: 'cancelled',
          sendEmail: sendCancellationEmail,
          message: cancellationMessage.trim(),
        },
      });
      setCancelTarget(null);
      setCancellationMessage('');
      const messages = [result.emailSent === true
        ? 'E-mail de confirmation envoyé.'
        : result.emailSent === false
          ? 'L’e-mail n’a pas pu être envoyé.'
          : 'Aucun e-mail envoyé.'];
      if (result.calendarSynced === false) messages.push('La synchronisation Google Calendar a échoué ; vous pouvez réessayer depuis le calendrier.');
      setNotice(`Rendez-vous annulé. ${messages.join(' ')}`);
      load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setCancelling(false);
    }
  };

  const submitDeletion = async (event) => {
    event.preventDefault();
    if (!deleteTarget || deleting) return;

    setDeleting(true);
    setError('');
    try {
      await api(`/admin/bookings/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      setNotice('La réservation a été supprimée.');
      load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setDeleting(false);
    }
  };

  const set = (patch) => {
    setError('');
    setNotice('');
    setF((x) => ({ ...x, page: 1, ...patch }));
  };

  return (
    <section className="panel">
      <div className="filters">
        <input className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" placeholder="Rechercher (nom, email)" value={f.q} onChange={(e) => set({ q: e.target.value })} />
        <select className="booking-sort-select w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" aria-label="Trier les réservations par date" value={f.sortBy} onChange={(e) => set({ sortBy: e.target.value })}>
          <option value="received">Réception des demandes</option>
          <option value="appointment">Rendez-vous</option>
        </select>
        <select className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" aria-label="Filtrer par statut" value={f.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">Tous les statuts</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <a className="btn" href="/api/admin/export.csv">Exporter en CSV</a>
      </div>
      {error && !confirmTarget && !cancelTarget && !deleteTarget && <p className="err" role="alert">{error}</p>}
      {notice && <p className="muted" role="status">{notice}</p>}
      <div className="scroll">
        <table>
          <thead><tr><th>Rendez-vous</th><th>Demande reçue</th><th>Client</th><th>Contact</th><th>Statut</th><th></th></tr></thead>
          <tbody>
            {loading && <tr><td colSpan="6" className="muted" role="status"><span className="loading-indicator" aria-hidden="true" />Actualisation des réservations…</td></tr>}
            {!loading && data.items.length === 0 && <tr><td colSpan="6" className="muted">Aucune réservation.</td></tr>}
            {!loading && data.items.map((b) => (
              <tr key={b.id}>
                <td>{longDate(b.date)}<br /><span className="muted">{b.start} · {b.duration} min</span></td>
                <td>{requestDateTime(b.createdAt)}</td>
                <td>{b.firstName} {b.lastName}{b.message && <><br /><span className="muted">{b.message}</span></>}</td>
                <td>{b.email}<br /><span className="muted">{b.phone}</span></td>
                <td><span className={`tag ${b.status}`}>{STATUS[b.status]}</span></td>
                <td className="actions">
                  {b.status !== 'cancelled' && (
                    <button onClick={() => openConfirmation(b)}>
                      {b.status === 'confirmed' ? 'Renvoyer l’e-mail' : 'Confirmer'}
                    </button>
                  )}
                  {b.status !== 'cancelled' && <button onClick={() => openCancellation(b)}>Annuler</button>}
                  <button className="danger" onClick={() => { setError(''); setNotice(''); setDeleteTarget(b); }}>Supprimer</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="bar">
        <span className="muted">{data.total} réservation(s)</span>
        {data.pages > 1 && (
          <div className="row" aria-label="Pagination des réservations">
            {f.page > 1 && <button onClick={() => setF({ ...f, page: f.page - 1 })}>Précédent</button>}
            <span>Page {f.page} / {data.pages}</span>
            {f.page < data.pages && <button onClick={() => setF({ ...f, page: f.page + 1 })}>Suivant</button>}
          </div>
        )}
      </div>
      {confirmTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            className="grid w-full max-w-xl gap-4 rounded-2xl bg-white p-6 shadow-2xl"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-booking-title"
            aria-describedby="confirm-booking-description"
            onSubmit={submitConfirmation}
          >
            <div>
              <h2 id="confirm-booking-title">{confirmTarget.status === 'confirmed' ? 'Renvoyer la confirmation' : 'Confirmer le rendez-vous'}</h2>
              <p id="confirm-booking-description" className="muted">
                {confirmTarget.status === 'confirmed' ? 'Renvoyer' : 'Confirmer'} le rendez-vous de {confirmTarget.firstName} {confirmTarget.lastName}, le {longDate(confirmTarget.date)} à {confirmTarget.start} ?
              </p>
            </div>
            <label className="flex items-start gap-3 text-sm text-slate-700">
              <input
                className="mt-1 h-4 w-4 accent-emerald-700"
                type="checkbox"
                checked={sendConfirmationEmail}
                disabled={confirming}
                onChange={(event) => setSendConfirmationEmail(event.target.checked)}
              />
              <span>Envoyer l’e-mail de confirmation au demandeur</span>
            </label>
            {error && <p className="err" role="alert">{error}</p>}
            <div className="row justify-end">
              <button type="button" onClick={() => setConfirmTarget(null)} disabled={confirming}>Non</button>
              <button className="primary" type="submit" disabled={confirming}>
                {confirming ? 'Confirmation…' : 'Oui'}
              </button>
            </div>
          </form>
        </div>
      )}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            className="grid w-full max-w-xl gap-4 rounded-2xl bg-white p-6 shadow-2xl"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="cancel-booking-title"
            aria-describedby="cancel-booking-description"
            onSubmit={submitCancellation}
          >
            <div>
              <h2 id="cancel-booking-title">Confirmer l’annulation</h2>
              <p id="cancel-booking-description" className="muted">
                Annuler le rendez-vous de {cancelTarget.firstName} {cancelTarget.lastName}, le {longDate(cancelTarget.date)} à {cancelTarget.start} ?
              </p>
            </div>
            <label className="flex items-start gap-3 text-sm text-slate-700">
              <input
                className="mt-1 h-4 w-4 accent-emerald-700"
                type="checkbox"
                checked={sendCancellationEmail}
                disabled={cancelling}
                onChange={(event) => setSendCancellationEmail(event.target.checked)}
              />
              <span>Envoyer un e-mail de confirmation d’annulation au demandeur</span>
            </label>
            <label className="grid gap-1.5 text-sm font-medium text-slate-700">
              <span>Message complémentaire (facultatif, 500 caractères maximum)</span>
              <textarea
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100 disabled:bg-slate-100"
                rows="3"
                maxLength={500}
                value={cancellationMessage}
                disabled={!sendCancellationEmail || cancelling}
                onChange={(event) => setCancellationMessage(event.target.value)}
                placeholder="Ajoutez une courte explication si nécessaire."
              />
            </label>
            {error && <p className="err" role="alert">{error}</p>}
            <div className="row justify-end">
              <button type="button" onClick={() => setCancelTarget(null)} disabled={cancelling}>Non</button>
              <button className="danger" type="submit" disabled={cancelling}>
                {cancelling ? 'Annulation…' : 'Oui'}
              </button>
            </div>
          </form>
        </div>
      )}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            className="grid w-full max-w-xl gap-4 rounded-2xl bg-white p-6 shadow-2xl"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-booking-title"
            aria-describedby="delete-booking-description"
            onSubmit={submitDeletion}
          >
            <div>
              <h2 id="delete-booking-title">Supprimer la réservation ?</h2>
              <p id="delete-booking-description" className="muted">
                Cette action est définitive. Supprimer la réservation de {deleteTarget.firstName} {deleteTarget.lastName}, le {longDate(deleteTarget.date)} à {deleteTarget.start} ?
              </p>
            </div>
            {error && <p className="err" role="alert">{error}</p>}
            <div className="row justify-end">
              <button type="button" onClick={() => setDeleteTarget(null)} disabled={deleting}>Non</button>
              <button className="danger" type="submit" disabled={deleting}>
                {deleting ? 'Suppression…' : 'Oui'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

function Calendar({ onExpired }) {
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(() => iso(new Date()));
  const [bookings, setBookings] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [googleStatus, setGoogleStatus] = useState(null);
  const [syncingBooking, setSyncingBooking] = useState(null);
  const [calendarSyncMessage, setCalendarSyncMessage] = useState('');
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [sendConfirmationEmail, setSendConfirmationEmail] = useState(true);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [sendCancellationEmail, setSendCancellationEmail] = useState(true);
  const [cancellationMessage, setCancellationMessage] = useState('');
  const [moveTarget, setMoveTarget] = useState(null);
  const [moveDate, setMoveDate] = useState('');
  const [moveSlots, setMoveSlots] = useState(null);
  const [moveStart, setMoveStart] = useState('');
  const [moveError, setMoveError] = useState('');
  const [sendMoveEmail, setSendMoveEmail] = useState(true);
  const [bookingAction, setBookingAction] = useState('');

  const gridDates = useMemo(() => {
    const firstOfMonth = new Date(month.getFullYear(), month.getMonth(), 1);
    const gridStart = new Date(firstOfMonth);
    gridStart.setDate(gridStart.getDate() - ((gridStart.getDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(gridStart);
      date.setDate(gridStart.getDate() + index);
      return date;
    });
  }, [month]);
  const gridStart = gridDates[0];
  const gridEnd = gridDates[gridDates.length - 1];

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api(`/admin/calendar?from=${iso(gridStart)}&to=${iso(gridEnd)}`)
      .then((response) => {
        if (active) setBookings(response.items);
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError.status === 401) onExpired();
        else setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [month, onExpired]);

  useEffect(() => {
    if (!moveTarget || !moveDate) {
      setMoveSlots(null);
      setMoveStart('');
      return undefined;
    }

    let active = true;
    setMoveSlots(null);
    setMoveStart('');
    setMoveError('');
    api(`/slots?date=${encodeURIComponent(moveDate)}&duration=${moveTarget.duration}`)
      .then((response) => {
        if (active) setMoveSlots(response.slots);
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError.status === 401) onExpired();
        else setMoveError(requestError.message);
      });

    return () => { active = false; };
  }, [moveTarget, moveDate, onExpired]);

  useEffect(() => {
    if (!confirmTarget && !cancelTarget && !moveTarget) return undefined;

    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (bookingAction) return;
      setConfirmTarget(null);
      setCancelTarget(null);
      setMoveTarget(null);
      setMoveError('');
    };

    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [confirmTarget, cancelTarget, moveTarget, bookingAction]);

  useEffect(() => {
    let active = true;
    api('/admin/google-calendar')
      .then((response) => {
        if (active) setGoogleStatus(response);
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError.status === 401) onExpired();
        else setError(requestError.message);
      });

    return () => { active = false; };
  }, [onExpired]);

  const bookingsByDate = bookings.reduce((grouped, booking) => {
    (grouped[booking.date] ??= []).push(booking);
    return grouped;
  }, {});
  const monthBookings = bookings.filter((booking) => booking.date.startsWith(
    `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`,
  ));
  const selectedBookings = (bookingsByDate[selectedDate] || [])
    .filter((booking) => !statusFilter || booking.status === statusFilter);
  const today = iso(new Date());

  const changeMonth = (offset) => {
    const nextMonth = new Date(month.getFullYear(), month.getMonth() + offset, 1);
    setMonth(nextMonth);
    setSelectedDate(iso(nextMonth));
  };
  const goToToday = () => {
    const now = new Date();
    setMonth(new Date(now.getFullYear(), now.getMonth(), 1));
    setSelectedDate(iso(now));
  };

  const refreshCalendar = async () => {
    const response = await api(`/admin/calendar?from=${iso(gridStart)}&to=${iso(gridEnd)}`);
    setBookings(response.items);
  };

  const refreshCalendarWithNotice = async () => {
    try {
      await refreshCalendar();
    } catch (requestError) {
      setCalendarSyncMessage((message) =>
        `${message} Le rendez-vous est enregistré, mais l’actualisation du calendrier a échoué : ${requestError.message}`,
      );
    }
  };

  const openMoveDialog = (booking) => {
    setMoveError('');
    setMoveTarget(booking);
    setMoveDate(booking.date);
    setSendMoveEmail(true);
  };

  const submitCalendarAction = async (event, type) => {
    event.preventDefault();
    const booking = type === 'confirm' ? confirmTarget : cancelTarget;
    if (!booking || bookingAction) return;

    setBookingAction(type);
    setMoveError('');
    setCalendarSyncMessage('');
    try {
      const result = await api(`/admin/bookings/${booking.id}`, {
        method: 'PATCH',
        body: type === 'confirm'
          ? { status: 'confirmed', sendEmail: sendConfirmationEmail }
          : {
            status: 'cancelled',
            sendEmail: sendCancellationEmail,
            message: cancellationMessage.trim(),
          },
      });
      setConfirmTarget(null);
      setCancelTarget(null);
      setCancellationMessage('');
      const messages = type === 'confirm'
        ? [result.emailSent === true
          ? 'E-mail de confirmation envoyé.'
          : result.emailSent === false
            ? 'L’e-mail n’a pas pu être envoyé.'
            : 'Aucun e-mail envoyé.']
        : [result.emailSent === true
          ? 'E-mail d’annulation envoyé.'
          : result.emailSent === false
            ? 'L’e-mail d’annulation n’a pas pu être envoyé.'
            : 'Aucun e-mail envoyé.'];
      if (result.calendarSynced === false) messages.push('La synchronisation Google Calendar a échoué.');
      setCalendarSyncMessage(`${type === 'confirm' ? 'Rendez-vous confirmé.' : 'Rendez-vous annulé.'} ${messages.join(' ')}`);
      await refreshCalendarWithNotice();
    } catch (requestError) {
      if (requestError.status === 401) onExpired();
      else setMoveError(requestError.message);
    } finally {
      setBookingAction('');
    }
  };

  const submitMove = async (event) => {
    event.preventDefault();
    if (!moveTarget || !moveStart || bookingAction) return;

    setBookingAction('move');
    setMoveError('');
    setCalendarSyncMessage('');
    try {
      const body = { date: moveDate, start: moveStart };
      if (moveTarget.status === 'confirmed') body.sendEmail = sendMoveEmail;
      const result = await api(`/admin/bookings/${moveTarget.id}/reschedule`, {
        method: 'PATCH',
        body,
      });
      setMoveTarget(null);
      const messages = [result.emailSent === true
        ? 'L’e-mail de déplacement a été envoyé.'
        : result.emailSent === false
          ? 'Le rendez-vous est déplacé, mais l’e-mail n’a pas pu être envoyé.'
          : 'Aucun e-mail envoyé.'];
      if (result.calendarSynced === false) messages.push('La synchronisation Google Calendar a échoué.');
      setCalendarSyncMessage(`Rendez-vous déplacé. ${messages.join(' ')}`);
      await refreshCalendarWithNotice();
    } catch (requestError) {
      if (requestError.status === 401) onExpired();
      else setMoveError(requestError.message);
    } finally {
      setBookingAction('');
    }
  };

  const retryCalendarSync = async (booking) => {
    setSyncingBooking(booking.id);
    setCalendarSyncMessage('');
    try {
      await api(`/admin/bookings/${booking.id}/calendar-sync`, { method: 'POST' });
      setCalendarSyncMessage('Le rendez-vous a été synchronisé avec Google Calendar.');
      await refreshCalendarWithNotice();
    } catch (requestError) {
      if (requestError.status === 401) onExpired();
      else setCalendarSyncMessage(`Échec de la synchronisation : ${requestError.message}`);
    } finally {
      setSyncingBooking(null);
    }
  };

  return (
    <section className="panel admin-calendar">
      <div className="calendar-summary">
        <div>
          <h2>Calendrier des rendez-vous</h2>
          <p className="muted">Consultez les rendez-vous planifiés et leur statut.</p>
        </div>
        <label className="calendar-filter">
          <span>Statut</span>
          <select aria-label="Filtrer les rendez-vous par statut" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="">Tous les statuts</option>
            {Object.entries(STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>

      <div className="calendar-stats" aria-live="polite">
        <span><strong>{monthBookings.length}</strong> rendez-vous ce mois</span>
        <span><strong>{monthBookings.filter((booking) => booking.status === 'confirmed').length}</strong> confirmés</span>
        <span><strong>{monthBookings.filter((booking) => booking.status === 'pending').length}</strong> en attente</span>
      </div>

      {error && <p className="err" role="alert">{error}</p>}
      {calendarSyncMessage && <p className={calendarSyncMessage.startsWith('Échec') ? 'err' : 'muted'} role="status">{calendarSyncMessage}</p>}
      {loading && <p className="muted" role="status">Chargement des rendez-vous…</p>}

      <div className="calendar-layout">
        <div className="calendar-month">
          <div className="calendar-toolbar">
            <h3>{month.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</h3>
            <div className="row">
              <button type="button" aria-label="Mois précédent" onClick={() => changeMonth(-1)}>‹</button>
              <button type="button" onClick={goToToday}>Aujourd’hui</button>
              <button type="button" aria-label="Mois suivant" onClick={() => changeMonth(1)}>›</button>
            </div>
          </div>
          <div className="calendar-grid" role="grid" aria-label="Calendrier mensuel">
            {WEEKDAYS.map((day) => <span className="calendar-weekday" key={day} role="columnheader">{day}</span>)}
            {gridDates.map((date) => {
              const dateString = iso(date);
              const dayBookings = bookingsByDate[dateString] || [];
              const isSelected = dateString === selectedDate;
              const isCurrentMonth = date.getMonth() === month.getMonth();
              return (
                <button
                  type="button"
                  key={dateString}
                  role="gridcell"
                  aria-label={`${date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}${dayBookings.length ? `, ${dayBookings.length} rendez-vous` : ', aucun rendez-vous'}`}
                  aria-pressed={isSelected}
                  className={`calendar-day${isCurrentMonth ? '' : ' outside'}${isSelected ? ' selected' : ''}${dateString === today ? ' today' : ''}`}
                  onClick={() => setSelectedDate(dateString)}
                >
                  <span>{date.getDate()}</span>
                  {dayBookings.length > 0 && <span className="calendar-count">{dayBookings.length}</span>}
                  {dayBookings.length > 0 && (
                    <span className="calendar-markers" aria-hidden="true">
                      {['confirmed', 'pending', 'cancelled'].filter((status) =>
                        dayBookings.some((booking) => booking.status === status),
                      ).map((status) => <i className={`legend-dot ${status}`} key={status} />)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="calendar-legend">
            <span><i className="legend-dot confirmed" /> Confirmé</span>
            <span><i className="legend-dot pending" /> En attente</span>
            <span><i className="legend-dot cancelled" /> Annulé</span>
          </div>
        </div>

        <aside className="calendar-agenda" aria-label={`Rendez-vous du ${longDate(selectedDate)}`}>
          <div className="calendar-agenda-heading">
            <div>
              <span className="muted">Agenda du jour</span>
              <h3>{longDate(selectedDate)}</h3>
            </div>
            <span className="tag">{selectedBookings.length} RDV</span>
          </div>
          {loading ? <p className="muted">Mise à jour de l’agenda…</p> : selectedBookings.length === 0
            ? <p className="muted calendar-empty">Aucun rendez-vous pour cette journée.</p>
            : <ul className="calendar-events">
              {selectedBookings.map((booking) => (
                <li className={`calendar-event ${booking.status}`} key={booking.id}>
                  <time>{booking.start}</time>
                  <div className="calendar-event-details">
                    <strong>{booking.firstName} {booking.lastName}</strong>
                    <span>{booking.duration} min · {booking.email}</span>
                    {booking.phone && <span>{booking.phone}</span>}
                    <span className={`tag ${booking.status}`}>{STATUS[booking.status]}</span>
                    {booking.status !== 'cancelled' && (
                      <div className="calendar-event-actions">
                        <button type="button" onClick={() => { setConfirmTarget(booking); setSendConfirmationEmail(true); setMoveError(''); }}>
                          {booking.status === 'confirmed' ? 'Renvoyer confirmation' : 'Confirmer'}
                        </button>
                        <button type="button" onClick={() => { setCancelTarget(booking); setSendCancellationEmail(true); setCancellationMessage(''); setMoveError(''); }}>
                          Annuler
                        </button>
                        <button type="button" onClick={() => openMoveDialog(booking)}>
                          Déplacer
                        </button>
                      </div>
                    )}
                    {googleStatus?.connected && (
                      <button
                        type="button"
                        className="calendar-sync-button"
                        disabled={syncingBooking === booking.id}
                        onClick={() => retryCalendarSync(booking)}
                      >
                        {syncingBooking === booking.id ? 'Synchronisation…' : 'Synchroniser Google'}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>}
        </aside>
      </div>
      {confirmTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
            <form
              className="grid w-full max-w-xl gap-4 rounded-2xl bg-white p-6 shadow-2xl"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="calendar-confirm-title"
              onSubmit={(event) => submitCalendarAction(event, 'confirm')}
            >
              <div>
                <h2 id="calendar-confirm-title">{confirmTarget.status === 'confirmed' ? 'Renvoyer la confirmation ?' : 'Confirmer le rendez-vous ?'}</h2>
                <p className="muted">{confirmTarget.firstName} {confirmTarget.lastName}, le {longDate(confirmTarget.date)} à {confirmTarget.start}.</p>
              </div>
              <label className="flex items-start gap-3 text-sm text-slate-700">
                <input
                  className="mt-1 h-4 w-4 accent-emerald-700"
                  type="checkbox"
                  checked={sendConfirmationEmail}
                  disabled={bookingAction !== ''}
                  onChange={(event) => setSendConfirmationEmail(event.target.checked)}
                />
                <span>Envoyer l’e-mail de confirmation au demandeur</span>
              </label>
              {moveError && <p className="err" role="alert">{moveError}</p>}
              <div className="row justify-end">
                <button type="button" onClick={() => setConfirmTarget(null)} disabled={bookingAction !== ''}>Non</button>
                <button className="primary" type="submit" disabled={bookingAction !== ''}>
                  {bookingAction === 'confirm' ? 'Confirmation…' : 'Oui'}
                </button>
              </div>
            </form>
        </div>
      )}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
            <form
              className="grid w-full max-w-xl gap-4 rounded-2xl bg-white p-6 shadow-2xl"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="calendar-cancel-title"
              onSubmit={(event) => submitCalendarAction(event, 'cancel')}
            >
              <div>
                <h2 id="calendar-cancel-title">Annuler le rendez-vous ?</h2>
                <p className="muted">{cancelTarget.firstName} {cancelTarget.lastName}, le {longDate(cancelTarget.date)} à {cancelTarget.start}.</p>
              </div>
              <label className="flex items-start gap-3 text-sm text-slate-700">
                <input
                  className="mt-1 h-4 w-4 accent-emerald-700"
                  type="checkbox"
                  checked={sendCancellationEmail}
                  disabled={bookingAction !== ''}
                  onChange={(event) => setSendCancellationEmail(event.target.checked)}
                />
                <span>Envoyer un e-mail d’annulation au demandeur</span>
              </label>
              <label className="grid gap-1.5 text-sm font-medium text-slate-700">
                <span>Message complémentaire (facultatif, 500 caractères maximum)</span>
                <textarea
                  rows="3"
                  maxLength={500}
                  value={cancellationMessage}
                  disabled={!sendCancellationEmail || bookingAction !== ''}
                  onChange={(event) => setCancellationMessage(event.target.value)}
                  placeholder="Ajoutez une courte explication si nécessaire."
                />
              </label>
              {moveError && <p className="err" role="alert">{moveError}</p>}
              <div className="row justify-end">
                <button type="button" onClick={() => setCancelTarget(null)} disabled={bookingAction !== ''}>Non</button>
                <button className="danger" type="submit" disabled={bookingAction !== ''}>
                  {bookingAction === 'cancel' ? 'Annulation…' : 'Oui'}
                </button>
              </div>
            </form>
        </div>
      )}
      {moveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
            <form
              className="grid w-full max-w-xl gap-4 rounded-2xl bg-white p-6 shadow-2xl"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="calendar-move-title"
              onSubmit={submitMove}
            >
              <div>
                <h2 id="calendar-move-title">Déplacer le rendez-vous</h2>
                <p className="muted">
                  Choisissez un nouveau créneau pour {moveTarget.firstName} {moveTarget.lastName}. Le statut actuel ({STATUS[moveTarget.status].toLowerCase()}) sera conservé.
                </p>
              </div>
              <label className="grid gap-1.5 text-sm font-medium text-slate-700">
                <span>Nouvelle date</span>
                <input
                  type="date"
                  required
                  value={moveDate}
                  disabled={bookingAction !== ''}
                  onChange={(event) => setMoveDate(event.target.value)}
                />
              </label>
              <label className="grid gap-1.5 text-sm font-medium text-slate-700">
                <span>Créneau disponible</span>
                <select
                  required
                  value={moveStart}
                  disabled={moveSlots === null || moveSlots.length === 0 || bookingAction !== ''}
                  onChange={(event) => setMoveStart(event.target.value)}
                >
                  <option value="">
                    {moveSlots === null ? 'Recherche des créneaux…' : moveSlots.length === 0 ? 'Aucun créneau disponible' : 'Choisir une heure'}
                  </option>
                  {moveSlots?.map((slot) => <option key={slot} value={slot}>{slot}</option>)}
                </select>
              </label>
              {moveTarget.status === 'confirmed' && (
                <label className="flex items-start gap-3 text-sm text-slate-700">
                  <input
                    className="mt-1 h-4 w-4 accent-emerald-700"
                    type="checkbox"
                    checked={sendMoveEmail}
                    disabled={bookingAction !== ''}
                    onChange={(event) => setSendMoveEmail(event.target.checked)}
                  />
                  <span>Envoyer au demandeur un e-mail indiquant le nouveau créneau</span>
                </label>
              )}
              {moveError && <p className="err" role="alert">{moveError}</p>}
              <div className="row justify-end">
                <button type="button" onClick={() => setMoveTarget(null)} disabled={bookingAction !== ''}>Non</button>
                <button className="primary" type="submit" disabled={!moveStart || bookingAction !== ''}>
                  {bookingAction === 'move' ? 'Déplacement…' : 'Oui'}
                </button>
              </div>
            </form>
        </div>
      )}
    </section>
  );
}

function Settings({ onExpired }) {
  return (
    <>
      <Availability />
      <GoogleCalendarSettings onExpired={onExpired} />
    </>
  );
}

function GoogleCalendarSettings({ onExpired }) {
  const [googleStatus, setGoogleStatus] = useState(null);
  const [googleMessage, setGoogleMessage] = useState('');
  const [googleBusy, setGoogleBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api('/admin/google-calendar')
      .then((response) => {
        if (active) setGoogleStatus(response);
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError.status === 401) onExpired();
        else setGoogleMessage(requestError.message);
      });

    return () => { active = false; };
  }, [onExpired]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const connectionResult = url.searchParams.get('googleCalendar');
    if (connectionResult === 'connected') {
      setGoogleMessage('Google Calendar est connecté. Les rendez-vous confirmés seront synchronisés.');
      url.searchParams.delete('googleCalendar');
      window.history.replaceState({}, '', url);
    } else if (connectionResult === 'error') {
      setGoogleMessage('La connexion à Google Calendar a échoué. Vérifiez la configuration et réessayez.');
      url.searchParams.delete('googleCalendar');
      window.history.replaceState({}, '', url);
    }
  }, []);

  const connectGoogleCalendar = async () => {
    setGoogleBusy(true);
    setGoogleMessage('');
    try {
      const result = await api('/admin/google-calendar/connect', { method: 'POST' });
      window.location.assign(result.url);
    } catch (requestError) {
      if (requestError.status === 401) onExpired();
      else setGoogleMessage(requestError.message);
      setGoogleBusy(false);
    }
  };

  const disconnectGoogleCalendar = async () => {
    if (!window.confirm('Désactiver la synchronisation Google Calendar ? Les événements déjà créés resteront dans votre calendrier.')) return;
    setGoogleBusy(true);
    setGoogleMessage('');
    try {
      await api('/admin/google-calendar/disconnect', { method: 'POST' });
      setGoogleStatus((current) => ({ ...current, connected: false }));
      setGoogleMessage('Google Calendar a été déconnecté. Les événements existants n’ont pas été supprimés.');
    } catch (requestError) {
      if (requestError.status === 401) onExpired();
      else setGoogleMessage(requestError.message);
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <section className="panel google-calendar-panel">
      <div className="google-calendar-settings">
        <div>
          <h2>Synchronisation Google Calendar</h2>
          <p className="muted">
            {!googleStatus
              ? 'Fonctionnalité facultative, inactive par défaut. Une configuration serveur est nécessaire pour l’activer.'
              : !googleStatus.configured
                ? 'Fonctionnalité facultative, inactive par défaut. Une configuration serveur est nécessaire pour l’activer.'
                : googleStatus.connected
                  ? 'Activée : les rendez-vous confirmés sont ajoutés ou mis à jour automatiquement.'
                  : 'Facultative et désactivée : aucun rendez-vous n’est envoyé à Google tant que vous ne connectez pas un compte.'}
          </p>
        </div>
        {googleStatus?.configured && (
          googleStatus.connected
            ? <button type="button" onClick={disconnectGoogleCalendar} disabled={googleBusy}>
              {googleBusy ? 'Déconnexion…' : 'Déconnecter Google'}
            </button>
            : <button className="primary" type="button" onClick={connectGoogleCalendar} disabled={googleBusy}>
              {googleBusy ? 'Connexion…' : 'Connecter Google Calendar'}
            </button>
        )}
      </div>
      {googleMessage && <p className="muted" role="status">{googleMessage}</p>}
    </section>
  );
}

function Availability() {
  const [a, setA] = useState(null);
  const [msg, setMsg] = useState('');
  const [newDate, setNewDate] = useState('');

  useEffect(() => { api('/admin/availability').then(setA); }, []);
  if (!a) return <p className="muted">Chargement…</p>;

  const setDay = (k, patch) => setA({ ...a, days: { ...a.days, [k]: { ...(a.days[k] || { open: '09:00', close: '18:00' }), ...patch } } });
  const toggleDay = (k, on) => {
    const days = { ...a.days };
    if (on) days[k] = { open: '09:00', close: '18:00' }; else delete days[k];
    setA({ ...a, days });
  };

  async function save() {
    setMsg('');
    try { setA(await api('/admin/availability', { method: 'PUT', body: a })); setMsg('Enregistré.'); }
    catch (e) { setMsg(`Erreur : ${e.message}`); }
  }

  return (
    <section className="panel">
      <h2>Horaires d’ouverture</h2>
      <div className="days">
        {DAYS.map(([k, label]) => (
          <div key={k} className="dayrow">
            <label className="flex items-start gap-3 text-sm font-normal leading-6 text-slate-600"><input className="h-4 w-4 shrink-0 rounded border-slate-300 accent-emerald-700" type="checkbox" checked={!!a.days[k]} onChange={(e) => toggleDay(k, e.target.checked)} />{label}</label>
            {a.days[k] && (<>
              <input className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" type="time" value={a.days[k].open} onChange={(e) => setDay(k, { open: e.target.value })} />
              <span>à</span>
              <input className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" type="time" value={a.days[k].close} onChange={(e) => setDay(k, { close: e.target.value })} />
            </>)}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700"><span>Pas des créneaux (min)</span>
          <select className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" value={a.slotMinutes} onChange={(e) => setA({ ...a, slotMinutes: Number(e.target.value) })}>
            {[15, 30, 60].map((n) => <option key={n}>{n}</option>)}
          </select></label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700"><span>Délai minimum avant RDV (h)</span>
          <input className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" type="number" min="0" max="168" value={a.minNoticeHours} onChange={(e) => setA({ ...a, minNoticeHours: Number(e.target.value) })} /></label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700"><span>Réservable jusqu’à (jours)</span>
          <input className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" type="number" min="1" max="365" value={a.maxDaysAhead} onChange={(e) => setA({ ...a, maxDaysAhead: Number(e.target.value) })} /></label>
      </div>

      <h2>Jours fermés (congés, fériés)</h2>
      <div className="row">
        <input className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
        <button onClick={() => { if (newDate && !a.closedDates.includes(newDate)) setA({ ...a, closedDates: [...a.closedDates, newDate].sort() }); setNewDate(''); }}>Ajouter</button>
      </div>
      <div className="row chips">
        {a.closedDates.length === 0 && <span className="muted">Aucun jour fermé.</span>}
        {a.closedDates.map((d) => (
          <button key={d} className="chip" onClick={() => setA({ ...a, closedDates: a.closedDates.filter((x) => x !== d) })}>{d} ✕</button>
        ))}
      </div>

      <div className="row availability-actions">
        <button className="primary" onClick={save}>Enregistrer</button>
        {msg && <span role="status">{msg}</span>}
      </div>
    </section>
  );
}
