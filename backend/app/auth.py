"""Authentication and authorisation boundaries.

Local development runs without a login wall (AUTH_REQUIRED=false): requests
are attributed to a local demo profile so the assistant is immediately usable.
The same code path supports real accounts with hashed passwords and opaque,
database-backed session cookies. Set AUTH_REQUIRED=true for a locked-down setup.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from .config import settings
from .database import get_db, get_or_create_demo_user
from .models import AuthSession, User, UserPreference
from .schemas import LoginIn, RegisterIn, SessionOut, UserOut
from .utils import new_id, utcnow

PBKDF2_ITERATIONS = 390_000

router = APIRouter(prefix="/auth", tags=["auth"])


# ----------------------------------------------------------------- passwords
def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str | None) -> bool:
    if not stored:
        return False
    try:
        algorithm, iterations, salt_hex, digest_hex = stored.split("$")
        if algorithm != "pbkdf2_sha256":
            return False
        candidate = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), int(iterations)
        )
        return hmac.compare_digest(candidate.hex(), digest_hex)
    except (ValueError, TypeError):
        return False


# ------------------------------------------------------------------ sessions
def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def create_session(db: Session, user: User, user_agent: str | None = None) -> tuple[str, AuthSession]:
    token = secrets.token_urlsafe(48)
    session = AuthSession(
        id=new_id(),
        user_id=user.id,
        token_hash=_hash_token(token),
        user_agent=(user_agent or "")[:300] or None,
        expires_at=utcnow() + timedelta(days=settings.session_ttl_days),
    )
    db.add(session)
    db.commit()
    return token, session


def set_session_cookie(response: Response, token: str, secure: bool) -> None:
    response.set_cookie(
        key=settings.session_cookie_name,
        value=token,
        max_age=settings.session_ttl_days * 24 * 60 * 60,
        httponly=True,
        samesite="lax",
        secure=secure,
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(key=settings.session_cookie_name, path="/")


def _user_from_cookie(request: Request, db: Session) -> User | None:
    token = request.cookies.get(settings.session_cookie_name)
    if not token:
        return None
    session = (
        db.query(AuthSession)
        .filter(AuthSession.token_hash == _hash_token(token), AuthSession.revoked.is_(False))
        .first()
    )
    if session is None:
        return None
    if _aware(session.expires_at) <= utcnow():
        session.revoked = True
        db.commit()
        return None
    return db.query(User).filter(User.id == session.user_id).first()


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    """Resolve the acting user.

    With AUTH_REQUIRED=true only a valid session cookie is accepted. In local
    mode, anonymous requests fall back to the demo profile.
    """
    user = _user_from_cookie(request, db)
    if user is not None:
        return user
    if settings.auth_required:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Sign in to continue.",
            headers={"WWW-Authenticate": "Cookie"},
        )
    return get_or_create_demo_user(db)


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "administrator":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access is required for this action.",
        )
    return user


# ------------------------------------------------------------------- routes
def _display_name_from_username(username: str) -> str:
    cleaned = " ".join(username.replace(".", " ").replace("_", " ").replace("-", " ").split())
    return (cleaned or username).title()[:80]


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)):
    username = payload.username.strip().lower()
    # Email is optional in the product: signup only asks for username +
    # password. Store a unique internal address so legacy schemas keep working.
    email = (payload.email or "").strip().lower() or f"{username}@users.alexa.local"
    existing = (
        db.query(User)
        .filter(or_(User.username == username, User.email == email))
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="That username is already taken. Please choose another one.")

    display_name = (payload.display_name or "").strip() or _display_name_from_username(username)
    user = User(
        id=new_id(),
        username=username,
        email=email,
        display_name=display_name[:80],
        password_hash=hash_password(payload.password),
        role="student",
    )
    db.add(user)
    db.flush()
    db.add(UserPreference(user_id=user.id))
    db.commit()
    db.refresh(user)

    token, _ = create_session(db, user, request.headers.get("user-agent"))
    set_session_cookie(response, token, request.url.scheme == "https")
    return user


@router.post("/login", response_model=UserOut)
def login(payload: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    identifier = payload.username.strip().lower()
    user = (
        db.query(User)
        .filter(or_(User.username == identifier, User.email == identifier))
        .first()
    )
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Incorrect username or password.")

    token, _ = create_session(db, user, request.headers.get("user-agent"))
    set_session_cookie(response, token, request.url.scheme == "https")
    return user


@router.get("/session", response_model=SessionOut)
def session_state(request: Request, db: Session = Depends(get_db)):
    """Report whether this browser has a real signed-in session.

    Unlike ``/auth/me`` this endpoint never falls back to the local demo
    profile, so the UI can offer "Sign in" even when AUTH_REQUIRED=false.
    """
    user = _user_from_cookie(request, db)
    return SessionOut(
        authenticated=user is not None,
        auth_required=settings.auth_required,
        user=UserOut.model_validate(user) if user is not None else None,
    )


@router.post("/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    token = request.cookies.get(settings.session_cookie_name)
    if token:
        session = db.query(AuthSession).filter(AuthSession.token_hash == _hash_token(token)).first()
        if session:
            session.revoked = True
            db.commit()
    clear_session_cookie(response)
    return {"detail": "Signed out."}


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user
