"""A resolved fake-page failure must not return after unrelated network edits."""
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app import models
from app.db import Base
from app.project_network import operation_history


@pytest.fixture
def history_db():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        site = models.Site(name="history.test", base_url="https://history.test", publication_endpoint="https://history.test/api/content")
        db.add(site)
        db.commit()
        yield db, site
    engine.dispose()


def receipt(db, site, action, minute, *, status="confirmed"):
    operation = models.NetworkOperation(id=str(uuid4()), site_id=site.id, action=action,
        status=status, initiator="reviewer", request_payload={},
        created_at=datetime(2026, 12, 2, tzinfo=timezone.utc) + timedelta(minutes=minute))
    db.add(operation)
    return operation


def test_latest_fake_settings_confirmations_survive_twenty_newer_unrelated_edits(history_db):
    db, site = history_db
    obsolete = receipt(db, site, "select_fake_main", 0)
    create = receipt(db, site, "create_fake_main", 1)
    correction = receipt(db, site, "select_fake_main", 2)
    alternates = receipt(db, site, "alternates", 3)
    failed = receipt(db, site, "select_fake_main", 4, status="failed")
    newer = [receipt(db, site, "reserve", minute) for minute in range(10, 35)]
    db.commit()

    history = operation_history(db, site)
    ids = [row["id"] for row in history]
    assert len(history) == 23
    assert ids[:20] == [operation.id for operation in reversed(newer[-20:])]
    assert ids[20:] == [alternates.id, correction.id, create.id]
    assert obsolete.id not in ids
    assert failed.id not in ids
    assert correction.status == "confirmed"
    assert failed.status == "failed"


def test_recent_fake_confirmation_is_not_duplicated(history_db):
    db, site = history_db
    correction = receipt(db, site, "select_fake_main", 1)
    unrelated = receipt(db, site, "reserve", 2)
    db.commit()

    history = operation_history(db, site)
    assert [row["id"] for row in history] == [unrelated.id, correction.id]


def test_retained_confirmation_is_scoped_to_site_and_keeps_all_active_operations(history_db):
    db, site = history_db
    other = models.Site(name="other.test", base_url="https://other.test", publication_endpoint="https://other.test/api/content")
    db.add(other)
    db.flush()
    foreign = receipt(db, other, "select_fake_main", 100)
    pending = receipt(db, site, "create_fake_main", 0, status="pending")
    unknown = receipt(db, site, "indexing", 1, status="index_unknown")
    correction = receipt(db, site, "select_fake_main", 2)
    for minute in range(10, 35):
        receipt(db, site, "reserve", minute)
    db.commit()

    history = operation_history(db, site)
    ids = [row["id"] for row in history]
    assert ids[:2] == [unknown.id, pending.id]
    assert len(history) == 23  # two active, twenty recent, one retained correction
    assert correction.id in ids
    assert foreign.id not in ids
    assert history[0]["status"] == "index_unknown"
    assert history[1]["status"] == "pending"
