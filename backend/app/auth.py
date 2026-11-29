
import os
import re
import json
import sqlite3
import uuid
import secrets
import hashlib
import hmac

from pathlib import Path
from datetime import datetime, timedelta, timezone
from urllib.request import Request as URLRequest, urlopen
from urllib.error import HTTPError, URLError

import jwt
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, Header, HTTPException
from google.auth.transport import requests
from google.oauth2 import id_token
from pydantic import BaseModel
from pwdlib import PasswordHash


# ---------------- CONFIGURATION ----------------

BACKEND_DIR = Path(__file__).resolve().parent.parent
ENV_FILE = BACKEND_DIR / ".env"

load_dotenv(ENV_FILE, override=True)

DATABASE = BACKEND_DIR / "learnmate.db"

JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY")
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID")

# Resend email configuration
RESEND_API_KEY = (os.getenv("RESEND_API_KEY") or "").strip()

JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7

RESET_CODE_EXPIRE_MINUTES = 10
MAX_RESET_ATTEMPTS = 5

router = APIRouter(prefix="/auth", tags=["Authentication"])

password_hash = PasswordHash.recommended()


# Safe diagnostic messages - never print secrets.
print("AI LearnMate ENV file found:", ENV_FILE.exists())
print("RESEND_API_KEY loaded:", bool(RESEND_API_KEY))
print("JWT_SECRET_KEY loaded:", bool(JWT_SECRET_KEY))


# ---------------- DATABASE ----------------

def get_db():
    connection = sqlite3.connect(DATABASE)
    connection.row_factory = sqlite3.Row
    return connection


def initialize_auth_database():

    connection = get_db()
    cursor = connection.cursor()

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            email TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            password_hash TEXT,
            google_sub TEXT UNIQUE,
            created_at TEXT NOT NULL
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS password_reset_codes (
            email TEXT PRIMARY KEY,
            code_hash TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        )
    """)

    cursor.execute("PRAGMA table_info(chats)")

    columns = [
        column["name"]
        for column in cursor.fetchall()
    ]

    if columns and "user_id" not in columns:
        cursor.execute(
            "ALTER TABLE chats ADD COLUMN user_id TEXT"
        )

    connection.commit()
    connection.close()


initialize_auth_database()


# ---------------- REQUEST MODELS ----------------

class RegisterRequest(BaseModel):
    name: str
    email: str
    password: str


class LoginRequest(BaseModel):
    email: str
    password: str


class GoogleLoginRequest(BaseModel):
    credential: str


class ForgotPasswordRequest(BaseModel):
    email: str


class ResetPasswordRequest(BaseModel):
    email: str
    code: str
    new_password: str


# ---------------- HELPERS ----------------

def create_token(user_id: str):

    if not JWT_SECRET_KEY:
        raise HTTPException(
            status_code=500,
            detail="JWT_SECRET_KEY is missing from the environment."
        )

    expiration = datetime.now(timezone.utc) + timedelta(
        minutes=ACCESS_TOKEN_EXPIRE_MINUTES
    )

    payload = {
        "sub": user_id,
        "exp": expiration
    }

    return jwt.encode(
        payload,
        JWT_SECRET_KEY,
        algorithm=JWT_ALGORITHM
    )


def public_user(user):

    return {
        "id": user["id"],
        "name": user["name"],
        "email": user["email"]
    }


def create_auth_response(user):

    return {
        "access_token": create_token(user["id"]),
        "token_type": "bearer",
        "user": public_user(user)
    }


def get_current_user(authorization: str = Header(default=None)):

    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Please sign in to continue."
        )

    token = authorization.split(" ", 1)[1]

    if not JWT_SECRET_KEY:
        raise HTTPException(
            status_code=500,
            detail="JWT_SECRET_KEY is missing from the environment."
        )

    try:
        payload = jwt.decode(
            token,
            JWT_SECRET_KEY,
            algorithms=[JWT_ALGORITHM]
        )

        user_id = payload.get("sub")

        if not user_id:
            raise HTTPException(
                status_code=401,
                detail="Invalid token."
            )

    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=401,
            detail="Your session has expired. Please sign in again."
        )

    connection = get_db()

    user = connection.execute(
        "SELECT * FROM users WHERE id = ?",
        (user_id,)
    ).fetchone()

    connection.close()

    if not user:
        raise HTTPException(
            status_code=401,
            detail="User not found."
        )

    return user


# ---------------- EMAIL HELPER (RESEND) ----------------

def send_reset_email(email: str, code: str):

    if not RESEND_API_KEY:
        print("ERROR: RESEND_API_KEY was not loaded.")

        raise HTTPException(
            status_code=500,
            detail="Email service is not configured. Please check RESEND_API_KEY in Render."
        )

    payload = {
        "from": "AI LearnMate <onboarding@resend.dev>",
        "to": [email],
        "subject": "AI LearnMate - Password Reset Code",
        "text": f"""
Hello,

We received a request to reset your AI LearnMate password.

Your verification code is:

{code}

This code expires in 10 minutes.

If you did not request a password reset,
you can ignore this email.

AI LearnMate Team
"""
    }

    request = URLRequest(
        "https://api.resend.com/emails",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {RESEND_API_KEY}",
            "Content-Type": "application/json"
        },
        method="POST"
    )

    try:

        with urlopen(request, timeout=20) as response:
            response.read()

        print("Password reset email sent successfully.")

    except HTTPError as error:

        print(
            "Resend sending failed. HTTP status:",
            error.code
        )

        raise HTTPException(
            status_code=502,
            detail="Unable to send verification email. Please check your Resend settings."
        )

    except (URLError, TimeoutError) as error:

        print(
            "Resend connection failed:",
            type(error).__name__
        )

        raise HTTPException(
            status_code=502,
            detail="Unable to connect to the email service. Please try again later."
        )


def hash_reset_code(code: str):

    return hashlib.sha256(
        code.encode("utf-8")
    ).hexdigest()


# ---------------- REGISTER ----------------

@router.post("/register")
def register(data: RegisterRequest):

    name = data.name.strip()
    email = data.email.strip().lower()
    password = data.password

    if not name:
        raise HTTPException(
            status_code=400,
            detail="Name is required."
        )

    if not re.match(
        r"^[^@\s]+@[^@\s]+\.[^@\s]+$",
        email
    ):
        raise HTTPException(
            status_code=400,
            detail="Enter a valid email."
        )

    if len(password) < 8:
        raise HTTPException(
            status_code=400,
            detail="Password must contain at least 8 characters."
        )

    user_id = str(uuid.uuid4())

    hashed_password = password_hash.hash(password)

    created_at = datetime.now(timezone.utc).isoformat()

    connection = get_db()

    try:

        connection.execute("""
            INSERT INTO users
            (id, email, name, password_hash, created_at)
            VALUES (?, ?, ?, ?, ?)
        """, (
            user_id,
            email,
            name,
            hashed_password,
            created_at
        ))

        connection.commit()

        user = connection.execute(
            "SELECT * FROM users WHERE id = ?",
            (user_id,)
        ).fetchone()

    except sqlite3.IntegrityError:

        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists."
        )

    finally:
        connection.close()

    return create_auth_response(user)


# ---------------- EMAIL LOGIN ----------------

@router.post("/login")
def login(data: LoginRequest):

    email = data.email.strip().lower()

    connection = get_db()

    user = connection.execute(
        "SELECT * FROM users WHERE email = ?",
        (email,)
    ).fetchone()

    connection.close()

    if not user or not user["password_hash"]:
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password."
        )

    if not password_hash.verify(
        data.password,
        user["password_hash"]
    ):
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password."
        )

    return create_auth_response(user)


# ---------------- FORGOT PASSWORD ----------------

@router.post("/forgot-password")
def forgot_password(data: ForgotPasswordRequest):

    email = data.email.strip().lower()

    if not re.match(
        r"^[^@\s]+@[^@\s]+\.[^@\s]+$",
        email
    ):
        raise HTTPException(
            status_code=400,
            detail="Enter a valid email address."
        )

    # Check Resend configuration, not Gmail SMTP.
    if not RESEND_API_KEY:
        raise HTTPException(
            status_code=500,
            detail="Email service is not configured. Please check RESEND_API_KEY in Render."
        )

    connection = get_db()

    user = connection.execute(
        "SELECT id FROM users WHERE email = ?",
        (email,)
    ).fetchone()

    if not user:

        connection.close()

        return {
            "message": "If an account exists for this email, a verification code will be sent."
        }

    existing = connection.execute(
        "SELECT created_at FROM password_reset_codes WHERE email = ?",
        (email,)
    ).fetchone()
    print("Forgot password account found:", bool(user), flush=True)

    if existing:

        last_sent = datetime.fromisoformat(
            existing["created_at"]
        )

        elapsed = (
            datetime.now(timezone.utc) - last_sent
        ).total_seconds()

        if elapsed < 60:

            connection.close()

            raise HTTPException(
                status_code=429,
                detail="Please wait 60 seconds before requesting another code."
            )

    code = f"{secrets.randbelow(1000000):06d}"

    code_hash = hash_reset_code(code)

    now = datetime.now(timezone.utc)

    expires_at = now + timedelta(
        minutes=RESET_CODE_EXPIRE_MINUTES
    )

    connection.execute("""
        INSERT OR REPLACE INTO password_reset_codes
        (email, code_hash, expires_at, attempts, created_at)
        VALUES (?, ?, ?, 0, ?)
    """, (
        email,
        code_hash,
        expires_at.isoformat(),
        now.isoformat()
    ))

    connection.commit()
    connection.close()

    send_reset_email(email, code)

    return {
        "message": "If an account exists for this email, a verification code has been sent."
    }


# ---------------- RESET PASSWORD ----------------

@router.post("/reset-password")
def reset_password(data: ResetPasswordRequest):

    email = data.email.strip().lower()
    code = data.code.strip()
    new_password = data.new_password

    if not re.fullmatch(r"\d{6}", code):
        raise HTTPException(
            status_code=400,
            detail="Enter the 6-digit verification code."
        )

    if len(new_password) < 8:
        raise HTTPException(
            status_code=400,
            detail="Password must contain at least 8 characters."
        )

    connection = get_db()

    reset_record = connection.execute(
        "SELECT * FROM password_reset_codes WHERE email = ?",
        (email,)
    ).fetchone()

    if not reset_record:

        connection.close()

        raise HTTPException(
            status_code=400,
            detail="Invalid or expired verification code. Request a new code."
        )

    if reset_record["attempts"] >= MAX_RESET_ATTEMPTS:

        connection.execute(
            "DELETE FROM password_reset_codes WHERE email = ?",
            (email,)
        )

        connection.commit()
        connection.close()

        raise HTTPException(
            status_code=400,
            detail="Too many incorrect attempts. Request a new verification code."
        )

    expires_at = datetime.fromisoformat(
        reset_record["expires_at"]
    )

    if datetime.now(timezone.utc) > expires_at:

        connection.execute(
            "DELETE FROM password_reset_codes WHERE email = ?",
            (email,)
        )

        connection.commit()
        connection.close()

        raise HTTPException(
            status_code=400,
            detail="Verification code has expired. Request a new code."
        )

    submitted_hash = hash_reset_code(code)

    if not hmac.compare_digest(
        submitted_hash,
        reset_record["code_hash"]
    ):

        connection.execute("""
            UPDATE password_reset_codes
            SET attempts = attempts + 1
            WHERE email = ?
        """, (email,))

        connection.commit()
        connection.close()

        raise HTTPException(
            status_code=400,
            detail="Incorrect verification code."
        )

    hashed_password = password_hash.hash(
        new_password
    )

    connection.execute("""
        UPDATE users
        SET password_hash = ?
        WHERE email = ?
    """, (
        hashed_password,
        email
    ))

    connection.execute(
        "DELETE FROM password_reset_codes WHERE email = ?",
        (email,)
    )

    connection.commit()
    connection.close()

    return {
        "message": "Password reset successfully. You can now log in with your new password."
    }


# ---------------- GOOGLE LOGIN ----------------

@router.post("/google")
def google_login(data: GoogleLoginRequest):

    if not GOOGLE_CLIENT_ID:
        raise HTTPException(
            status_code=500,
            detail="Google sign-in is not configured yet."
        )

    try:

        google_user = id_token.verify_oauth2_token(
            data.credential,
            requests.Request(),
            GOOGLE_CLIENT_ID
        )

    except ValueError:

        raise HTTPException(
            status_code=401,
            detail="Google sign-in verification failed."
        )

    email = google_user.get("email", "").lower()
    name = google_user.get("name", "Google User")
    google_sub = google_user.get("sub")

    if (
        not email
        or not google_user.get("email_verified")
        or not google_sub
    ):

        raise HTTPException(
            status_code=401,
            detail="Google account email could not be verified."
        )

    connection = get_db()

    user = connection.execute(
        "SELECT * FROM users WHERE email = ?",
        (email,)
    ).fetchone()
    print("Forgot password account found:", bool(user), flush=True)

    if user:

        if (
            user["google_sub"]
            and user["google_sub"] != google_sub
        ):

            connection.close()

            raise HTTPException(
                status_code=409,
                detail="This email is linked to a different Google account."
            )

        connection.execute(
            "UPDATE users SET google_sub = ? WHERE id = ?",
            (google_sub, user["id"])
        )

    else:

        user_id = str(uuid.uuid4())

        created_at = datetime.now(timezone.utc).isoformat()

        connection.execute("""
            INSERT INTO users
            (id, email, name, google_sub, created_at)
            VALUES (?, ?, ?, ?, ?)
        """, (
            user_id,
            email,
            name,
            google_sub,
            created_at
        ))

    connection.commit()

    user = connection.execute(
        "SELECT * FROM users WHERE email = ?",
        (email,)
    ).fetchone()

    connection.close()

    return create_auth_response(user)


# ---------------- CURRENT USER ----------------

@router.get("/me")
def get_my_account(
    current_user=Depends(get_current_user)
):

    return {
        "user": public_user(current_user)
    }
