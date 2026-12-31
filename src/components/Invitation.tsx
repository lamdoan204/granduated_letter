'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { EventInfo, Guest } from '../types';
import BackgroundMusic from './BackgroundMusic';
import Gathering from './Gathering';
import Poster, { formatCeremonyTime, formatEventDate, formatTime } from './Poster';
import Wishes from './Wishes';

type InvitationProps = {
  preview?: boolean;
  general?: boolean;
  event: EventInfo;
  guest: Pick<Guest, 'name' | 'sender' | 'note' | 'photo'>;
};

// Ceremony wall time is Vietnam time (fixed UTC+07:00), independent of the
// visitor's timezone. Returns null for missing/invalid dates (e.g. Feb 30).
function ceremonyTarget(date: string, ceremony: string): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(ceremony);
  if (!d || !t) return null;
  const [year, month, day] = d.slice(1).map(Number);
  const [hour, minute] = t.slice(1).map(Number);
  const wall = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
  wall.setUTCFullYear(year);
  if (wall.getUTCFullYear() !== year || wall.getUTCMonth() !== month - 1 || wall.getUTCDate() !== day
    || wall.getUTCHours() !== hour || wall.getUTCMinutes() !== minute) return null;
  return wall.getTime() - 7 * 3600 * 1000;
}

// Null on the server and on first client render (no hydration mismatch, no
// per-second announcements: the region is not a live region), then ticks
// once mounted. Stops and disappears once the ceremony time has passed.
function Countdown({ date, ceremony }: { date: string; ceremony: string }) {
  const target = ceremonyTarget(date, ceremony);
  const [remain, setRemain] = useState<number | null>(null);
  useEffect(() => {
    if (target === null) return;
    let id: ReturnType<typeof setInterval> | undefined;
    const tick = () => {
      const left = target - Date.now();
      setRemain(left);
      if (left <= 0 && id) clearInterval(id);
    };
    id = setInterval(tick, 1000);
    tick();
    return () => { if (id) clearInterval(id); };
  }, [target]);
  if (target === null || remain === null || remain <= 0) return null;
  const total = Math.floor(remain / 1000);
  const units = [
    [Math.floor(total / 86400), 'ngày'],
    [Math.floor(total / 3600) % 24, 'giờ'],
    [Math.floor(total / 60) % 60, 'phút'],
    [total % 60, 'giây'],
  ] as const;
  const pad = (n: number) => String(n).padStart(2, '0');
  const spoken = units.map(([value, label]) => `${value} ${label}`).join(' ');
  return (
    <section className="countdown" aria-label={`Đếm ngược đến lễ tốt nghiệp: còn ${spoken}`}>
      <h3 className="countdown-title">Đếm ngược đến ngày lễ</h3>
      <div className="countdown-units" aria-hidden="true">
        {units.map(([value, label]) => (
          <span className="countdown-unit" key={label}>
            <strong>{label === 'ngày' ? value : pad(value)}</strong><span>{label}</span>
          </span>
        ))}
      </div>
    </section>
  );
}

function MemoryPhoto({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) return null;

  return (
    <figure className="polaroid">
      {/* eslint-disable-next-line @next/next/no-img-element -- Photos are supplied as data URLs. */}
      <img className="photo" src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} />
      <figcaption>Hẹn cậu ngày tốt nghiệp!</figcaption>
    </figure>
  );
}

function isHcmuteCampus(school: string) {
  const normalized = school.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const technicalSchool = /cong nghe ky thuat|su pham ky thuat/.test(normalized);
  const city = /ho chi minh|tp[.\s]*hcm/.test(normalized);
  return !normalized.trim() || /hcm[\s-]*ute/.test(normalized) || (technicalSchool && city);
}

export default function Invitation({ event, guest, preview, general }: InvitationProps) {
  const id = useId();
  const letterId = id + '-message';
  const meetingId = id + '-meeting';
  const [copyMessage, setCopyMessage] = useState('');
  // Public views start behind the envelope; the admin preview is open at once.
  const [opened, setOpened] = useState(!!preview);
  const [opening, setOpening] = useState(false);
  const greetingRef = useRef<HTMLHeadingElement>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (openTimer.current) clearTimeout(openTimer.current); }, []);
  useEffect(() => {
    if (opened && !preview) greetingRef.current?.focus({ preventScroll: true });
  }, [opened, preview]);

  function openEnvelope() {
    if (opened || opening) return;
    setOpening(true);
    // music.js unlocks the pending default-on playback on this first gesture
    // (its capture-phase document listener), so no separate audio call here.
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    openTimer.current = setTimeout(() => { setOpening(false); setOpened(true); }, reduce ? 0 : 700);
  }
  // Random after mount only, so SSR/hydration markup matches.
  const [flowers, setFlowers] = useState<CSSProperties[]>([]);
  useEffect(() => {
    const tones = ['#c65d3b', '#c94f6d', '#d9934e', '#b84a39', '#cf7a5a', '#bd5a78'];
    setFlowers(Array.from({ length: 24 }, () => {
      const dur = 18 + Math.random() * 12;
      return {
        '--x': (Math.random() * 96).toFixed(1) + '%',
        '--size': (18 + Math.random() * 12).toFixed(1) + 'px',
        '--dur': dur.toFixed(1) + 's',
        '--delay': (-Math.random() * dur).toFixed(1) + 's',
        '--drift': (Math.random() * 3 - 1.5).toFixed(2) + 'rem',
        '--tilt': (Math.random() * 100 - 50).toFixed(1) + 'deg',
        '--tone': tones[Math.floor(Math.random() * tones.length)],
      } as CSSProperties;
    }));
  }, []);
  const date = formatEventDate(event);
  const directions = event.directions.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const campusGuide = isHcmuteCampus(event.school);
  const address = event.address || (campusGuide ? '01 Võ Văn Ngân, TP Hồ Chí Minh' : '');
  const mapUrl = /^https?:\/\//i.test(event.mapUrl.trim()) ? event.mapUrl.trim()
    : campusGuide ? 'https://www.google.com/maps/search/?api=1&query=C%E1%BB%95ng+ch%C3%ADnh+HCM-UTE+V%C3%B5+V%C4%83n+Ng%C3%A2n' : '';

  async function copyAddress() {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopyMessage('Đã sao chép địa chỉ.');
    } catch {
      setCopyMessage('Bạn có thể bôi đen địa chỉ ở trên để sao chép.');
    }
  }

  return (
    <article className="invitation paper" data-envelope={opened ? 'open' : 'closed'}>
      {!preview && (
        <noscript>{/* No JS: skip the envelope so the invitation stays readable. */}
          <style>{`article[data-envelope="closed"] .spread,article[data-envelope="closed"] .wishes,article[data-envelope="closed"] .place-map,article[data-envelope="closed"] .nearby{display:block!important}article[data-envelope="closed"] .wishes-shortcut{display:inline-flex!important}article[data-envelope="closed"] .envelope-cover{display:none!important}`}</style>
        </noscript>
      )}
      <div className="stage">
        <div className="petals" aria-hidden="true">
          {flowers.map((style, index) => <span key={index} className="petal" style={style} />)}
        </div>
        {!preview && <BackgroundMusic />}
        <a className="wishes-shortcut" href="#wishes">Bảng lời chúc ↓</a>
        {!preview && !opened && (
          <section className={`envelope-cover${opening ? ' is-opening' : ''}`} aria-labelledby={id + '-envelope-title'}>
            <div className="envelope" aria-hidden="true">
              <div className="envelope-letter" />
              <div className="envelope-body" />
              <div className="envelope-flap" />
              <div className="envelope-seal">L</div>
            </div>
            <p className="envelope-title" id={id + '-envelope-title'}>Thư mời lễ tốt nghiệp</p>
            <button
              type="button"
              className="envelope-open"
              onClick={openEnvelope}
              aria-expanded={opening || opened}
              aria-controls={id + '-content'}
            >Mở thiệp</button>
          </section>
        )}
        <div className="spread" id={id + '-content'}>
          <div className="posterPane">
            <Poster name={general ? 'My friend.' : guest.name} event={event} />
          </div>
          <div className="letterPane">
            <section className="message" data-chapter="letter" aria-labelledby={letterId}>
              <div className="letterBody">
                <h2 id={letterId} ref={greetingRef} tabIndex={-1}>{`${guest.name} ơi,`}</h2>
                <p className="note">{guest.note || 'Mình mời cậu đến dự lễ tốt nghiệp và chụp cùng mình một tấm ảnh kỷ niệm nhé!'}</p>
                <p className="signature">{guest.sender?.trim() || event.host}</p>
              </div>
              <MemoryPhoto key={guest.photo} src={guest.photo} alt={'Ảnh kỷ niệm của ' + guest.name} />
            </section>

            <section className="meeting" data-chapter="schedule" aria-labelledby={meetingId}>
              <div className="noteSheet">
                <div className="meetingHead">
                  <h2 id={meetingId}>{general ? 'Hẹn gặp bạn' : 'Hẹn gặp cậu'}</h2>
                  <p className="dateLine">
                    {date ? <time dateTime={event.date}>{date}</time> : 'Chưa chốt'}
                  </p>
                </div>
                <Countdown date={event.date} ceremony={event.ceremony} />
                <dl className="times">
                  <div><dt>Giờ làm lễ</dt><dd>{formatCeremonyTime(event)}</dd></div>
                  <div><dt>Giờ hẹn</dt><dd>{event.meeting ? formatTime(event.meeting) : 'Chưa cập nhật'}</dd></div>
                </dl>
                {event.school && <h3>{event.school}</h3>}
                <dl className="details">
                  {event.gate && <div><dt>Cổng vào</dt><dd>{event.gate}</dd></div>}
                  {event.spot && <div><dt>Địa điểm gặp</dt><dd>{event.spot}</dd></div>}
                  {event.contact && <div><dt>Liên hệ</dt><dd>{event.contact}</dd></div>}
                </dl>
                {address && <div className="mapRow">
                  <address>{address}</address>
                  <div className="actions">
                    {mapUrl && <a className="button" href={mapUrl} target="_blank" rel="noopener noreferrer">Mở Google Maps <span aria-hidden="true">↗</span></a>}
                    <button type="button" className="copy" onClick={copyAddress}>Sao chép địa chỉ</button>
                  </div>
                </div>}
                {!address && mapUrl && <div className="mapRow">
                  <div className="actions">
                    <a className="button" href={mapUrl} target="_blank" rel="noopener noreferrer">Mở Google Maps <span aria-hidden="true">↗</span></a>
                  </div>
                </div>}
                <p className="status" role="status">{copyMessage}</p>
                {directions.length > 0 && <div className="directions">
                  <h4>Chỉ dẫn</h4>
                  <ol>{directions.map((line, index) => <li key={index}>{line}</li>)}</ol>
                </div>}
              </div>
            </section>
          </div>
        </div>
      </div>
      <Wishes preview={preview} />
      {campusGuide && <section className="place-map" aria-labelledby="place-map-title">
        <h2 id="place-map-title">Đến chỗ hẹn</h2>
        <iframe
          title="Bản đồ Trường Đại học Công nghệ Kỹ thuật Thành phố Hồ Chí Minh"
          src={'https://www.google.com/maps?q=' + encodeURIComponent('Trường Đại học Công nghệ Kỹ thuật Thành phố Hồ Chí Minh, 1 Võ Văn Ngân, Thủ Đức, Hồ Chí Minh') + '&z=16&output=embed'}
          loading="lazy"
        />
        <figure>
          <a href="/campus-guide/so-do.svg" target="_blank" rel="noopener noreferrer" aria-label="Sơ đồ đường đi trong trường, mở xem lớn">
            {/* eslint-disable-next-line @next/next/no-img-element -- Existing SVG route map. */}
            <img src="/campus-guide/so-do.svg" alt="Sơ đồ đường đi từ cổng Võ Văn Ngân đến hội trường lớn" loading="lazy" />
          </a>
          <figcaption>Sơ đồ đường đi trong trường — nhấn để xem lớn.</figcaption>
        </figure>
      </section>}
      <Gathering event={event} />
    </article>
  );
}
