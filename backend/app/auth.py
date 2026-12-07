import os
import re
import sqlite3
import uuid
import secrets
import hashlib
import hmac
import json
import urllib.request
import urllib.error

from pathlib import Path
from datetime import datetime, timedelta, timezone

import jwt

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from google.auth.transport import requests
from google.oauth2 import id_token
from pydantic import BaseModel
from pwdlib import PasswordHash
bearer_scheme = HTTPBearer(auto_error=False)


# =====================================================
# CONFIGURATION
# =====================================================

BACKEND_DIR = Path(__file__).resolve().parent.parent
ENV_FILE = BACKEND_DIR / ".env"

load_dotenv(ENV_FILE, override=False)

DATABASE = BACKEND_DIR / "learnmate.db"

JWT_SECRET_KEY = (os.getenv("JWT_SECRET_KEY") or "").strip()
GOOGLE_CLIENT_ID = (os.getenv("GOOGLE_CLIENT_ID") or "").strip()

# Resend email configuration
RESEND_API_KEY = (os.getenv("RESEND_API_KEY") or "").strip()

RESEND_FROM_EMAIL = (
    os.getenv("RESEND_FROM_EMAIL")
    or "AI LearnMate <onboarding@resend.dev>"
).strip()

JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7

RESET_CODE_EXPIRE_MINUTES = 10
MAX_RESET_ATTEMPTS = 5
RESET_CODE_RESEND_WAIT_SECONDS = 60
SECURITY_RECOVERY_EXPIRE_MINUTES = 10
MAX_SECURITY_ATTEMPTS = 5
SECURITY_LOCKOUT_MINUTES = 15

SECURITY_QUESTIONS = {
    "pet_name": "What was the name of your first pet?",
    "favourite_colour": "What is your favourite colour?",
    "first_school": "What was the name of your first school?",
    "favourite_teacher": "Who was your favourite teacher?",
    "birth_city": "In which city were you born?"
}

router = APIRouter(
    prefix="/auth",
    tags=["Authentication"]
)

password_hash = PasswordHash.recommended()


print("AI LearnMate ENV file found:", ENV_FILE.exists())
print("Resend API key configured:", bool(RESEND_API_KEY))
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

        cursor.execute("PRAGMA table_info(users)")

        user_columns = [
            column["name"]
            for column in cursor.fetchall()
        ]

        if "google_sub" not in user_columns:
            cursor.execute(
                "ALTER TABLE users ADD COLUMN google_sub TEXT"
            )

        cursor.execute("""
            CREATE UNIQUE INDEX IF NOT EXISTS
            idx_users_google_sub
            ON users(google_sub)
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

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS user_security_questions (
                user_id TEXT PRIMARY KEY,
                question_1 TEXT NOT NULL,
                answer_hash_1 TEXT NOT NULL,
                question_2 TEXT NOT NULL,
                answer_hash_2 TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY(user_id) REFERENCES users(id)
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS security_recovery_attempts (
                email TEXT PRIMARY KEY,
                attempts INTEGER NOT NULL DEFAULT 0,
                locked_until TEXT
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS security_recovery_tokens (
                email TEXT PRIMARY KEY,
                token_hash TEXT NOT NULL,
                expires_at TEXT NOT NULL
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
    question_1: str
    answer_1: str
    question_2: str
    answer_2: str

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


class SecuritySetupRequest(BaseModel):
    question_1: str
    answer_1: str
    question_2: str
    answer_2: str


class SecurityAnswer(BaseModel):
    question_id: str
    answer: str


class SecurityRecoveryRequest(BaseModel):
    email: str
    answers: list[SecurityAnswer]


class SecurityResetRequest(BaseModel):
    email: str
    recovery_token: str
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
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme)
):

    if not credentials:
        raise HTTPException(
            status_code=401,
            detail="Please sign in to continue."
        )

    token = credentials.credentials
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


def normalize_security_answer(answer: str):
    return " ".join(answer.strip().casefold().split())


def hash_security_answer(answer: str):
    normalized = normalize_security_answer(answer)

    if len(normalized) < 2:
        raise HTTPException(
            status_code=400,
            detail="Security answers must contain at least 2 characters."
        )

    return password_hash.hash(normalized)


def hash_recovery_token(token: str):
    return hashlib.sha256(
        token.encode("utf-8")
    ).hexdigest()


# =====================================================
# RESEND EMAIL HELPER
# =====================================================

def send_reset_email(email: str, code: str):
    """
    Send a password-reset OTP through Resend.
    The API key is read only from the backend environment and is
    never returned to the client or written to logs.
    """

    if not RESEND_API_KEY:
        raise HTTPException(
            status_code=500,
            detail="Email service is not configured. Add RESEND_API_KEY to backend/.env."
        )

    payload = {
        "from": RESEND_FROM_EMAIL,
        "to": [email],
        "subject": "AI LearnMate - Password Reset Code",
        "text": (
            "Hello,\n\n"
            "We received a request to reset your AI LearnMate password.\n\n"
            f"Your verification code is: {code}\n\n"
            f"This code expires in {RESET_CODE_EXPIRE_MINUTES} minutes.\n\n"
            "If you did not request a password reset, you can ignore this email.\n\n"
            "AI LearnMate Team"
        ),
        "html": (
            "<div style='font-family:Arial,sans-serif;line-height:1.6'>"
            "<h2>AI LearnMate password reset</h2>"
            "<p>We received a request to reset your AI LearnMate password.</p>"
            "<p>Your verification code is:</p>"
            f"<p style='font-size:28px;font-weight:bold;letter-spacing:6px'>{code}</p>"
            f"<p>This code expires in {RESET_CODE_EXPIRE_MINUTES} minutes.</p>"
            "<p>If you did not request a password reset, you can ignore this email.</p>"
            "<p>AI LearnMate Team</p>"
            "</div>"
        )
    }

    request = urllib.request.Request(
        "https://api.resend.com/emails",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {RESEND_API_KEY}",
            "Content-Type": "application/json",
            "User-Agent": "AI-LearnMate"
        },
        method="POST"
    )

    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            response_body = response.read().decode("utf-8", errors="replace")

            if response.status not in (200, 201, 202):
                print(
                    "Resend rejected the email request. HTTP status:",
                    response.status,
                    flush=True
                )
                raise HTTPException(
                    status_code=502,
                    detail="Resend could not send the verification email. Check your Resend sender configuration."
                )

            # Resend returns a message ID. Do not expose it or the API key.
            try:
                result = json.loads(response_body)
            except (TypeError, ValueError):
                result = {}

            if not result.get("id"):
                print(
                    "Resend response did not contain an email ID.",
                    flush=True
                )
                raise HTTPException(
                    status_code=502,
                    detail="The email provider did not confirm the email request."
                )

        print("Password reset email accepted by Resend.", flush=True)

    except urllib.error.HTTPError as error:
        # Do not print provider response bodies; they may contain
        # configuration details that should not be exposed in logs.
        print(
            "Resend API returned HTTP status:",
            error.code,
            flush=True
        )
        raise HTTPException(
            status_code=502,
            detail="Resend could not send the verification email. Check your API key, sender address, and recipient restrictions."
        )

    except urllib.error.URLError as error:
        print(
            "Could not connect to Resend:",
            type(error.reason).__name__,
            flush=True
        )
        raise HTTPException(
            status_code=502,
            detail="Could not connect to the email service. Please try again later."
        )

    except TimeoutError:
        print("Resend email request timed out.", flush=True)
        raise HTTPException(
            status_code=502,
            detail="The email service timed out. Please try again."
        )
    # =====================================================
# REGISTER
# =====================================================

@router.post("/register")
def register(data: RegisterRequest):

    name = data.name.strip()
    email = data.email.strip().lower()
    password = data.password

    # Validate name
    if not name:
        raise HTTPException(
            status_code=400,
            detail="Name is required."
        )

    # Validate email
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        raise HTTPException(
            status_code=400,
            detail="Enter a valid email."
        )

    # Validate password
    if len(password) < 8:
        raise HTTPException(
            status_code=400,
            detail="Password must contain at least 8 characters."
        )

    # Validate security questions
    if data.question_1 not in SECURITY_QUESTIONS:
        raise HTTPException(
            status_code=400,
            detail="Invalid first security question."
        )

    if data.question_2 not in SECURITY_QUESTIONS:
        raise HTTPException(
            status_code=400,
            detail="Invalid second security question."
        )

    if data.question_1 == data.question_2:
        raise HTTPException(
            status_code=400,
            detail="Please select two different security questions."
        )

    # Hash password and security answers
    hashed_password = password_hash.hash(password)
    answer_hash_1 = hash_security_answer(data.answer_1)
    answer_hash_2 = hash_security_answer(data.answer_2)

    user_id = str(uuid.uuid4())
    created_at = datetime.now(timezone.utc).isoformat()

    connection = get_db()

    try:
        connection.execute("BEGIN")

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

        connection.execute("""
            INSERT INTO user_security_questions
            (user_id, question_1, answer_hash_1,
             question_2, answer_hash_2, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (
            user_id,
            data.question_1,
            answer_hash_1,
            data.question_2,
            answer_hash_2,
            created_at
        ))

        connection.commit()

        user = connection.execute(
            "SELECT * FROM users WHERE id = ?",
            (user_id,)
        ).fetchone()

    except sqlite3.IntegrityError:
        connection.rollback()
        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists."
        )

    except Exception:
        connection.rollback()
        raise

    finally:
        connection.close()

    return create_auth_response(user)

# =====================================================
# RESTORE LOGGED-IN USER
# =====================================================

@router.get("/me")
def get_me(current_user=Depends(get_current_user)):
    return {
        "user": public_user(current_user)
    }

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

        # Check the resend cooldown.
        existing = connection.execute(
            "SELECT created_at FROM password_reset_codes WHERE email = ?",
            (email,)
        ).fetchone()

        if existing:

            last_sent = datetime.fromisoformat(
                existing["created_at"]
            )

            if last_sent.tzinfo is None:
                last_sent = last_sent.replace(
                    tzinfo=timezone.utc
                )

            elapsed = (
                datetime.now(timezone.utc) - last_sent
            ).total_seconds()

            if elapsed < RESET_CODE_RESEND_WAIT_SECONDS:

                wait_seconds = max(
                    1,
                    int(RESET_CODE_RESEND_WAIT_SECONDS - elapsed)
                )

                raise HTTPException(
                    status_code=429,
                    detail=f"Please wait {wait_seconds} seconds before requesting another code."
                )

        # Do not create an OTP if Resend is not configured.
        if not RESEND_API_KEY:
            raise HTTPException(
                status_code=500,
                detail="Email service is not configured. Add RESEND_API_KEY to backend/.env."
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

    # Send email. If sending fails, remove this OTP
    # so the user can retry without being blocked.
    try:

        send_reset_email(
            email,
            code
        )

    except HTTPException:

        cleanup_connection = get_db()

        try:
            cleanup_connection.execute(
                "DELETE FROM password_reset_codes WHERE email = ?",
                (email,)
            )

            cleanup_connection.commit()

        finally:
            cleanup_connection.close()

        raise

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

        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(
                tzinfo=timezone.utc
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

class SetPasswordRequest(BaseModel):
    new_password: str

# =====================================================
# SET PASSWORD FOR GOOGLE ACCOUNT
# =====================================================

@router.post("/set-password")
def set_password(
    data: SetPasswordRequest,
    current_user=Depends(get_current_user)
):
    new_password = data.new_password

    if len(new_password) < 8:
        raise HTTPException(
            status_code=400,
            detail="Password must contain at least 8 characters."
        )

    connection = get_db()

    try:
        user = connection.execute(
            "SELECT password_hash FROM users WHERE id = ?",
            (current_user["id"],)
        ).fetchone()

        if not user:
            raise HTTPException(
                status_code=404,
                detail="Account not found."
            )

        if user["password_hash"]:
            raise HTTPException(
                status_code=409,
                detail="A password is already set for this account."
            )

        hashed_password = password_hash.hash(new_password)

        connection.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (hashed_password, current_user["id"])
        )

        connection.commit()

    finally:
        connection.close()

    return {
        "message": "Password set successfully. You can now sign in using your email and password."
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
# SECURITY QUESTION RECOVERY APIs
# =====================================================

@router.get("/security-questions")
def get_security_questions():
    return {
        "questions": [
            {"id": key, "question": value}
            for key, value in SECURITY_QUESTIONS.items()
        ]
    }


# =====================================================
# SAVE SECURITY QUESTIONS
# =====================================================

@router.post("/security-questions/setup")
def setup_security_questions(
    data: SecuritySetupRequest,
    current_user=Depends(get_current_user)
):
    if data.question_1 not in SECURITY_QUESTIONS:
        raise HTTPException(status_code=400, detail="Invalid first question.")

    if data.question_2 not in SECURITY_QUESTIONS:
        raise HTTPException(status_code=400, detail="Invalid second question.")

    if data.question_1 == data.question_2:
        raise HTTPException(
            status_code=400,
            detail="Please select two different questions."
        )

    answer_hash_1 = hash_security_answer(data.answer_1)
    answer_hash_2 = hash_security_answer(data.answer_2)

    connection = get_db()

    try:
        connection.execute("""
            INSERT OR REPLACE INTO user_security_questions
            (user_id, question_1, answer_hash_1,
             question_2, answer_hash_2, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (
            current_user["id"],
            data.question_1,
            answer_hash_1,
            data.question_2,
            answer_hash_2,
            datetime.now(timezone.utc).isoformat()
        ))

        connection.commit()

    finally:
        connection.close()

    return {"message": "Security questions saved successfully."}


# =====================================================
# GET RECOVERY QUESTIONS
# =====================================================

@router.post("/security-questions/recovery-questions")
def get_recovery_questions(data: ForgotPasswordRequest):

    email = data.email.strip().lower()
    connection = get_db()

    try:
        record = connection.execute("""
            SELECT s.question_1, s.question_2
            FROM user_security_questions s
            JOIN users u ON u.id = s.user_id
            WHERE u.email = ?
        """, (email,)).fetchone()

        if not record:
            raise HTTPException(
                status_code=404,
                detail="Security questions are not set up. Please use email verification."
            )

        return {
            "questions": [
                {
                    "id": record["question_1"],
                    "question": SECURITY_QUESTIONS[record["question_1"]]
                },
                {
                    "id": record["question_2"],
                    "question": SECURITY_QUESTIONS[record["question_2"]]
                }
            ]
        }

    finally:
        connection.close()


# =====================================================
# VERIFY SECURITY ANSWERS
# =====================================================

@router.post("/security-questions/recover")
def recover_with_security_questions(data: SecurityRecoveryRequest):

    email = data.email.strip().lower()

    if len(data.answers) != 2:
        raise HTTPException(
            status_code=400,
            detail="Both security answers are required."
        )

    if data.answers[0].question_id == data.answers[1].question_id:
        raise HTTPException(
            status_code=400,
            detail="Invalid security questions."
        )

    connection = get_db()

    try:
        now = datetime.now(timezone.utc)

        attempts_record = connection.execute(
            "SELECT * FROM security_recovery_attempts WHERE email = ?",
            (email,)
        ).fetchone()

        if attempts_record and attempts_record["locked_until"]:

            locked_until = datetime.fromisoformat(
                attempts_record["locked_until"]
            )

            if locked_until.tzinfo is None:
                locked_until = locked_until.replace(tzinfo=timezone.utc)

            if now < locked_until:
                raise HTTPException(
                    status_code=429,
                    detail="Too many attempts. Please try again later."
                )

            connection.execute("""
                UPDATE security_recovery_attempts
                SET attempts = 0, locked_until = NULL
                WHERE email = ?
            """, (email,))

            connection.commit()

        record = connection.execute("""
            SELECT s.*
            FROM user_security_questions s
            JOIN users u ON u.id = s.user_id
            WHERE u.email = ?
        """, (email,)).fetchone()

        if not record:
            raise HTTPException(
                status_code=400,
                detail="Security verification failed."
            )

        submitted = {
            answer.question_id: answer.answer
            for answer in data.answers
        }

        questions_match = (
            set(submitted.keys()) ==
            {record["question_1"], record["question_2"]}
        )

        answers_match = False

        if questions_match:
            answers_match = (
                password_hash.verify(
                    normalize_security_answer(submitted[record["question_1"]]),
                    record["answer_hash_1"]
                )
                and
                password_hash.verify(
                    normalize_security_answer(submitted[record["question_2"]]),
                    record["answer_hash_2"]
                )
            )

        if not answers_match:

            previous_attempts = 0

            if attempts_record:
                previous_attempts = attempts_record["attempts"]

                if attempts_record["locked_until"]:
                    previous_attempts = 0

            attempts = previous_attempts + 1
            locked_until = None

            if attempts >= MAX_SECURITY_ATTEMPTS:
                locked_until = (
                    now + timedelta(minutes=SECURITY_LOCKOUT_MINUTES)
                ).isoformat()

            connection.execute("""
                INSERT OR REPLACE INTO security_recovery_attempts
                (email, attempts, locked_until)
                VALUES (?, ?, ?)
            """, (email, attempts, locked_until))

            connection.commit()

            raise HTTPException(
                status_code=400,
                detail="Incorrect security answers."
            )

        recovery_token = secrets.token_urlsafe(32)

        expires_at = now + timedelta(
            minutes=SECURITY_RECOVERY_EXPIRE_MINUTES
        )

        connection.execute("""
            INSERT OR REPLACE INTO security_recovery_tokens
            (email, token_hash, expires_at)
            VALUES (?, ?, ?)
        """, (
            email,
            hash_recovery_token(recovery_token),
            expires_at.isoformat()
        ))

        connection.execute(
            "DELETE FROM security_recovery_attempts WHERE email = ?",
            (email,)
        )

        connection.commit()

        return {
            "message": "Security verification successful.",
            "recovery_token": recovery_token
        }

    finally:
        connection.close()


# =====================================================
# RESET PASSWORD USING SECURITY QUESTIONS
# =====================================================

@router.post("/security-questions/reset-password")
def reset_password_with_security_questions(
    data: SecurityResetRequest
):

    email = data.email.strip().lower()

    if len(data.new_password) < 8:
        raise HTTPException(
            status_code=400,
            detail="Password must contain at least 8 characters."
        )

    connection = get_db()

    try:
        record = connection.execute(
            "SELECT * FROM security_recovery_tokens WHERE email = ?",
            (email,)
        ).fetchone()

        if not record:
            raise HTTPException(
                status_code=400,
                detail="Invalid or expired recovery session."
            )

        expires_at = datetime.fromisoformat(record["expires_at"])

        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)

        if datetime.now(timezone.utc) > expires_at:

            connection.execute(
                "DELETE FROM security_recovery_tokens WHERE email = ?",
                (email,)
            )
            connection.commit()

            raise HTTPException(
                status_code=400,
                detail="Recovery session expired. Start again."
            )

        submitted_hash = hash_recovery_token(data.recovery_token)

        if not hmac.compare_digest(
            submitted_hash,
            record["token_hash"]
        ):
            raise HTTPException(
                status_code=400,
                detail="Invalid recovery session."
            )
        email = email.strip().lower()

        hashed_password = password_hash.hash(data.new_password)

        cursor = connection.execute(
            """
            UPDATE users
            SET password_hash = ?
            WHERE LOWER(TRIM(email)) = ?
            """,
            (hashed_password, email)
        )

        if cursor.rowcount != 1:
            connection.rollback()
            raise HTTPException(
                status_code=404,
                detail="User account not found."
            )

        connection.execute(
            "DELETE FROM security_recovery_tokens WHERE email = ?",
            (email,)
        )

        connection.execute(
            "DELETE FROM password_reset_codes WHERE email = ?",
            (email,)
        )

        connection.execute(
            "DELETE FROM security_recovery_attempts WHERE email = ?",
            (email,)
        )

        connection.commit()

        return {
            "message": "Password reset successfully. You can now log in."
        }

    finally:
        connection.close()