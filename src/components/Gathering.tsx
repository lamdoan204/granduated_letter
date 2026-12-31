import type { EventInfo, Place } from '../types';

const labels: Record<Place['kind'], string> = {
  wait: 'Chỗ chờ',
  store: 'Cửa hàng tiện lợi',
  food: 'Quán ăn',
};

function mapLink(url: string, query: string) {
  return /^https:\/\//i.test(url) ? url :
    'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);
}

export default function Gathering({ event }: {
  event: EventInfo;
}) {
  const places = event.places?.filter(place => place.name.trim());
  if (!places?.length) return null;
  return (
    <section className="nearby">
      <p className="overline">Quanh trường</p>
      <h2>Trong lúc chờ nhau</h2>
      <ul>{places.map((place, i) => (
        <li key={i}>
          <span className={'spot-icon ' + place.kind} aria-hidden="true" />
          <p className="overline">{labels[place.kind]}</p>
          <h3>{place.name}</h3>
          {place.address && <p>{place.address}</p>}
          <a href={mapLink(place.mapUrl, place.name + ' ' + (place.address || event.school))}
            target="_blank" rel="noopener noreferrer" aria-label={'Bản đồ ' + place.name}>Xem bản đồ ↗</a>
        </li>
      ))}</ul>
    </section>
  );
}
