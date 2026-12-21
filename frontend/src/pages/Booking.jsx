import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import BookingContactForm from '../components/booking/BookingContactForm.jsx';
import BookingDateTimeSelector from '../components/booking/BookingDateTimeSelector.jsx';
import BookingReview from '../components/booking/BookingReview.jsx';
import BookingServiceSelector from '../components/booking/BookingServiceSelector.jsx';
import BookingSuccess from '../components/booking/BookingSuccess.jsx';
import { api, iso, ApiError } from '../api.js';
import { bookingFormSchema } from '../schema.js';

export default function Booking() {
  const [config, setConfig] = useState(null);
  const [duration, setDuration] = useState(null);
  const [day, setDay] = useState();
  const [slots, setSlots] = useState(null);
  const [start, setStart] = useState(null);
  const [done, setDone] = useState(null);
  const [serverError, setServerError] = useState('');
  const [review, setReview] = useState(null);
  const [isConfirming, setIsConfirming] = useState(false);

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(bookingFormSchema),
    mode: 'onChange',
  });

  useEffect(() => {
    api('/config').then(setConfig).catch(() => setServerError('API injoignable.'));
  }, []);

  useEffect(() => {
    if (!day || !duration) return;
    setSlots(null);
    setStart(null);
    api(`/slots?date=${iso(day)}&duration=${duration}`).then((response) => setSlots(response.slots));
  }, [day, duration]);

  function onSubmit(values) {
    setServerError('');
    setReview(values);
  }

  async function confirmBooking() {
    setServerError('');
    setIsConfirming(true);
    try {
      const response = await api('/bookings', {
        method: 'POST',
        body: { ...review, message: review.message || '', date: iso(day), start, duration },
      });
      setDone(response);
    } catch (error) {
      setServerError(error.message);
      if (error instanceof ApiError && error.status === 409) {
        setReview(null);
        setStart(null);
        api(`/slots?date=${iso(day)}&duration=${duration}`).then((response) => setSlots(response.slots));
      }
    } finally {
      setIsConfirming(false);
    }
  }

  if (done) {
    return <BookingSuccess booking={done} onRestart={() => window.location.reload()} />;
  }

  if (!config) return <p className="panel narrow">{serverError || 'Chargement…'}</p>;

  return (
    <div className="wrap">
      <h1>Réserver un rendez-vous</h1>

      <BookingServiceSelector
        services={config.services}
        duration={duration}
        onSelect={(nextDuration) => {
          setDuration(nextDuration);
          setSlots(null);
          setStart(null);
          setReview(null);
        }}
      />

      {duration && (
        <BookingDateTimeSelector
          config={config}
          day={day}
          onDaySelect={(nextDay) => {
            setDay(nextDay);
            setSlots(null);
            setStart(null);
            setReview(null);
          }}
          slots={slots}
          start={start}
          onStartSelect={setStart}
        />
      )}

      {day && start && !review && (
        <BookingContactForm
          day={day}
          start={start}
          register={register}
          handleSubmit={handleSubmit}
          errors={errors}
          isSubmitting={isSubmitting}
          serverError={serverError}
          onSubmit={onSubmit}
        />
      )}

      {start && review && (
        <BookingReview
          day={day}
          start={start}
          duration={duration}
          review={review}
          serverError={serverError}
          isConfirming={isConfirming}
          onEdit={() => setReview(null)}
          onConfirm={confirmBooking}
        />
      )}
    </div>
  );
}
