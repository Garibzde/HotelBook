export type Role = 'USER' | 'MANAGER' | 'ADMIN';
export type Status = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'CHECKED_IN' | 'COMPLETED';
export type User = { id: number; name: string; email: string; role: Role; managedHotelId?: number | null };
export type Session = { user: User; token: string };
export type Hotel = { id: number; name: string; city: string; address: string; stars: number; description: string | null; phone?: string | null; isActive?: boolean; images?: { id: number; url: string }[]; averageRating?: number | null; reviewCount?: number };
export type HotelInput = { name: string; city: string; address: string; stars: number; description: string; phone: string };
export type RoomInput = { roomNumber: string; name: string; type: string; pricePerNight: number; capacity: number; description: string };
export type ManagedRoom = Omit<RoomInput, 'pricePerNight' | 'description'> & { id: number; hotelId: number; pricePerNight: string; description: string | null; isActive: boolean };
export type Stay = { city: string; hotelId?: number; checkIn: string; checkOut: string; guests: number };
export type Room = { id: number; name: string; type: string; capacity: number; pricePerNight: string; totalPrice: string; nights: number; description: string | null; hotel: Pick<Hotel, 'id' | 'name' | 'city' | 'stars'> };
export type Booking = { id: number; status: Status; checkIn: string; checkOut: string; expiresAt: string | null; guests: number; totalPrice: string; room: { id: number; name: string; hotel: Pick<Hotel, 'id' | 'name' | 'city'> }; user?: Pick<User, 'id' | 'name'>; review?: ReviewInput | null };
export type ReviewInput = { rating: number; comment?: string | null };
export type Review = { id: number; rating: number; comment: string | null; createdAt: string; author: string };
export type CardInput = { cardNumber: string; cardHolder: string; expiry: string; cvc: string };
export type Payment = { id: number; status: string; amount: string; confirmationEmailQueued: boolean };
type Meta = { total: number; page: number; totalPages: number };
type Envelope<T> = { success: true; data: T; meta?: Meta } | { success: false; message: string };

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

const origin = (import.meta.env.VITE_API_ORIGIN as string | undefined)?.replace(/\/$/, '') ?? '';

export function mediaUrl(path: string) {
  return path.startsWith('/uploads/') ? `${origin}${path}` : path;
}

async function request<T>(path: string, options: { method?: string; body?: object; token?: string; signal?: AbortSignal } = {}) {
  let response;
  const multipart = options.body instanceof FormData;
  try {
    response = await fetch(`${origin}/api${path}`, {
      method: options.method, signal: options.signal,
      headers: { Accept: 'application/json', ...(options.body && !multipart && { 'Content-Type': 'application/json' }), ...(options.token && { Authorization: `Bearer ${options.token}` }) },
      body: multipart ? options.body as FormData : options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError('Serverə qoşulmaq mümkün olmadı. Bir az sonra yenidən yoxla.', 0);
  }
  const result: Envelope<T> | null = await response.json().catch(() => null);
  if (!response.ok || !result?.success) {
    const messages: Record<string, string> = {
      'Invalid email or password': 'E-poçt və ya şifrə yanlışdır.',
      'Email is already registered': 'Bu e-poçt artıq qeydiyyatdan keçib.',
      'Room is not available for the selected dates': 'Otaq bu tarixlərdə artıq boş deyil. Axtarışı yenilə.',
      'The payment window has expired': 'Ödəniş müddəti bitib.',
      'This booking already has a payment': 'Bu rezervasiya üzrə ödəniş cəhdi artıq mövcuddur.',
      'Password reset link is invalid or expired': 'Link etibarsızdır və ya vaxtı bitib. Yeni link istə.',
      'Password reset emails are not available': 'Şifrə bərpası hazırda işləmir. Bir az sonra yenidən yoxla.',
      'Too many password reset requests, please try again later': 'Həddən çox sorğu göndərilib. Bir az sonra yenidən yoxla.',
      'This booking has already been reviewed': 'Bu rezervasiyaya artıq rəy yazmısan.',
      'You can only review a completed booking': 'Rəyi yalnız qalma bitdikdən sonra yaza bilərsən.',
      'Card was declined': 'Kart rədd edildi. Başqa test kartı ilə yenidən cəhd et.',
      'Validation failed': 'Məlumatları və seçdiyin tarixləri yoxla.',
    };
    const reason = result && !result.success ? result.message : '';
    const fallback = response.status >= 500 ? 'Server hazırda cavab vermir. Bir az sonra yenidən yoxla.' : 'Əməliyyat tamamlanmadı. Məlumatları yoxla və yenidən cəhd et.';
    throw new ApiError(messages[reason] || (response.status === 401 && options.token ? 'Sessiyanın vaxtı bitib. Yenidən daxil ol.' : reason || fallback), response.status);
  }
  return result;
}

export const api = {
  hotels: (signal?: AbortSignal) => request<Hotel[]>('/hotels?limit=50&sort=name&order=asc', { signal }),
  hotel: (id: number, signal?: AbortSignal) => request<Hotel>(`/hotels/${id}`, { signal }),
  available: (stay: Stay, page: number, signal?: AbortSignal) => {
    const query = new URLSearchParams({ checkIn: stay.checkIn, checkOut: stay.checkOut, guests: String(stay.guests), page: String(page), limit: '9' });
    if (stay.city) query.set('city', stay.city);
    if (stay.hotelId) query.set('hotelId', String(stay.hotelId));
    return request<Room[]>(`/rooms/available?${query}`, { signal });
  },
  session: (mode: 'login' | 'register', body: object) => request<Session>(`/auth/${mode}`, { method: 'POST', body }),
  forgotPassword: (email: string) => request<null>('/auth/forgot-password', { method: 'POST', body: { email } }),
  resetPassword: (token: string, password: string) => request<null>('/auth/reset-password', { method: 'POST', body: { token, password } }),
  me: (token: string, signal: AbortSignal) => request<User>('/auth/me', { token, signal }),
  reserve: (roomId: number, stay: Stay, token: string) => request<Booking>('/bookings', { method: 'POST', token, body: { roomId, checkIn: stay.checkIn, checkOut: stay.checkOut, guests: stay.guests } }),
  bookings: (session: Session, page: number, signal?: AbortSignal) => {
    const path = { USER: '/bookings/my', ADMIN: '/bookings', MANAGER: '/manager/bookings' }[session.user.role];
    return request<Booking[]>(`${path}?page=${page}&limit=8`, { token: session.token, signal });
  },
  cancel: (id: number, token: string) => request<Booking>(`/bookings/${id}/cancel`, { method: 'PATCH', token }),
  review: (id: number, input: ReviewInput, token: string) => request<ReviewInput>(`/bookings/${id}/review`, { method: 'POST', body: input, token }),
  reviews: (hotelId: number, page: number, signal?: AbortSignal) => request<Review[]>(`/hotels/${hotelId}/reviews?page=${page}&limit=5`, { signal }),
  payWithCard: (id: number, card: CardInput, token: string) => request<Payment>(`/bookings/${id}/pay/card`, { method: 'POST', body: card, token }),
  status: (id: number, status: Status, token: string) => request<Booking>(`/bookings/${id}/status`, { method: 'PATCH', body: { status }, token }),
  hotelPage: (page: number, signal?: AbortSignal) => request<Hotel[]>(`/hotels?limit=12&sort=name&order=asc&page=${page}`, { signal }),
  hotelRooms: (hotelId: number, page: number, signal?: AbortSignal) => request<ManagedRoom[]>(`/hotels/${hotelId}/rooms?limit=12&page=${page}`, { signal }),
  saveHotel: (input: HotelInput, token: string, id?: number) => request<Hotel>(id ? `/hotels/${id}` : '/hotels', { method: id ? 'PUT' : 'POST', body: input, token }),
  hotelStatus: (id: number, isActive: boolean, token: string) => request<Hotel>(`/hotels/${id}/status`, { method: 'PATCH', body: { isActive }, token }),
  saveRoom: (hotelId: number, input: RoomInput, token: string, id?: number) => request<ManagedRoom>(id ? `/rooms/${id}` : `/hotels/${hotelId}/rooms`, { method: id ? 'PUT' : 'POST', body: input, token }),
  roomStatus: (id: number, isActive: boolean, token: string) => request<ManagedRoom>(`/rooms/${id}/status`, { method: 'PATCH', body: { isActive }, token }),
  createManager: (input: { name: string; email: string; password: string; hotelId: number }, token: string) => request<User>('/admin/managers', { method: 'POST', body: input, token }),
  staffBookings: (session: Session, page: number, status: string, signal?: AbortSignal) => {
    const query = new URLSearchParams({ page: String(page), limit: '12' });
    if (status) query.set('status', status);
    return request<Booking[]>(`${session.user.role === 'ADMIN' ? '/bookings' : '/manager/bookings'}?${query}`, { token: session.token, signal });
  },
  uploadImages: (kind: 'hotels' | 'rooms', id: number, files: File[], token: string) => {
    const body = new FormData();
    files.forEach((file) => body.append('images', file));
    return request<{ id: number; url: string }[]>(`/${kind}/${id}/images`, { method: 'POST', body, token });
  },
};
