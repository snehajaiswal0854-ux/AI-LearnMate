
import os
import re
import sqlite3
import uuid
import secrets
import hashlib
import hmac
import smtplib

from pathlib import Path
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

import jwt

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, Header, HTTPException
from google.auth.transport import requests
from google.oauth2 import id_token
from pydantic import BaseModel
from pwdlib import PasswordHash


# =====================================================
# CONFIGURATION
# =====================================================

BACKEND_DIR = Path(__file__).resolve().parent.parent
ENV_FILE = BACKEND_DIR / ".env"

load_dotenv(ENV_FILE, override=False)

DATABASE = BACKEND_DIR / "learnmate.db"

JWT_SECRET_KEY = (os.getenv("JWT_SECRET_KEY") or "").strip()
GOOGLE_CLIENT_ID = (os.getenv("GOOGLE_CLIENT_ID") or "").strip()

SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com").strip()
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_EMAIL = (os.getenv("SMTP_EMAIL") or "").strip()
SMTP_PASSWORD = (os.getenv("SMTP_PASSWORD") or "").replace(" ", "")

JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7

RESET_CODE_EXPIRE_MINUTES = 10
MAX_RESET_ATTEMPTS = 5

router = APIRouter(
    prefix="/auth",
    tags=["Authentication"]
)

password_hash = PasswordHash.recommended()


print("AI LearnMate ENV file found:", ENV_FILE.exists())
print("Gmail SMTP email configured:", bool(SMTP_EMAIL))
print("Gmail SMTP password configured:", bool(SMTP_PASSWORD))
print("JWT secret configured:", bool(JWT_SECRET_KEY))


# =====================================================
# DATABASE
# =====================================================

def get_db():
    connection = sqlite3.connect(
        DATABASE,
        timeout=30
    )
    connection.row_factory = sqlite3.Row
    return connection


def initialize_auth_database():

    connection = get_db()

    try:
        cursor = connection.cursor()

        # Create users table if it does not exist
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

        # Safely check existing users table
        cursor.execute("PRAGMA table_info(users)")

        user_columns = [
            column["name"]
            for column in cursor.fetchall()
        ]

        # Add Google ID column to older databases
        if "google_sub" not in user_columns:
            cursor.execute(
                "ALTER TABLE users ADD COLUMN google_sub TEXT"
            )

        # Ensure Google account IDs are unique
        cursor.execute("""
            CREATE UNIQUE INDEX IF NOT EXISTS
            idx_users_google_sub
            ON users(google_sub)
        """)

        # Create password reset table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS password_reset_codes (
                email TEXT PRIMARY KEY,
                code_hash TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            )
        """)

        # Add user_id to existing chats table if needed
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

    except Exception:
        connection.rollback()
        raise

    finally:
        connection.close()


initialize_auth_database()


# =====================================================
# REQUEST MODELS
# =====================================================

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


# =====================================================
# HELPERS
# =====================================================

def create_token(user_id: str):

    if not JWT_SECRET_KEY:
        raise HTTPException(
            status_code=500,
            detail="JWT_SECRET_KEY is missing from environment."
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


def get_current_user(
    authorization: str = Header(default=None)
):

    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Please sign in to continue."
        )

    token = authorization.split(" ", 1)[1]

    if not JWT_SECRET_KEY:
        raise HTTPException(
            status_code=500,
            detail="JWT_SECRET_KEY is missing from environment."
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

    try:
        user = connection.execute(
            "SELECT * FROM users WHERE id = ?",
            (user_id,)
        ).fetchone()

    finally:
        connection.close()

    if not user:
        raise HTTPException(
            status_code=401,
            detail="User not found."
        )

    return user


def hash_reset_code(code: str):

    return hashlib.sha256(
        code.encode("utf-8")
    ).hexdigest()


# =====================================================
# GMAIL SMTP EMAIL HELPER
# =====================================================

def send_reset_email(email: str, code: str):

    if not SMTP_EMAIL or not SMTP_PASSWORD:
        print("Gmail SMTP configuration missing.", flush=True)

        raise HTTPException(
            status_code=500,
            detail="Email service is not configured. Check SMTP_EMAIL and SMTP_PASSWORD."
        )

    message = EmailMessage()

    message["Subject"] = "AI LearnMate - Password Reset Code"
    message["From"] = f"AI LearnMate <{SMTP_EMAIL}>"
    message["To"] = email

    message.set_content(f"""
Hello,

We received a request to reset your AI LearnMate password.

Your verification code is:

{code}

This code expires in 10 minutes.

If you did not request a password reset,
you can ignore this email.

AI LearnMate Team
""")

    try:
        with smtplib.SMTP(
            SMTP_HOST,
            SMTP_PORT,
            timeout=20
        ) as server:

            server.ehlo()
            server.starttls()
            server.ehlo()

            server.login(
                SMTP_EMAIL,
                SMTP_PASSWORD
            )

            server.send_message(message)

        print(
            "Password reset email sent successfully.",
            flush=True
        )

    except smtplib.SMTPAuthenticationError:
        print(
            "Gmail SMTP authentication failed.",
            flush=True
        )

        raise HTTPException(
            status_code=502,
            detail="Gmail authentication failed. Check your Google App Password."
        )

    except (smtplib.SMTPException, OSError) as error:
        print(
            "Gmail SMTP sending failed:",
            type(error).__name__,
            flush=True
        )

        raise HTTPException(
            status_code=502,
            detail="Unable to send verification email. Please try again later."
        )


# =====================================================
# REGISTER
# =====================================================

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


# =====================================================
# EMAIL LOGIN
# =====================================================

@router.post("/login")
def login(data: LoginRequest):

    email = data.email.strip().lower()

    connection = get_db()

    try:
        user = connection.execute(
            "SELECT * FROM users WHERE email = ?",
            (email,)
        ).fetchone()

    finally:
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


# =====================================================
# FORGOT PASSWORD - SEND OTP
# =====================================================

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

    if not SMTP_EMAIL or not SMTP_PASSWORD:
        raise HTTPException(
            status_code=500,
            detail="Email service is not configured. Check Gmail SMTP settings."
        )

    connection = get_db()

    try:
        user = connection.execute(
            "SELECT id FROM users WHERE email = ?",
            (email,)
        ).fetchone()

        if not user:
            return {
                "message": "If an account exists for this email, a verification code will be sent."
            }

        existing = connection.execute(
            "SELECT created_at FROM password_reset_codes WHERE email = ?",
            (email,)
        ).fetchone()

        if existing:
            last_sent = datetime.fromisoformat(
                existing["created_at"]
            )

            elapsed = (
                datetime.now(timezone.utc) - last_sent
            ).total_seconds()

            if elapsed < 60:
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

    finally:
        connection.close()

    send_reset_email(email, code)

    return {
        "message": "If an account exists for this email, a verification code has been sent."
    }


# =====================================================
# RESET PASSWORD - VERIFY OTP
# =====================================================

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

    try:
        reset_record = connection.execute(
            "SELECT * FROM password_reset_codes WHERE email = ?",
            (email,)
        ).fetchone()

        if not reset_record:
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

    finally:
        connection.close()

    return {
        "message": "Password reset successfully. You can now log in with your new password."
    }


# =====================================================
# GOOGLE LOGIN
# =====================================================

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

    try:
        user = connection.execute(
            "SELECT * FROM users WHERE email = ?",
            (email,)
        ).fetchone()

        if user:
            if (
                user["google_sub"]
                and user["google_sub"] != google_sub
            ):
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

    finally:
        connection.close()

    return create_auth_response(user)


# =====================================================
# CURRENT USER
# =====================================================

@router.get("/me")
def get_my_account(
    current_user=Depends(get_current_user)
):

    return {
        "user": public_user(current_user)
    }
