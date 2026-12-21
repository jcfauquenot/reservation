export default function BookingServiceSelector({ services, duration, onSelect }) {
  return (
    <section className="panel">
      <h2>Durée</h2>
      <div className="row">
        {services.map((service) => (
          <button
            key={service.duration}
            type="button"
            className={`choice ${duration === service.duration ? 'on' : ''}`}
            onClick={() => onSelect(service.duration)}
          >
            {service.label}
          </button>
        ))}
      </div>
    </section>
  );
}
