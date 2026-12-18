import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowDownRight, ArrowRight, ArrowUpRight, BedDouble, CalendarDays, ChevronDown, Compass, Hotel as HotelIcon, MapPin, Search, Star, Ticket, UserRound, UsersRound } from 'lucide-react';
import { api, ApiError, type Hotel, type Room, type Session, type Stay } from './api';
import { AuthForm, BookingList, errorMessage, HotelDetails, Modal, Reservation } from './dialogs';
import { cityName, dateLabel, daysFromToday, destinations, money, nextDay, roomTypes } from './presentation';
import { StaffPanel } from './StaffPanel';

type Panel = { type: 'auth'; next?: 'bookings' | 'reserve' } | { type: 'bookings'; created?: number } | { type: 'reserve' } | { type: 'hotel'; hotel: Hotel } | null;
const storeKey = 'hotelbook-session';
const firstStay = (): Stay => ({ city: '', checkIn: daysFromToday(1), checkOut: daysFromToday(3), guests: 2 });

function readSession(): Session | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storeKey) ?? 'null') as Session | null;
    return typeof saved?.token === 'string' && typeof saved?.user?.name === 'string' ? saved : null;
  } catch { return null; }
}

function Brand() {
  return <a href="#top" className="brand" aria-label="HotelBook ana səhifə"><span className="brand-icon" aria-hidden="true"><HotelIcon size={21} strokeWidth={1.7} /></span><span>Hotel<span>Book</span></span></a>;
}

export function App() {
  const [session, setSession] = useState(readSession);
  const [panel, setPanel] = useState<Panel>(null);
  const [choice, setChoice] = useState<{ room: Room; stay: Stay }>();
  const [draft, setDraft] = useState(firstStay);
  const [criteria, setCriteria] = useState(firstStay);
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [hotelState, setHotelState] = useState({ loading: true, error: '' });
  const [rooms, setRooms] = useState<Room[]>([]);
  const [searchState, setSearchState] = useState({ loading: true, error: '', total: 0, pages: 1 });
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [bookingsReload, setBookingsReload] = useState(0);
  const searchSection = useRef<HTMLElement>(null);
  const activeToken = session?.token;
  const isStaff = session?.user.role === 'ADMIN' || session?.user.role === 'MANAGER';
  const cities = [...new Set([...destinations.map(({ city }) => city), ...hotels.map(({ city }) => city)])];

  const remember = useCallback((value: Session | null) => {
    try {
      if (value) sessionStorage.setItem(storeKey, JSON.stringify(value));
      else sessionStorage.removeItem(storeKey);
    } catch { /* The account stays available for the current page. */ }
    setSession(value);
  }, []);

  const expired = useCallback(() => { remember(null); setPanel({ type: 'auth' }); }, [remember]);

  useEffect(() => {
    if (!activeToken) return;
    const controller = new AbortController();
    api.me(activeToken, controller.signal).then(({ data }) => remember({ user: data, token: activeToken })).catch((cause) => {
      if (!controller.signal.aborted && cause instanceof ApiError && cause.status === 401) remember(null);
    });
    return () => controller.abort();
  }, [activeToken, remember]);

  useEffect(() => {
    if (isStaff) return;
    const controller = new AbortController();
    setHotelState({ loading: true, error: '' });
    api.hotels(controller.signal).then(({ data }) => { setHotels(data); setHotelState({ loading: false, error: '' }); }).catch((cause) => {
      if (!controller.signal.aborted) setHotelState({ loading: false, error: errorMessage(cause) });
    });
    return () => controller.abort();
  }, [reload, isStaff]);

  useEffect(() => {
    if (isStaff) return;
    const controller = new AbortController();
    setSearchState({ loading: true, error: '', total: 0, pages: 1 });
    api.available(criteria, page, controller.signal).then(({ data, meta }) => {
      setRooms(data); setSearchState({ loading: false, error: '', total: meta?.total ?? data.length, pages: meta?.totalPages ?? 1 });
    }).catch((cause) => {
      if (!controller.signal.aborted) setSearchState({ loading: false, error: errorMessage(cause), total: 0, pages: 1 });
    });
    return () => controller.abort();
  }, [criteria, page, reload, isStaff]);

  function search(stay: Stay) {
    setCriteria({ ...stay }); setPage(1); setDraft(stay);
    searchSection.current?.focus({ preventScroll: true });
    searchSection.current?.scrollIntoView({ block: 'start' });
  }

  function openBookings() {
    setPanel(session ? { type: 'bookings' } : { type: 'auth', next: 'bookings' });
  }

  function reserve(room: Room) {
    setChoice({ room, stay: criteria });
    setPanel(session ? { type: 'reserve' } : { type: 'auth', next: 'reserve' });
  }

  function signedIn(value: Session) {
    const next = panel?.type === 'auth' ? panel.next : undefined;
    remember(value);
    setPanel(value.user.role !== 'USER' ? null : next === 'reserve' ? { type: 'reserve' } : { type: 'bookings' });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    search(draft);
  }

  if (session && isStaff) {
    return <StaffPanel session={session} brand={<Brand />} signOut={() => { remember(null); setPanel(null); }} expired={expired} />;
  }

  return <>
    <a className="skip-link" href="#main">Məzmuna keç</a>
    <header className="site-header" id="top">
      <div className="shell header-layout">
        <Brand />
        <nav aria-label="Əsas naviqasiya" className="main-nav"><a href="#destinations">İstiqamətlər</a><a href="#hotels">Otellər</a></nav>
        <div className="header-actions">
          <button className="button header-bookings" type="button" aria-label="Rezervasiyalar" onClick={openBookings}><Ticket size={19} /><span>Rezervasiyalar</span></button>
          {session ? <button className="button account-button" type="button" onClick={() => { remember(null); setPanel(null); }}><UserRound size={17} /><span>Çıxış et</span></button> : <button className="button account-button" type="button" onClick={() => setPanel({ type: 'auth' })}><UserRound size={17} /><span>Daxil ol</span></button>}
        </div>
      </div>
    </header>

    <main id="main">
      <div className="shell hero-wrap">
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="hero-location"><Compass size={17} /> Azərbaycanda otel rezervasiyası</p>
            <h1 id="hero-title">Qalacağın yeri<br className="desktop-break" /> burada tap.</h1>
            <p className="hero-description">Bakı sahilindən Qafqaz dağlarına, tarixlərinə uyğun otel və otaq seç.</p>
            <a className="hero-link" href="#destinations">İstiqamətləri kəşf et <ArrowDownRight size={17} /></a>
          </div>
          <div className="hero-photo">
            <img src="/images/caspian-terrace.webp" alt="Xəzər sahilinə baxan daş tağlı otel terrası" fetchPriority="high" />
            <p><MapPin size={15} /> Bakı, Xəzər sahili</p>
          </div>
        </section>

        <form className="search-form" onSubmit={submit} aria-label="Boş otaq axtarışı">
          <label className="search-field destination-field"><MapPin aria-hidden="true" /><span><b>İstiqamət</b><select value={draft.city} onChange={(event) => setDraft({ ...draft, city: event.target.value })}>
            <option value="">Bütün şəhərlər</option>{cities.map((city) => <option key={city} value={city}>{cityName(city)}</option>)}
          </select></span><ChevronDown size={15} className="select-chevron" aria-hidden="true" /></label>
          <label className="search-field date-field check-in"><CalendarDays aria-hidden="true" /><span><b>Giriş</b><input type="date" required min={daysFromToday(0)} value={draft.checkIn} onChange={(event) => { const checkIn = event.target.value; setDraft({ ...draft, checkIn, checkOut: checkIn && draft.checkOut <= checkIn ? nextDay(checkIn) : draft.checkOut }); }} /><span className="date-display" aria-hidden="true">{dateLabel(draft.checkIn)}</span></span></label>
          <label className="search-field date-field check-out"><CalendarDays aria-hidden="true" /><span><b>Çıxış</b><input type="date" required min={draft.checkIn ? nextDay(draft.checkIn) : daysFromToday(1)} value={draft.checkOut} onChange={(event) => setDraft({ ...draft, checkOut: event.target.value })} /><span className="date-display" aria-hidden="true">{dateLabel(draft.checkOut)}</span></span></label>
          <label className="search-field guests-field"><UsersRound aria-hidden="true" /><span><b>Qonaqlar</b><select value={draft.guests} onChange={(event) => setDraft({ ...draft, guests: Number(event.target.value) })}>{Array.from({ length: 10 }, (_, index) => <option value={index + 1} key={index}>{index + 1} qonaq</option>)}</select></span><ChevronDown size={15} className="select-chevron" aria-hidden="true" /></label>
          <button className="button primary search-button" type="submit"><Search size={21} /> Otaq axtar</button>
        </form>
      </div>

      <section className="shell content-section destinations" id="destinations" aria-labelledby="destination-title">
        <div className="section-heading"><div><h2 id="destination-title">Hara getmək istəyirsən?</h2><p>Səfərinə bir istiqamət seçərək başla.</p></div><a className="text-link" href="#hotels">Bütün otellər <ArrowUpRight size={19} /></a></div>
        <div className="destination-grid">{destinations.map((place) => <button className="destination-card" key={place.city} onClick={() => search({ ...draft, city: place.city })} type="button">
          <span className="destination-photo"><img src={place.photo} alt="" loading="lazy" style={{ objectPosition: place.position }} /></span>
          <span className="destination-caption"><span><strong className="destination-name">{place.name}</strong><span className="destination-description">{place.description}</span></span><span aria-hidden="true"><ArrowUpRight size={22} /></span></span>
        </button>)}</div>
      </section>

      <section className="inventory" id="rooms" tabIndex={-1} ref={searchSection} aria-labelledby="rooms-title">
        <div className="shell content-section">
          <div className="section-heading"><div><h2 id="rooms-title">{criteria.city ? `${cityName(criteria.city)} üzrə boş otaqlar` : 'Boş otaqlar'}</h2><p>{dateLabel(criteria.checkIn)} – {dateLabel(criteria.checkOut)} · {criteria.guests} qonaq</p></div><a className="text-link" href="#top">Axtarışı dəyiş <ArrowUpRight size={18} /></a></div>
          <div aria-live="polite" aria-atomic="true" className="result-status">{searchState.loading ? 'Otaqlar axtarılır…' : searchState.error ? '' : `${searchState.total} otaq tapıldı`}</div>
          {searchState.error && <div className="empty-state" role="alert"><p>{searchState.error}</p><button className="button outline" onClick={() => setReload((value) => value + 1)}>Yenidən yoxla</button></div>}
          {!searchState.loading && !searchState.error && rooms.length === 0 && <div className="empty-state"><BedDouble size={28} /><p>Bu tarixlərdə boş otaq yoxdur. Başqa tarix və ya istiqamət seç.</p><a className="text-link" href="#top">Tarixləri dəyiş <ArrowUpRight size={16} /></a></div>}
          {!searchState.loading && !searchState.error && <div className="room-grid">{rooms.map((room) => <article className="room-card" key={room.id}>
            <p className="room-hotel"><MapPin size={16} /> {room.hotel.name} · {cityName(room.hotel.city)}</p><h3>{room.name}</h3>
            <div className="room-meta"><span><BedDouble size={17} /> {roomTypes[room.type] ?? room.type}</span><span><UsersRound size={17} /> {room.capacity} nəfər</span></div>
            <div className="room-cost"><div><strong>{money(room.totalPrice)}</strong><small>{room.nights} gecə · {money(room.pricePerNight)} / gecə</small></div>
              <button type="button" className="button outline" disabled={session != null && session.user.role !== 'USER'} aria-label={`${room.name}, ${room.hotel.name} otağını seç`} onClick={() => reserve(room)}>Otağı seç <ArrowRight size={16} /></button>
            </div>
          </article>)}</div>}
          {!searchState.loading && searchState.pages > 1 && <div className="pagination"><button className="button outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Əvvəlki</button><span>{page} / {searchState.pages}</span><button className="button outline" disabled={page >= searchState.pages} onClick={() => setPage(page + 1)}>Növbəti</button></div>}
        </div>
      </section>

      <section className="shell content-section" id="hotels" aria-labelledby="hotels-title">
        <div className="section-heading"><div><h2 id="hotels-title">Otellər</h2><p>Ünvan və otel haqqında məlumat.</p></div></div>
        {hotelState.loading && <p role="status">Otellər yüklənir…</p>}
        {hotelState.error && <div className="empty-state" role="alert">{hotelState.error} <button type="button" className="button outline" onClick={() => setReload((value) => value + 1)}>Yenidən yoxla</button></div>}
        {!hotelState.loading && !hotelState.error && hotels.length === 0 && <p className="empty-state">Hazırda siyahıda aktiv otel yoxdur.</p>}
        {!hotelState.loading && !hotelState.error && <div className="hotel-list">{hotels.map((hotel) => <button type="button" key={hotel.id} onClick={() => setPanel({ type: 'hotel', hotel })} className="hotel-row">
          <span className="hotel-row-icon"><HotelIcon size={24} /></span><span className="hotel-name"><strong>{hotel.name}</strong><small>{cityName(hotel.city)} · {hotel.address}</small></span><span className="hotel-stars"><Star size={15} /> {hotel.stars} ulduz</span><ArrowUpRight size={19} />
        </button>)}</div>}
      </section>
    </main>

    <footer className="footer"><div className="shell"><Brand /><p>Azərbaycanda otel rezervasiyası</p><a href="#top" className="text-link">Yuxarı qayıt <ArrowDown size={17} /></a></div></footer>

    {panel?.type === 'auth' && <Modal key="auth" title="HotelBook hesabı" close={() => setPanel(null)}><AuthForm signedIn={signedIn} /></Modal>}
    {panel?.type === 'reserve' && choice && session && <Modal key="reserve" title={choice.room.name} close={() => setPanel(null)}><Reservation {...choice} session={session} expired={expired} complete={(booking) => { setBookingsReload((value) => value + 1); setReload((value) => value + 1); setPanel({ type: 'bookings', created: booking.id }); }} /></Modal>}
    {panel?.type === 'bookings' && session && <Modal key="bookings" title={session.user.role === 'USER' ? 'Rezervasiyalarım' : 'Rezervasiyalar'} close={() => setPanel(null)} wide><BookingList key={bookingsReload} session={session} created={panel.created} expired={expired} /></Modal>}
    {panel?.type === 'hotel' && <Modal key="hotel" title={panel.hotel.name} close={() => setPanel(null)}><HotelDetails hotel={panel.hotel} search={(city) => { setPanel(null); search({ ...draft, city }); }} /></Modal>}
  </>;
}
