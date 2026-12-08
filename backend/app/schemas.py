from datetime import datetime, timezone
from pydantic import BaseModel, EmailStr, Field, ConfigDict, HttpUrl

class RegisterIn(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=8, max_length=128)
    role: str = Field(default="user", pattern="^(user|organizer)$")
class LoginIn(BaseModel):
    email: EmailStr
    password: str
class ProfileUpdateIn(BaseModel):
    full_name: str = Field(min_length=1, max_length=120)
    email: EmailStr
class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
class EventIn(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    capacity: int = Field(gt=0, le=100000)
    description: str = Field(default="", max_length=2000)
    category: str = Field(default="Community", max_length=60)
    venue: str = Field(default="Venue to be announced", max_length=180)
    city: str = Field(default="Online", max_length=100)
    event_date: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    price: float = Field(default=0, ge=0)
    image_url: str = Field(default="", max_length=600)
    featured: bool = False
class HoldIn(BaseModel):
    quantity: int = Field(ge=1, le=20)
class UserOut(BaseModel):
    id: int; email: str; full_name: str; role: str; profile_image_url: str = ""
    model_config = ConfigDict(from_attributes=True)
class EventOut(BaseModel):
    id: int; name: str; capacity: int; held_count: int; booked_count: int; available: int
    description: str = ""; category: str = "Community"; venue: str = ""; city: str = "Online"
    event_date: datetime; price: float = 0; image_url: str = ""; featured: bool = False; status: str = "active"
class HoldOut(BaseModel):
    id: int; event_id: int; quantity: int; status: str; expires_at: datetime
    model_config = ConfigDict(from_attributes=True)
class BookingOut(BaseModel):
    id: int; event_id: int; hold_id: int; quantity: int; status: str; created_at: datetime
    model_config = ConfigDict(from_attributes=True)
