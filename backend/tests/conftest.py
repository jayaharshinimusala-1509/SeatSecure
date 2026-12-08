import os
os.environ["DATABASE_URL"] = "sqlite:///./test_seatsecure.db"
os.environ["SECRET_KEY"] = "test-secret-key-long-enough"
os.environ["HOLD_TTL_SECONDS"] = "1"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.database import Base, engine

@pytest.fixture(autouse=True)
def clean_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)

@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client

def register(client, email, role="user"):
    response = client.post("/auth/register", json={
        "email": email, "full_name": email.split("@")[0],
        "password": "password123", "role": role
    })
    assert response.status_code == 201, response.text
    token = client.post("/auth/login", json={
        "email": email, "password": "password123"
    }).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
