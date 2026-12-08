from fastapi import FastAPI, Depends, HTTPException, Header, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from sqlalchemy import select, update
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from .database import Base, engine, get_db
from .config import settings
from .models import User, UserProfile, Event, EventCancellation, EventImage, Hold, Booking
from .schemas import RegisterIn, LoginIn, ProfileUpdateIn, TokenOut, EventIn, HoldIn, UserOut, EventOut, HoldOut, BookingOut
from .security import hash_password, verify_password, create_token, current_user, organizer_only
from .services import expire_holds, make_hold, now_utc
from datetime import datetime, timezone
from secrets import token_urlsafe
from uuid import uuid4

Base.metadata.create_all(bind=engine)
app = FastAPI(title="SeatSecure API", version="2.0.0", description="SeatSecure event discovery and fair-capacity booking API")
MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024
IMAGE_SIGNATURES = {
    "image/jpeg": lambda data: data.startswith(b"\xff\xd8\xff"),
    "image/png": lambda data: data.startswith(b"\x89PNG\r\n\x1a\n"),
    "image/webp": lambda data: data[:4] == b"RIFF" and data[8:12] == b"WEBP",
}

SAMPLE_EVENTS = [
    {"name":"Neon Nights Music Festival", "category":"Music", "description":"A high-energy evening of live indie, electronic and pop performances, food stalls and unforgettable festival moments.", "venue":"Riverside Grounds", "city":"Hyderabad", "event_date":"2027-01-24T18:00:00+05:30", "price":799, "capacity":240, "featured":True, "image_url":"https://images.unsplash.com/photo-1459749411175-04bf5292ceea?auto=format&fit=crop&w=1200&q=85"},
    {"name":"FutureTech Summit 2027", "category":"Technology", "description":"Meet builders, founders and curious minds for talks on AI, cloud, cybersecurity and the next wave of technology.", "venue":"HITEX Exhibition Centre", "city":"Hyderabad", "event_date":"2027-02-06T09:30:00+05:30", "price":499, "capacity":180, "featured":True, "image_url":"https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=1200&q=85"},
    {"name":"The Creative Canvas Workshop", "category":"Workshop", "description":"A relaxed, hands-on creative session to explore colour, composition and your own artistic style. All materials included.", "venue":"The Art House", "city":"Vijayawada", "event_date":"2027-01-17T11:00:00+05:30", "price":299, "capacity":48, "featured":False, "image_url":"https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=1200&q=85"},
    {"name":"Startup Stories: Founders Meetup", "category":"Community", "description":"An evening of honest founder stories, practical lessons, networking and fresh ideas for people building something new.", "venue":"Innovation Hub", "city":"Guntur", "event_date":"2027-02-20T16:00:00+05:30", "price":0, "capacity":90, "featured":False, "image_url":"https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?auto=format&fit=crop&w=1200&q=85"},
    {"name":"Sunrise Yoga & Wellness Day", "category":"Wellness", "description":"Start your day with guided yoga, mindful breathing and a nourishing community breakfast in a peaceful open-air setting.", "venue":"Green Valley Retreat", "city":"Amaravati", "event_date":"2027-01-10T06:00:00+05:30", "price":199, "capacity":65, "featured":False, "image_url":"https://images.unsplash.com/photo-1506126613408-eca07ce68773?auto=format&fit=crop&w=1200&q=85"},
    {"name":"Campus Code & Career Day", "category":"Education", "description":"A practical day for students featuring coding challenges, resume tips, interview preparation and conversations with developers.", "venue":"Vignan's Lara Campus", "city":"Guntur", "event_date":"2027-03-07T10:00:00+05:30", "price":99, "capacity":150, "featured":False, "image_url":"https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=1200&q=85"}
]

@app.on_event("startup")
def seed_sample_events():
    # Seed only an empty database. The internal owner is not a login account.
    with Session(bind=engine) as db:
        if db.scalar(select(Event.id).limit(1)) is not None:
            return
        owner = User(email="events@seatsecure.local", full_name="SeatSecure Events", password_hash=hash_password(token_urlsafe(32)), role="organizer")
        db.add(owner); db.flush()
        for item in SAMPLE_EVENTS:
            event_data = dict(item)
            event_data["event_date"] = datetime.fromisoformat(event_data["event_date"])
            db.add(Event(**event_data, created_by=owner.id))
        db.commit()
app.add_middleware(CORSMiddleware, allow_origins=[v.strip() for v in settings.frontend_origins.split(",") if v.strip()],
                   allow_credentials=False, allow_methods=["*"], allow_headers=["*"])

def event_to_dict(e):
    return {"id":e.id, "name":e.name, "capacity":e.capacity, "held_count":e.held_count,
            "booked_count":e.booked_count, "available":e.capacity-e.held_count-e.booked_count,
            "description":e.description, "category":e.category, "venue":e.venue, "city":e.city,
            "event_date":e.event_date, "price":e.price, "image_url":e.image_url, "featured":e.featured, "status":"active"}

@app.get("/health")
def health():
    return {"status": "ok"}

def save_image(file: UploadFile, user: User, db: Session):
    signature_check = IMAGE_SIGNATURES.get(file.content_type or "")
    if signature_check is None:
        raise HTTPException(415, "Upload a JPEG, PNG, or WebP image")
    data = file.file.read(MAX_IMAGE_SIZE_BYTES + 1)
    if len(data) > MAX_IMAGE_SIZE_BYTES:
        raise HTTPException(413, "Image must be 5 MB or smaller")
    if not signature_check(data):
        raise HTTPException(415, "The uploaded file does not match its image type")
    image = EventImage(id=uuid4().hex, created_by=user.id, content_type=file.content_type, data=data)
    db.add(image)
    db.flush()
    return image

def user_to_dict(user: User, db: Session):
    profile = db.get(UserProfile, user.id)
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "profile_image_url": profile.profile_image_url if profile else "",
    }

@app.post("/uploads", status_code=201)
def upload_event_image(file: UploadFile = File(...), user: User = Depends(organizer_only), db: Session = Depends(get_db)):
    image = save_image(file, user, db)
    db.commit()
    return {"image_url": f"/media/{image.id}"}

@app.get("/media/{image_id}")
def get_event_image(image_id: str, db: Session = Depends(get_db)):
    image = db.scalar(select(EventImage).where(EventImage.id == image_id))
    if image is None:
        raise HTTPException(404, "Image not found")
    return Response(
        content=image.data,
        media_type=image.content_type,
        headers={"Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff"},
    )

@app.post("/auth/register", response_model=UserOut, status_code=201)
def register(payload: RegisterIn, db: Session = Depends(get_db)):
    user = User(email=payload.email.lower(), full_name=payload.full_name.strip(),
                password_hash=hash_password(payload.password), role=payload.role)
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Email already registered")
    db.refresh(user)
    return user

@app.post("/auth/login", response_model=TokenOut)
def login(payload: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(401, "Incorrect email or password")
    return {"access_token": create_token(user.id), "token_type": "bearer"}

@app.get("/auth/me", response_model=UserOut)
def me(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return user_to_dict(user, db)

@app.put("/auth/me", response_model=UserOut)
def update_me(payload: ProfileUpdateIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    full_name = payload.full_name.strip()
    if not full_name:
        raise HTTPException(422, "Name cannot be empty")
    user.full_name = full_name
    user.email = payload.email.lower()
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Email already registered")
    db.refresh(user)
    return user_to_dict(user, db)

@app.put("/auth/me/avatar", status_code=201)
def update_my_avatar(file: UploadFile = File(...), db: Session = Depends(get_db), user: User = Depends(current_user)):
    image = save_image(file, user, db)
    profile = db.get(UserProfile, user.id)
    if profile is None:
        profile = UserProfile(user_id=user.id)
        db.add(profile)
    profile.profile_image_url = f"/media/{image.id}"
    db.commit()
    return {"profile_image_url": profile.profile_image_url}

@app.post("/events", response_model=EventOut, status_code=201)
def create_event(payload: EventIn, db: Session = Depends(get_db), user: User = Depends(organizer_only)):
    event_data = payload.model_dump()
    event_data["name"] = payload.name.strip()
    event = Event(**event_data, created_by=user.id)
    db.add(event); db.commit(); db.refresh(event)
    return event_to_dict(event)

@app.get("/me/events", response_model=list[EventOut])
def my_events(db: Session = Depends(get_db), user: User = Depends(organizer_only)):
    events = db.scalars(select(Event).where(Event.created_by == user.id).order_by(Event.created_at.desc())).all()
    if not events:
        return []
    event_ids = [event.id for event in events]
    cancelled_ids = set(db.scalars(select(EventCancellation.event_id).where(EventCancellation.event_id.in_(event_ids))).all())
    return [{**event_to_dict(event), "status": "cancelled" if event.id in cancelled_ids else "active"} for event in events]

@app.put("/events/{event_id}", response_model=EventOut)
def update_event(event_id: int, payload: EventIn, db: Session = Depends(get_db), user: User = Depends(organizer_only)):
    event = db.scalar(select(Event).where(Event.id == event_id, Event.created_by == user.id).with_for_update())
    if not event:
        raise HTTPException(404, "Event not found")
    if db.get(EventCancellation, event.id):
        raise HTTPException(409, "Cancelled events cannot be edited")
    if payload.capacity < event.held_count + event.booked_count:
        raise HTTPException(409, "Capacity cannot be lower than currently held and booked seats")
    for field, value in payload.model_dump().items():
        setattr(event, field, value)
    event.name = payload.name.strip()
    db.commit(); db.refresh(event)
    return event_to_dict(event)

@app.delete("/events/{event_id}", status_code=204)
def delete_event(event_id: int, db: Session = Depends(get_db), user: User = Depends(organizer_only)):
    event = db.scalar(select(Event).where(Event.id == event_id, Event.created_by == user.id).with_for_update())
    if not event:
        raise HTTPException(404, "Event not found")
    if db.get(EventCancellation, event.id):
        return None
    db.execute(update(Hold).where(Hold.event_id == event.id, Hold.status == "active").values(status="cancelled"))
    db.execute(update(Booking).where(Booking.event_id == event.id, Booking.status == "confirmed").values(status="cancelled"))
    event.held_count = 0
    event.booked_count = 0
    db.add(EventCancellation(event_id=event.id, cancelled_by=user.id))
    db.commit()
    return None

@app.get("/events", response_model=list[EventOut])
def list_events(db: Session = Depends(get_db)):
    expire_holds(db)
    db.commit()
    events = db.scalars(select(Event).where(~Event.id.in_(select(EventCancellation.event_id)))
                        .order_by(Event.created_at.desc())).all()
    return [event_to_dict(e) for e in events]

@app.post("/events/{event_id}/holds", response_model=HoldOut, status_code=201)
def create_hold(event_id: int, payload: HoldIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    event = db.scalar(select(Event).where(Event.id == event_id).with_for_update())
    if not event or db.get(EventCancellation, event_id):
        raise HTTPException(409, "Event not found or cancelled")
    if db.get(EventCancellation, event_id):
        raise HTTPException(409, "Event is cancelled")
    hold = make_hold(db, event_id, user.id, payload.quantity)
    if not hold:
        db.rollback()
        raise HTTPException(409, "Event not found or not enough seats available")
    db.commit(); db.refresh(hold)
    return hold

@app.post("/holds/{hold_id}/confirm", response_model=BookingOut)
def confirm_hold(hold_id: int, idempotency_key: str = Header(..., alias="Idempotency-Key", min_length=8, max_length=160),
                 db: Session = Depends(get_db), user: User = Depends(current_user)):
    existing = db.scalar(select(Booking).where(Booking.user_id == user.id, Booking.idempotency_key == idempotency_key))
    if existing:
        return existing
    hold = db.scalar(select(Hold).where(Hold.id == hold_id).with_for_update())
    if not hold or hold.user_id != user.id:
        raise HTTPException(404, "Hold not found")
    if hold.status == "confirmed":
        existing = db.scalar(select(Booking).where(Booking.hold_id == hold.id))
        if existing:
            return existing
    if hold.status != "active":
        raise HTTPException(409, f"Hold is {hold.status}")
    expires_at = hold.expires_at
    if expires_at.tzinfo is None:  # SQLite may return naive datetimes
        from datetime import timezone
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= now_utc():
        hold.status = "expired"
        db.execute(update(Event).where(Event.id == hold.event_id, Event.held_count >= hold.quantity)
                   .values(held_count=Event.held_count - hold.quantity))
        db.commit()
        raise HTTPException(409, "Hold expired; seats released")
    booking = Booking(event_id=hold.event_id, hold_id=hold.id, user_id=user.id,
                      quantity=hold.quantity, idempotency_key=idempotency_key, status="confirmed")
    hold.status = "confirmed"
    db.execute(update(Event).where(Event.id == hold.event_id, Event.held_count >= hold.quantity)
               .values(held_count=Event.held_count - hold.quantity, booked_count=Event.booked_count + hold.quantity))
    db.add(booking)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = db.scalar(select(Booking).where(Booking.user_id == user.id, Booking.idempotency_key == idempotency_key))
        if existing:
            return existing
        raise HTTPException(409, "Hold already confirmed")
    db.refresh(booking)
    return booking

@app.delete("/holds/{hold_id}", status_code=204)
def cancel_hold(hold_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    hold = db.scalar(select(Hold).where(Hold.id == hold_id).with_for_update())
    if not hold or hold.user_id != user.id:
        raise HTTPException(404, "Hold not found")
    if hold.status == "active":
        hold.status = "cancelled"
        db.execute(update(Event).where(Event.id == hold.event_id, Event.held_count >= hold.quantity)
                   .values(held_count=Event.held_count - hold.quantity))
        db.commit()
    return None

@app.delete("/bookings/{booking_id}", status_code=204)
def cancel_booking(booking_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    booking = db.scalar(select(Booking).where(Booking.id == booking_id).with_for_update())
    if not booking or booking.user_id != user.id:
        raise HTTPException(404, "Booking not found")
    if booking.status == "confirmed":
        booking.status = "cancelled"
        db.execute(update(Event).where(Event.id == booking.event_id, Event.booked_count >= booking.quantity)
                   .values(booked_count=Event.booked_count - booking.quantity))
        db.commit()
    return None

@app.get("/me/bookings")
def my_bookings(db: Session = Depends(get_db), user: User = Depends(current_user)):
    expire_holds(db); db.commit()
    holds = db.scalars(select(Hold).where(Hold.user_id == user.id).order_by(Hold.created_at.desc())).all()
    bookings = db.scalars(select(Booking).where(Booking.user_id == user.id).order_by(Booking.created_at.desc())).all()
    event_ids = {booking.event_id for booking in bookings}
    events_by_id = {event.id: event for event in db.scalars(select(Event).where(Event.id.in_(event_ids))).all()} if event_ids else {}
    cancelled_ids = set(db.scalars(select(EventCancellation.event_id).where(EventCancellation.event_id.in_(event_ids))).all()) if event_ids else set()
    booking_data = []
    for booking in bookings:
        item = BookingOut.model_validate(booking).model_dump(mode="json")
        item["event_name"] = events_by_id[booking.event_id].name
        item["event_cancelled"] = booking.event_id in cancelled_ids
        booking_data.append(item)
    return {"holds": [HoldOut.model_validate(h).model_dump(mode="json") for h in holds],
            "bookings": booking_data}
