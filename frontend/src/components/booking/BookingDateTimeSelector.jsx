import { DayPicker } from 'react-day-picker';
import { fr } from 'react-day-picker/locale';
import { iso, longDate } from '../../api.js';

export default function BookingDateTimeSelector({
  config,
  day,
  onDaySelect,
  slots,
  start,
  onStartSelect,
}) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const last = new Date(today.getTime() + config.maxDaysAhead * 86400e3);
  const disabled = [
    { before: today },
    { after: last },
    (date) => !config.openWeekdays.includes(date.getDay()),
    (date) => config.closedDates.includes(iso(date)),
  ];

  return (
    <section className="panel">
      <h2>Date et heure</h2>
      <div className="agenda">
        <DayPicker
          mode="single"
          locale={fr}
          weekStartsOn={1}
          selected={day}
          onSelect={onDaySelect}
          disabled={disabled}
        />
        <div className="slots">
          {!day && <p className="muted">Choisissez un jour dans le calendrier.</p>}
          {day && <p><strong>{longDate(iso(day))}</strong></p>}
          {day && slots === null && <p className="muted">Chargement des créneaux…</p>}
          {slots?.length === 0 && <p className="muted">Aucun créneau libre ce jour-là.</p>}
          {day && (
            <div className="row">
              {slots?.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  className={`choice small ${start === slot ? 'on' : ''}`}
                  onClick={() => onStartSelect(slot)}
                >
                  {slot}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
