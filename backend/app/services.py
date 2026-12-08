from datetime import datetime, timezone, timedelta
from collections import defaultdict
from sqlalchemy import select, update
from sqlalchemy.orm import Session
from .models import Event, Hold
from .config import settings

def now_utc():
    return datetime.now(timezone.utc)

def expire_holds(db: Session, event_id=None):
    stmt = select(Hold).where(Hold.status == "active", Hold.expires_at <= now_utc())
    if event_id is not None:
        stmt = stmt.where(Hold.event_id == event_id)
    holds = db.scalars(stmt.with_for_update()).all()
    totals = defaultdict(int)
    for hold in holds:
        hold.status = "expired"
        totals[hold.event_id] += hold.quantity
    for eid, qty in totals.items():
        db.execute(update(Event).where(Event.id == eid, Event.held_count >= qty)
                   .values(held_count=Event.held_count - qty))
    return len(holds)

def make_hold(db: Session, event_id, user_id, quantity):
    expire_holds(db, event_id)
    result = db.execute(
        update(Event)
        .where(Event.id == event_id,
               Event.held_count + Event.booked_count + quantity <= Event.capacity)
        .values(held_count=Event.held_count + quantity)
    )
    if result.rowcount != 1:
        return None
    hold = Hold(event_id=event_id, user_id=user_id, quantity=quantity,
                status="active",
                expires_at=now_utc() + timedelta(seconds=settings.hold_ttl_seconds))
    db.add(hold)
    db.flush()
    return hold
