import type { EventInfo } from '../types';

type PosterProps = {
  name: string;
  event: EventInfo;
};

export function formatTime(value: string) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) return value;
  const hour = Number(match[1]);
  return `${String(hour % 12 || 12).padStart(2, '0')}:${match[2]} ${hour < 12 ? 'AM' : 'PM'}`;
}

export function formatCeremonyTime(event: EventInfo) {
  if (!event.ceremony) return 'Chưa chốt';
  return event.ceremonyEnd ? `${formatTime(event.ceremony)} – ${formatTime(event.ceremonyEnd)}` : formatTime(event.ceremony);
}

export function formatEventDate(event: EventInfo) {
  const [year, month, day] = event.date.split('-');
  return year && month && day ? `${day}/${month}/${year}` : '';
}

export default function Poster({ name, event }: PosterProps) {
  const date = formatEventDate(event) || 'Chưa chốt';
  const ceremony = formatCeremonyTime(event);

  return (
    <div className="collage">
      <img src="/lam.png" alt="Thiệp mời lễ tốt nghiệp của Lâm" width="1414" height="2000" />
      <span className="guest-name">{name}</span>
      <span className="poster-time" aria-label={'Giờ làm lễ: ' + ceremony}>: {ceremony}</span>
      <span className="poster-date" aria-label={'Ngày làm lễ: ' + date}>: {date}</span>
    </div>
  );
}
