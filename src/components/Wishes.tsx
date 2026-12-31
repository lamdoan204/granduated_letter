'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { Wish } from '../types';
import WishBoard from './WishBoard';

type WishesResponse = { wishes?: Wish[]; nextCursor?: number | null; error?: string };
type BoardOperation = 'initial' | 'refresh' | 'more' | 'all' | 'submit';

function newRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

export default function Wishes({ preview = false }: { preview?: boolean }) {
  const messageId = useId();
  const [wishes, setWishes] = useState<Wish[]>([]);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [operation, setOperation] = useState<BoardOperation | null>(preview ? null : 'initial');
  const [boardError, setBoardError] = useState('');
  const [fitRequest, setFitRequest] = useState(0);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [newId, setNewId] = useState<number | null>(null);
  const activeOperation = useRef<BoardOperation | null>(null);
  const requestId = useRef('');
  const openButton = useRef<HTMLButtonElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(false);

  const loading = operation === 'initial';
  const submitting = operation === 'submit';

  async function loadPage(kind: Exclude<BoardOperation, 'submit'>, before: number | null = null) {
    if (preview || activeOperation.current) return;
    activeOperation.current = kind;
    setOperation(kind);
    setBoardError('');
    const append = kind === 'more' || kind === 'all';
    const allPages = kind !== 'more';
    const fallback = append ? 'Không tải thêm được lời chúc.' : 'Không tải được lời chúc.';
    let cursor = before;
    let fresh: Wish[] = [];
    try {
      do {
        const limit = allPages ? 30 : 12;
        const url = '/api/wishes?limit=' + limit + (cursor === null ? '' : '&before=' + cursor);
        const response = await fetch(url, { cache: 'no-store' });
        const data = await response.json().catch(() => ({})) as WishesResponse;
        const page = data.wishes;
        if (!response.ok || !Array.isArray(page)) throw new Error(data.error || fallback);
        const next = data.nextCursor ?? null;
        if (next !== null && cursor !== null && next >= cursor) throw new Error(fallback);
        if (append) {
          setWishes((previous) => {
            const merged = new Map([...previous, ...page].map((wish) => [wish.id, wish]));
            return [...merged.values()].sort((a, b) => b.id - a.id);
          });
        } else {
          // Accumulate pages so a failed later page keeps the ones already loaded.
          fresh = [...fresh, ...page];
          setWishes(fresh);
        }
        cursor = next;
        setNextCursor(cursor);
      } while (allPages && cursor !== null);
    } catch (failure) {
      setBoardError(failure instanceof Error ? failure.message : fallback);
    } finally {
      if (allPages) setFitRequest((request) => request + 1);
      activeOperation.current = null;
      setOperation(null);
    }
  }

  useEffect(() => {
    if (!preview) void loadPage('initial');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview]);

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      nameInput.current?.focus();
    } else if (wasOpen.current) {
      wasOpen.current = false;
      openButton.current?.focus();
    }
  }, [open]);

  function closeForm() {
    setOpen(false);
    setName('');
    setMessage('');
    setFormError('');
    requestId.current = '';
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (activeOperation.current || preview) return;
    const trimmedName = name.trim();
    const trimmedMessage = message.trim();
    if ([...trimmedName].length > 50) {
      setFormError('Tên hiển thị tối đa 50 ký tự.');
      return;
    }
    if ([...trimmedMessage].length < 1) {
      setFormError('Hãy nhập lời chúc trước khi dán lên bảng.');
      return;
    }
    if ([...trimmedMessage].length > 500) {
      setFormError('Lời chúc tối đa 500 ký tự.');
      return;
    }
    const submittedId = requestId.current || newRequestId();
    requestId.current = submittedId;
    activeOperation.current = 'submit';
    setOperation('submit');
    setFormError('');
    try {
      const response = await fetch('/api/wishes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: submittedId, name: trimmedName, message: trimmedMessage }),
      });
      const data = await response.json().catch(() => ({})) as { wish?: Wish; error?: string };
      if (!response.ok || !data.wish) {
        throw new Error(data.error || 'Không gửi được lời chúc. Vui lòng thử lại.');
      }
      const wish = data.wish;
      setBoardError('');
      setWishes((previous) => previous.some((item) => item.id === wish.id)
        ? previous
        : [wish, ...previous].sort((a, b) => b.id - a.id));
      setNewId(wish.id);
      if (requestId.current === submittedId) closeForm();
    } catch (failure) {
      if (requestId.current === submittedId) {
        setFormError(failure instanceof Error ? failure.message : 'Không gửi được lời chúc. Vui lòng thử lại.');
      }
    } finally {
      activeOperation.current = null;
      setOperation(null);
    }
  }

  return (
    <section className="wishes" id="wishes" aria-labelledby="wishes-title">
      <div className="wishes-head">
        <div>
          <h2 id="wishes-title">Bảng lời chúc</h2>
          <p className="wishes-note">
            Lời chúc hiển thị công khai.
          </p>
        </div>
        {!preview && !open && <button ref={openButton} type="button" className="wishes-open" onClick={() => setOpen(true)}>Viết lời chúc</button>}
      </div>

      {preview ? (
        <p className="wishes-preview">Chế độ xem trước: bảng lời chúc.</p>
      ) : (
        <>
          {open && <form className="wish-form" onSubmit={submit}>
            <label>
              Tên hiển thị (không bắt buộc)
              <input
                ref={nameInput}
                value={name}
                maxLength={50}
                placeholder="Ẩn danh"
                autoComplete="off"
                onChange={(event) => { setName(event.target.value); setFormError(''); requestId.current = ''; }}
              />
            </label>
            <div className="wish-field">
              <label htmlFor={messageId}>Lời chúc</label>
              <textarea
                id={messageId}
                required
                value={message}
                maxLength={500}
                rows={4}
                aria-describedby="wish-public-note wish-error"
                onChange={(event) => { setMessage(event.target.value); setFormError(''); requestId.current = ''; }}
              />
            </div>
            <p className="wishes-note" id="wish-public-note">
              Hiển thị công khai. ({[...message.trim()].length}/500)
            </p>
            <p className="wish-error" id="wish-error" role="alert">{formError}</p>
            <div className="wish-actions">
              <button type="submit" className="wish-submit" disabled={operation !== null}>
                {submitting ? 'Đang gửi…' : 'Dán lên bảng'}
              </button>
              <button type="button" className="wish-cancel" disabled={submitting} onClick={closeForm}>Hủy</button>
            </div>
          </form>}

          {loading && <p className="wishes-status" role="status">Đang tải lời chúc…</p>}
          {boardError && <p className="wish-error" role="alert">{boardError}</p>}
          {!loading && !wishes.length && !boardError && (
            <p className="wishes-empty">Chưa có lời chúc nào.</p>
          )}
          {wishes.length > 0 && <WishBoard wishes={wishes} newId={newId} fitRequest={fitRequest} />}
          <div className="wishes-actions">
            {nextCursor !== null && <button type="button" className="wishes-more" disabled={operation !== null} onClick={() => void loadPage('more', nextCursor)}>
              {operation === 'more' ? 'Đang tải…' : 'Tải thêm lời chúc'}
            </button>}
            {nextCursor !== null && <button type="button" className="wishes-more" disabled={operation !== null} onClick={() => void loadPage('all', nextCursor)}>
              {operation === 'all' ? 'Đang tải tất cả…' : 'Tải tất cả'}
            </button>}
            <button type="button" className="wishes-refresh" disabled={operation !== null} onClick={() => void loadPage('refresh')}>
              {operation === 'refresh' ? 'Đang cập nhật…' : 'Cập nhật lời mới'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
