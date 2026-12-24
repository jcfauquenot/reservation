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

export default function Admin({ me, setMe }) {
  const [tab, setTab] = useState('bookings');

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('googleCalendar')) setTab('settings');
  }, []);

  if (me === undefined) return <p className="text-gray-600">Chargement…</p>;
  if (me === null) return <Login onLogin={setMe} />;

  return (
    <div className="admin-page max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8">
        <div className="flex justify-between items-center">
          <h1 className="text-3xl font-bold text-gray-900">Back-office</h1>
        </div>
      </div>

      <div className="mb-6">
        <div>
          <nav className="-mb-px flex space-x-8" aria-label="Tabs">
            <button
              onClick={() => setTab('bookings')}
              className={`py-4 px-1 border-b-2 font-medium text-sm ${
                tab === 'bookings'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              Réservations
            </button>
            <button
              onClick={() => setTab('calendar')}
              className={`py-4 px-1 border-b-2 font-medium text-sm ${
                tab === 'calendar'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              Calendrier
            </button>
            <button
              onClick={() => setTab('settings')}
              className={`py-4 px-1 border-b-2 font-medium text-sm ${
                tab === 'settings'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              Paramétrage
            </button>
          </nav>
        </div>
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
    <div className="admin-page max-w-md mx-auto mt-10">
      <div className="bg-white rounded-xl shadow-lg p-8">
        <h1 className="text-2xl font-bold text-gray-900 mb-6">Connexion</h1>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">Email</label>
            <input
              type="email"
              name="email"
              id="email"
              required
              autoComplete="username"
              className="py-3 px-4 block w-full border-gray-200 rounded-lg text-sm focus:border-blue-500 focus:ring-blue-500"
            />
          </div>
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">Mot de passe</label>
            <input
              type="password"
              name="password"
              id="password"
              required
              autoComplete="current-password"
              className="py-3 px-4 block w-full border-gray-200 rounded-lg text-sm focus:border-blue-500 focus:ring-blue-500"
            />
          </div>
          {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
          <button
            type="submit"
            className="w-full py-3 px-4 inline-flex justify-center items-center gap-x-2 text-sm font-semibold rounded-lg border border-transparent bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:pointer-events-none"
          >
            Se connecter
          </button>
        </form>
      </div>
    </div>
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
    <div className="bg-white rounded-xl shadow-sm">
      <div className="p-6 border-b border-gray-200">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <input
            type="text"
            placeholder="Rechercher (nom, email)"
            value={f.q}
            onChange={(e) => set({ q: e.target.value })}
            className="py-3 px-4 block w-full border-gray-200 rounded-lg text-sm focus:border-blue-500 focus:ring-blue-500"
          />
          <select
            value={f.sortBy}
            onChange={(e) => set({ sortBy: e.target.value })}
            className="admin-filter-select py-3 px-4 block w-full border-gray-200 rounded-lg text-sm focus:border-blue-500 focus:ring-blue-500"
          >
            <option value="received">Réception des demandes</option>
            <option value="appointment">Rendez-vous</option>
          </select>
          <select
            value={f.status}
            onChange={(e) => set({ status: e.target.value })}
            className="admin-filter-select py-3 px-4 block w-full border-gray-200 rounded-lg text-sm focus:border-blue-500 focus:ring-blue-500"
          >
            <option value="">Tous les statuts</option>
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <a
            href="/api/admin/export.csv"
            className="py-3 px-4 inline-flex justify-center items-center gap-x-2 text-sm font-semibold rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
          >
            Exporter en CSV
          </a>
        </div>
      </div>

      {error && !confirmTarget && !cancelTarget && !deleteTarget && (
        <div className="p-4 bg-red-50 border-l-4 border-red-400">
          <p className="text-sm text-red-700" role="alert">{error}</p>
        </div>
      )}
      {notice && (
        <div className="p-4 bg-green-50 border-l-4 border-green-400">
          <p className="text-sm text-green-700" role="status">{notice}</p>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="min-w-[900px] w-full table-fixed divide-y divide-gray-200">
          <colgroup>
            <col style={{ width: '18%' }} />
            <col style={{ width: '17%' }} />
            <col style={{ width: '15%' }} />
            <col style={{ width: '21%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '18%' }} />
          </colgroup>
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Rendez-vous</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Demande reçue</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Client</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Contact</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Statut</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {loading && (
              <tr>
                <td colSpan="6" className="px-6 py-4 text-center text-gray-500">
                  <span className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600 mr-2"></span>
                  Actualisation des réservations…
                </td>
              </tr>
            )}
            {!loading && data.items.length === 0 && (
              <tr>
                <td colSpan="6" className="px-6 py-4 text-center text-gray-500">Aucune réservation.</td>
              </tr>
            )}
            {!loading && data.items.map((b) => (
              <tr key={b.id} className="hover:bg-gray-50">
                <td className="px-3 py-4">
                  <div className="text-sm font-medium text-gray-900">{longDate(b.date)}</div>
                  <div className="text-sm text-gray-500">{b.start} · {b.duration} min</div>
                </td>
                <td className="px-3 py-4 text-sm text-gray-500">
                  {requestDateTime(b.createdAt)}
                </td>
                <td className="px-3 py-4">
                  <div className="text-sm font-medium text-gray-900 break-words">{b.firstName} {b.lastName}</div>
                  {b.message && <div className="text-sm text-gray-500">{b.message}</div>}
                </td>
                <td className="px-3 py-4">
                  <div className="text-sm text-gray-900 break-words">{b.email}</div>
                  <div className="text-sm text-gray-500">{b.phone}</div>
                </td>
                <td className="px-3 py-4">
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                    b.status === 'confirmed' ? 'bg-green-100 text-green-800' :
                    b.status === 'pending' ? 'bg-yellow-100 text-yellow-800' :
                    'bg-red-100 text-red-800'
                  }`}>
                    {STATUS[b.status]}
                  </span>
                </td>
                <td className="px-3 py-4 text-sm font-medium">
                  <div className="flex flex-wrap gap-2">
                    {b.status !== 'cancelled' && (
                      <button
                        onClick={() => openConfirmation(b)}
                        className="admin-action-confirm py-1 px-3 inline-flex items-center gap-x-1 text-xs font-medium rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
                      >
                        {b.status === 'confirmed' ? 'Renvoyer' : 'Confirmer'}
                      </button>
                    )}
                    {b.status !== 'cancelled' && (
                      <button
                        onClick={() => openCancellation(b)}
                        className="admin-action-cancel py-1 px-3 inline-flex items-center gap-x-1 text-xs font-medium rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
                      >
                        Annuler
                      </button>
                    )}
                    <button
                      onClick={() => { setError(''); setNotice(''); setDeleteTarget(b); }}
                      className="admin-action-delete py-1 px-3 inline-flex items-center gap-x-1 text-xs font-medium rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50"
                    >
                      Supprimer
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="px-6 py-4 border-t border-gray-200 flex justify-between items-center">
        <span className="text-sm text-gray-500">{data.total} réservation(s)</span>
        {data.pages > 1 && (
          <div className="flex items-center gap-2">
            {f.page > 1 && (
              <button
                onClick={() => setF({ ...f, page: f.page - 1 })}
                className="py-2 px-3 inline-flex items-center gap-x-1 text-sm font-medium rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
              >
                Précédent
              </button>
            )}
            <span className="text-sm text-gray-500">Page {f.page} / {data.pages}</span>
            {f.page < data.pages && (
              <button
                onClick={() => setF({ ...f, page: f.page + 1 })}
                className="py-2 px-3 inline-flex items-center gap-x-1 text-sm font-medium rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
              >
                Suivant
              </button>
            )}
          </div>
        )}
      </div>

      {confirmTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4">
          <form
            className="bg-white rounded-xl shadow-xl max-w-md w-full p-6"
            onSubmit={submitConfirmation}
          >
            <h2 className="text-xl font-bold text-gray-900 mb-2">
              {confirmTarget.status === 'confirmed' ? 'Renvoyer la confirmation' : 'Confirmer le rendez-vous'}
            </h2>
            <p className="text-gray-600 mb-4">
              {confirmTarget.status === 'confirmed' ? 'Renvoyer' : 'Confirmer'} le rendez-vous de {confirmTarget.firstName} {confirmTarget.lastName}, le {longDate(confirmTarget.date)} à {confirmTarget.start} ?
            </p>
            <label className="flex items-start gap-3 mb-4">
              <input
                type="checkbox"
                checked={sendConfirmationEmail}
                disabled={confirming}
                onChange={(event) => setSendConfirmationEmail(event.target.checked)}
                className="mt-1 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-sm text-gray-700">Envoyer l’e-mail de confirmation au demandeur</span>
            </label>
            {error && <p className="text-sm text-red-600 mb-4" role="alert">{error}</p>}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                disabled={confirming}
                className="py-2 px-4 inline-flex items-center gap-x-2 text-sm font-medium rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
              >
                Non
              </button>
              <button
                type="submit"
                disabled={confirming}
                className="admin-action-confirm py-2 px-4 inline-flex items-center gap-x-2 text-sm font-semibold rounded-lg border border-transparent bg-blue-600 text-white hover:bg-blue-700"
              >
                {confirming ? 'Confirmation…' : 'Oui'}
              </button>
            </div>
          </form>
        </div>
      )}

      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4">
          <form
            className="bg-white rounded-xl shadow-xl max-w-md w-full p-6"
            onSubmit={submitCancellation}
          >
            <h2 className="text-xl font-bold text-gray-900 mb-2">Confirmer l’annulation</h2>
            <p className="text-gray-600 mb-4">
              Annuler le rendez-vous de {cancelTarget.firstName} {cancelTarget.lastName}, le {longDate(cancelTarget.date)} à {cancelTarget.start} ?
            </p>
            <label className="flex items-start gap-3 mb-4">
              <input
                type="checkbox"
                checked={sendCancellationEmail}
                disabled={cancelling}
                onChange={(event) => setSendCancellationEmail(event.target.checked)}
                className="mt-1 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-sm text-gray-700">Envoyer un e-mail de confirmation d’annulation au demandeur</span>
            </label>
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-1">Message complémentaire (facultatif)</label>
              <textarea
                rows="3"
                maxLength={500}
                value={cancellationMessage}
                disabled={!sendCancellationEmail || cancelling}
                onChange={(event) => setCancellationMessage(event.target.value)}
                placeholder="Ajoutez une courte explication si nécessaire."
                className="py-3 px-4 block w-full border-gray-200 rounded-lg text-sm focus:border-blue-500 focus:ring-blue-500"
              />
            </div>
            {error && <p className="text-sm text-red-600 mb-4" role="alert">{error}</p>}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                disabled={cancelling}
                className="py-2 px-4 inline-flex items-center gap-x-2 text-sm font-medium rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
              >
                Non
              </button>
              <button
                type="submit"
                disabled={cancelling}
                className="admin-action-cancel py-2 px-4 inline-flex items-center gap-x-2 text-sm font-semibold rounded-lg border border-transparent bg-red-600 text-white hover:bg-red-700"
              >
                {cancelling ? 'Annulation…' : 'Oui'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4">
          <form
            className="bg-white rounded-xl shadow-xl max-w-md w-full p-6"
            onSubmit={submitDeletion}
          >
            <h2 className="text-xl font-bold text-gray-900 mb-2">Supprimer la réservation ?</h2>
            <p className="text-gray-600 mb-4">
              Cette action est définitive. Supprimer la réservation de {deleteTarget.firstName} {deleteTarget.lastName}, le {longDate(deleteTarget.date)} à {deleteTarget.start} ?
            </p>
            {error && <p className="text-sm text-red-600 mb-4" role="alert">{error}</p>}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="py-2 px-4 inline-flex items-center gap-x-2 text-sm font-medium rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
              >
                Non
              </button>
              <button
                type="submit"
                disabled={deleting}
                className="admin-action-delete py-2 px-4 inline-flex items-center gap-x-2 text-sm font-semibold rounded-lg border border-transparent bg-red-600 text-white hover:bg-red-700"
              >
                {deleting ? 'Suppression…' : 'Oui'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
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
  const [moveConfirmation, setMoveConfirmation] = useState(false);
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
      setMoveConfirmation(false);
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
    setMoveConfirmation(false);
    setMoveTarget(booking);
    setMoveDate(booking.date);
    setSendMoveEmail(true);
  };

  const continueMove = (event) => {
    event.preventDefault();
    if (!moveTarget || !moveDate || !moveStart || bookingAction) return;
    setMoveError('');
    setMoveConfirmation(true);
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
      setMoveConfirmation(false);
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
    <div className="space-y-6">
      <div className="bg-white rounded-xl shadow-sm p-6">
        <div className="flex justify-between items-start mb-6">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Calendrier des rendez-vous</h2>
            <p className="text-sm text-gray-500 mt-1">Consultez les rendez-vous planifiés et leur statut.</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Statut</label>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="py-2 px-3 border-gray-200 rounded-lg text-sm focus:border-blue-500 focus:ring-blue-500"
            >
              <option value="">Tous les statuts</option>
              {Object.entries(STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
        </div>

        <div className="flex gap-4 mb-6">
          <div className="bg-gray-50 rounded-lg px-4 py-2">
            <span className="text-sm text-gray-600"><strong className="text-gray-900">{monthBookings.length}</strong> rendez-vous ce mois</span>
          </div>
          <div className="bg-green-50 rounded-lg px-4 py-2">
            <span className="text-sm text-green-700"><strong>{monthBookings.filter((booking) => booking.status === 'confirmed').length}</strong> confirmés</span>
          </div>
          <div className="bg-yellow-50 rounded-lg px-4 py-2">
            <span className="text-sm text-yellow-700"><strong>{monthBookings.filter((booking) => booking.status === 'pending').length}</strong> en attente</span>
          </div>
        </div>

        {error && <div className="mb-4 p-4 bg-red-50 border-l-4 border-red-400"><p className="text-sm text-red-700" role="alert">{error}</p></div>}
        {calendarSyncMessage && <div className="mb-4 p-4 bg-blue-50 border-l-4 border-blue-400"><p className="text-sm text-blue-700" role="status">{calendarSyncMessage}</p></div>}
        {loading && <p className="text-sm text-gray-500 mb-4">Chargement des rendez-vous…</p>}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <div className="bg-white rounded-lg border border-gray-200 p-4">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-semibold text-gray-900 capitalize">
                  {month.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
                </h3>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => changeMonth(-1)}
                    className="py-1 px-3 inline-flex items-center gap-x-1 text-sm font-medium rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    onClick={goToToday}
                    className="py-1 px-3 inline-flex items-center gap-x-1 text-sm font-medium rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
                  >
                    Aujourd’hui
                  </button>
                  <button
                    type="button"
                    onClick={() => changeMonth(1)}
                    className="py-1 px-3 inline-flex items-center gap-x-1 text-sm font-medium rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
                  >
                    ›
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1">
                {WEEKDAYS.map((day) => (
                  <div key={day} className="text-center text-xs font-semibold text-gray-500 py-2">{day}</div>
                ))}
                {gridDates.map((date) => {
                  const dateString = iso(date);
                  const dayBookings = bookingsByDate[dateString] || [];
                  const isSelected = dateString === selectedDate;
                  const isCurrentMonth = date.getMonth() === month.getMonth();
                  return (
                    <button
                      type="button"
                      key={dateString}
                      onClick={() => setSelectedDate(dateString)}
                      className={`relative p-2 text-sm rounded-lg ${
                        isSelected
                          ? 'bg-blue-600 text-white'
                          : isCurrentMonth
                            ? 'text-gray-900 hover:bg-gray-100'
                            : 'text-gray-400'
                      } ${dateString === today && !isSelected ? 'ring-2 ring-blue-300' : ''}`}
                    >
                      <span>{date.getDate()}</span>
                      {dayBookings.length > 0 && (
                        <span className="absolute top-1 right-1 bg-blue-100 text-blue-800 text-xs rounded-full w-4 h-4 flex items-center justify-center">
                          {dayBookings.length}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-4 mt-4 text-xs text-gray-500">
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-green-500"></span> Confirmé
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-yellow-500"></span> En attente
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-red-500"></span> Annulé
                </span>
              </div>
            </div>
          </div>

          <div>
            <div className="bg-white rounded-lg border border-gray-200 p-4">
              <div className="mb-4">
                <span className="text-sm text-gray-500">Agenda du jour</span>
                <h3 className="text-lg font-semibold text-gray-900">{longDate(selectedDate)}</h3>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800 mt-2">
                  {selectedBookings.length} RDV
                </span>
              </div>
              {loading ? (
                <p className="text-sm text-gray-500">Mise à jour de l’agenda…</p>
              ) : selectedBookings.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-4">Aucun rendez-vous pour cette journée.</p>
              ) : (
                <ul className="space-y-3">
                  {selectedBookings.map((booking) => (
                    <li key={booking.id} className="border-l-4 border-blue-500 bg-gray-50 rounded-r-lg p-3">
                      <div className="flex justify-between items-start">
                        <div>
                          <time className="text-sm font-bold text-gray-900">{booking.start}</time>
                          <div className="mt-1">
                            <strong className="text-sm text-gray-900">{booking.firstName} {booking.lastName}</strong>
                            <div className="text-xs text-gray-500">{booking.duration} min · {booking.email}</div>
                            {booking.phone && <div className="text-xs text-gray-500">{booking.phone}</div>}
                          </div>
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium mt-2 ${
                            booking.status === 'confirmed' ? 'bg-green-100 text-green-800' :
                            booking.status === 'pending' ? 'bg-yellow-100 text-yellow-800' :
                            'bg-red-100 text-red-800'
                          }`}>
                            {STATUS[booking.status]}
                          </span>
                        </div>
                      </div>
                      {booking.status !== 'cancelled' && (
                        <div className="calendar-action-buttons flex flex-nowrap items-center gap-1 mt-3">
                          <button
                            type="button"
                            onClick={() => { setConfirmTarget(booking); setSendConfirmationEmail(true); setMoveError(''); }}
                            className="admin-action-confirm inline-flex min-h-7 shrink-0 items-center justify-center whitespace-nowrap px-1.5 py-0.5 text-[0.7rem] font-medium rounded border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
                          >
                            {booking.status === 'confirmed' ? 'Renvoyer' : 'Confirmer'}
                          </button>
                          <button
                            type="button"
                            onClick={() => { setCancelTarget(booking); setSendCancellationEmail(true); setCancellationMessage(''); setMoveError(''); }}
                            className="admin-action-cancel inline-flex min-h-7 shrink-0 items-center justify-center whitespace-nowrap px-1.5 py-0.5 text-[0.7rem] font-medium rounded border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
                          >
                            Annuler
                          </button>
                          <button
                            type="button"
                            onClick={() => openMoveDialog(booking)}
                            className="inline-flex min-h-7 shrink-0 items-center justify-center whitespace-nowrap px-1.5 py-0.5 text-[0.7rem] font-medium rounded border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
                          >
                            Déplacer
                          </button>
                        </div>
                      )}
                      {googleStatus?.connected && (
                        <button
                          type="button"
                          disabled={syncingBooking === booking.id}
                          onClick={() => retryCalendarSync(booking)}
                          className="mt-2 py-1 px-2 text-xs font-medium rounded bg-blue-600 text-white hover:bg-blue-700"
                        >
                          {syncingBooking === booking.id ? 'Synchronisation…' : 'Synchroniser Google'}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>

      {confirmTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4">
          <form
            className="bg-white rounded-xl shadow-xl max-w-md w-full p-6"
            onSubmit={(event) => submitCalendarAction(event, 'confirm')}
          >
            <h2 className="text-xl font-bold text-gray-900 mb-2">
              {confirmTarget.status === 'confirmed' ? 'Renvoyer la confirmation ?' : 'Confirmer le rendez-vous ?'}
            </h2>
            <p className="text-gray-600 mb-4">{confirmTarget.firstName} {confirmTarget.lastName}, le {longDate(confirmTarget.date)} à {confirmTarget.start}.</p>
            <label className="flex items-start gap-3 mb-4">
              <input
                type="checkbox"
                checked={sendConfirmationEmail}
                disabled={bookingAction !== ''}
                onChange={(event) => setSendConfirmationEmail(event.target.checked)}
                className="mt-1 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-sm text-gray-700">Envoyer l’e-mail de confirmation au demandeur</span>
            </label>
            {moveError && <p className="text-sm text-red-600 mb-4" role="alert">{moveError}</p>}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                disabled={bookingAction !== ''}
                className="py-2 px-4 inline-flex items-center gap-x-2 text-sm font-medium rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
              >
                Non
              </button>
              <button
                type="submit"
                disabled={bookingAction !== ''}
                className="admin-action-confirm py-2 px-4 inline-flex items-center gap-x-2 text-sm font-semibold rounded-lg border border-transparent bg-blue-600 text-white hover:bg-blue-700"
              >
                {bookingAction === 'confirm' ? 'Confirmation…' : 'Oui'}
              </button>
            </div>
          </form>
        </div>
      )}

      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4">
          <form
            className="bg-white rounded-xl shadow-xl max-w-md w-full p-6"
            onSubmit={(event) => submitCalendarAction(event, 'cancel')}
          >
            <h2 className="text-xl font-bold text-gray-900 mb-2">Annuler le rendez-vous ?</h2>
            <p className="text-gray-600 mb-4">{cancelTarget.firstName} {cancelTarget.lastName}, le {longDate(cancelTarget.date)} à {cancelTarget.start}.</p>
            <label className="flex items-start gap-3 mb-4">
              <input
                type="checkbox"
                checked={sendCancellationEmail}
                disabled={bookingAction !== ''}
                onChange={(event) => setSendCancellationEmail(event.target.checked)}
                className="mt-1 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-sm text-gray-700">Envoyer un e-mail d’annulation au demandeur</span>
            </label>
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-1">Message complémentaire (facultatif)</label>
              <textarea
                rows="3"
                maxLength={500}
                value={cancellationMessage}
                disabled={!sendCancellationEmail || bookingAction !== ''}
                onChange={(event) => setCancellationMessage(event.target.value)}
                placeholder="Ajoutez une courte explication si nécessaire."
                className="py-3 px-4 block w-full border-gray-200 rounded-lg text-sm focus:border-blue-500 focus:ring-blue-500"
              />
            </div>
            {moveError && <p className="text-sm text-red-600 mb-4" role="alert">{moveError}</p>}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                disabled={bookingAction !== ''}
                className="py-2 px-4 inline-flex items-center gap-x-2 text-sm font-medium rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
              >
                Non
              </button>
              <button
                type="submit"
                disabled={bookingAction !== ''}
                className="admin-action-cancel py-2 px-4 inline-flex items-center gap-x-2 text-sm font-semibold rounded-lg border border-transparent bg-red-600 text-white hover:bg-red-700"
              >
                {bookingAction === 'cancel' ? 'Annulation…' : 'Oui'}
              </button>
            </div>
          </form>
        </div>
      )}

      {moveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4">
          <form
            className="bg-white rounded-xl shadow-xl max-w-md w-full p-6"
            onSubmit={moveConfirmation ? submitMove : continueMove}
          >
            <h2 className="text-xl font-bold text-gray-900 mb-2">
              {moveConfirmation ? 'Confirmer le déplacement ?' : 'Déplacer le rendez-vous'}
            </h2>
            <p className="text-gray-600 mb-4">
              {moveConfirmation
                ? `Vérifiez les anciens et nouveaux créneaux pour ${moveTarget.firstName} ${moveTarget.lastName}. Le statut (${STATUS[moveTarget.status].toLowerCase()}) sera conservé.`
                : `Choisissez un nouveau créneau pour ${moveTarget.firstName} ${moveTarget.lastName}.`}
            </p>
            {moveConfirmation ? (
              <>
                <div className="grid gap-3 mb-4 sm:grid-cols-2">
                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                    <span className="block text-xs font-medium uppercase tracking-wide text-gray-500">Ancien rendez-vous</span>
                    <p className="mt-1 mb-0 font-semibold text-gray-900">{longDate(moveTarget.date)}</p>
                    <p className="mb-0 text-sm text-gray-600">{moveTarget.start} · {moveTarget.duration} min</p>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                    <span className="block text-xs font-medium uppercase tracking-wide text-emerald-700">Nouveau rendez-vous</span>
                    <p className="mt-1 mb-0 font-semibold text-gray-900">{longDate(moveDate)}</p>
                    <p className="mb-0 text-sm text-gray-600">{moveStart} · {moveTarget.duration} min</p>
                  </div>
                </div>
                {moveTarget.status === 'confirmed' && (
                  <label className="flex items-start gap-3 mb-4">
                    <input
                      type="checkbox"
                      checked={sendMoveEmail}
                      disabled={bookingAction !== ''}
                      onChange={(event) => setSendMoveEmail(event.target.checked)}
                      className="mt-1 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-sm text-gray-700">Envoyer au demandeur un e-mail indiquant le nouveau créneau</span>
                  </label>
                )}
              </>
            ) : (
              <>
                <div className="mb-4">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nouvelle date</label>
                  <input
                    type="date"
                    required
                    value={moveDate}
                    disabled={bookingAction !== ''}
                    onChange={(event) => setMoveDate(event.target.value)}
                    className="py-3 px-4 block w-full border-gray-200 rounded-lg text-sm focus:border-blue-500 focus:ring-blue-500"
                  />
                </div>
                <div className="mb-4">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Créneau disponible</label>
                  <select
                    required
                    value={moveStart}
                    disabled={moveSlots === null || moveSlots.length === 0 || bookingAction !== ''}
                    onChange={(event) => setMoveStart(event.target.value)}
                    className="py-3 px-4 block w-full border-gray-200 rounded-lg text-sm focus:border-blue-500 focus:ring-blue-500"
                  >
                    <option value="">
                      {moveSlots === null ? 'Recherche des créneaux…' : moveSlots.length === 0 ? 'Aucun créneau disponible' : 'Choisir une heure'}
                    </option>
                    {moveSlots?.map((slot) => <option key={slot} value={slot}>{slot}</option>)}
                  </select>
                </div>
              </>
            )}
            {moveError && <p className="text-sm text-red-600 mb-4" role="alert">{moveError}</p>}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setMoveTarget(null);
                  setMoveConfirmation(false);
                  setMoveError('');
                }}
                disabled={bookingAction !== ''}
                className="py-2 px-4 inline-flex items-center gap-x-2 text-sm font-medium rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={!moveStart || bookingAction !== ''}
                className="admin-action-confirm py-2 px-4 inline-flex items-center gap-x-2 text-sm font-semibold rounded-lg border border-transparent bg-blue-600 text-white hover:bg-blue-700"
              >
                {moveConfirmation
                  ? bookingAction === 'move' ? 'Enregistrement…' : 'Confirmer le déplacement'
                  : 'Continuer'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function Settings({ onExpired }) {
  return (
    <div className="space-y-6">
      <Availability />
      <GoogleCalendarSettings onExpired={onExpired} />
    </div>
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
    <div className="bg-white rounded-xl shadow-sm p-6">
      <div className="flex justify-between items-center mb-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Synchronisation Google Calendar</h2>
          <p className="text-sm text-gray-500 mt-1">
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
            ? <button
                type="button"
                onClick={disconnectGoogleCalendar}
                disabled={googleBusy}
                className="py-2 px-4 inline-flex items-center gap-x-2 text-sm font-medium rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
              >
                {googleBusy ? 'Déconnexion…' : 'Déconnecter Google'}
              </button>
            : <button
                type="button"
                onClick={connectGoogleCalendar}
                disabled={googleBusy}
                className="py-2 px-4 inline-flex items-center gap-x-2 text-sm font-semibold rounded-lg border border-transparent bg-blue-600 text-white hover:bg-blue-700"
              >
                {googleBusy ? 'Connexion…' : 'Connecter Google Calendar'}
              </button>
        )}
      </div>
      {googleMessage && <div className="p-4 bg-blue-50 border-l-4 border-blue-400"><p className="text-sm text-blue-700" role="status">{googleMessage}</p></div>}
    </div>
  );
}

function Availability() {
  const [a, setA] = useState(null);
  const [msg, setMsg] = useState('');
  const [newDate, setNewDate] = useState('');

  useEffect(() => { api('/admin/availability').then(setA); }, []);
  if (!a) return <p className="text-gray-500">Chargement…</p>;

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
    <div className="bg-white rounded-xl shadow-sm p-6">
      <h2 className="text-xl font-bold text-gray-900 mb-6">Horaires d’ouverture</h2>
      <div className="space-y-3 mb-6">
        {DAYS.map(([k, label]) => (
          <div key={k} className="flex items-center gap-4 p-3 bg-gray-50 rounded-lg">
            <label className="flex items-center gap-2 min-w-24">
              <input
                type="checkbox"
                checked={!!a.days[k]}
                onChange={(e) => toggleDay(k, e.target.checked)}
                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-sm font-medium text-gray-700">{label}</span>
            </label>
            {a.days[k] && (
              <>
                <input
                  type="time"
                  value={a.days[k].open}
                  onChange={(e) => setDay(k, { open: e.target.value })}
                  className="py-2 px-3 border-gray-200 rounded-lg text-sm focus:border-blue-500 focus:ring-blue-500"
                />
                <span className="text-gray-500">à</span>
                <input
                  type="time"
                  value={a.days[k].close}
                  onChange={(e) => setDay(k, { close: e.target.value })}
                  className="py-2 px-3 border-gray-200 rounded-lg text-sm focus:border-blue-500 focus:ring-blue-500"
                />
              </>
            )}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Pas des créneaux (min)</label>
          <select
            value={a.slotMinutes}
            onChange={(e) => setA({ ...a, slotMinutes: Number(e.target.value) })}
            className="py-3 px-4 block w-full border-gray-200 rounded-lg text-sm focus:border-blue-500 focus:ring-blue-500"
          >
            {[15, 30, 60].map((n) => <option key={n}>{n}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Délai minimum avant RDV (h)</label>
          <input
            type="number"
            min="0"
            max="168"
            value={a.minNoticeHours}
            onChange={(e) => setA({ ...a, minNoticeHours: Number(e.target.value) })}
            className="py-3 px-4 block w-full border-gray-200 rounded-lg text-sm focus:border-blue-500 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Réservable jusqu’à (jours)</label>
          <input
            type="number"
            min="1"
            max="365"
            value={a.maxDaysAhead}
            onChange={(e) => setA({ ...a, maxDaysAhead: Number(e.target.value) })}
            className="py-3 px-4 block w-full border-gray-200 rounded-lg text-sm focus:border-blue-500 focus:ring-blue-500"
          />
        </div>
      </div>

      <h2 className="text-xl font-bold text-gray-900 mb-4">Jours fermés (congés, fériés)</h2>
      <div className="flex gap-3 mb-4">
        <input
          type="date"
          value={newDate}
          onChange={(e) => setNewDate(e.target.value)}
          className="py-3 px-4 border-gray-200 rounded-lg text-sm focus:border-blue-500 focus:ring-blue-500"
        />
        <button
          onClick={() => { if (newDate && !a.closedDates.includes(newDate)) setA({ ...a, closedDates: [...a.closedDates, newDate].sort() }); setNewDate(''); }}
          className="py-3 px-4 inline-flex items-center gap-x-2 text-sm font-medium rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
        >
          Ajouter
        </button>
      </div>
      <div className="flex flex-wrap gap-2 mb-6">
        {a.closedDates.length === 0 && <span className="text-sm text-gray-500">Aucun jour fermé.</span>}
        {a.closedDates.map((d) => (
          <button
            key={d}
            onClick={() => setA({ ...a, closedDates: a.closedDates.filter((x) => x !== d) })}
            className="py-1 px-3 inline-flex items-center gap-x-1 text-sm font-medium rounded-full bg-gray-100 text-gray-800 hover:bg-gray-200"
          >
            {d} ✕
          </button>
        ))}
      </div>

      <div className="flex items-center gap-4 pt-4 border-t border-gray-200">
        <button
          onClick={save}
          className="py-3 px-6 inline-flex items-center gap-x-2 text-sm font-semibold rounded-lg border border-transparent bg-blue-600 text-white hover:bg-blue-700"
        >
          Enregistrer
        </button>
        {msg && <span className="text-sm text-gray-600" role="status">{msg}</span>}
      </div>
    </div>
  );
}
