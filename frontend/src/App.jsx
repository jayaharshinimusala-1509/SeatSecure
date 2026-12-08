import React, { useCallback, useEffect, useMemo, useState } from 'react';

const API = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const imageSource = imageUrl => imageUrl?.startsWith('/media/') ? new URL(imageUrl, API).toString() : imageUrl;
const categories = ['All events', 'Music', 'Technology', 'Workshop', 'Community', 'Wellness', 'Education'];
const money = n => Number(n) === 0 ? 'Free' : `₹${Number(n).toLocaleString('en-IN')}`;
const dateLabel = value => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const timeLabel = value => new Date(value).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const dateTimeLocal = value => {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('seatsecure_token') || '');
  const [me, setMe] = useState(null);
  const [events, setEvents] = useState([]);
  const [mine, setMine] = useState({ holds: [], bookings: [] });
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All events');
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ full_name: '', email: '', password: '', role: 'user' });
  const [selected, setSelected] = useState(null);
  const [pendingHold, setPendingHold] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [profileForm, setProfileForm] = useState({ full_name: '', email: '' });
  const [profileImageFile, setProfileImageFile] = useState(null);
  const [profileImagePreview, setProfileImagePreview] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [showMyEvents, setShowMyEvents] = useState(false);
  const [myEvents, setMyEvents] = useState([]);
  const [myEventsLoading, setMyEventsLoading] = useState(false);
  const [editingEventId, setEditingEventId] = useState(null);
  const [eventImageFile, setEventImageFile] = useState(null);
  const [eventImagePreview, setEventImagePreview] = useState('');
  const [newEvent, setNewEvent] = useState({ name: '', category: 'Technology', description: '', venue: '', city: '', event_date: '', price: 0, capacity: 50, image_url: '' });

  const api = useCallback(async (path, options = {}) => {
    const isFormData = options.body instanceof FormData;
    const headers = { ...(!isFormData ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) };
    const response = await fetch(`${API}${path}`, { ...options, headers });
    const data = response.status === 204 ? null : await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data?.detail || 'Something went wrong. Please try again.');
    return data;
  }, [token]);

  useEffect(() => {
    if (!eventImageFile) { setEventImagePreview(''); return; }
    const previewUrl = URL.createObjectURL(eventImageFile);
    setEventImagePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [eventImageFile]);

  useEffect(() => {
    if (!profileImageFile) { setProfileImagePreview(''); return; }
    const previewUrl = URL.createObjectURL(profileImageFile);
    setProfileImagePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [profileImageFile]);

  const loadEvents = useCallback(async () => {
    try { setEvents(await api('/events')); }
    catch (error) { setNotice(error.message); }
  }, [api]);

  const loadAccount = useCallback(async () => {
    if (!token) { setMe(null); setMine({ holds: [], bookings: [] }); return; }
    try {
      const [user, bookings] = await Promise.all([api('/auth/me'), api('/me/bookings')]);
      setMe(user); setMine(bookings);
    } catch { localStorage.removeItem('seatsecure_token'); setToken(''); setMe(null); }
  }, [api, token]);

  async function loadMyEvents() {
    setMyEventsLoading(true);
    try { setMyEvents(await api('/me/events')); }
    catch (error) { setNotice(error.message); }
    finally { setMyEventsLoading(false); }
  }

  function openCreateEvent() {
    setEditingEventId(null);
    setNewEvent({ name: '', category: 'Technology', description: '', venue: '', city: '', event_date: '', price: 0, capacity: 50, image_url: '' });
    setEventImageFile(null);
    setShowMyEvents(false);
    setShowCreate(true);
  }

  function editEvent(event) {
    setEditingEventId(event.id);
    setNewEvent({
      name: event.name,
      category: event.category,
      description: event.description,
      venue: event.venue,
      city: event.city,
      event_date: dateTimeLocal(event.event_date),
      price: event.price,
      capacity: event.capacity,
      image_url: event.image_url || ''
    });
    setEventImageFile(null);
    setShowMyEvents(false);
    setShowCreate(true);
  }

  async function deleteEvent(event) {
    if (!window.confirm(`Delete "${event.name}"? It will be removed from discovery. Existing bookings will be cancelled and kept in history.`)) return;
    try {
      await api(`/events/${event.id}`, { method: 'DELETE' });
      setNotice('Event deleted. Existing booking history was preserved.');
      await Promise.all([loadMyEvents(), loadEvents()]);
    } catch (error) { setNotice(error.message); }
  }

  useEffect(() => { loadEvents(); }, [loadEvents]);
  useEffect(() => { loadAccount(); }, [loadAccount]);

  const filtered = useMemo(() => events.filter(e => {
    const matchesCategory = category === 'All events' || e.category === category;
    const term = query.trim().toLowerCase();
    const matchesQuery = !term || `${e.name} ${e.city} ${e.venue} ${e.description} ${e.category}`.toLowerCase().includes(term);
    return matchesCategory && matchesQuery;
  }), [events, category, query]);
  const featured = events.find(e => e.featured) || events[0];
  const eventFormImagePreview = eventImagePreview || (editingEventId !== null && newEvent.image_url ? imageSource(newEvent.image_url) : '');

  async function submitAuth(event) {
    event.preventDefault(); setBusy(true);
    try {
      if (authMode === 'register') await api('/auth/register', { method: 'POST', body: JSON.stringify(authForm) });
      const result = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email: authForm.email, password: authForm.password }) });
      localStorage.setItem('seatsecure_token', result.access_token); setToken(result.access_token); setAuthOpen(false); setNotice('You are signed in. Happy exploring!');
    } catch (error) { setNotice(error.message); }
    finally { setBusy(false); }
  }

  async function reserve(event) {
    event.preventDefault();
    if (!token) { setAuthOpen(true); setAuthMode('login'); setNotice('Sign in to reserve your seats.'); return; }
    setBusy(true);
    try {
      const hold = await api(`/events/${selected.id}/holds`, { method: 'POST', body: JSON.stringify({ quantity }) });
      setPendingHold({ hold, event: selected }); setSelected(null);
      setNotice('Your seats are held for 2 minutes. Confirm to finish your booking.');
      await Promise.all([loadEvents(), loadAccount()]);
    } catch (error) { setNotice(error.message); await loadEvents(); }
    finally { setBusy(false); }
  }


  async function confirmPendingHold() {
    if (!pendingHold) return;
    setBusy(true);
    try {
      const booking = await api(`/holds/${pendingHold.hold.id}/confirm`, { method: 'POST', headers: { 'Idempotency-Key': `seatsecure-web-${pendingHold.hold.id}` } });
      setPendingHold(null); setNotice(`You're in! Booking #${booking.id} is confirmed.`); await Promise.all([loadEvents(), loadAccount()]);
    } catch (error) { setNotice(error.message); setPendingHold(null); await Promise.all([loadEvents(), loadAccount()]); }
    finally { setBusy(false); }
  }

  async function cancelBooking(id) {
    try { await api(`/bookings/${id}`, { method: 'DELETE' }); setNotice('Booking cancelled and seats released.'); await Promise.all([loadEvents(), loadAccount()]); }
    catch (error) { setNotice(error.message); }
  }
  async function cancelHold(id) {
    try { await api(`/holds/${id}`, { method: 'DELETE' }); setNotice('Seat hold cancelled.'); await Promise.all([loadEvents(), loadAccount()]); }
    catch (error) { setNotice(error.message); }
  }
  async function saveProfile(event) {
    event.preventDefault(); setBusy(true);
    try {
      const updatedUser = await api('/auth/me', {
        method: 'PUT',
        body: JSON.stringify({ ...profileForm, full_name: profileForm.full_name.trim() })
      });
      if (profileImageFile) {
        const formData = new FormData();
        formData.append('file', profileImageFile);
        const uploadedImage = await api('/auth/me/avatar', { method: 'PUT', body: formData });
        updatedUser.profile_image_url = uploadedImage.profile_image_url;
      }
      setMe(updatedUser);
      setProfileImageFile(null);
      setProfileForm({ full_name: updatedUser.full_name, email: updatedUser.email });
      setNotice('Your profile was updated.');
    } catch (error) {
      setNotice(error.message);
      if (profileImageFile) await loadAccount();
    } finally { setBusy(false); }
  }
  function openAccount() {
    setProfileForm({ full_name: me?.full_name || '', email: me?.email || '' });
    setProfileImageFile(null);
    setShowAccount(true);
  }
  async function createEvent(event) {
    event.preventDefault(); setBusy(true);
    const isEditing = editingEventId !== null;
    try {
      let imageUrl = newEvent.image_url;
      if (eventImageFile) {
        const formData = new FormData();
        formData.append('file', eventImageFile);
        const uploadedImage = await api('/uploads', { method: 'POST', body: formData });
        imageUrl = uploadedImage.image_url;
      }
      await api(isEditing ? `/events/${editingEventId}` : '/events', {
        method: isEditing ? 'PUT' : 'POST',
        body: JSON.stringify({ ...newEvent, capacity: Number(newEvent.capacity), price: Number(newEvent.price), event_date: new Date(newEvent.event_date).toISOString(), image_url: imageUrl })
      });
      setEventImageFile(null); setShowCreate(false); setNotice(isEditing ? 'Your event was updated.' : 'Your event is live!');
      await loadEvents();
      if (isEditing) { setShowMyEvents(true); await loadMyEvents(); }
    } catch (error) { setNotice(error.message); }
    finally { setBusy(false); }
  }
  function logout() { localStorage.removeItem('seatsecure_token'); setToken(''); setMe(null); setMine({ holds: [], bookings: [] }); setShowAccount(false); setNotice('You have been signed out.'); }

  return <div className="app-shell">
    <header className="topbar"><a className="brand" href="#top"><span className="brand-mark">s</span><span>seat<span className="brand-light">secure</span></span></a>
      <nav className="desktop-nav"><a href="#discover">Discover</a><a href="#how">How it works</a>{me?.role === 'organizer' && <button className="nav-link" onClick={openCreateEvent}>Host an event</button>}</nav>
      <div className="top-actions">{me ? <>{me.role === 'organizer' && <button className="my-events" onClick={async () => { setShowMyEvents(true); await loadMyEvents(); }}>My events</button>}<button className="my-bookings" onClick={openAccount}>My bookings</button><button className="avatar" onClick={openAccount} title={me.full_name} aria-label="Open profile">{me.profile_image_url ? <img src={imageSource(me.profile_image_url)} alt=""/> : me.full_name?.[0]?.toUpperCase()}</button></> : <><button className="sign-in" onClick={() => { setAuthMode('login'); setAuthOpen(true); }}>Log in</button><button className="join-btn" onClick={() => { setAuthMode('register'); setAuthOpen(true); }}>Get started <span>↗</span></button></>}</div>
    </header>

    <main id="top">
      <section className="hero-wrap"><div className="hero-copy"><div className="eyebrow"><span className="live-dot"/> GOOD TIMES, ONE BOOKING AWAY</div><h1>Make room for<br/><em>something amazing.</em></h1><p className="hero-sub">Discover experiences worth showing up for. Find your people, save your spot, and make the moment yours.</p><div className="hero-cta"><a href="#discover" className="primary-cta">Explore events <span>↗</span></a><div className="social-proof"><div className="proof-avatars"><i>A</i><i>R</i><i>M</i><i>+</i></div><span><b>{events.length || '6'} experiences</b><br/>and more to come</span></div></div>
        <div className="hero-stats"><div><b>100%</b><span>Fair seat allocation</span></div><div><b>2 min</b><span>Temporary seat holds</span></div><div><b>Real-time</b><span>Availability updates</span></div></div></div>
        <div className="hero-visual"><div className="hero-image" style={{ backgroundImage: `url('${imageSource(featured?.image_url || 'https://images.unsplash.com/photo-1459749411175-04bf5292ceea?auto=format&fit=crop&w=1200&q=85')}')` }}><div className="image-shade"/><div className="image-topline"><span>✦ EDITOR'S PICK</span><span className="image-date">{featured ? dateLabel(featured.event_date) : 'COMING SOON'}</span></div><div className="image-caption"><span className="mini-tag">{featured?.category || 'LIVE EXPERIENCES'}</span><h2>{featured?.name || 'Find your next favourite moment'}</h2><p> {featured?.city || 'Your city'} · {featured ? money(featured.price) : 'Discover now'}</p></div></div><div className="floating-note"><span className="note-icon">✳</span><div><b>Good things happen</b><small>when you show up.</small></div></div><div className="circle-stamp">MAKE<br/>MEMORIES<br/><span>✦</span></div></div>
      </section>

      <section className="discover-section" id="discover"><div className="section-heading"><div><div className="eyebrow dark">THE GOOD STUFF</div><h2>Find your next <em>thing.</em></h2></div><p>Little plans. Big memories.<br/>Pick what feels like you.</p></div>
        <div className="search-row"><div className="search-box"><span>⌕</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search events, places, experiences..."/><kbd>↵</kbd></div><div className="event-count">{filtered.length} EVENTS TO EXPLORE <span>✳</span></div></div>
        <div className="category-row">{categories.map(item => <button key={item} className={category === item ? 'category active' : 'category'} onClick={() => setCategory(item)}>{item}</button>)}</div>
        <div className="events-grid">{filtered.map((event, index) => <article className="event-card" key={event.id}><button className="event-photo" style={{ backgroundImage: `url('${imageSource(event.image_url)}')` }} onClick={() => { setSelected(event); setQuantity(1); }} aria-label={`View ${event.name}`}><span className="event-category">{event.category}</span>{event.featured && <span className="featured-label">✦ FEATURED</span>}<span className="photo-arrow">↗</span></button><div className="event-info"><div className="event-date-line">{dateLabel(event.event_date)} <span>·</span> {timeLabel(event.event_date)}</div><h3>{event.name}</h3><p className="event-place">⌖ {event.venue}, {event.city}</p><div className="event-bottom"><div><b>{money(event.price)}</b><small>{event.available} spots left</small></div><button className="arrow-btn" onClick={() => { setSelected(event); setQuantity(1); }} aria-label="Book event">↗</button></div></div></article>)}</div>
        {filtered.length === 0 && <div className="empty-state"><span>✳</span><h3>No events found just yet.</h3><p>Try another search or choose a different category.</p><button onClick={() => { setQuery(''); setCategory('All events'); }}>Clear filters</button></div>}
      </section>

      <section className="how-section" id="how"><div className="how-intro"><div className="eyebrow">SIMPLE AS IT SHOULD BE</div><h2>Less refreshing.<br/><em>More experiencing.</em></h2><p>Booking your next great day should feel just as good as the event itself.</p></div><div className="steps"><div className="step"><span>01</span><div><h3>Find your vibe</h3><p>Browse hand-picked events and discover something you love.</p></div><b>⌕</b></div><div className="step"><span>02</span><div><h3>Save your spot</h3><p>We temporarily hold your seats while your booking is secured.</p></div><b>✳</b></div><div className="step"><span>03</span><div><h3>Show up & shine</h3><p>Get your confirmation and look forward to a great experience.</p></div><b>↗</b></div></div></section>
      <section className="bottom-banner"><div><span>YOUR NEXT STORY STARTS HERE</span><h2>Go make a memory.</h2></div><a href="#discover">Find an event <span>↗</span></a></section>
    </main>
    <footer><a className="brand footer-brand" href="#top"><span className="brand-mark">s</span><span>seat<span className="brand-light">secure</span></span></a><span>Fair bookings. Full hearts. © 2026 SeatSecure</span><a href="#top">Back to top ↑</a></footer>

    {notice && <div className="toast" role="status">{notice}<button onClick={() => setNotice('')}>×</button></div>}

    {authOpen && <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && setAuthOpen(false)}><section className="modal auth-modal"><button className="modal-close" onClick={() => setAuthOpen(false)}>×</button><div className="eyebrow dark">WELCOME TO THE GOOD SIDE</div><h2>{authMode === 'login' ? 'Good to see you.' : 'Come on in.'}</h2><p className="modal-sub">{authMode === 'login' ? 'Sign in and pick up where the fun begins.' : 'Create an account and start making plans.'}</p><div className="auth-switch"><button className={authMode === 'login' ? 'selected' : ''} onClick={() => setAuthMode('login')}>Log in</button><button className={authMode === 'register' ? 'selected' : ''} onClick={() => setAuthMode('register')}>Create account</button></div><form onSubmit={submitAuth} className="modal-form">{authMode === 'register' && <><label>Your name<input required value={authForm.full_name} onChange={e => setAuthForm({ ...authForm, full_name: e.target.value })} placeholder="e.g. Jaya Harshini"/></label><label>Account type<select value={authForm.role} onChange={e => setAuthForm({ ...authForm, role: e.target.value })}><option value="user">Attendee</option><option value="organizer">Event organiser</option></select></label></>}<label>Email address<input type="email" required value={authForm.email} onChange={e => setAuthForm({ ...authForm, email: e.target.value })} placeholder="you@example.com"/></label><label>Password<input type="password" minLength="8" required value={authForm.password} onChange={e => setAuthForm({ ...authForm, password: e.target.value })} placeholder="At least 8 characters"/></label><button className="modal-submit" disabled={busy}>{busy ? 'Please wait...' : authMode === 'login' ? 'Sign in →' : 'Create my account →'}</button></form></section></div>}

    {selected && <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && setSelected(null)}><section className="modal event-modal"><button className="modal-close light-close" onClick={() => setSelected(null)}>×</button><div className="modal-event-image" style={{ backgroundImage: `url('${imageSource(selected.image_url)}')` }}/><div className="event-modal-content"><span className="mini-tag">{selected.category}</span><h2>{selected.name}</h2><p className="modal-description">{selected.description}</p><div className="event-facts"><span>▦ {dateLabel(selected.event_date)} · {timeLabel(selected.event_date)}</span><span>⌖ {selected.venue}, {selected.city}</span><span>◉ {selected.available} seats remaining</span></div><div className="booking-bar"><div><small>PRICE PER SEAT</small><b>{money(selected.price)}</b></div><form onSubmit={reserve}><label>Seats<select value={quantity} onChange={e => setQuantity(Number(e.target.value))}>{Array.from({ length: Math.max(1, Math.min(20, selected.available)) }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select></label><button disabled={!selected.available || busy}>{busy ? 'Securing...' : token ? 'Reserve seats →' : 'Sign in to book →'}</button></form></div><p className="secure-note">✦ Seats are checked and held securely before confirmation.</p></div></section></div>}

    {pendingHold && <div className="modal-backdrop"><section className="modal hold-modal"><button className="modal-close" onClick={async () => { await cancelHold(pendingHold.hold.id); setPendingHold(null); }}>×</button><div className="eyebrow dark">YOUR SEATS ARE ON HOLD</div><h2>Almost there.</h2><p className="modal-sub">We are keeping {pendingHold.hold.quantity} seat(s) for <b>{pendingHold.event.name}</b>. Complete your booking before the hold expires.</p><div className="hold-summary"><span>HELD SEATS</span><b>{pendingHold.hold.quantity}</b><small>Hold #{pendingHold.hold.id} · Expires at {timeLabel(pendingHold.hold.expires_at)}</small></div><button className="modal-submit" onClick={confirmPendingHold} disabled={busy}>{busy ? 'Confirming...' : 'Confirm my booking →'}</button><button className="release-hold" onClick={async () => { await cancelHold(pendingHold.hold.id); setPendingHold(null); }}>Release these seats</button></section></div>}

    {showAccount && <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && setShowAccount(false)}><section className="modal account-modal"><button className="modal-close" onClick={() => setShowAccount(false)}>×</button><div className="eyebrow dark">YOUR SEATSECURE</div><h2>Hey, {me?.full_name?.split(' ')[0] || 'there'}.</h2><p className="modal-sub">Your plans, all in one place.</p><form className="profile-form" onSubmit={saveProfile}><div className="profile-photo-row"><img className="profile-preview" src={profileImagePreview || (me?.profile_image_url ? imageSource(me.profile_image_url) : undefined)} alt={profileImagePreview || me?.profile_image_url ? 'Profile preview' : ''}/><label className="profile-photo-select">Change profile picture<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setProfileImageFile(e.target.files?.[0] || null)}/><small className="image-hint">JPEG, PNG or WebP · up to 5 MB</small></label></div><label>Full name<input required maxLength="120" value={profileForm.full_name} onChange={e => setProfileForm({ ...profileForm, full_name: e.target.value })}/></label><label>Email address<input type="email" required value={profileForm.email} onChange={e => setProfileForm({ ...profileForm, email: e.target.value })}/></label><button className="modal-submit" disabled={busy}>{busy ? 'Saving...' : 'Save profile'}</button></form><div className="account-list"><h3>Booking history</h3>{mine.bookings.length ? mine.bookings.map(b => <div className="account-row" key={b.id}><div><b>Booking #{b.id}</b><small>{b.event_name || events.find(e => e.id === b.event_id)?.name || `Event #${b.event_id}`} · {b.quantity} seat(s)</small><small className={b.status === 'cancelled' ? 'booking-cancelled' : ''}>{b.event_cancelled ? 'Event cancelled' : b.status}</small></div>{b.status === 'confirmed' && <button onClick={() => cancelBooking(b.id)}>Cancel</button>}</div>) : <p className="empty-account">No bookings yet. Your next adventure is waiting.</p>}<h3>Active seat holds</h3>{mine.holds.filter(h => h.status === 'active').map(h => <div className="account-row" key={h.id}><div><b>Hold #{h.id}</b><small>Event #{h.event_id} · {h.quantity} seat(s)</small></div><button onClick={() => cancelHold(h.id)}>Release</button></div>)}</div><button className="logout-btn" onClick={logout}>Sign out</button></section></div>}

    {showMyEvents && <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && setShowMyEvents(false)}><section className="modal my-events-modal"><button className="modal-close" onClick={() => setShowMyEvents(false)}>×</button><div className="eyebrow dark">EVENT ORGANISER</div><h2>Your events.</h2><p className="modal-sub">Edit event details or delete an event. Deleting cancels it while keeping booking history.</p><button className="hosted-new-btn" onClick={openCreateEvent}>Host a new event →</button><div className="hosted-events-list">{myEventsLoading ? <p className="empty-account">Loading your events...</p> : myEvents.length ? myEvents.map(event => <article className="hosted-event-row" key={event.id}><div className="hosted-event-thumb" style={{ backgroundImage: event.image_url ? `url('${imageSource(event.image_url)}')` : 'none' }}/><div className="hosted-event-details"><b>{event.name}</b><small>{dateLabel(event.event_date)} · {event.city}</small><span className={event.status === 'cancelled' ? 'hosted-event-status cancelled' : 'hosted-event-status'}>{event.status === 'cancelled' ? 'Cancelled' : 'Live'}</span></div><div className="hosted-event-actions"><button disabled={event.status === 'cancelled'} onClick={() => editEvent(event)}>Edit</button>{event.status === 'active' && <button className="delete-event" onClick={() => deleteEvent(event)}>Delete</button>}</div></article>) : <p className="empty-account">You have not hosted any events yet.</p>}</div></section></div>}

    {showCreate && <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && setShowCreate(false)}><section className="modal create-modal"><button className="modal-close" onClick={() => setShowCreate(false)}>×</button><div className="eyebrow dark">BRING PEOPLE TOGETHER</div><h2>{editingEventId === null ? 'Host an event.' : 'Edit your event.'}</h2><form className="create-form" onSubmit={createEvent}><label>Event name<input required value={newEvent.name} onChange={e => setNewEvent({ ...newEvent, name: e.target.value })}/></label><label>What kind of event?<select value={newEvent.category} onChange={e => setNewEvent({ ...newEvent, category: e.target.value })}>{categories.slice(1).map(c => <option key={c}>{c}</option>)}</select></label><label>About your event<textarea required rows="3" value={newEvent.description} onChange={e => setNewEvent({ ...newEvent, description: e.target.value })}/></label><div className="form-two"><label>Venue<input required value={newEvent.venue} onChange={e => setNewEvent({ ...newEvent, venue: e.target.value })}/></label><label>City<input required value={newEvent.city} onChange={e => setNewEvent({ ...newEvent, city: e.target.value })}/></label></div><div className="form-two"><label>Date & time<input type="datetime-local" required value={newEvent.event_date} onChange={e => setNewEvent({ ...newEvent, event_date: e.target.value })}/></label><label>Capacity<input type="number" min="1" required value={newEvent.capacity} onChange={e => setNewEvent({ ...newEvent, capacity: e.target.value })}/></label></div><div className="form-two"><label>Price per seat (₹)<input type="number" min="0" value={newEvent.price} onChange={e => setNewEvent({ ...newEvent, price: e.target.value })}/></label><label>Upload event picture<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => { const file = e.target.files?.[0] || null; setEventImageFile(file); if (file) setNewEvent({ ...newEvent, image_url: '' }); }}/><small className="image-hint">JPEG, PNG or WebP · up to 5 MB</small></label></div>{eventFormImagePreview && <img className="event-image-preview" src={eventFormImagePreview} alt="Event image preview"/>}<label>Or cover image URL<input type="text" inputMode="url" value={newEvent.image_url} onChange={e => { setEventImageFile(null); setNewEvent({ ...newEvent, image_url: e.target.value }); }} placeholder="https://..."/></label><button className="modal-submit" disabled={busy}>{busy ? (editingEventId === null ? 'Publishing...' : 'Saving...') : editingEventId === null ? 'Publish event →' : 'Save changes →'}</button></form></section></div>}
  </div>;
}
