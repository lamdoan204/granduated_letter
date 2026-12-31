'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import Invitation from '../../components/Invitation';
import Poster from '../../components/Poster';
import type { EventInfo, Guest, Place, State, Wish } from '../../types';
import styles from './admin.module.css';

type AdminState = State & { wishes: Wish[] };
const blankGuest: Guest = { id: '', name: '', sender: '', note: '', photo: '', token: '', sent: false };
type EventField = {
  key: Exclude<keyof EventInfo, 'gatePhoto' | 'directions' | 'stopPhotos' | 'hallPhoto' | 'places' | 'dinner'>;
  label: string;
  type?: string;
};

const scheduleFields: EventField[] = [
  { key: 'date', label: 'Ngày lễ (trên thiệp)', type: 'date' },
  { key: 'ceremony', label: 'Giờ bắt đầu lễ (trên thiệp)', type: 'time' },
  { key: 'ceremonyEnd', label: 'Giờ kết thúc lễ (không bắt buộc)', type: 'time' },
  { key: 'meeting', label: 'Giờ hẹn', type: 'time' },
];

const eventFields: EventField[] = [
  { key: 'host', label: 'Người mời mặc định' },
  { key: 'school', label: 'Trường' },
  { key: 'address', label: 'Địa chỉ' },
  { key: 'gate', label: 'Cổng vào' },
  { key: 'spot', label: 'Địa điểm gặp' },
  { key: 'contact', label: 'Liên hệ' },
  { key: 'mapUrl', label: 'Đường dẫn Google Maps', type: 'url' },
];

const placeKinds: { value: Place['kind']; label: string }[] = [
  { value: 'wait', label: 'Chỗ chờ' },
  { value: 'store', label: 'Cửa hàng' },
  { value: 'food', label: 'Chỗ ăn uống' },
];

type GuestAction = 'revoke' | 'rotate' | 'delete' | 'sent';
type Action = { action: 'login'; password: string } | { action: 'logout' }
  | { action: 'event'; event: EventInfo } | { action: 'save'; guest: Guest }
  | { action: GuestAction; id: string } | { action: 'deleteWish'; id: number };

async function compressPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Trình duyệt không thể xử lý ảnh.');

    const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
    for (let size = scale; ; size *= 0.75) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * size));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * size));
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.88, 0.72, 0.55, 0.4]) {
        const data = canvas.toDataURL('image/jpeg', quality);
        if (data.startsWith('data:image/jpeg;') && data.length <= 600_000) return data;
      }
      if (canvas.width === 1 && canvas.height === 1) break;
    }
    throw new Error('Không thể nén ảnh xuống 600 KB.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function PhotoField({ label, value, onFile, onRemove }: {
  label: string;
  value: string;
  onFile: (file: File) => void;
  onRemove: () => void;
}) {
  return (
    <div className={styles.photo}>
      <label>
        {label}
        <input type="file" accept="image/*" onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (file) onFile(file);
        }} />
      </label>
      {value && <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={value} alt={label} />
        <button type="button" onClick={onRemove}>Bỏ ảnh</button>
      </>}
    </div>
  );
}

export default function AdminPage() {
  const [state, setState] = useState<AdminState | null>(null);
  const [eventDraft, setEventDraft] = useState<EventInfo | null>(null);
  const [guestDraft, setGuestDraft] = useState<Guest>(blankGuest);
  const [password, setPassword] = useState('');
  const [search, setSearch] = useState('');
  const [previewId, setPreviewId] = useState('');
  const [preview, setPreview] = useState<{ event: EventInfo; guest: Guest } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/admin', { cache: 'no-store', signal: controller.signal });
        if (response.status === 401) return;
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Không tải được dữ liệu.');
        setState(data);
        setEventDraft(data.event);
      } catch (failure) {
        if (!controller.signal.aborted) setError(message(failure));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (preview && !dialog.current?.open) dialog.current?.showModal();
  }, [preview]);

  function clearSession() {
    setState(null);
    setEventDraft(null);
    setGuestDraft(blankGuest);
    setPreview(null);
    setSearch('');
    setPreviewId('');
  }

  async function run(action: Action, success: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const response = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action),
      });
      if (response.status === 401 && action.action !== 'login') {
        clearSession();
        throw new Error('Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.');
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Không thể thực hiện thao tác.');
      if (action.action === 'logout') {
        clearSession();
      } else {
        const next: AdminState = data;
        setState(next);
        if (action.action === 'login' || action.action === 'event') {
          setEventDraft(next.event);
        }
        if (action.action === 'login') setPassword('');
        if (action.action === 'save') setGuestDraft(blankGuest);
        const actionId = 'id' in action ? action.id : '';
        if (typeof actionId === 'string' && actionId === guestDraft.id) {
          const updated = next.guests.find((guest) => guest.id === actionId);
          setGuestDraft((draft) => updated ? { ...draft, token: updated.token, sent: updated.sent } : blankGuest);
        }
      }
      setStatus(success);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  async function upload(file: File, apply: (value: string) => void) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      apply(await compressPhoto(file));
    } catch {
      setError('Không thể xử lý ảnh. Hãy chọn một tệp ảnh khác.');
    } finally {
      setBusy(false);
    }
  }

  async function copyLink(token: string) {
    const link = new URL('/moi/' + encodeURIComponent(token), window.location.origin).href;
    setError('');
    setStatus('');
    try {
      await navigator.clipboard.writeText(link);
      setStatus('Đã sao chép liên kết.');
    } catch {
      window.prompt('Sao chép liên kết thiệp', link);
    }
  }

  function saveGuest(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = guestDraft.name.trim();
    if (!name) {
      setError('Hãy nhập tên khách.');
      return;
    }
    void run({ action: 'save', guest: { ...guestDraft, name, sender: (guestDraft.sender ?? '').trim() } }, 'Đã lưu thiệp.');
  }

  function saveEvent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!eventDraft) return;
    let validationError = '';
    if (eventDraft.ceremonyEnd && (!eventDraft.ceremony || eventDraft.ceremonyEnd <= eventDraft.ceremony)) {
      validationError = 'Giờ kết thúc lễ phải sau giờ bắt đầu lễ.';
    } else if (eventDraft.places?.some((place) => !place.name.trim())) {
      validationError = 'Hãy nhập tên cho từng địa điểm.';
    }
    if (validationError) {
      setError(validationError);
      setStatus('');
      return;
    }
    void run({ action: 'event', event: eventDraft }, 'Đã cập nhật thông tin trên các thiệp.');
  }

  const feedback = <div aria-live="polite" className={styles.feedback}>
    {error && <p role="alert">{error}</p>}
    {status && <p>{status}</p>}
  </div>;

  if (loading) return <main className={styles.page}><p role="status">Đang tải…</p></main>;

  if (!state || !eventDraft) return (
    <main className={styles.page}>
      <form className={styles.login} onSubmit={(e) => {
        e.preventDefault();
        void run({ action: 'login', password }, 'Đã đăng nhập.');
      }}>
        <h1>Quản lý thiệp mời</h1>
        <label>Mật khẩu
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button className={styles.primary} disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
        {feedback}
      </form>
    </main>
  );

  const visibleGuests = state.guests.filter((guest) =>
    guest.name.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')));
  const sampleGuest = state.guests.find((guest) => guest.id === previewId)
    ?? state.guests[0] ?? { ...blankGuest, name: 'Bạn của mình' };
  const places = eventDraft.places ?? [];

  function updatePlace(index: number, changes: Partial<Place>) {
    setEventDraft((previous) => previous && {
      ...previous,
      places: (previous.places ?? []).map((place, i) => i === index ? { ...place, ...changes } : place),
    });
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>Quản lý thiệp mời</h1>
        <button type="button" disabled={busy} onClick={() => void run({ action: 'logout' }, '')}>Đăng xuất</button>
      </header>
      <nav className={styles.shortcuts} aria-label="Chuyển nhanh">
        <a href="#event-info">Thông tin lễ</a>
        <a href="#places-editor-heading">Địa điểm quanh trường</a>
        <a href="#wishes-admin">Lời chúc</a>
        <a href="#guest-editor">Thiệp khách</a>
      </nav>
      {feedback}
      <div className={styles.columns}>
        <form className={styles.panel} id="event-info" onSubmit={saveEvent}>
          <h2>Thông tin lễ</h2>
          <fieldset disabled={busy}>
            <div className={styles.scheduleFields}>
              {scheduleFields.map(({ key, label, type }) => (
                <label key={key}>{label}
                  <input type={type} value={eventDraft[key] ?? ''}
                    required={key === 'ceremony' && Boolean(eventDraft.ceremonyEnd)}
                    min={key === 'ceremonyEnd' ? eventDraft.ceremony || undefined : undefined}
                    onChange={(e) => setEventDraft({ ...eventDraft, [key]: e.target.value })} />
                </label>
              ))}
            </div>
            <p className={styles.hint}>Giờ hẹn hiển thị trong phần hẹn gặp.</p>
            <div className={`${styles.posterPreview} ${styles.eventPosterPreview}`}>
              <p className={styles.previewCaption}>Xem trước ảnh thiệp</p>
              <Poster name={guestDraft.name.trim() || 'Bạn của mình'} event={eventDraft} />
            </div>
            <div className={styles.fields}>
              {eventFields.map(({ key, label, type }) => (
                <label key={key}>{label}
                  <input type={type ?? 'text'} value={eventDraft[key] ?? ''} onChange={(e) => setEventDraft({ ...eventDraft, [key]: e.target.value })} />
                </label>
              ))}
            </div>
            <label>Chỉ dẫn chữ (mỗi dòng một bước, không bắt buộc)
              <textarea rows={3} maxLength={10000} value={eventDraft.directions} onChange={(e) => setEventDraft({ ...eventDraft, directions: e.target.value })} />
            </label>
            <section className={styles.formSection} aria-labelledby="places-editor-heading">
              <h3 id="places-editor-heading">Địa điểm quanh trường</h3>
              {places.map((place, index) => (
                <div key={index} className={styles.item}>
                  <label>Loại địa điểm
                    <select value={place.kind} onChange={(e) => updatePlace(index, { kind: e.target.value as Place['kind'] })}>
                      {placeKinds.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}
                    </select>
                  </label>
                  <label>Tên địa điểm
                    <input required maxLength={300} value={place.name} onChange={(e) => updatePlace(index, { name: e.target.value })} />
                  </label>
                  <label>Địa chỉ
                    <input maxLength={1000} value={place.address} onChange={(e) => updatePlace(index, { address: e.target.value })} />
                  </label>
                  <label>Đường dẫn Google Maps (không bắt buộc)
                    <input type="url" maxLength={2048} pattern="[hH][tT][tT][pP][sS]://.+" title="Đường dẫn bắt đầu bằng https://" value={place.mapUrl} placeholder="Tự tìm theo tên và địa chỉ" onChange={(e) => updatePlace(index, { mapUrl: e.target.value })} />
                  </label>
                  <button type="button" onClick={() => setEventDraft({
                    ...eventDraft, places: places.filter((_, i) => i !== index),
                  })}>Xóa địa điểm</button>
                </div>
              ))}
              <button type="button" onClick={() => setEventDraft({
                ...eventDraft, places: [...places, { kind: 'wait', name: '', address: '', mapUrl: '' }],
              })}>Thêm địa điểm</button>
            </section>
            {state.guests.length > 1 && <label>Khách dùng để xem trước
              <select value={sampleGuest.id} onChange={(e) => setPreviewId(e.target.value)}>
                {state.guests.map((guest, index) => <option key={guest.id} value={guest.id}>{guest.name} · {index + 1}</option>)}
              </select>
            </label>}
            <div className={styles.actions}>
              <button type="button" onClick={() => setPreview({ event: eventDraft, guest: sampleGuest })}>Xem trước thông tin lễ</button>
              <button className={styles.primary}>Lưu thông tin lễ</button>
            </div>
          </fieldset>
        </form>

        <form className={styles.panel} id="guest-editor" onSubmit={saveGuest}>
          <h2>{guestDraft.id ? 'Sửa thiệp' : 'Tạo thiệp'}</h2>
          <fieldset disabled={busy}>
            <label>Tên khách in trên thiệp
              <input required maxLength={300} value={guestDraft.name} onChange={(e) => setGuestDraft({ ...guestDraft, name: e.target.value })} />
            </label>
            <label>Người gửi
              <input maxLength={300} value={guestDraft.sender ?? ''}
                placeholder={eventDraft.host ? `Để trống để dùng người mời mặc định: ${eventDraft.host}` : 'Để trống để dùng người mời mặc định'}
                onChange={(e) => setGuestDraft({ ...guestDraft, sender: e.target.value })} />
            </label>
            <div className={styles.posterPreview}>
              <Poster name={guestDraft.name.trim() || 'Bạn của mình'} event={eventDraft} />
            </div>
            <label>Lời nhắn
              <textarea rows={5} value={guestDraft.note} onChange={(e) => setGuestDraft({ ...guestDraft, note: e.target.value })} />
            </label>
            <PhotoField label="Ảnh kỷ niệm" value={guestDraft.photo}
              onRemove={() => setGuestDraft({ ...guestDraft, photo: '' })}
              onFile={(file) => void upload(file, (photo) => setGuestDraft({ ...guestDraft, photo }))} />
            <div className={styles.actions}>
              <button type="button" onClick={() => setPreview({
                event: eventDraft, guest: { ...guestDraft, name: guestDraft.name.trim() || 'Bạn của mình', sender: (guestDraft.sender ?? '').trim() },
              })}>Xem trước thiệp</button>
              <button className={styles.primary}>{guestDraft.id ? 'Lưu thiệp' : 'Tạo liên kết'}</button>
              {guestDraft.id && <button type="button" onClick={() => setGuestDraft(blankGuest)}>Hủy sửa</button>}
            </div>
          </fieldset>
        </form>
      </div>

      <section className={styles.panel}>
        <h2>Danh sách khách ({state.guests.length})</h2>
        <label>Tìm theo tên <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        {!visibleGuests.length && <p>{state.guests.length ? 'Không tìm thấy khách phù hợp.' : 'Chưa có thiệp nào.'}</p>}
        <ul className={styles.guests}>
          {visibleGuests.map((guest) => (
            <li key={guest.id}>
              <div>
                <strong>{guest.name}</strong>
                <p>{[guest.token ? 'Liên kết đang hoạt động' : 'Đã thu hồi', guest.sent ? 'Đã gửi' : 'Chưa gửi'].join(' · ')}</p>
                {guest.note && <p className={styles.excerpt}>{guest.note}</p>}
              </div>
              <div className={styles.actions}>
                <button disabled={busy} onClick={() => {
                  const saved = state.guests.find(item => item.id === guestDraft.id) ?? blankGuest;
                  const dirty = saved.name !== guestDraft.name || (saved.sender ?? '') !== (guestDraft.sender ?? '') || saved.note !== guestDraft.note || saved.photo !== guestDraft.photo;
                  if (dirty && !window.confirm('Bỏ các thay đổi chưa lưu trên thiệp đang sửa?')) return;
                  setGuestDraft(guest);
                  document.getElementById('guest-editor')?.scrollIntoView({ block: 'start' });
                }}>Sửa</button>
                <button disabled={busy} onClick={() => setPreview({ event: state.event, guest })}>Xem thiệp</button>
                {guest.token && <>
                  <button disabled={busy} onClick={() => void copyLink(guest.token)}>Sao chép liên kết</button>
                  {!guest.sent && <button disabled={busy} onClick={() => void run({ action: 'sent', id: guest.id }, 'Đã đánh dấu gửi.')}>Đánh dấu đã gửi</button>}
                  <button disabled={busy} onClick={() => {
                    if (window.confirm('Thu hồi liên kết của ' + guest.name + '?')) {
                      void run({ action: 'revoke', id: guest.id }, 'Đã thu hồi liên kết.');
                    }
                  }}>Thu hồi</button>
                </>}
                <button disabled={busy} onClick={() => {
                  if (!guest.token || window.confirm('Cấp liên kết mới và vô hiệu hóa liên kết hiện tại?')) {
                    void run({ action: 'rotate', id: guest.id }, 'Đã cấp liên kết mới.');
                  }
                }}>Cấp liên kết mới</button>
                <button className={styles.danger} disabled={busy} onClick={() => {
                  if (window.confirm('Xóa vĩnh viễn thiệp của ' + guest.name + '?')) {
                    void run({ action: 'delete', id: guest.id }, 'Đã xóa thiệp.');
                  }
                }}>Xóa</button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.panel} id="wishes-admin">
        <h2>Bảng lời chúc ({state.wishes.length})</h2>
        <p className={styles.hint}>Lời chúc công khai trên bảng chung. Gỡ lời chúc rác sau khi xác nhận.</p>
        {!state.wishes.length
          ? <p>Chưa có lời chúc nào.</p>
          : <ul className={styles.wishList}>
            {state.wishes.map((wish) => <li key={wish.id}>
              <div>
                <strong>{wish.name}</strong>
                <p>{wish.message}</p>
              </div>
              <div className={styles.actions}>
                <button className={styles.danger} disabled={busy} onClick={() => {
                  if (window.confirm('Gỡ lời chúc của ' + wish.name + ' khỏi bảng?')) {
                    void run({ action: 'deleteWish', id: wish.id }, 'Đã gỡ lời chúc.');
                  }
                }}>Gỡ lời chúc</button>
              </div>
            </li>)}
          </ul>}
      </section>

      {preview && <dialog ref={dialog} className={styles.dialog} aria-label="Xem trước thiệp" onClose={() => setPreview(null)}>
        <div className={styles.dialogBar}>
          <button type="button" onClick={() => dialog.current?.close()}>Đóng xem trước</button>
        </div>
        <Invitation preview event={preview.event} guest={preview.guest} />
      </dialog>}
    </main>
  );
}

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Đã xảy ra lỗi. Vui lòng thử lại.';
}
