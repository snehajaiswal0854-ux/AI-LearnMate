
import secrets
import hashlib
import smtplib
from email.message import EmailMessage

import os
import re
import json
import sqlite3
import uuid
import base64
import binascii

from typing import Optional, List
from pathlib import Path
from datetime import datetime

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from google import genai
from google.genai import types

from app.auth import router as auth_router
from app.auth import get_current_user


# ==========================================
# ENVIRONMENT AND GEMINI CONFIGURATION
# ==========================================

env_path = Path(__file__).resolve().parents[1] / ".env"
load_dotenv(env_path)

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
client = genai.Client(api_key=GEMINI_API_KEY) if GEMINI_API_KEY else None
GEMINI_MODEL = "gemini-3.1-flash-lite"


# ==========================================
# DATABASE
# ==========================================

DATABASE_PATH = Path(__file__).resolve().parents[1] / "learnmate.db"


def get_db():
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def initialize_database():
    connection = get_db()

    connection.execute("""
        CREATE TABLE IF NOT EXISTS chats (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
    """)

    chat_columns = [
        row["name"]
        for row in connection.execute(
            "PRAGMA table_info(chats)"
        ).fetchall()
    ]

    if "user_id" not in chat_columns:
        connection.execute(
            "ALTER TABLE chats ADD COLUMN user_id TEXT"
        )

    connection.execute("""
        CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            chat_id TEXT NOT NULL,
            role TEXT NOT NULL,
            content TEXT NOT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY(chat_id) REFERENCES chats(id)
        )
    """)

    connection.execute("""
        CREATE TABLE IF NOT EXISTS quiz_attempts (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            topic TEXT NOT NULL,
            total_questions INTEGER NOT NULL,
            score INTEGER NOT NULL DEFAULT 0,
            questions_json TEXT NOT NULL,
            answers_json TEXT NOT NULL DEFAULT '[]',
            completed INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            completed_at TEXT
        )
    """)

    connection.execute("""
        CREATE TABLE IF NOT EXISTS roadmap_records (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            topic TEXT NOT NULL,
            title TEXT NOT NULL,
            roadmap_json TEXT NOT NULL,
            completed_items_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL
        )
    """)

    connection.commit()
    connection.close()


initialize_database()


# ==========================================
# APP AND CORS
# ==========================================

app = FastAPI(
    title="AI LearnMate",
    description="Your Personal AI Learning Assistant",
    version="2.0.0"
)

app.include_router(auth_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:5174",
        "https://snehajaiswal0854-ux.github.io",
        "https://ai-learn-mate-three.vercel.app"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ==========================================
# REQUEST MODELS
# ==========================================

class QuestionRequest(BaseModel):
    question: str


class QuizRequest(BaseModel):
    topic: str
    num_questions: int = 5


class QuizCompletionRequest(BaseModel):
    answers: List[dict]


class RoadmapRequest(BaseModel):
    topic: str
    duration: int = 4
    skill_level: str = "Beginner"


class RoadmapProgressRequest(BaseModel):
    item_key: str
    completed: bool


class CreateChatRequest(BaseModel):
    title: str = "New Chat"


class ChatMessageRequest(BaseModel):
    message: str
    image_base64: Optional[str] = None
    image_mime_type: Optional[str] = None


class PracticeRequest(BaseModel):
    topic: str
    level: str = "Beginner"


class PracticeAnswerRequest(BaseModel):
    chat_id: str
    answer: str


# ==========================================
# COMMON HELPERS
# ==========================================

def check_gemini():
    if client is None:
        raise HTTPException(
            status_code=500,
            detail="Gemini API key is missing. Check your backend .env file."
        )


def now_text():
    return datetime.now().isoformat()


def parse_json(value, fallback):
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return fallback


def get_owned_roadmap(connection, roadmap_id, user_id):
    roadmap = connection.execute(
        """
        SELECT * FROM roadmap_records
        WHERE id = ? AND user_id = ?
        """,
        (roadmap_id, user_id)
    ).fetchone()

    if not roadmap:
        raise HTTPException(
            status_code=404,
            detail="Roadmap not found."
        )

    return roadmap


# ==========================================
# DETERMINISTIC FORMULA ANSWERS
# ==========================================

def get_direct_formula_answer(question: str) -> Optional[str]:
    """Return a reliable formula answer for drift-current questions."""

    normalized = re.sub(
        r"[^a-z0-9]+",
        " ",
        question.lower()
    ).strip()

    normalized = " ".join(normalized.split())

    mentions_drift_current = "drift current" in normalized

    asks_for_formula = any(
        phrase in normalized
        for phrase in (
            "formula",
            "formulas",
            "equation",
            "equations",
            "expression",
            "expressions",
            "relation",
            "relationship"
        )
    )

    asks_for_deep_explanation = any(
        phrase in normalized
        for phrase in (
            "derive",
            "derivation",
            "step by step",
            "in detail",
            "detailed"
        )
    )

    if not (mentions_drift_current and asks_for_formula):
        return None

    if asks_for_deep_explanation:
        return None

    # ======================================
    # DRIFT CURRENT DENSITY
    # ======================================

    if "density" in normalized:
        return (
            "**Drift Current Density — Main Formula**\n\n"
            "$$J = \\sigma E$$\n\n"

            "**Related formulas:**\n\n"

            "1. Electron current density:\n"
            "$$J_n = qn\\mu_n E = qnv_{dn}$$\n\n"

            "2. Hole current density:\n"
            "$$J_p = qp\\mu_p E = qpv_{dp}$$\n\n"

            "3. Total current density:\n"
            "$$J = J_n + J_p = q(n\\mu_n + p\\mu_p)E$$\n\n"

            "4. Current and current density:\n"
            "$$I = JA$$\n\n"

            "5. Conductivity:\n"
            "$$\\sigma = q(n\\mu_n + p\\mu_p)$$\n\n"

            "**What is J?**\n"
            "$J$ is **current density**: the electric current flowing "
            "through each unit of cross-sectional area. "
            "Its SI unit is A/m$^2$. It is different from $I$, "
            "which is the total current in amperes (A).\n\n"

            "**Meaning of every symbol:**\n"
            "- $J$ = total drift current density (A/m$^2$)\n"
            "- $J_n$ = electron drift current density (A/m$^2$)\n"
            "- $J_p$ = hole drift current density (A/m$^2$)\n"
            "- $I$ = total drift current (A)\n"
            "- $q$ = magnitude of charge of one electron "
            "(approximately $1.602\\times10^{-19}$ C)\n"
            "- $n$ = electron concentration (m$^{-3}$)\n"
            "- $p$ = hole concentration (m$^{-3}$)\n"
            "- $\\mu_n$ = electron mobility (m$^2$/V\\,s)\n"
            "- $\\mu_p$ = hole mobility (m$^2$/V\\,s)\n"
            "- $v_{dn}$ = electron drift-speed magnitude (m/s)\n"
            "- $v_{dp}$ = hole drift-speed magnitude (m/s)\n"
            "- $E$ = electric-field magnitude (V/m)\n"
            "- $\\sigma$ = electrical conductivity (S/m)\n"
            "- $A$ = cross-sectional area (m$^2$)\n\n"

            "**How they connect:**\n"
            "$J_n$ and $J_p$ are the electron and hole parts of "
            "current density. Add them to get total current density "
            "$J$. For a uniform cross-section, multiply by area: "
            "$I=JA$."
        )

    # ======================================
    # TOTAL DRIFT CURRENT
    # ======================================

    return (
        "**Drift Current — Main Formula**\n\n"
        "$$\\boxed{I = neAv_d}$$\n\n"

        "This is the common **electron-only total-current** formula.\n\n"

        "**Other related formulas:**\n\n"

        "1. Electron drift current density:\n"
        "$$J_n = nev_d = qn\\mu_n E$$\n\n"

        "2. Hole drift current density:\n"
        "$$J_p = q p\\mu_p E$$\n\n"

        "3. Total current density (electrons and holes):\n"
        "$$J = J_n + J_p = q(n\\mu_n + p\\mu_p)E = \\sigma E$$\n\n"

        "4. Total current from current density:\n"
        "$$I = JA$$\n\n"

        "5. Total drift current for electrons and holes:\n"
        "$$I = qA(n\\mu_n + p\\mu_p)E$$\n\n"

        "6. Conductivity:\n"
        "$$\\sigma = q(n\\mu_n + p\\mu_p)$$\n\n"

        "**What is J?**\n"
        "$J$ means **current density**. It tells us how much current "
        "flows per unit cross-sectional area. Its SI unit is A/m$^2$. "
        "Do not confuse it with $I$, which is the total current "
        "and is measured in amperes (A).\n\n"

        "**Meaning of every symbol:**\n"
        "- $I$ = total current (A)\n"
        "- $J$ = total current density (A/m$^2$)\n"
        "- $J_n$ = electron current density (A/m$^2$)\n"
        "- $J_p$ = hole current density (A/m$^2$)\n"
        "- $n$ = number of free electrons per unit volume (m$^{-3}$)\n"
        "- $p$ = number of holes per unit volume (m$^{-3}$)\n"
        "- $e$ or $q$ = magnitude of electronic charge "
        "(approximately $1.602\\times10^{-19}$ C)\n"
        "- $A$ = cross-sectional area of the material (m$^2$)\n"
        "- $v_d$ = electron drift-speed magnitude (m/s)\n"
        "- $\\mu_n$ = electron mobility (m$^2$/V\\,s)\n"
        "- $\\mu_p$ = hole mobility (m$^2$/V\\,s)\n"
        "- $E$ = electric-field magnitude (V/m)\n"
        "- $\\sigma$ = electrical conductivity (S/m)\n\n"

        "**Key difference:**\n"
        "$I = neAv_d$ gives total electron current, while "
        "$J = \\sigma E$ gives current density."
    )


# ==========================================
# HOME AND HEALTH
# ==========================================

@app.get("/")
def home():
    return {
        "message": "Welcome to AI LearnMate!"
    }


@app.get("/health")
def health():
    return {
        "status": "healthy",
        "project": "AI LearnMate"
    }


# ==========================================
# AI DOUBT SOLVER
# ==========================================

@app.post("/ask")
def ask_question(request: QuestionRequest):
    question = request.question.strip()

    if not question:
        raise HTTPException(
            status_code=400,
            detail="Please enter a question."
        )

    # Direct formula answer prevents Gemini from substituting
    # current density when total drift current is requested.
    direct_answer = get_direct_formula_answer(question)

    if direct_answer is not None:
        return {
            "question": question,
            "answer": direct_answer
        }

    check_gemini()

    prompt = f"""
You are AI LearnMate, an accurate and student-friendly engineering tutor.

FIRST identify the student's exact request. Then follow the matching mode.

MODE A — FORMULA / EQUATION REQUEST:

- Put the exact formula requested at the very beginning.
- Give all closely related standard formulas for that same quantity/topic.
- Order them: exact requested formula first, then equivalent/general forms,
  then useful special-case forms.
- Clearly distinguish total current (I) from current density (J).
- Never answer a request for total current using only a current-density formula.
- After the formulas, define EVERY symbol that appears, including subscripts
  (such as J_n and J_p) and Greek symbols (such as mu and sigma).
- For each symbol, state its physical meaning and SI unit where applicable.
- Explicitly explain that J means current density (A/m^2), while I means
  total current (A). They are not interchangeable.
- Briefly explain how the listed formulas are connected.
- Do not add an introduction, greeting, analogy, history, or long theory.
- Do not derive formulas unless the student asks for a derivation.

MODE B — EXPLANATION REQUEST:

- If the student asks to explain a formula, write the formula first.
- Then define EVERY symbol in that formula and give its SI unit where applicable.
- If J appears, clearly say J is current density (A/m^2); if I appears,
  say I is total current (A). Explain the difference briefly.
- Explain how the formula is used in one or two focused sentences.
- Start other concept explanations with a one-sentence meaning, then the key idea.
- Use a small number of clear points and one example only when useful.
- Do not add long background theory, unrelated topics, or repeated summaries.
- Make the explanation detailed only when the student says "in detail"
  or asks for a step-by-step explanation.

MODE C — DERIVATION REQUEST:

- Write the final formula first.
- Then show the derivation in logical steps.
- Define every symbol used and give SI units where applicable.
- If J and I both appear, explain that J is current density and I is total current.
- Explain only the steps needed for the derivation.

MODE D — DEFINITION / SIMPLE FACT:

- Give the direct definition or fact first.
- Keep it concise unless more detail is requested.

MODE E — NUMERICAL PROBLEM:

Use: Given, Required, Formula, Substitution, Calculation, Final Answer.

GENERAL RULES:

- Follow the wording of the student's latest question.
- Never start with "Hello", "Great question", or similar filler.
- No automatic "Would you like..." follow-up at the end.
- Use simple English and accurate engineering terminology.
- Use Markdown and valid LaTeX.
- Do not invent a formula. If multiple conventions exist, identify the
  applicable one briefly.

MATHEMATICAL FORMATTING:

- Inline math: $V = IR$
- Display math on separate lines: $$V = IR$$
- Use valid LaTeX for fractions, subscripts, powers, Greek letters and roots.
- Never put equations inside code blocks or show raw LaTeX commands.

Student's exact question:
{question}
"""

    try:
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt
        )

        return {
            "question": question,
            "answer": (
                response.text
                or "Sorry, I could not generate an answer."
            )
        }

    except Exception as error:
        print("Gemini error:", error)

        raise HTTPException(
            status_code=500,
            detail="Unable to generate an answer. Please try again."
        )


# ==========================================
# QUIZ GENERATOR AND SAVING
# LOGIN REQUIRED
# ==========================================

@app.post("/quiz")
def generate_quiz(
    request: QuizRequest,
    current_user=Depends(get_current_user)
):
    topic = request.topic.strip()
    num_questions = request.num_questions

    if not topic:
        raise HTTPException(
            status_code=400,
            detail="Please enter a topic."
        )

    if num_questions < 1 or num_questions > 10:
        raise HTTPException(
            status_code=400,
            detail="Choose between 1 and 10 questions."
        )

    check_gemini()

    prompt = f"""
You are an educational quiz generator.

Create exactly {num_questions} multiple-choice questions
about {topic}.

Each question must have exactly four options.
Include the correct answer and a simple explanation.

Return ONLY valid JSON in this format:

{{
    "questions": [
        {{
            "question": "Question text",
            "options": ["Option A", "Option B", "Option C", "Option D"],
            "correct_answer": "Option A",
            "explanation": "Simple explanation"
        }}
    ]
}}
"""

    try:
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
            config={"response_mime_type": "application/json"}
        )

        quiz_data = json.loads(response.text)
        questions = quiz_data.get("questions", [])

        if len(questions) != num_questions:
            raise ValueError(
                "Unexpected number of questions returned."
            )

        quiz_id = str(uuid.uuid4())

        connection = get_db()

        connection.execute(
            """
            INSERT INTO quiz_attempts (
                id, user_id, topic, total_questions, score,
                questions_json, answers_json, completed, created_at
            )
            VALUES (?, ?, ?, ?, 0, ?, '[]', 0, ?)
            """,
            (
                quiz_id,
                current_user["id"],
                topic,
                num_questions,
                json.dumps(questions),
                now_text()
            )
        )

        connection.commit()
        connection.close()

        return {
            "quiz_id": quiz_id,
            "topic": topic,
            "questions": questions
        }

    except Exception as error:
        print("Quiz error:", error)

        raise HTTPException(
            status_code=500,
            detail="Unable to generate quiz. Please try again."
        )


# ==========================================
# SAVE QUIZ RESULT
# ==========================================

@app.post("/quiz/history/{quiz_id}/complete")
def complete_quiz(
    quiz_id: str,
    request: QuizCompletionRequest,
    current_user=Depends(get_current_user)
):
    connection = get_db()

    quiz = connection.execute(
        """
        SELECT * FROM quiz_attempts
        WHERE id = ? AND user_id = ?
        """,
        (quiz_id, current_user["id"])
    ).fetchone()

    if not quiz:
        connection.close()
        raise HTTPException(
            status_code=404,
            detail="Quiz not found."
        )

    questions = parse_json(
        quiz["questions_json"],
        []
    )

    answers = request.answers

    if len(answers) != len(questions):
        connection.close()
        raise HTTPException(
            status_code=400,
            detail="The submitted answers do not match this quiz."
        )

    score = sum(
        1 for answer in answers
        if answer.get("is_correct") is True
    )

    connection.execute(
        """
        UPDATE quiz_attempts
        SET answers_json = ?, score = ?, completed = 1, completed_at = ?
        WHERE id = ? AND user_id = ?
        """,
        (
            json.dumps(answers),
            score,
            now_text(),
            quiz_id,
            current_user["id"]
        )
    )

    connection.commit()
    connection.close()

    return {
        "message": "Quiz result saved successfully.",
        "quiz_id": quiz_id,
        "score": score,
        "total_questions": len(questions)
    }


# ==========================================
# QUIZ HISTORY
# ==========================================

@app.get("/quiz/history")
def get_quiz_history(current_user=Depends(get_current_user)):
    connection = get_db()

    records = connection.execute(
        """
        SELECT * FROM quiz_attempts
        WHERE user_id = ?
        ORDER BY created_at DESC
        """,
        (current_user["id"],)
    ).fetchall()

    connection.close()

    result = []

    for record in records:
        result.append({
            "id": record["id"],
            "topic": record["topic"],
            "score": record["score"],
            "total_questions": record["total_questions"],
            "completed": bool(record["completed"]),
            "questions": parse_json(record["questions_json"], []),
            "answers": parse_json(record["answers_json"], []),
            "created_at": record["created_at"],
            "completed_at": record["completed_at"]
        })

    return result


@app.delete("/quiz/history/{quiz_id}")
def delete_quiz_history(
    quiz_id: str,
    current_user=Depends(get_current_user)
):
    connection = get_db()

    result = connection.execute(
        """
        DELETE FROM quiz_attempts
        WHERE id = ? AND user_id = ?
        """,
        (quiz_id, current_user["id"])
    )

    connection.commit()
    connection.close()

    if result.rowcount == 0:
        raise HTTPException(
            status_code=404,
            detail="Quiz record not found."
        )

    return {
        "message": "Quiz history deleted."
    }


@app.delete("/quiz/history")
def clear_quiz_history(current_user=Depends(get_current_user)):
    connection = get_db()

    connection.execute(
        "DELETE FROM quiz_attempts WHERE user_id = ?",
        (current_user["id"],)
    )

    connection.commit()
    connection.close()

    return {
        "message": "All quiz history cleared."
    }


# ==========================================
# ROADMAP GENERATOR AND SAVING
# LOGIN REQUIRED
# ==========================================

@app.post("/roadmap")
def generate_roadmap(
    request: RoadmapRequest,
    current_user=Depends(get_current_user)
):
    topic = request.topic.strip()
    duration = request.duration
    skill_level = request.skill_level.strip()

    if not topic:
        raise HTTPException(
            status_code=400,
            detail="Please enter a learning topic."
        )

    if duration < 1 or duration > 24:
        raise HTTPException(
            status_code=400,
            detail="Choose a duration between 1 and 24 weeks."
        )

    if skill_level not in [
        "Beginner",
        "Intermediate",
        "Advanced"
    ]:
        raise HTTPException(
            status_code=400,
            detail="Choose Beginner, Intermediate or Advanced."
        )

    check_gemini()

    prompt = f"""
You are AI LearnMate, an expert learning planner.

Create a practical personalized learning roadmap.

Topic: {topic}
Student skill level: {skill_level}
Duration: {duration} weeks

Divide it into exactly {duration} weeks.

For every week include:
- Week number and title
- Topics to learn
- Practical tasks or exercises
- One weekly goal

Also include:
- A short introduction
- Recommended mini project
- Final learning outcome

Return ONLY valid JSON in this format:

{{
    "title": "Learning Roadmap",
    "introduction": "Introduction text",
    "weeks": [
        {{
            "week": 1,
            "title": "Week title",
            "topics": ["Topic 1", "Topic 2"],
            "tasks": ["Task 1", "Task 2"],
            "goal": "Weekly goal"
        }}
    ],
    "mini_project": "Project description",
    "final_outcome": "Expected learning outcome"
}}
"""

    try:
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
            config={"response_mime_type": "application/json"}
        )

        roadmap_data = json.loads(response.text)

        if len(roadmap_data.get("weeks", [])) != duration:
            raise ValueError(
                "Unexpected number of roadmap weeks."
            )

        roadmap_id = str(uuid.uuid4())

        connection = get_db()

        connection.execute(
            """
            INSERT INTO roadmap_records (
                id, user_id, topic, title, roadmap_json,
                completed_items_json, created_at
            )
            VALUES (?, ?, ?, ?, ?, '[]', ?)
            """,
            (
                roadmap_id,
                current_user["id"],
                topic,
                roadmap_data.get("title", "Learning Roadmap"),
                json.dumps(roadmap_data),
                now_text()
            )
        )

        connection.commit()
        connection.close()

        return {
            **roadmap_data,
            "roadmap_id": roadmap_id,
            "topic": topic
        }

    except Exception as error:
        print("Roadmap error:", error)

        raise HTTPException(
            status_code=500,
            detail="Unable to generate learning roadmap. Please try again."
        )


# ==========================================
# ROADMAP HISTORY
# ==========================================

@app.get("/roadmaps/history")
def get_roadmap_history(current_user=Depends(get_current_user)):
    connection = get_db()

    records = connection.execute(
        """
        SELECT * FROM roadmap_records
        WHERE user_id = ?
        ORDER BY created_at DESC
        """,
        (current_user["id"],)
    ).fetchall()

    connection.close()

    result = []

    for record in records:
        roadmap_data = parse_json(
            record["roadmap_json"],
            {}
        )

        completed_items = parse_json(
            record["completed_items_json"],
            []
        )

        total_items = 0

        for week in roadmap_data.get("weeks", []):
            total_items += len(week.get("topics", []))
            total_items += len(week.get("tasks", []))

        completed_count = len(completed_items)

        result.append({
            "id": record["id"],
            "topic": record["topic"],
            "title": record["title"],
            "roadmap": roadmap_data,
            "completed_items": completed_items,
            "total_items": total_items,
            "completed_count": completed_count,
            "progress_percent": (
                round(completed_count / total_items * 100)
                if total_items else 0
            ),
            "created_at": record["created_at"]
        })

    return result


# ==========================================
# UPDATE ROADMAP PROGRESS
# ==========================================

@app.put("/roadmaps/history/{roadmap_id}/progress")
def update_roadmap_progress(
    roadmap_id: str,
    request: RoadmapProgressRequest,
    current_user=Depends(get_current_user)
):
    if not request.item_key.strip():
        raise HTTPException(
            status_code=400,
            detail="Invalid progress item."
        )

    connection = get_db()

    roadmap = get_owned_roadmap(
        connection,
        roadmap_id,
        current_user["id"]
    )

    completed_items = parse_json(
        roadmap["completed_items_json"],
        []
    )

    if request.completed:
        if request.item_key not in completed_items:
            completed_items.append(request.item_key)
    else:
        completed_items = [
            item for item in completed_items
            if item != request.item_key
        ]

    connection.execute(
        """
        UPDATE roadmap_records
        SET completed_items_json = ?
        WHERE id = ? AND user_id = ?
        """,
        (
            json.dumps(completed_items),
            roadmap_id,
            current_user["id"]
        )
    )

    connection.commit()
    connection.close()

    return {
        "message": "Learning progress updated.",
        "completed_items": completed_items
    }


@app.delete("/roadmaps/history/{roadmap_id}")
def delete_roadmap_history(
    roadmap_id: str,
    current_user=Depends(get_current_user)
):
    connection = get_db()

    result = connection.execute(
        """
        DELETE FROM roadmap_records
        WHERE id = ? AND user_id = ?
        """,
        (roadmap_id, current_user["id"])
    )

    connection.commit()
    connection.close()

    if result.rowcount == 0:
        raise HTTPException(
            status_code=404,
            detail="Roadmap not found."
        )

    return {
        "message": "Roadmap deleted."
    }


@app.delete("/roadmaps/history")
def clear_roadmap_history(current_user=Depends(get_current_user)):
    connection = get_db()

    connection.execute(
        "DELETE FROM roadmap_records WHERE user_id = ?",
        (current_user["id"],)
    )

    connection.commit()
    connection.close()

    return {
        "message": "All roadmap history cleared."
    }


# ==========================================
# LEARNING PROGRESS DASHBOARD
# ==========================================

@app.get("/progress")
def get_learning_progress(current_user=Depends(get_current_user)):
    connection = get_db()
    user_id = current_user["id"]

    quizzes = connection.execute(
        """
        SELECT topic, score, total_questions, answers_json
        FROM quiz_attempts
        WHERE user_id = ? AND completed = 1
        """,
        (user_id,)
    ).fetchall()

    roadmaps = connection.execute(
        """
        SELECT roadmap_json, completed_items_json
        FROM roadmap_records
        WHERE user_id = ?
        """,
        (user_id,)
    ).fetchall()

    connection.close()

    total_quizzes = len(quizzes)
    total_questions = sum(
        q["total_questions"] for q in quizzes
    )
    total_correct = sum(
        q["score"] for q in quizzes
    )

    accuracy = (
        round(total_correct / total_questions * 100)
        if total_questions else 0
    )

    topic_stats = {}

    for quiz_record in quizzes:
        topic_name = quiz_record["topic"]

        stats = topic_stats.setdefault(
            topic_name,
            {"correct": 0, "incorrect": 0}
        )

        answers = parse_json(
            quiz_record["answers_json"],
            []
        )

        for answer in answers:
            if answer.get("is_correct") is True:
                stats["correct"] += 1
            else:
                stats["incorrect"] += 1

    weak_topics = []
    strong_topics = []

    for topic_name, stats in topic_stats.items():
        attempts = stats["correct"] + stats["incorrect"]

        if not attempts:
            continue

        percentage = round(
            stats["correct"] / attempts * 100
        )

        item = {
            "topic": topic_name,
            "accuracy": percentage,
            "correct": stats["correct"],
            "incorrect": stats["incorrect"]
        }

        if percentage < 60:
            weak_topics.append(item)
        elif percentage >= 80:
            strong_topics.append(item)

    roadmap_total = 0
    roadmap_completed = 0

    for record in roadmaps:
        data = parse_json(
            record["roadmap_json"],
            {}
        )

        completed = parse_json(
            record["completed_items_json"],
            []
        )

        for week in data.get("weeks", []):
            roadmap_total += len(week.get("topics", []))
            roadmap_total += len(week.get("tasks", []))

        roadmap_completed += len(completed)

    roadmap_progress = (
        round(roadmap_completed / roadmap_total * 100)
        if roadmap_total else 0
    )

    return {
        "total_quizzes": total_quizzes,
        "total_questions": total_questions,
        "total_correct": total_correct,
        "accuracy": accuracy,
        "weak_topics": weak_topics,
        "strong_topics": strong_topics,
        "total_roadmaps": len(roadmaps),
        "roadmap_items": roadmap_total,
        "completed_items": roadmap_completed,
        "roadmap_progress": roadmap_progress
    }


# ==========================================
# CREATE NEW CHAT
# LOGIN REQUIRED
# ==========================================

@app.post("/chats")
def create_chat(
    request: CreateChatRequest,
    current_user=Depends(get_current_user)
):
    chat_id = str(uuid.uuid4())
    title = request.title.strip() or "New Chat"

    connection = get_db()

    connection.execute(
        """
        INSERT INTO chats (id, title, created_at, user_id)
        VALUES (?, ?, ?, ?)
        """,
        (
            chat_id,
            title,
            now_text(),
            current_user["id"]
        )
    )

    connection.commit()
    connection.close()

    return {
        "chat_id": chat_id,
        "title": title
    }


# ==========================================
# GET CHAT HISTORY
# ==========================================

@app.get("/chats")
def get_chat_history(current_user=Depends(get_current_user)):
    connection = get_db()

    chats = connection.execute(
        """
        SELECT id, title, created_at
        FROM chats
        WHERE user_id = ?
        ORDER BY created_at DESC
        """,
        (current_user["id"],)
    ).fetchall()

    connection.close()

    return [dict(chat) for chat in chats]


# ==========================================
# OPEN OLD CHAT
# ==========================================

@app.get("/chats/{chat_id}")
def open_chat(
    chat_id: str,
    current_user=Depends(get_current_user)
):
    connection = get_db()

    chat = connection.execute(
        """
        SELECT * FROM chats
        WHERE id = ? AND user_id = ?
        """,
        (chat_id, current_user["id"])
    ).fetchone()

    if not chat:
        connection.close()
        raise HTTPException(
            status_code=404,
            detail="Chat not found."
        )

    messages = connection.execute(
        """
        SELECT role, content, created_at
        FROM messages
        WHERE chat_id = ?
        ORDER BY id ASC
        """,
        (chat_id,)
    ).fetchall()

    connection.close()

    return {
        "chat": dict(chat),
        "messages": [dict(message) for message in messages]
    }


# ==========================================
# CONTINUE CHAT WITH TEXT OR IMAGE
# ==========================================

@app.post("/chats/{chat_id}/messages")
def send_chat_message(
    chat_id: str,
    request: ChatMessageRequest,
    current_user=Depends(get_current_user)
):
    user_message = request.message.strip()
    image_part = None

    if request.image_base64:
        allowed_types = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ]

        if request.image_mime_type not in allowed_types:
            raise HTTPException(
                status_code=400,
                detail="Please upload a JPG, PNG, or WEBP image."
            )

        try:
            image_bytes = base64.b64decode(
                request.image_base64,
                validate=True
            )

            if len(image_bytes) > 8 * 1024 * 1024:
                raise HTTPException(
                    status_code=400,
                    detail="Image must be smaller than 8 MB."
                )

            image_part = types.Part.from_bytes(
                data=image_bytes,
                mime_type=request.image_mime_type
            )

        except (ValueError, binascii.Error):
            raise HTTPException(
                status_code=400,
                detail="Invalid image. Please select another photo."
            )

    if not user_message and not image_part:
        raise HTTPException(
            status_code=400,
            detail="Please enter a question or upload an image."
        )

    if not user_message:
        user_message = "Please explain the attached image."

    connection = get_db()

    chat = connection.execute(
        """
        SELECT * FROM chats
        WHERE id = ? AND user_id = ?
        """,
        (chat_id, current_user["id"])
    ).fetchone()

    if not chat:
        connection.close()
        raise HTTPException(
            status_code=404,
            detail="Chat not found."
        )

    previous_messages = connection.execute(
        """
        SELECT role, content FROM messages
        WHERE chat_id = ?
        ORDER BY id ASC
        """,
        (chat_id,)
    ).fetchall()

    history_text = "\n".join(
        f"{item['role']}: {item['content']}"
        for item in previous_messages
    )

    # Use the same deterministic drift-current formula behavior in chat.
    direct_answer = get_direct_formula_answer(user_message)

    prompt = f"""
You are AI LearnMate, an accurate and student-friendly engineering tutor.

PREVIOUS CONVERSATION:
{history_text}

LATEST STUDENT MESSAGE:
{user_message}

Answer the latest request directly. Follow its intent:

FORMULA REQUEST:
- Put the exact requested formula first.
- Give all closely related standard formulas for the same quantity/topic.
- Order the exact requested formula first, then general/equivalent forms.
- Clearly distinguish total current I from current density J.
- Do not replace a requested total-current formula with only a density formula.
- Define EVERY symbol that appears in the formulas, including subscripts such as
  J_n and J_p and Greek symbols such as mu and sigma.
- Give the physical meaning and SI unit of each symbol where applicable.
- Explicitly explain that J is current density (A/m^2), whereas I is total current (A).
- Briefly explain how the listed formulas are related, without a long theory section.
- Do not derive unless asked.

EXPLANATION REQUEST:
- If asked to explain a formula, write the formula first.
- Define EVERY symbol in it and give its SI unit where applicable.
- Explain J as current density (A/m^2), and I as total current (A).
- Briefly explain how the related formulas connect and how the formula is used.
- For other concepts, start with the meaning and then the key idea.
- Keep normal explanations focused and reasonably short.
- Give a detailed explanation only when explicitly requested.
- Avoid long introductions, analogies, unrelated theory and repetition.

DERIVATION REQUEST:
- Show the final formula first, then derive it step by step.
- Define every symbol used and give SI units where applicable.
- Explain the difference between J (current density) and I (total current) if both appear.

DEFINITION / SIMPLE QUESTION:
- Answer directly and concisely.

NUMERICAL PROBLEM:
- Use Given, Required, Formula, Substitution, Calculation, Final Answer.

IMAGE:
- Inspect the attached image and answer the exact visible question.
- Do not guess unclear text.

GENERAL:
- No greetings or filler such as "Great question".
- No automatic follow-up question at the end.
- Use simple English, accurate engineering terminology and Markdown.
- Use inline LaTeX as $...$ and display equations as $$...$$.
- Never put equations in code blocks or output raw LaTeX commands.
- Follow the student's latest instruction.
"""

    try:
        if direct_answer is not None and not image_part:
            answer = direct_answer

        else:
            check_gemini()

            contents = [prompt]

            if image_part:
                contents.append(image_part)

            response = client.models.generate_content(
                model=GEMINI_MODEL,
                contents=contents
            )

            answer = (
                response.text
                or "I could not generate an answer."
            )

    except Exception as error:
        connection.close()
        print("Chat image/Gemini error:", error)

        raise HTTPException(
            status_code=500,
            detail="Unable to generate a response. Please try again."
        )

    saved_user_message = user_message

    if image_part:
        saved_user_message += "\n[Image attached]"

    created = now_text()

    connection.execute(
        """
        INSERT INTO messages (chat_id, role, content, created_at)
        VALUES (?, ?, ?, ?)
        """,
        (
            chat_id,
            "user",
            saved_user_message,
            created
        )
    )

    connection.execute(
        """
        INSERT INTO messages (chat_id, role, content, created_at)
        VALUES (?, ?, ?, ?)
        """,
        (
            chat_id,
            "assistant",
            answer,
            created
        )
    )

    if not previous_messages:
        connection.execute(
            """
            UPDATE chats SET title = ?
            WHERE id = ? AND user_id = ?
            """,
            (
                user_message[:45],
                chat_id,
                current_user["id"]
            )
        )

    connection.commit()
    connection.close()

    return {
        "chat_id": chat_id,
        "answer": answer
    }


# ==========================================
# PRACTICE QUESTION
# ==========================================

@app.post("/practice/question")
def generate_practice_question(request: PracticeRequest):
    check_gemini()

    prompt = f"""
You are an interactive programming tutor.

Subject: {request.topic}
Student level: {request.level}

Generate EXACTLY ONE multiple-choice question.

Return ONLY valid JSON:

{{
    "question": "Your question",
    "options": [
        "Option A",
        "Option B",
        "Option C",
        "Option D"
    ],
    "correct_answer": "Exact correct option",
    "explanation": "Explain why the answer is correct"
}}

Do not generate multiple questions.
"""

    try:
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
            config={"response_mime_type": "application/json"}
        )

        return json.loads(response.text)

    except Exception as error:
        print("Practice question error:", error)

        raise HTTPException(
            status_code=500,
            detail="Question generation failed. Please try again."
        )


# ==========================================
# PRACTICE ANSWER
# ==========================================

@app.post("/practice/answer")
def check_practice_answer(request: PracticeAnswerRequest):
    return {
        "message": "Answer endpoint is ready."
    }
