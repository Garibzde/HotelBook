import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowUpRight, CalendarDays, CircleCheck, CreditCard, RefreshCw, Star, X } from 'lucide-react';
import { api, ApiError, mediaUrl, type Booking, type Hotel, type Payment, type Review, type ReviewInput, type Room, type Session, type Stay } from './api';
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

export function AuthForm({ signedIn, notice }: { signedIn: (session: Session) => void; notice?: string }) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(notice);

  function change(next: typeof mode) { setMode(next); setError(''); setMessage(undefined); }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setError(''); setMessage(undefined); setBusy(true);
    try {
      if (mode === 'forgot') {
        await api.forgotPassword(String(form.email));
        setMessage('Bu e-poçtla qonaq hesabı varsa, bərpa linki göndərildi. Link 30 dəqiqə işləyir. Spam qovluğuna da bax.');
      } else signedIn((await api.session(mode, form)).data);
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  return <>
    {mode !== 'forgot' && <div className="mode-switch" aria-label="Hesab əməliyyatı">
      <button type="button" aria-pressed={mode === 'login'} disabled={busy} onClick={() => change('login')}>Daxil ol</button>
      <button type="button" aria-pressed={mode === 'register'} disabled={busy} onClick={() => change('register')}>Qeydiyyat</button>
    </div>}
    <form className="stack-form" onSubmit={submit}>
      {mode === 'forgot' && <p className="muted form-intro">Qeydiyyatdan keçdiyin e-poçtu yaz. Yeni şifrə təyin etmək üçün link göndərəcəyik.</p>}
      {mode === 'register' && <label>Ad və soyad<input name="name" autoComplete="name" required minLength={2} maxLength={80} /></label>}
      <label>E-poçt<input name="email" type="email" autoComplete="email" required /></label>
      {mode !== 'forgot' && <label>Şifrə<input name="password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required minLength={mode === 'register' ? 8 : undefined} maxLength={72} aria-describedby={mode === 'register' ? 'password-hint' : undefined} /></label>}
      {mode === 'register' && <small id="password-hint">Ən azı 8 simvol, bir hərf və bir rəqəm.</small>}
      {message && <p className="notice notice-success" role="status">{message}</p>}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      <button className="button primary" disabled={busy}>{busy ? 'Gözlə…' : { login: 'Hesaba daxil ol', register: 'Hesab yarat', forgot: 'Bərpa linki göndər' }[mode]}</button>
      {mode === 'login' && <button className="text-link form-link" type="button" disabled={busy} onClick={() => change('forgot')}>Şifrəni unutmusan?</button>}
      {mode === 'forgot' && <button className="text-link form-link" type="button" disabled={busy} onClick={() => change('login')}>Girişə qayıt</button>}
    </form>
  </>;
}

export function ResetPasswordForm({ token, done }: { token: string; done: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password'));
    if (password !== form.get('repeat')) return setError('Şifrələr eyni deyil.');
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return setError('Şifrədə ən azı bir hərf və bir rəqəm olmalıdır.');
    setError(''); setBusy(true);
    try { await api.resetPassword(token, password); done(); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  return <form className="stack-form" onSubmit={submit}>
    <label>Yeni şifrə<input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} aria-describedby="reset-hint" /></label>
    <small id="reset-hint">Ən azı 8 simvol, bir hərf və bir rəqəm.</small>
    <label>Şifrəni təkrarla<input name="repeat" type="password" autoComplete="new-password" required maxLength={72} /></label>
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    <button className="button primary" disabled={busy}>{busy ? 'Gözlə…' : 'Şifrəni dəyiş'}</button>
  </form>;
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

function Stars({ rating }: { rating: number }) {
  return <span className="stars" role="img" aria-label={`5 ulduzdan ${rating}`}>{[1, 2, 3, 4, 5].map((value) => <Star key={value} size={16} fill={value <= rating ? 'currentColor' : 'none'} aria-hidden="true" />)}</span>;
}

function HotelReviews({ hotelId }: { hotelId: number }) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api.reviews(hotelId, page, controller.signal).then(({ data, meta }) => {
      setReviews((before) => page === 1 ? data : [...before, ...data.filter(({ id }) => !before.some((review) => review.id === id))]);
      setPages(meta?.totalPages ?? 1);
    }).catch((cause) => { if (!controller.signal.aborted) setError(errorMessage(cause)); });
    return () => controller.abort();
  }, [hotelId, page]);

  return <section className="reviews" aria-labelledby="reviews-title">
    <h3 id="reviews-title">Qonaq rəyləri</h3>
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    {pages > 0 && reviews.length === 0 && <p className="muted">Hələ rəy yoxdur.</p>}
    {reviews.length > 0 && <ul>{reviews.map((review) => <li key={review.id}>
      <p className="review-head"><strong>{review.author}</strong><Stars rating={review.rating} /></p>
      {review.comment && <p className="review-text">{review.comment}</p>}
      <small className="muted">{dateLabel(review.createdAt)} {new Date(review.createdAt).getUTCFullYear()}</small>
    </li>)}</ul>}
    {page < pages && <button className="button outline" type="button" onClick={() => setPage(page + 1)}>Daha çox rəy</button>}
  </section>;
}

function ReviewForm({ booking, session, saved, close, expired }: { booking: Booking; session: Session; saved: (review: ReviewInput) => void; close: () => void; expired: () => void }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rating) return setError('Ulduz sayını seç.');
    setError(''); setBusy(true);
    try {
      const text = comment.trim();
      saved((await api.review(booking.id, { rating, ...(text && { comment: text }) }, session.token)).data);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) expired();
      else setError(errorMessage(cause));
    } finally { setBusy(false); }
  }

  return <form className="stack-form card-form" aria-label="Rəy yaz" onSubmit={submit}>
    <fieldset className="star-input"><legend>Qiymətin</legend>{[1, 2, 3, 4, 5].map((value) => <label key={value}>
      <input type="radio" name="rating" value={value} checked={rating === value} aria-label={`${value} ulduz`} onChange={() => { setRating(value); setError(''); }} /><Star size={28} fill={value <= rating ? 'currentColor' : 'none'} aria-hidden="true" />
    </label>)}</fieldset>
    <label>Rəyin (istəyə bağlı)<textarea rows={4} maxLength={1000} value={comment} onChange={(event) => setComment(event.target.value)} /></label>
    <small>Rəyin adınla birlikdə otelin səhifəsində görünəcək. Sonradan dəyişmək olmur.</small>
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    <div className="booking-actions">
      <button className="button primary" disabled={busy}>{busy ? 'Göndərilir…' : 'Rəyi göndər'}</button>
      <button className="button outline" type="button" disabled={busy} onClick={close}>Bağla</button>
    </div>
  </form>;
}

export function HotelDetails({ hotel, showRooms }: { hotel: Hotel; showRooms: () => void }) {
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
    <button type="button" className="button primary" onClick={showRooms}>Bu otelin boş otaqları <ArrowUpRight size={17} /></button>
    <HotelReviews hotelId={hotel.id} />
  </div>;
}

const testCards = ['4242424242424242', '5555555555554444', '4000000000000002'];

function cardProblem(cardNumber: string, expiry: string) {
  if (!testCards.includes(cardNumber.replace(/\s/g, ''))) return 'Yalnız test kartı qəbul olunur. Həqiqi kart məlumatını yazma.';
  const [month, year] = expiry.split('/').map(Number);
  if (!(month >= 1 && month <= 12)) return 'Bitmə tarixini AA/İİ formatında yaz.';
  if (Date.UTC(2000 + year, month, 1) <= Date.now()) return 'Kartın müddəti bitib.';
  return '';
}

function CardForm({ booking, session, paid, close, expired }: { booking: Booking; session: Session; paid: (payment: Payment) => void; close: () => void; expired: () => void }) {
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    // Checked before sending, so a real card number never leaves the browser.
    const problem = cardProblem(cardNumber, expiry);
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      const card = { cardNumber, expiry, cardHolder: String(form.get('cardHolder')), cvc: String(form.get('cvc')) };
      paid((await api.payWithCard(booking.id, card, session.token)).data);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) expired();
      else setError(errorMessage(cause));
    } finally { setBusy(false); }
  }

  return <form className="stack-form card-form" aria-label="Kartla ödəniş" onSubmit={submit}>
    <p className="notice">Bu, test ödənişidir, həqiqi pul çıxılmır. Test kartı: 4242 4242 4242 4242, gələcək tarix və istənilən 3 rəqəmli CVC.</p>
    <label>Kart nömrəsi<input name="cardNumber" inputMode="numeric" autoComplete="off" placeholder="4242 4242 4242 4242" required value={cardNumber} onChange={(event) => setCardNumber(event.target.value.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 '))} /></label>
    <label>Kart sahibinin adı<input name="cardHolder" autoComplete="off" required minLength={2} maxLength={80} /></label>
    <div className="card-row">
      <label>Bitmə tarixi<input name="expiry" inputMode="numeric" autoComplete="off" placeholder="AA/İİ" required value={expiry} onChange={(event) => setExpiry(event.target.value.replace(/\D/g, '').slice(0, 4).replace(/^(\d{2})(?=\d)/, '$1/'))} /></label>
      <label>CVC<input name="cvc" type="password" inputMode="numeric" autoComplete="off" required pattern="[0-9]{3}" maxLength={3} title="3 rəqəm" /></label>
    </div>
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    <div className="booking-actions">
      <button className="button primary" disabled={busy}><CreditCard size={17} /> {busy ? 'Ödəniş edilir…' : `${money(booking.totalPrice)} ödə`}</button>
      <button className="button outline" type="button" disabled={busy} onClick={close}>Bağla</button>
    </div>
  </form>;
}

export function BookingList({ session, created, expired }: { session: Session; created?: number; expired: () => void }) {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState<number>();
  const [paid, setPaid] = useState<{ bookingId: number; payment: Payment }>();
  const [reviewing, setReviewing] = useState<number>();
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

  async function act(booking: Booking, action: 'cancel' | 'CHECKED_IN' | 'COMPLETED') {
    setActive(booking.id); setError('');
    try {
      if (action === 'cancel') await api.cancel(booking.id, session.token);
      else await api.status(booking.id, action, session.token);
      setConfirmCancel(undefined); setPaid(undefined); setRevision((value) => value + 1);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) expired();
      else setError(errorMessage(cause));
    } finally { setActive(undefined); }
  }

  return <div className="booking-list" aria-busy={loading}>
    {paid && <p className="notice notice-success" role="status"><CircleCheck size={19} /> Ödəniş uğurludur: {money(paid.payment.amount)}. Rezervasiya #{paid.bookingId} təsdiqləndi.{paid.payment.confirmationEmailQueued && ` QR kod ${session.user.email} ünvanına göndərilir.`}</p>}
    {created && !paid && <p className="notice notice-success" role="status"><CircleCheck size={19} /> Rezervasiya #{created} yaradıldı.</p>}
    <div className="booking-toolbar"><p className="muted">{session.user.role === 'USER' ? 'Səfərlərini və ödəniş statusunu burada izlə.' : 'İdarə edə bildiyin rezervasiyaların siyahısı.'}</p><button className="icon-button" type="button" aria-label="Rezervasiyaları yenilə" onClick={() => { setError(''); setRevision((value) => value + 1); }} disabled={loading}><RefreshCw size={18} /></button></div>
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    {loading && <p role="status">Rezervasiyalar yüklənir…</p>}
    {!loading && !error && bookings.length === 0 && <p className="empty-state">Hələ rezervasiya yoxdur.</p>}
    {bookings.map((booking) => {
      const payable = booking.status === 'PENDING' && (!booking.expiresAt || Date.parse(booking.expiresAt) > Date.now());
      const cancelable = (booking.status === 'PENDING' || booking.status === 'CONFIRMED') && booking.checkIn.slice(0, 10) > daysFromToday(0);
      const reviewable = session.user.role === 'USER' && booking.status === 'COMPLETED' && !booking.review;
      return <article className="booking-item" key={booking.id}>
        <div className="booking-title"><div><h3>{booking.room.hotel.name}</h3><p>{booking.room.name} · #{booking.id}{booking.user ? ` · ${booking.user.name}` : ''}</p></div><span className={`status status-${booking.status.toLowerCase()}`}>{statuses[booking.status]}</span></div>
        <p className="booking-dates">{dateLabel(booking.checkIn)} – {dateLabel(booking.checkOut)} · {booking.guests} qonaq <strong>{money(booking.totalPrice)}</strong></p>
        {payable && paying === booking.id && <CardForm booking={booking} session={session} expired={expired} close={() => setPaying(undefined)} paid={(payment) => { setPaying(undefined); setError(''); setPaid({ bookingId: booking.id, payment }); setRevision((value) => value + 1); }} />}
        {booking.review && <div className="own-review"><p className="review-head"><strong>Sənin rəyin</strong><Stars rating={booking.review.rating} /></p>{booking.review.comment && <p className="review-text">{booking.review.comment}</p>}</div>}
        {reviewable && reviewing === booking.id && <ReviewForm booking={booking} session={session} expired={expired} close={() => setReviewing(undefined)} saved={(review) => { setReviewing(undefined); setBookings((before) => before.map((item) => item.id === booking.id ? { ...item, review } : item)); }} />}
        <div className="booking-actions">
          {reviewable && reviewing !== booking.id && <button className="button outline" type="button" onClick={() => setReviewing(booking.id)}><Star size={17} /> Rəy yaz</button>}
          {session.user.role === 'USER' && payable && paying !== booking.id && <button className="button primary" type="button" disabled={active !== undefined} onClick={() => setPaying(booking.id)}><CreditCard size={17} /> Kartla ödə</button>}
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
