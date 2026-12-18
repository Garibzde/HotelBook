import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { BedDouble, Building2, CalendarDays, CheckCircle2, FileImage, Hotel as HotelIcon, LogOut, Pencil, Plus, RefreshCw, ShieldCheck, UsersRound } from 'lucide-react';
import { api, ApiError, type Booking, type Hotel, type HotelInput, type ManagedRoom, type RoomInput, type Session, type Status } from './api';
import { errorMessage, Modal } from './dialogs';
import { cityName, dateLabel, money, roomTypes, statuses } from './presentation';
import './staff.css';

type Section = 'bookings' | 'hotels' | 'rooms' | 'managers';
type Editor = { kind: 'hotel'; hotel?: Hotel } | { kind: 'room'; room?: ManagedRoom; hotelId: number } | { kind: 'images'; resource: 'hotels' | 'rooms'; id: number; name: string } | { kind: 'hide'; resource: 'hotels' | 'rooms'; id: number; name: string };
type Done = (message: string) => void;
type OnError = (cause: unknown) => string;

const sections = [
  { id: 'bookings' as const, label: 'Rezervasiyalar', icon: CalendarDays },
  { id: 'hotels' as const, label: 'Otellər', icon: Building2 },
  { id: 'rooms' as const, label: 'Otaqlar', icon: BedDouble },
  { id: 'managers' as const, label: 'Menecerlər', icon: UsersRound },
];

function Pager({ page, pages, change }: { page: number; pages: number; change: (page: number) => void }) {
  if (pages <= 1) return null;
  return <div className="pagination"><button className="button outline" disabled={page <= 1} onClick={() => change(page - 1)}>Əvvəlki</button><span>{page} / {pages}</span><button className="button outline" disabled={page >= pages} onClick={() => change(page + 1)}>Növbəti</button></div>;
}

function OperationForm({ children, execute, done, onError, label }: { children: ReactNode; execute: (values: FormData) => Promise<unknown>; done: Done; onError: OnError; label: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError('');
    try { await execute(new FormData(event.currentTarget)); done('Əməliyyat uğurla tamamlandı.'); }
    catch (cause) { setError(onError(cause)); }
    finally { setBusy(false); }
  }

  return <form className="staff-form" onSubmit={submit}>
    <fieldset disabled={busy}>{children}</fieldset>
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    <button className="button primary" type="submit" disabled={busy}>{busy ? 'Gözlə…' : label}</button>
  </form>;
}

const val = (data: FormData, name: string) => String(data.get(name) ?? '').trim();

function HotelForm({ hotel, session, done, onError }: { hotel?: Hotel; session: Session; done: Done; onError: OnError }) {
  return <OperationForm done={done} onError={onError} label={hotel ? 'Otel məlumatlarını saxla' : 'Otel yarat'} execute={(data) => {
    const input: HotelInput = { name: val(data, 'name'), city: val(data, 'city'), address: val(data, 'address'), stars: Number(data.get('stars')), phone: val(data, 'phone'), description: val(data, 'description') };
    return api.saveHotel(input, session.token, hotel?.id);
  }}>
    <label>Otelin adı<input name="name" defaultValue={hotel?.name} required minLength={2} maxLength={120} /></label>
    <div className="staff-form-row"><label>Şəhər<input name="city" defaultValue={hotel?.city} required minLength={2} maxLength={80} placeholder="Baku" /></label><label>Ulduz sayı<input type="number" name="stars" defaultValue={hotel?.stars ?? 3} required min={1} max={5} /></label></div>
    <label>Ünvan<input name="address" defaultValue={hotel?.address} required minLength={3} maxLength={200} /></label>
    <label>Telefon<input name="phone" type="tel" defaultValue={hotel?.phone ?? ''} maxLength={30} /></label>
    <label>Təsvir<textarea name="description" defaultValue={hotel?.description ?? ''} maxLength={2000} rows={3} /></label>
  </OperationForm>;
}

function RoomForm({ room, hotelId, session, done, onError }: { room?: ManagedRoom; hotelId: number; session: Session; done: Done; onError: OnError }) {
  return <OperationForm done={done} onError={onError} label={room ? 'Otağı saxla' : 'Otaq yarat'} execute={(data) => {
    const input: RoomInput = { name: val(data, 'name'), roomNumber: val(data, 'roomNumber'), type: val(data, 'type'), pricePerNight: Number(data.get('price')), capacity: Number(data.get('capacity')), description: val(data, 'description') };
    return api.saveRoom(hotelId, input, session.token, room?.id);
  }}>
    <label>Otağın adı<input name="name" defaultValue={room?.name} required minLength={2} maxLength={100} /></label>
    <div className="staff-form-row"><label>Otaq nömrəsi<input name="roomNumber" defaultValue={room?.roomNumber} required maxLength={10} /></label><label>Otaq növü<select name="type" defaultValue={room?.type ?? 'DOUBLE'}>{Object.entries(roomTypes).map(([value, title]) => <option value={value} key={value}>{title}</option>)}</select></label></div>
    <div className="staff-form-row"><label>Gecəlik qiymət (₼)<input type="number" name="price" defaultValue={room?.pricePerNight} required min={0.01} max={100000} step="0.01" /></label><label>Tutum (nəfər)<input type="number" name="capacity" defaultValue={room?.capacity ?? 2} required min={1} max={10} /></label></div>
    <label>Təsvir<textarea name="description" defaultValue={room?.description ?? ''} maxLength={1000} rows={3} /></label>
  </OperationForm>;
}

function ManagerForm({ hotels, session, done, onError }: { hotels: Hotel[]; session: Session; done: Done; onError: OnError }) {
  if (!hotels.length) return <p className="empty-state">Əvvəlcə aktiv otel yarat.</p>;
  return <div className="staff-manager-grid"><div className="staff-surface">
    <h2>Menecer hesabı yarat</h2><p className="muted">Meneceri idarə edəcəyi otelə təyin et.</p>
    <OperationForm done={done} onError={onError} label="Menecer hesabı yarat" execute={(data) => api.createManager({ name: val(data, 'name'), email: val(data, 'email'), password: String(data.get('password')), hotelId: Number(data.get('hotelId')) }, session.token)}>
      <label>Ad və soyad<input name="name" autoComplete="name" required minLength={2} maxLength={80} /></label>
      <label>E-poçt<input name="email" type="email" autoComplete="email" required /></label>
      <label>Şifrə<input name="password" type="password" autoComplete="new-password" pattern="(?=.*[A-Za-z])(?=.*[0-9]).{8,72}" required minLength={8} maxLength={72} /><small>Ən azı 8 simvol, bir hərf və bir rəqəm.</small></label>
      <label>Təyin ediləcəyi otel<select name="hotelId" required>{hotels.map((hotel) => <option value={hotel.id} key={hotel.id}>{hotel.name}</option>)}</select></label>
    </OperationForm>
  </div><aside className="staff-permissions staff-surface"><ShieldCheck size={30} /><h2>Menecer səlahiyyətləri</h2><ul><li>Təyin edildiyi otelin məlumatını yeniləmək</li><li>Otaqları yaratmaq və idarə etmək</li><li>Həmin otelin rezervasiyalarını və giriş vəziyyətini idarə etmək</li></ul></aside></div>;
}

function RestoreForm({ kind, session, done, onError }: { kind: 'hotels' | 'rooms'; session: Session; done: Done; onError: OnError }) {
  return <details className="staff-restore"><summary>Deaktiv {kind === 'hotels' ? 'oteli' : 'otağı'} ID ilə aktivləşdir</summary><p className="muted">Deaktiv qeydlər açıq siyahıda görünmür. Bərpa üçün qeyd ID-sini daxil et.</p>
    <OperationForm done={done} onError={onError} label="Aktivləşdir" execute={(data) => kind === 'hotels' ? api.hotelStatus(Number(data.get('id')), true, session.token) : api.roomStatus(Number(data.get('id')), true, session.token)}>
      <label>Qeyd ID-si<input name="id" type="number" min={1} step={1} required /></label>
    </OperationForm>
  </details>;
}

function StaffBookings({ session, expired }: { session: Session; expired: () => void }) {
  const [rows, setRows] = useState<Booking[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [filter, setFilter] = useState('');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number>();
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    api.staffBookings(session, page, filter, controller.signal).then(({ data, meta }) => {
      setRows(data); setPages(meta?.totalPages || 1); setTotal(meta?.total ?? data.length);
    }).catch((cause) => {
      if (controller.signal.aborted) return;
      if (cause instanceof ApiError && cause.status === 401) expired(); else setError(errorMessage(cause));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [session, page, filter, revision, expired]);

  async function transition(booking: Booking, status: Status) {
    setBusy(booking.id); setError(''); setSuccess('');
    try { await api.status(booking.id, status, session.token); setSuccess(`Rezervasiya #${booking.id} yeniləndi.`); setRevision((value) => value + 1); }
    catch (cause) { if (cause instanceof ApiError && cause.status === 401) expired(); else setError(errorMessage(cause)); }
    finally { setBusy(undefined); }
  }

  return <>
    <div className="staff-table-toolbar"><div><strong>{total} rezervasiya</strong><span>{session.user.role === 'ADMIN' ? 'Bütün otellər' : 'Sənin otelin'}</span></div><div className="staff-toolbar-actions"><label>Vəziyyət<select value={filter} onChange={(event) => { setFilter(event.target.value); setPage(1); }}><option value="">Hamısı</option>{Object.entries(statuses).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label><button type="button" className="icon-button" aria-label="Rezervasiyaları yenilə" disabled={loading} onClick={() => setRevision((value) => value + 1)}><RefreshCw size={18} /></button></div></div>
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    {success && <p className="notice notice-success" role="status">{success}</p>}
    {loading && <p className="empty-state" role="status">Rezervasiyalar yüklənir…</p>}
    {!loading && !error && !rows.length && <p className="empty-state">Bu seçim üzrə rezervasiya yoxdur.</p>}
    {!loading && !error && rows.length > 0 && <div className="staff-table-wrap"><table className="staff-table"><thead><tr><th>Rezervasiya</th><th>Otel / otaq</th><th>Tarixlər</th><th>Məbləğ</th><th>Vəziyyət</th><th>Əməliyyat</th></tr></thead><tbody>{rows.map((booking) => <tr key={booking.id}>
      <td data-label="Rezervasiya"><strong>#{booking.id}</strong><small>{booking.user?.name ?? '—'} · {booking.guests} qonaq</small></td><td data-label="Otel / otaq"><strong>{booking.room.hotel.name}</strong><small>{booking.room.name}</small></td><td data-label="Tarixlər">{dateLabel(booking.checkIn)} – {dateLabel(booking.checkOut)}</td><td data-label="Məbləğ" className="staff-price">{money(booking.totalPrice)}</td><td data-label="Vəziyyət"><span className={`status status-${booking.status.toLowerCase()}`}>{statuses[booking.status]}</span></td><td data-label="Əməliyyat" className="staff-row-actions">
        {booking.status === 'PENDING' && !booking.expiresAt && <button className="button outline" disabled={busy !== undefined} onClick={() => void transition(booking, 'CONFIRMED')}>Təsdiqlə</button>}
        {booking.status === 'PENDING' && booking.expiresAt && <small>Ödəniş gözlənilir</small>}
        {booking.status === 'CONFIRMED' && <button className="button outline" disabled={busy !== undefined} onClick={() => void transition(booking, 'CHECKED_IN')}>Girişi qeyd et</button>}
        {booking.status === 'CHECKED_IN' && <button className="button outline" disabled={busy !== undefined} onClick={() => void transition(booking, 'COMPLETED')}>Tamamla</button>}
        {(booking.status === 'CANCELLED' || booking.status === 'COMPLETED') && <small>—</small>}
      </td></tr>)}</tbody></table></div>}
    <Pager page={page} pages={pages} change={setPage} />
  </>;
}

export function StaffPanel({ session, brand, signOut, expired }: { session: Session; brand: ReactNode; signOut: () => void; expired: () => void }) {
  const admin = session.user.role === 'ADMIN';
  const [section, setSection] = useState<Section>('bookings');
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [selected, setSelected] = useState<number>();
  const [hotelError, setHotelError] = useState('');
  const [hotelLoading, setHotelLoading] = useState(true);
  const [rooms, setRooms] = useState<ManagedRoom[]>([]);
  const [roomPage, setRoomPage] = useState(1);
  const [roomPages, setRoomPages] = useState(1);
  const [roomTotal, setRoomTotal] = useState(0);
  const [roomError, setRoomError] = useState('');
  const [roomLoading, setRoomLoading] = useState(false);
  const [editor, setEditor] = useState<Editor>();
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');
  const assignedHotelId = session.user.managedHotelId;
  const selectedHotelId = admin ? (hotels.some((hotel) => hotel.id === selected) ? selected : hotels[0]?.id) : assignedHotelId ?? undefined;
  const selectedHotel = hotels.find((hotel) => hotel.id === selectedHotelId);

  const onError = useCallback((cause: unknown) => {
    if (cause instanceof ApiError && cause.status === 401) expired();
    return errorMessage(cause);
  }, [expired]);

  useEffect(() => {
    const controller = new AbortController();
    setHotelLoading(true); setHotelError('');
    async function load() {
      if (!admin) {
        if (!assignedHotelId) { setHotels([]); return; }
        const { data } = await api.hotel(assignedHotelId, controller.signal);
        if (!controller.signal.aborted) setHotels([data]);
        return;
      }
      const first = await api.hotelPage(1, controller.signal);
      const catalog = [...first.data];
      for (let page = 2; page <= (first.meta?.totalPages ?? 1); page++) {
        catalog.push(...(await api.hotelPage(page, controller.signal)).data);
      }
      if (!controller.signal.aborted) setHotels(catalog);
    }
    load().catch((cause) => { if (!controller.signal.aborted) { setHotelError(onError(cause)); setHotels([]); } }).finally(() => { if (!controller.signal.aborted) setHotelLoading(false); });
    return () => controller.abort();
  }, [admin, assignedHotelId, revision, onError]);

  useEffect(() => {
    if (section !== 'rooms' || !selectedHotelId) return;
    const controller = new AbortController();
    setRoomLoading(true); setRoomError('');
    api.hotelRooms(selectedHotelId, roomPage, controller.signal).then(({ data, meta }) => {
      setRooms(data); setRoomPages(meta?.totalPages || 1); setRoomTotal(meta?.total ?? data.length);
      if (roomPage > (meta?.totalPages || 1)) setRoomPage(meta?.totalPages || 1);
    }).catch((cause) => { if (!controller.signal.aborted) { setRoomError(onError(cause)); setRooms([]); } }).finally(() => { if (!controller.signal.aborted) setRoomLoading(false); });
    return () => controller.abort();
  }, [section, selectedHotelId, roomPage, revision, onError]);

  function changeSection(next: Section) { setSection(next); setNotice(''); setEditor(undefined); }
  function done(message: string) { setNotice(message); setEditor(undefined); setRevision((value) => value + 1); }
  const pageTitle = section === 'hotels' && !admin ? 'Otelim' : sections.find((item) => item.id === section)!.label;
  const subtitle = { bookings: 'Qonaq rezervasiyalarını və giriş vəziyyətini idarə et.', hotels: admin ? 'Otel portfelini yarat və yenilə.' : 'Təyin edilmiş otelin məlumatlarını idarə et.', rooms: 'Otaqların qiymətini, tutumunu və mövcudluğunu idarə et.', managers: 'Otel menecerlərini təyin et.' }[section];

  return <div className="staff-layout" id="top">
    <a className="skip-link" href="#staff-main">Məzmuna keç</a>
    <aside className="staff-sidebar"><div className="staff-brand">{brand}<p>İdarəetmə</p></div><nav className="staff-nav" aria-label="İdarəetmə naviqasiyası">{sections.filter((item) => admin || item.id !== 'managers').map(({ id, label, icon: Icon }) => <button type="button" className={section === id ? 'selected' : ''} aria-current={section === id ? 'page' : undefined} onClick={() => changeSection(id)} key={id}><Icon size={20} /><span>{id === 'hotels' && !admin ? 'Otelim' : label}</span></button>)}</nav><div className="staff-account"><span className="staff-avatar">{session.user.name.slice(0, 1).toUpperCase()}</span><div><strong>{session.user.name}</strong><small>{admin ? 'Administrator' : 'Otel meneceri'}</small></div><button type="button" aria-label="Çıxış et" onClick={signOut}><LogOut size={20} /></button></div></aside>
    <main id="staff-main" className="staff-main"><header className="staff-topbar"><span><HotelIcon size={19} /> {admin ? 'Bütün otellər üzrə idarəetmə' : selectedHotel?.name ?? `Otel #${assignedHotelId ?? '—'}`}</span><span className="staff-role"><ShieldCheck size={17} /> {admin ? 'Admin paneli' : 'Menecer paneli'}</span></header>
      <section className="staff-content" aria-labelledby="staff-title"><div className="staff-heading"><div><h1 id="staff-title">{pageTitle}</h1><p>{subtitle}</p></div>{section === 'hotels' && admin && <button className="button primary" onClick={() => setEditor({ kind: 'hotel' })}><Plus size={19} /> Yeni otel</button>}{section === 'rooms' && selectedHotelId && <button className="button primary" onClick={() => setEditor({ kind: 'room', hotelId: selectedHotelId })}><Plus size={19} /> Yeni otaq</button>}</div>
      {notice && <p className="notice notice-success" role="status"><CheckCircle2 size={18} />{notice}</p>}
      {section === 'bookings' && <StaffBookings session={session} expired={expired} />}
      {section === 'hotels' && <>
        {hotelLoading && <p className="empty-state" role="status">Otellər yüklənir…</p>}{hotelError && <p className="notice notice-error" role="alert">{hotelError}</p>}
        {!hotelLoading && !hotelError && hotels.length === 0 && <p className="empty-state">{admin ? 'Aktiv otel yoxdur.' : 'Hesabına aktiv otel təyin edilməyib.'}</p>}
        {hotels.length > 0 && <div className="staff-table-wrap"><table className="staff-table"><thead><tr><th>Otel</th><th>Şəhər / ünvan</th><th>Ulduz</th><th>Əməliyyat</th></tr></thead><tbody>{hotels.map((hotel) => <tr key={hotel.id}><td data-label="Otel"><strong>{hotel.name}</strong><small>ID #{hotel.id}</small></td><td data-label="Şəhər / ünvan"><strong>{cityName(hotel.city)}</strong><small>{hotel.address}</small></td><td data-label="Ulduz">{hotel.stars} ulduz</td><td data-label="Əməliyyat" className="staff-row-actions"><button className="button outline" aria-label={`${hotel.name} redaktə et`} onClick={() => setEditor({ kind: 'hotel', hotel })}><Pencil size={16} /> Redaktə</button><button className="button outline" aria-label={`${hotel.name} şəkil yüklə`} onClick={() => setEditor({ kind: 'images', resource: 'hotels', id: hotel.id, name: hotel.name })}><FileImage size={16} /> Şəkil</button><button className="button outline" onClick={() => { setSelected(hotel.id); setRoomPage(1); changeSection('rooms'); }}>Otaqlar</button>{admin && <button className="button staff-danger" aria-label={`${hotel.name} deaktiv et`} onClick={() => setEditor({ kind: 'hide', resource: 'hotels', id: hotel.id, name: hotel.name })}>Deaktiv et</button>}</td></tr>)}</tbody></table></div>}
        {admin && <RestoreForm kind="hotels" session={session} done={done} onError={onError} />}
      </>}
      {section === 'rooms' && <>
        <div className="staff-table-toolbar"><div><strong>{roomTotal} otaq</strong><span>Aktiv otaqlar</span></div>{admin && <label>Otel<select value={selectedHotelId ?? ''} onChange={(event) => { setSelected(Number(event.target.value)); setRoomPage(1); }}><option value="" disabled>Otel seç</option>{hotels.map((hotel) => <option key={hotel.id} value={hotel.id}>{hotel.name}</option>)}</select></label>}</div>
        {hotelError && <p className="notice notice-error" role="alert">{hotelError}</p>}{roomError && <p className="notice notice-error" role="alert">{roomError}</p>}
        {(hotelLoading || roomLoading) && <p className="empty-state" role="status">Otaqlar yüklənir…</p>}
        {!hotelLoading && !roomLoading && !roomError && (!selectedHotelId || rooms.length === 0) && <p className="empty-state">Bu otel üzrə aktiv otaq yoxdur.</p>}
        {!roomLoading && !roomError && selectedHotelId && rooms.length > 0 && <div className="staff-table-wrap"><table className="staff-table"><thead><tr><th>Otaq</th><th>Növ / tutum</th><th>Gecəlik qiymət</th><th>Əməliyyat</th></tr></thead><tbody>{rooms.map((room) => <tr key={room.id}><td data-label="Otaq"><strong>{room.name}</strong><small>Nömrə {room.roomNumber} · ID #{room.id}</small></td><td data-label="Növ / tutum"><strong>{roomTypes[room.type] ?? room.type}</strong><small>{room.capacity} nəfər</small></td><td data-label="Gecəlik qiymət" className="staff-price">{money(room.pricePerNight)}</td><td data-label="Əməliyyat" className="staff-row-actions"><button className="button outline" aria-label={`${room.name} redaktə et`} onClick={() => setEditor({ kind: 'room', room, hotelId: selectedHotelId })}><Pencil size={16} /> Redaktə</button><button className="button outline" aria-label={`${room.name} şəkil yüklə`} onClick={() => setEditor({ kind: 'images', resource: 'rooms', id: room.id, name: room.name })}><FileImage size={16} /> Şəkil</button><button className="button staff-danger" aria-label={`${room.name} deaktiv et`} onClick={() => setEditor({ kind: 'hide', resource: 'rooms', id: room.id, name: room.name })}>Deaktiv et</button></td></tr>)}</tbody></table></div>}
        <Pager page={roomPage} pages={roomPages} change={setRoomPage} /><RestoreForm kind="rooms" session={session} done={done} onError={onError} />
      </>}
      {section === 'managers' && admin && (hotelLoading ? <p className="empty-state" role="status">Otellər yüklənir…</p> : hotelError ? <p className="notice notice-error" role="alert">{hotelError}</p> : <ManagerForm key={revision} hotels={hotels} session={session} done={done} onError={onError} />)}
      </section>
    </main>
    {editor && <Modal title={editor.kind === 'hotel' ? editor.hotel ? 'Oteli redaktə et' : 'Yeni otel' : editor.kind === 'room' ? editor.room ? 'Otağı redaktə et' : 'Yeni otaq' : editor.kind === 'images' ? 'Şəkillər yüklə' : 'Deaktiv et'} close={() => setEditor(undefined)} wide={editor.kind === 'hotel' || editor.kind === 'room'}>
      {editor.kind === 'hotel' && <HotelForm hotel={editor.hotel} session={session} done={done} onError={onError} />}
      {editor.kind === 'room' && <RoomForm room={editor.room} hotelId={editor.hotelId} session={session} done={done} onError={onError} />}
      {editor.kind === 'images' && <OperationForm done={done} onError={onError} label="Şəkilləri yüklə" execute={(data) => api.uploadImages(editor.resource, editor.id, data.getAll('images').filter((entry): entry is File => entry instanceof File && entry.size > 0), session.token)}><p className="muted">{editor.name}</p><label>Şəkil faylları<input name="images" type="file" accept="image/jpeg,image/png,image/webp" multiple required /></label></OperationForm>}
      {editor.kind === 'hide' && <OperationForm done={done} onError={onError} label="Deaktiv etməyi təsdiqlə" execute={() => editor.resource === 'hotels' ? api.hotelStatus(editor.id, false, session.token) : api.roomStatus(editor.id, false, session.token)}><p>{editor.name} axtarış nəticələrindən çıxarılacaq. Bərpa üçün ID #{editor.id} istifadə oluna bilər.</p></OperationForm>}
    </Modal>}
  </div>;
}
