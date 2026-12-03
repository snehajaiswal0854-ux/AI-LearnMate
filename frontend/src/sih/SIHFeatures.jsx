import { useEffect, useMemo, useState } from "react";
import { API_URL } from "../services/api";

const LEVELS = [
  { value: 1, label: "Awareness", description: "I am new to this area." },
  { value: 2, label: "Foundation", description: "I know basic concepts and need guidance." },
  { value: 3, label: "Working", description: "I can complete common tasks independently." },
  { value: 4, label: "Proficient", description: "I can handle complex tasks confidently." },
  { value: 5, label: "Advanced", description: "I can guide others and improve practices." },
];

async function apiRequest(path, token, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...(options.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.detail || data.message || `Request failed (${response.status}).`
    );
  }

  return data;
}

function SectionHeading({ eyebrow, title, description, icon }) {
  return (
    <div className="sih-heading">
      <div className="sih-heading-icon" aria-hidden="true">
        {icon}
      </div>
      <div>
        <span className="sih-eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
    </div>
  );
}

export function CompetencyAssessment({ token }) {
  const [competencies, setCompetencies] = useState([]);
  const [ratings, setRatings] = useState({});
  const [assessment, setAssessment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const [framework, latest] = await Promise.all([
          apiRequest("/sih/competencies", token),
          apiRequest("/sih/assessment/latest", token),
        ]);

        if (!active) return;

        setCompetencies(framework.competencies || []);

        if (latest.assessment) {
          setAssessment(latest.assessment);
          setRatings(latest.assessment.ratings || {});
        }
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [token]);

  const answeredCount = useMemo(
    () =>
      competencies.filter(
        (item) => Number(ratings[item.id]) >= 1
      ).length,
    [competencies, ratings]
  );

  const submitAssessment = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");

    if (answeredCount !== competencies.length) {
      setError(
        `Please rate all ${competencies.length} competencies before submitting.`
      );
      return;
    }

    setSaving(true);

    try {
      const result = await apiRequest("/sih/assessment", token, {
        method: "POST",
        body: JSON.stringify({ ratings }),
      });

      setAssessment(result.assessment);
      setNotice(
        "Your competency baseline has been saved. Your training plan can now be generated."
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="sih-panel">
        <p>Loading competency framework…</p>
      </section>
    );
  }

  return (
    <section className="sih-page">
      <SectionHeading
        eyebrow="SIH26101 · MOSPI"
        title="Official Statistics Competency Assessment"
        description="Rate your current confidence across the skills used in India's Official Statistical System. The result is a self-assessed baseline, not an official certification."
        icon="◎"
      />

      <div className="sih-stat-row">
        <div className="sih-stat-card">
          <span>Competencies</span>
          <strong>{competencies.length}</strong>
          <small>Statistical-system skill areas</small>
        </div>

        <div className="sih-stat-card">
          <span>Completed</span>
          <strong>{answeredCount}/{competencies.length}</strong>
          <small>Your assessment progress</small>
        </div>

        <div className="sih-stat-card">
          <span>Target level</span>
          <strong>4 / 5</strong>
          <small>Proficient working capability</small>
        </div>
      </div>

      {error && (
        <div className="sih-alert sih-alert-error" role="alert">
          {error}
        </div>
      )}

      {notice && (
        <div className="sih-alert sih-alert-success" role="status">
          {notice}
        </div>
      )}

      <form className="sih-competency-list" onSubmit={submitAssessment}>
        {competencies.map((item, index) => (
          <article className="sih-competency-card" key={item.id}>
            <div className="sih-competency-topline">
              <span className="sih-number">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="sih-tag">{item.domain}</span>
            </div>

            <h3>{item.name}</h3>
            <p>{item.description}</p>

            <label
              className="sih-field-label"
              htmlFor={`rating-${item.id}`}
            >
              Select your current level
            </label>

            <select
              id={`rating-${item.id}`}
              value={ratings[item.id] ?? ""}
              onChange={(event) =>
                setRatings((previous) => ({
                  ...previous,
                  [item.id]: Number(event.target.value),
                }))
              }
              required
            >
              <option value="" disabled>
                Choose your level
              </option>

              {LEVELS.map((level) => (
                <option value={level.value} key={level.value}>
                  {level.value} · {level.label}
                </option>
              ))}
            </select>

            {ratings[item.id] && (
              <div className="sih-level-help">
                <strong>
                  {
                    LEVELS.find(
                      (level) =>
                        level.value === Number(ratings[item.id])
                    )?.label
                  }
                </strong>

                <span>
                  {
                    LEVELS.find(
                      (level) =>
                        level.value === Number(ratings[item.id])
                    )?.description
                  }
                </span>
              </div>
            )}

            <div
              className="sih-rating-track"
              aria-label={`${ratings[item.id] || 0} of 5`}
            >
              {LEVELS.map((level) => (
                <span
                  key={level.value}
                  className={
                    Number(ratings[item.id]) >= level.value
                      ? "filled"
                      : ""
                  }
                />
              ))}
            </div>
          </article>
        ))}

        <div className="sih-submit-row">
          <p>
            {answeredCount} of {competencies.length} competency ratings
            completed
          </p>

          <button
            className="sih-primary-button"
            type="submit"
            disabled={saving || competencies.length === 0}
          >
            {saving
              ? "Saving assessment…"
              : "Analyse my competency gaps"}
          </button>
        </div>
      </form>

      {assessment && (
        <section className="sih-results-card">
          <div className="sih-results-header">
            <div>
              <span className="sih-eyebrow">LATEST BASELINE</span>
              <h3>Your competency snapshot</h3>
            </div>

            <div className="sih-score">
              <strong>{assessment.readiness_score}%</strong>
              <span>target readiness</span>
            </div>
          </div>

          <p className="sih-muted">
            Based on your self-ratings compared with the target level of 4.
            Use this as a starting point and validate it with a supervisor
            or formal assessment.
          </p>

          <div className="sih-gap-list">
            {(assessment.gaps || []).map((gap) => (
              <div className="sih-gap-item" key={gap.id}>
                <div>
                  <strong>{gap.name}</strong>
                  <span>
                    Current {gap.rating}/5 · Target {gap.target_level}/5
                  </span>
                </div>

                <span
                  className={`sih-priority priority-${gap.priority
                    .toLowerCase()
                    .replace(/\s+/g, "-")}`}
                >
                  {gap.priority}
                </span>
              </div>
            ))}
          </div>

          <p className="sih-assessment-date">
            Saved{" "}
            {assessment.created_at
              ? new Date(assessment.created_at).toLocaleString()
              : "just now"}
          </p>
        </section>
      )}
    </section>
  );
}
export function TrainingRecommendations({ token }) {
  const [plan, setPlan] = useState(null);
  const [integration, setIntegration] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");

  const loadPlan = async () => {
    setLoading(true);
    setError("");

    try {
      const [latest, status] = await Promise.all([
        apiRequest("/sih/training-plan/latest", token),
        apiRequest("/sih/igot/status", token),
      ]);

      setPlan(latest.training_plan || null);
      setIntegration(status);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPlan();
  }, [token]);

  const generatePlan = async () => {
    setGenerating(true);
    setError("");

    try {
      const result = await apiRequest(
        "/sih/training-plan",
        token,
        {
          method: "POST",
          body: JSON.stringify({}),
        }
      );

      setPlan(result.training_plan);
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <section className="sih-page">
      <SectionHeading
        eyebrow="PERSONALISED CAPACITY BUILDING"
        title="Your iGOT Karmayogi Training Path"
        description="Prioritised learning suggestions are mapped to the competency gaps you identified. Search for matching Competency Building Products (CBPs) on the official iGOT portal."
        icon="↗"
      />

      <div className="sih-igot-banner">
        <div className="sih-igot-mark">iGOT</div>

        <div className="sih-igot-copy">
          <strong>iGOT Karmayogi learning ecosystem</strong>

          <span>
            {integration?.message || "Checking portal connection…"}
          </span>

          <small>
            {integration?.api_status ||
              "Portal hand-off is available; catalogue API status is being checked."}
          </small>
        </div>

        <a
          className="sih-outline-button"
          href={
            integration?.portal_url ||
            "https://portal.igotkarmayogi.gov.in/"
          }
          target="_blank"
          rel="noreferrer"
        >
          Open official portal ↗
        </a>
      </div>

      {error && (
        <div className="sih-alert sih-alert-error" role="alert">
          {error}
        </div>
      )}

      <div className="sih-action-strip">
        <div>
          <span className="sih-eyebrow">NEXT STEP</span>
          <h3>Build a plan from your latest assessment</h3>
          <p>
            Recommendations are ordered by the largest competency gaps first.
          </p>
        </div>

        <button
          className="sih-primary-button"
          type="button"
          onClick={generatePlan}
          disabled={generating}
        >
          {generating
            ? "Building your plan…"
            : "Generate personalised plan"}
        </button>
      </div>

      {loading && (
        <div className="sih-panel">
          <p>Loading your training plan…</p>
        </div>
      )}

      {!loading && !plan && (
        <div className="sih-empty-state">
          <div className="sih-empty-icon">✧</div>

          <h3>
            Your recommendations start with a competency assessment
          </h3>

          <p>
            Complete the Official Statistics Competency Assessment first,
            then return here to generate your targeted plan.
          </p>
        </div>
      )}

      {plan && (
        <>
          <div className="sih-plan-summary">
            <div>
              <span className="sih-eyebrow">
                YOUR LEARNING ROADMAP
              </span>

              <h3>{plan.title}</h3>
              <p>{plan.summary}</p>
            </div>

            <div className="sih-summary-pills">
              <span>
                {plan.recommendations?.length || 0} focus areas
              </span>

              <span>
                {plan.total_estimated_hours || 0} estimated hours
              </span>
            </div>
          </div>

          <div className="sih-training-grid">
            {(plan.recommendations || []).map((item, index) => (
              <article
                className="sih-training-card"
                key={`${item.competency_id}-${index}`}
              >
                <div className="sih-training-card-top">
                  <span className="sih-number">
                    0{index + 1}
                  </span>

                  <span
                    className={`sih-priority priority-${item.priority
                      .toLowerCase()
                      .replace(/\s+/g, "-")}`}
                  >
                    {item.priority} priority
                  </span>
                </div>

                <h3>{item.competency}</h3>

                <p className="sih-course-name">
                  {item.recommended_learning}
                </p>

                <p>{item.reason}</p>

                <div className="sih-learning-outcomes">
                  <strong>Suggested learning steps</strong>

                  <ul>
                    {(item.learning_steps || []).map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ul>
                </div>

                <div className="sih-training-meta">
                  <span>◷ {item.estimated_hours} hours</span>
                  <span>Gap: {item.gap} level(s)</span>
                </div>

                <div className="sih-search-query">
                  <span>Search on iGOT</span>
                  <strong>{item.igot_search_terms}</strong>
                </div>

                <a
                  className="sih-card-link"
                  href={
                    item.igot_url ||
                    "https://portal.igotkarmayogi.gov.in/"
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  Find a matching CBP on iGOT ↗
                </a>
              </article>
            ))}
          </div>

          <p className="sih-disclaimer">
            Course titles above are learning topics to search for, not
            verified live iGOT catalogue listings. Confirm course
            availability, provider, eligibility and enrolment on the
            official portal.
          </p>
        </>
      )}
    </section>
  );
}
export function DocumentQuizGenerator({ token, onQuizSaved }) {
  const [file, setFile] = useState(null);
  const [numQuestions, setNumQuestions] = useState(10);
  const [questions, setQuestions] = useState([]);
  const [quizId, setQuizId] = useState(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [finished, setFinished] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [documentName, setDocumentName] = useState("");

  const currentQuestion = questions[currentIndex];
  const selectedAnswer = selectedAnswers[currentIndex] || "";

  const score = useMemo(() => {
    return questions.filter((question, index) => {
      const selected = selectedAnswers[index];

      return (
        selected &&
        String(selected).trim().toLowerCase() ===
          String(question.correct_answer).trim().toLowerCase()
      );
    }).length;
  }, [questions, selectedAnswers]);

  const handleFileChange = (event) => {
    const selectedFile = event.target.files?.[0];

    setError("");
    setNotice("");
    setQuestions([]);
    setQuizId(null);
    setFinished(false);
    setSelectedAnswers({});
    setDocumentName("");

    if (!selectedFile) {
      setFile(null);
      return;
    }

    const allowedExtensions = [".pdf", ".docx", ".pptx", ".txt"];
    const extension = selectedFile.name
      .toLowerCase()
      .slice(selectedFile.name.lastIndexOf("."));

    if (!allowedExtensions.includes(extension)) {
      setFile(null);
      setError("Please upload a PDF, DOCX, PPTX or TXT file.");
      event.target.value = "";
      return;
    }

    if (selectedFile.size > 10 * 1024 * 1024) {
      setFile(null);
      setError("The document must be smaller than 10 MB.");
      event.target.value = "";
      return;
    }

    setFile(selectedFile);
  };

  const generateDocumentQuiz = async (event) => {
    event.preventDefault();

    if (!file) {
      setError("Please choose a learning document first.");
      return;
    }

    setGenerating(true);
    setError("");
    setNotice("");
    setQuestions([]);
    setSelectedAnswers({});
    setCurrentIndex(0);
    setFinished(false);
    setQuizId(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("num_questions", String(numQuestions));

      const result = await apiRequest(
        "/sih/document-quiz",
        token,
        {
          method: "POST",
          body: formData,
        }
      );

      if (!Array.isArray(result.questions) || !result.questions.length) {
        throw new Error("The server did not return any MCQs.");
      }

      setQuestions(result.questions);
      setQuizId(result.quiz_id || null);
      setDocumentName(result.document_name || file.name);
      setNotice(
        `${result.questions.length} questions were generated from your document.`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const chooseAnswer = (option) => {
    if (selectedAnswer || !currentQuestion) return;

    setSelectedAnswers((previous) => ({
      ...previous,
      [currentIndex]: option,
    }));
  };

  const finishQuiz = async (finalAnswers) => {
    if (!quizId) {
      setFinished(true);
      setError(
        "Quiz completed, but the server did not provide a quiz ID, so the result could not be saved."
      );
      return;
    }

    setSaving(true);
    setError("");

    try {
      await apiRequest(
        `/quiz/history/${quizId}/complete`,
        token,
        {
          method: "POST",
          body: JSON.stringify({
            answers: finalAnswers,
          }),
        }
      );

      setFinished(true);
      setNotice("Your document quiz result has been saved to Quiz History.");

      if (typeof onQuizSaved === "function") {
        onQuizSaved();
      }
    } catch (err) {
      setFinished(true);
      setError(
        `Quiz completed, but saving the result failed: ${err.message}`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleNext = () => {
    if (!selectedAnswer || saving) return;

    if (currentIndex < questions.length - 1) {
      setCurrentIndex((previous) => previous + 1);
      return;
    }

    const finalAnswers = questions.map((question, index) => {
      const selected = selectedAnswers[index] || "";
      const correct = question.correct_answer || "";

      return {
        question: question.question,
        selected_answer: selected,
        correct_answer: correct,
        is_correct:
          selected.trim().toLowerCase() ===
          String(correct).trim().toLowerCase(),
        explanation: question.explanation || "",
      };
    });

    finishQuiz(finalAnswers);
  };

  const startAnotherQuiz = () => {
    setQuestions([]);
    setQuizId(null);
    setCurrentIndex(0);
    setSelectedAnswers({});
    setFinished(false);
    setError("");
    setNotice("");
    setDocumentName("");
  };

  return (
    <section className="sih-page">
      <SectionHeading
        eyebrow="AI-POWERED ASSESSMENT"
        title="Generate MCQs from Learning Materials"
        description="Upload official learning material and generate multiple-choice questions based on the document's content."
        icon="▤"
      />

      <div className="sih-upload-layout">
        <form
          className="sih-upload-card"
          onSubmit={generateDocumentQuiz}
        >
          <div className="sih-upload-icon">⇧</div>

          <h3>Upload your learning document</h3>

          <p>
            Supported formats: PDF, DOCX, PPTX and TXT.
            Maximum file size: 10 MB.
          </p>

          <label className="sih-file-picker">
            <input
              type="file"
              accept=".pdf,.docx,.pptx,.txt"
              onChange={handleFileChange}
            />

            <span>Choose learning material</span>
          </label>

          {file && (
            <div className="sih-selected-file">
              <span className="sih-file-symbol">▤</span>

              <div>
                <strong>{file.name}</strong>
                <small>
                  {(file.size / (1024 * 1024)).toFixed(2)} MB
                </small>
              </div>

              <button
                type="button"
                onClick={() => setFile(null)}
                aria-label="Remove selected file"
              >
                ×
              </button>
            </div>
          )}

          <label className="sih-field-label" htmlFor="sih-question-count">
            Number of questions
          </label>

          <select
            id="sih-question-count"
            value={numQuestions}
            onChange={(event) =>
              setNumQuestions(Number(event.target.value))
            }
          >
            <option value={5}>5 MCQs</option>
            <option value={10}>10 MCQs</option>
            <option value={15}>15 MCQs</option>
          </select>

          <button
            className="sih-primary-button"
            type="submit"
            disabled={generating || !file}
          >
            {generating
              ? "Analysing document and generating MCQs…"
              : "Generate MCQ Quiz"}
          </button>

          <small className="sih-muted">
            Questions should be grounded in the uploaded material.
            Review the generated questions before using them for formal
            assessment.
          </small>
        </form>

        <aside className="sih-upload-info">
          <span className="sih-eyebrow">HOW IT WORKS</span>

          <h3>From document to assessment</h3>

          <div className="sih-process-step">
            <span>01</span>
            <div>
              <strong>Upload material</strong>
              <p>Choose a PDF, presentation or text document.</p>
            </div>
          </div>

          <div className="sih-process-step">
            <span>02</span>
            <div>
              <strong>AI content analysis</strong>
              <p>
                The server extracts the content and creates questions
                from the learning material.
              </p>
            </div>
          </div>

          <div className="sih-process-step">
            <span>03</span>
            <div>
              <strong>Attempt the quiz</strong>
              <p>
                Answer questions and review the correct answers and
                explanations.
              </p>
            </div>
          </div>

          <div className="sih-process-step">
            <span>04</span>
            <div>
              <strong>Save your result</strong>
              <p>
                Completed results are saved to your existing Quiz History.
              </p>
            </div>
          </div>
        </aside>
      </div>

      {error && (
        <div className="sih-alert sih-alert-error" role="alert">
          {error}
        </div>
      )}

      {notice && (
        <div className="sih-alert sih-alert-success" role="status">
          {notice}
        </div>
      )}

      {questions.length > 0 && (
        <section className="sih-document-quiz">
          {!finished ? (
            <>
              <div className="sih-quiz-topbar">
                <div>
                  <span className="sih-eyebrow">DOCUMENT QUIZ</span>
                  <h3>{documentName}</h3>
                </div>

                <span className="sih-quiz-counter">
                  {currentIndex + 1} / {questions.length}
                </span>
              </div>

              <div className="sih-quiz-progress">
                <span
                  style={{
                    width: `${
                      ((currentIndex + 1) / questions.length) * 100
                    }%`,
                  }}
                />
              </div>

              <article className="sih-question-card">
                <span className="sih-eyebrow">
                  QUESTION {currentIndex + 1}
                </span>

                <h3>{currentQuestion.question}</h3>

                <div className="sih-options">
                  {(currentQuestion.options || []).map((option, index) => {
                    const isSelected = selectedAnswer === option;
                    const isCorrect =
                      option === currentQuestion.correct_answer;

                    let optionClass = "";

                    if (selectedAnswer && isCorrect) {
                      optionClass = "correct";
                    } else if (isSelected && !isCorrect) {
                      optionClass = "incorrect";
                    }

                    return (
                      <button
                        type="button"
                        key={index}
                        className={`sih-option ${optionClass}`}
                        onClick={() => chooseAnswer(option)}
                        disabled={Boolean(selectedAnswer)}
                      >
                        <span className="sih-option-letter">
                          {String.fromCharCode(65 + index)}
                        </span>

                        <span>{option}</span>
                      </button>
                    );
                  })}
                </div>

                {selectedAnswer && (
                  <div className="sih-answer-explanation">
                    <strong>
                      {selectedAnswer === currentQuestion.correct_answer
                        ? "✓ Correct answer"
                        : "Review the correct answer"}
                    </strong>

                    <p>
                      Correct answer: {currentQuestion.correct_answer}
                    </p>

                    <p>{currentQuestion.explanation}</p>

                    {currentQuestion.source_reference && (
                      <small>
                        Source: {currentQuestion.source_reference}
                      </small>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  className="sih-primary-button"
                  onClick={handleNext}
                  disabled={!selectedAnswer || saving}
                >
                  {saving
                    ? "Saving result…"
                    : currentIndex === questions.length - 1
                    ? "Finish and save quiz"
                    : "Next question →"}
                </button>
              </article>
            </>
          ) : (
            <div className="sih-results-card sih-final-result">
              <span className="sih-eyebrow">QUIZ COMPLETED</span>

              <h2>Your document quiz result</h2>

              <div className="sih-final-score">
                <strong>
                  {score}/{questions.length}
                </strong>
                <span>Correct answers</span>
              </div>

              <p>
                Accuracy:{" "}
                {Math.round((score / questions.length) * 100)}%
              </p>

              <p>
                {score === questions.length
                  ? "Excellent work! You answered every question correctly."
                  : "Keep practising. Review the explanations and strengthen your understanding."}
              </p>

              <button
                type="button"
                className="sih-primary-button"
                onClick={startAnotherQuiz}
              >
                Generate another quiz
              </button>
            </div>
          )}
        </section>
      )}
    </section>
  );
}