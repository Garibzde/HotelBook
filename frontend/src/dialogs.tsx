import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowUpRight, CalendarDays, CircleCheck, CreditCard, RefreshCw, X } from 'lucide-react';
import { api, ApiError, mediaUrl, type Booking, type Hotel, type Payment, type Room, type Session, type Stay } from './api';
import { cityName, dateLabel, daysFromToday, money, statuses } from './presentation';

export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Əməliyyat tamamlanmadı.';

export function Modal({ title, children, close, wide = false }: { title: string; children: ReactNode; close: () => void; wide?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const active = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (active instanceof HTMLElement && active.isConnected) active.focus();
    };
  }, []);
  return <dialog ref={dialog} className={wide ? 'modal modal-wide' : 'modal'} aria-labelledby="modal-title" onCancel={(event) => { event.preventDefault(); close(); }}>
    <header className="modal-header"><h2 id="modal-title">{title}</h2><button className="icon-button" type="button" onClick={close} aria-label="Pəncərəni bağla"><X size={22} /></button></header>
    {children}
  </dialog>;
}

export function AuthForm({ signedIn }: { signedIn: (session: Session) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setError(''); setBusy(true);
    try { signedIn((await api.session(mode, form)).data); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  return <>
    <div className="mode-switch" aria-label="Hesab əməliyyatı">
      <button type="button" aria-pressed={mode === 'login'} disabled={busy} onClick={() => { setMode('login'); setError(''); }}>Daxil ol</button>
      <button type="button" aria-pressed={mode === 'register'} disabled={busy} onClick={() => { setMode('register'); setError(''); }}>Qeydiyyat</button>
    </div>
    <form className="stack-form" onSubmit={submit}>
      {mode === 'register' && <label>Ad və soyad<input name="name" autoComplete="name" required minLength={2} maxLength={80} /></label>}
      <label>E-poçt<input name="email" type="email" autoComplete="email" required /></label>
      <label>Şifrə<input name="password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required minLength={mode === 'register' ? 8 : undefined} maxLength={72} aria-describedby={mode === 'register' ? 'password-hint' : undefined} /></label>
      {mode === 'register' && <small id="password-hint">Ən azı 8 simvol, bir hərf və bir rəqəm.</small>}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      <button className="button primary" disabled={busy}>{busy ? 'Gözlə…' : mode === 'login' ? 'Hesaba daxil ol' : 'Hesab yarat'}</button>
    </form>
  </>;
}

export function Reservation({ room, stay, session, complete, expired }: { room: Room; stay: Stay; session: Session; complete: (booking: Booking) => void; expired: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function reserve() {
    setBusy(true); setError('');
    try { complete((await api.reserve(room.id, stay, session.token)).data); }
    catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) expired();
      else setError(errorMessage(cause));
    } finally { setBusy(false); }
  }

  return <div className="reservation">
    <p className="muted">{room.hotel.name}, {cityName(room.hotel.city)}</p>
    <div className="reservation-line"><CalendarDays size={20} /><span>{dateLabel(stay.checkIn)} – {dateLabel(stay.checkOut)} · {stay.guests} qonaq</span></div>
    <div className="cost-line"><span>{room.nights} gecə üçün cəmi</span><strong>{money(room.totalPrice)}</strong></div>
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    <button className="button primary" type="button" disabled={busy} onClick={reserve}>{busy ? 'Rezervasiya edilir…' : 'Rezervasiyanı yarat'} <ArrowUpRight size={17} /></button>
  </div>;
}

export function HotelDetails({ hotel, search }: { hotel: Hotel; search: (city: string) => void }) {
  const [detail, setDetail] = useState<Hotel>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api.hotel(hotel.id, controller.signal).then(({ data }) => setDetail(data)).catch((cause) => { if (!controller.signal.aborted) setError(errorMessage(cause)); });
    return () => controller.abort();
  }, [hotel.id]);
  return <div className="reservation">
    {detail?.images?.[0] && <img className="hotel-detail-photo" src={mediaUrl(detail.images[0].url)} alt={hotel.name} />}
    <p className="muted">{cityName(hotel.city)} · {hotel.address}</p>
    <p>{hotel.description}</p>
    {detail?.averageRating != null && <p>Qonaq qiymətləndirməsi <strong>{detail.averageRating}/5</strong> ({detail.reviewCount} rəy)</p>}
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    <button type="button" className="button primary" onClick={() => search(hotel.city)}>{cityName(hotel.city)} üzrə boş otaqlar <ArrowUpRight size={17} /></button>
  </div>;
}

export function BookingList({ session, created, expired }: { session: Session; created?: number; expired: () => void }) {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [pay, setPay] = useState<Record<number, Payment>>({});
  const [active, setActive] = useState<number>();
  const [confirmCancel, setConfirmCancel] = useState<number>();
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api.bookings(session, page, controller.signal).then(({ data, meta }) => {
      setBookings(data); setPages(meta?.totalPages ?? 1);
    }).catch((cause) => {
      if (controller.signal.aborted) return;
      if (cause instanceof ApiError && cause.status === 401) expired();
      else setError(errorMessage(cause));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [session, page, revision, expired]);

  async function act(booking: Booking, action: 'payment' | 'cancel' | 'CHECKED_IN' | 'COMPLETED') {
    setActive(booking.id); setError('');
    try {
      if (action === 'payment') {
        const { data } = await api.payment(booking.id, session.token);
        setPay((before) => ({ ...before, [booking.id]: data }));
      } else {
        if (action === 'cancel') await api.cancel(booking.id, session.token);
        else await api.status(booking.id, action, session.token);
        setConfirmCancel(undefined); setRevision((value) => value + 1);
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) expired();
      else setError(errorMessage(cause));
    } finally { setActive(undefined); }
  }

  return <div className="booking-list" aria-busy={loading}>
    {created && <p className="notice notice-success" role="status"><CircleCheck size={19} /> Rezervasiya #{created} yaradıldı.</p>}
    <div className="booking-toolbar"><p className="muted">{session.user.role === 'USER' ? 'Səfərlərini və ödəniş statusunu burada izlə.' : 'İdarə edə bildiyin rezervasiyaların siyahısı.'}</p><button className="icon-button" type="button" aria-label="Rezervasiyaları yenilə" onClick={() => { setError(''); setRevision((value) => value + 1); }} disabled={loading}><RefreshCw size={18} /></button></div>
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    {loading && <p role="status">Rezervasiyalar yüklənir…</p>}
    {!loading && !error && bookings.length === 0 && <p className="empty-state">Hələ rezervasiya yoxdur.</p>}
    {bookings.map((booking) => {
      const payable = booking.status === 'PENDING' && (!booking.expiresAt || Date.parse(booking.expiresAt) > Date.now());
      const cancelable = (booking.status === 'PENDING' || booking.status === 'CONFIRMED') && booking.checkIn.slice(0, 10) > daysFromToday(0);
      const payment = pay[booking.id];
      return <article className="booking-item" key={booking.id}>
        <div className="booking-title"><div><h3>{booking.room.hotel.name}</h3><p>{booking.room.name} · #{booking.id}{booking.user ? ` · ${booking.user.name}` : ''}</p></div><span className={`status status-${booking.status.toLowerCase()}`}>{statuses[booking.status]}</span></div>
        <p className="booking-dates">{dateLabel(booking.checkIn)} – {dateLabel(booking.checkOut)} · {booking.guests} qonaq <strong>{money(booking.totalPrice)}</strong></p>
        {payment && payable && <p className="notice">Test ödənişi #{payment.id} yaradıldı. Təsdiq gəldikdən sonra siyahını yenilə.</p>}
        <div className="booking-actions">
          {session.user.role === 'USER' && payable && !payment && <button className="button primary" type="button" disabled={active !== undefined} onClick={() => void act(booking, 'payment')}><CreditCard size={17} /> Test ödənişini başlat</button>}
          {session.user.role === 'USER' && cancelable && confirmCancel !== booking.id && <button className="button outline" type="button" disabled={active !== undefined} onClick={() => setConfirmCancel(booking.id)}>Rezervasiyanı ləğv et</button>}
          {confirmCancel === booking.id && <><button className="button danger" type="button" disabled={active !== undefined} onClick={() => void act(booking, 'cancel')}>Ləğvi təsdiqlə</button><button className="button outline" type="button" onClick={() => setConfirmCancel(undefined)}>Geri</button></>}
          {session.user.role !== 'USER' && booking.status === 'CONFIRMED' && <button className="button outline" type="button" disabled={active !== undefined} onClick={() => void act(booking, 'CHECKED_IN')}>Girişi qeyd et</button>}
          {session.user.role !== 'USER' && booking.status === 'CHECKED_IN' && <button className="button outline" type="button" disabled={active !== undefined} onClick={() => void act(booking, 'COMPLETED')}>Tamamla</button>}
        </div>
      </article>;
    })}
    {pages > 1 && <div className="pagination"><button className="button outline" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>Əvvəlki</button><span>{page} / {pages}</span><button className="button outline" disabled={page >= pages || loading} onClick={() => setPage(page + 1)}>Növbəti</button></div>}
  </div>;
}
