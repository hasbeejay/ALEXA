"""Database engine, session lifecycle and first-run seeding."""

from __future__ import annotations

import logging
from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import settings

logger = logging.getLogger("alexa.database")


def _normalise_url(url: str) -> str:
    # Managed platforms often expose postgres:// which SQLAlchemy rejects.
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


DATABASE_URL = _normalise_url(settings.database_url)

engine_kwargs: dict = {"pool_pre_ping": True, "future": True}
if DATABASE_URL.startswith("sqlite"):
    engine_kwargs["connect_args"] = {"check_same_thread": False, "timeout": 30}

engine = create_engine(DATABASE_URL, **engine_kwargs)

if DATABASE_URL.startswith("sqlite"):

    @event.listens_for(engine, "connect")
    def _sqlite_pragmas(dbapi_connection, _record):  # pragma: no cover - driver hook
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


SEEDED_COLLECTIONS = [
    ("admissions", "Admissions", "Admission requirements, deadlines and application guidance.", "graduation-cap"),
    ("academics", "Academics", "Programmes, curricula, course outlines and academic regulations.", "book-open"),
    ("examinations", "Examinations", "Exam schedules, result policies and assessment procedures.", "clipboard-check"),
    ("fees", "Fees", "Fee structures, payment schedules and financial procedures.", "wallet"),
    ("departments", "Departments", "Faculty and department information and contacts.", "building-2"),
    ("scholarships", "Scholarships", "Scholarship schemes, eligibility and application processes.", "award"),
    ("university-policies", "University Policies", "Official university policies, rules and governance documents.", "scale"),
    ("campus-information", "Campus Information", "Campuses, facilities, maps and student services.", "map-pin"),
    ("general", "General University Information", "Verified general information about the university.", "info"),
]


def init_db() -> None:
    """Create tables and seed first-run data.

    Alembic migrations are provided for production deployments; create_all is a
    convenience so a fresh clone can run immediately. Existing SQLite databases
    receive additive column upgrades so a running workspace is never destroyed.
    """
    from . import models  # noqa: F401  (register mappings)

    Base.metadata.create_all(bind=engine)
    _upgrade_legacy_sqlite()
    seed_defaults()


def _upgrade_legacy_sqlite() -> None:
    """Add new columns to an existing SQLite file without dropping user data."""
    if not DATABASE_URL.startswith("sqlite"):
        return

    upgrades: dict[str, list[tuple[str, str]]] = {
        "user_preferences": [
            ("prompt_strategy", "VARCHAR(24) NOT NULL DEFAULT 'instruction'"),
            ("answer_language", "VARCHAR(16) NOT NULL DEFAULT 'auto'"),
        ],
    }
    with engine.begin() as connection:
        for table, columns in upgrades.items():
            existing = {
                row[1]
                for row in connection.exec_driver_sql(f"PRAGMA table_info({table})").fetchall()
            }
            for name, ddl in columns:
                if name not in existing:
                    connection.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}")
                    logger.info("Upgraded %s with column %s", table, name)


def seed_defaults() -> None:
    from .models import KnowledgeCollection, User, UserPreference

    with SessionLocal() as db:
        existing_slugs = {slug for (slug,) in db.query(KnowledgeCollection.slug).all()}
        added = False
        for slug, name, description, icon in SEEDED_COLLECTIONS:
            if slug not in existing_slugs:
                db.add(
                    KnowledgeCollection(
                        slug=slug,
                        name=name,
                        description=description,
                        icon=icon,
                        is_seeded=True,
                    )
                )
                added = True
        if added:
            db.commit()
            logger.info("Seeded knowledge collections")

        demo = db.query(User).filter(User.email == settings.demo_email).first()
        if demo is None:
            demo = User(
                username=settings.demo_username,
                email=settings.demo_email,
                display_name=settings.demo_display_name,
                role=settings.demo_role,
            )
            db.add(demo)
            db.flush()
            db.add(UserPreference(user_id=demo.id))
            db.commit()
            logger.info("Created local demo profile %s", settings.demo_email)
        elif demo.preferences is None:
            db.add(UserPreference(user_id=demo.id))
            db.commit()


def get_or_create_demo_user(db: Session):
    from .models import User, UserPreference

    user = db.query(User).filter(User.email == settings.demo_email).first()
    if user is None:
        user = User(
            username=settings.demo_username,
            email=settings.demo_email,
            display_name=settings.demo_display_name,
            role=settings.demo_role,
        )
        db.add(user)
        db.flush()
        db.add(UserPreference(user_id=user.id))
        db.commit()
        db.refresh(user)
    elif user.preferences is None:
        db.add(UserPreference(user_id=user.id))
        db.commit()
        db.refresh(user)
    return user
