import time
from conftest import register

def create_event(client, organizer, capacity=2):
    response = client.post("/events", json={"name": "Test event", "capacity": capacity}, headers=organizer)
    assert response.status_code == 201, response.text
    return response.json()

def test_inventory_does_not_oversell(client):
    organizer = register(client, "organizer@example.com", "organizer")
    user_a = register(client, "a@example.com")
    user_b = register(client, "b@example.com")
    event = create_event(client, organizer, 1)
    first = client.post(f"/events/{event['id']}/holds", json={"quantity": 1}, headers=user_a)
    second = client.post(f"/events/{event['id']}/holds", json={"quantity": 1}, headers=user_b)
    assert first.status_code == 201
    assert second.status_code == 409
    current = client.get("/events", headers=user_a).json()[0]
    assert current["held_count"] + current["booked_count"] <= current["capacity"]

def test_confirm_is_idempotent(client):
    organizer = register(client, "organizer2@example.com", "organizer")
    attendee = register(client, "attendee@example.com")
    event = create_event(client, organizer)
    hold = client.post(f"/events/{event['id']}/holds", json={"quantity": 2}, headers=attendee).json()
    headers = {**attendee, "Idempotency-Key": "confirm-request-001"}
    one = client.post(f"/holds/{hold['id']}/confirm", headers=headers)
    two = client.post(f"/holds/{hold['id']}/confirm", headers=headers)
    assert one.status_code == two.status_code == 200
    assert one.json()["id"] == two.json()["id"]

def test_user_cannot_confirm_or_cancel_another_users_hold(client):
    organizer = register(client, "organizer3@example.com", "organizer")
    owner = register(client, "owner@example.com")
    other = register(client, "other@example.com")
    event = create_event(client, organizer)
    hold = client.post(f"/events/{event['id']}/holds", json={"quantity": 1}, headers=owner).json()
    confirm = client.post(f"/holds/{hold['id']}/confirm",
                          headers={**other, "Idempotency-Key": "other-user-key"})
    cancel = client.delete(f"/holds/{hold['id']}", headers=other)
    assert confirm.status_code == 404
    assert cancel.status_code == 404

def test_expired_hold_releases_seat(client):
    organizer = register(client, "organizer4@example.com", "organizer")
    attendee = register(client, "attendee4@example.com")
    event = create_event(client, organizer, 1)
    hold = client.post(f"/events/{event['id']}/holds", json={"quantity": 1}, headers=attendee).json()
    time.sleep(1.2)
    events = client.get("/events", headers=attendee).json()
    assert events[0]["available"] == 1
