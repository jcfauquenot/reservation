import { iso } from '../../api.js';
import BookingField from './BookingField.jsx';

export default function BookingContactForm({
  day,
  start,
  register,
  handleSubmit,
  errors,
  isSubmitting,
  serverError,
  onSubmit,
}) {
  return (
    <section className="panel">
      <h2>Vos coordonnées</h2>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <BookingField label="Prénom" error={errors.firstName}>
          <input className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" {...register('firstName')} autoComplete="given-name" />
        </BookingField>
        <BookingField label="Nom" error={errors.lastName}>
          <input className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" {...register('lastName')} autoComplete="family-name" />
        </BookingField>
        <BookingField label="Email" error={errors.email}>
          <input className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" type="email" {...register('email')} autoComplete="email" />
        </BookingField>
        <BookingField label="Téléphone" error={errors.phone}>
          <input className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" type="tel" {...register('phone')} autoComplete="tel" placeholder="06 12 34 56 78" />
        </BookingField>
        <BookingField label="Message (facultatif)" error={errors.message} wide>
          <textarea className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" rows="3" {...register('message')} />
        </BookingField>
        {/* Honeypot : invisible pour les humains, rempli par les bots */}
        <div className="hidden" aria-hidden="true">
          <label>Site web<input className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" tabIndex={-1} autoComplete="off" {...register('website')} /></label>
        </div>
        <label className="flex items-start gap-3 text-sm font-normal leading-6 text-slate-600 sm:col-span-2">
          <input className="h-4 w-4 shrink-0 rounded border-slate-300 accent-emerald-700" type="checkbox" {...register('consent')} />
          J’accepte que mes données soient utilisées pour gérer ce rendez-vous (conservation 12 mois, suppression sur demande).
        </label>
        {errors.consent && <p className="err sm:col-span-2">{errors.consent.message}</p>}
        {serverError && <p className="err sm:col-span-2" role="alert">{serverError}</p>}
        <button className="primary sm:col-span-2" disabled={isSubmitting}>
          {isSubmitting ? 'Envoi…' : `Réserver le ${iso(day).split('-').reverse().join('/')} à ${start}`}
        </button>
      </form>
    </section>
  );
}
