import { useEffect, useRef, useState } from "react";
import { GoogleLogin } from "@react-oauth/google";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";

import { checkBackend } from "./services/api";
import "./App.css";

const API_URL = "https://ai-learnmate-6q4b.onrender.com";
// ======================================
// INTERACTIVE LEARNING ITEM
// ======================================
function LearningItem({
  item,
  week,
  roadmapTopic,
  token,
  roadmapId,
  itemKey,
  initiallyCompleted,
    onLearningActivity,
  onCompletionChange,
}) {
  const [question, setQuestion] = useState("");
  const [conversation, setConversation] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [lesson, setLesson] = useState("");
  const [lessonLoading, setLessonLoading] = useState(false);
  const [lessonError, setLessonError] = useState("");
  const [lessonOpen, setLessonOpen] = useState(false);

  const [completed, setCompleted] = useState(Boolean(initiallyCompleted));
  const [completionLoading, setCompletionLoading] = useState(false);

  useEffect(() => {
    setCompleted(Boolean(initiallyCompleted));
  }, [initiallyCompleted]);

  const handleCompletion = async () => {
    if (!roadmapId || !token || completionLoading) return;

    const newCompleted = !completed;
    setCompletionLoading(true);

    try {
      const response = await fetch(
        `${API_URL}/roadmaps/history/${roadmapId}/progress`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            item_key: itemKey,
            completed: newCompleted,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to update progress.");
      }

     setCompleted(newCompleted);

if (newCompleted) {
  onLearningActivity?.();
}

onCompletionChange?.(itemKey, newCompleted);

} catch (err) {
  alert(err.message || "Unable to save progress.");
} finally {
  setCompletionLoading(false);
}
};

  const handleStartLesson = async () => {
    if (lesson) {
      setLessonOpen((previous) => !previous);
      return;
    }

    setLessonLoading(true);
    setLessonError("");
    setLessonOpen(true);

    const lessonPrompt = `
You are an expert, friendly, and fun programming teacher.

Main subject: ${roadmapTopic}
Week: ${week}
Lesson topic: ${item}

Create a complete beginner-friendly interactive learning lesson.

Use emojis in headings and explanations.

## 🎯 1. What You Will Learn
Explain the learning goals.

## 📚 2. Simple Explanation
Explain the topic step by step for a beginner.

## 🌍 3. Real-Life Example
Give an interesting everyday example.

## 💡 4. Fun Fact
Share one surprising fact about this topic.

## 💻 5. Practical Programming Example
Give a programming example with code, if relevant.
Explain the code line by line.

## ⭐ 6. Important Points
List important things to remember.

## ⚠️ 7. Common Mistakes
Explain common beginner mistakes.

## 🧠 8. Quick Challenge
Give one small question. Do not reveal the answer.

## 🚀 9. Practice Yourself
Give two practical tasks. Do not reveal their solutions.

## 🌟 10. Learning Tip
Give one useful learning tip.

Make the lesson detailed, friendly, and enjoyable.
`;

    try {
      const response = await fetch(`${API_URL}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: lessonPrompt }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to generate lesson.");
      }

      setLesson(data.answer || data.response || "No lesson received.");
    } catch (err) {
      setLessonError(err.message || "Something went wrong.");
    } finally {
      setLessonLoading(false);
    }
  };

  const handleAsk = async (e) => {
    e.preventDefault();

    if (!question.trim() || loading) return;

    const studentQuestion = question.trim();
    setQuestion("");
    setError("");

    const history = conversation
      .map((message) => `${message.role}: ${message.content}`)
      .join("\n");

    setLoading(true);

    const fullQuestion = `
You are a friendly personal AI tutor.

Main learning subject: ${roadmapTopic}
Week: ${week}
Selected topic or task: ${item}

Teach the student step by step in simple beginner-friendly language.
Use examples, emojis, and code where useful.
Answer the exact question.
For follow-up questions, use the previous conversation.

Previous conversation:
${history || "No previous questions."}

Student's question:
${studentQuestion}
`;
    try {
      const response = await fetch(`${API_URL}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: fullQuestion }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to get an answer.");
      }

      const aiAnswer =
        data.answer || data.response || "No answer received.";

      setConversation((previous) => [
        ...previous,
        { role: "You", content: studentQuestion },
        { role: "AI Tutor", content: aiAnswer },
      ]);
    } catch (err) {
      setError(err.message || "Something went wrong.");
      setQuestion(studentQuestion);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`learning-item ${completed ? "learning-completed" : ""}`}>
      <div className="learning-item-title">
        <span>{item}</span>
        <span className="topic-label">
          {completed ? "Completed ✓" : "AI Learning"}
        </span>
      </div>

      <div className="interactive-actions">
        <button
          type="button"
          className="start-lesson-button"
          onClick={handleStartLesson}
          disabled={lessonLoading}
        >
          {lessonLoading
            ? "Preparing Your Lesson..."
            : lessonOpen
            ? "Hide Lesson"
            : lesson
            ? "Continue Learning"
            : "🚀 Start Learning"}
        </button>

        <button
          type="button"
          className="complete-lesson-button"
          onClick={handleCompletion}
          disabled={completionLoading || !roadmapId}
        >
          {completionLoading
            ? "Saving..."
            : completed
            ? "Undo Complete"
            : "✓ Mark as Completed"}
        </button>
      </div>

      {lessonError && <p className="error">{lessonError}</p>}

      {lessonOpen && (
        <div className="interactive-lesson">
          <div className="interactive-lesson-heading">
            <h3>📖 Learn: {item}</h3>
            <p>Week {week} · Your personal learning lesson</p>
          </div>

          {lessonLoading ? (
            <p className="lesson-loading">
              ✨ Your AI teacher is preparing your lesson...
            </p>
          ) : lesson ? (
            <>
              <div className="markdown-answer lesson-content">
                <ReactMarkdown
                  remarkPlugins={[remarkMath]}
                  rehypePlugins={[rehypeKatex]}
                >
                  {lesson}
                </ReactMarkdown>
              </div>

              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  onLearningActivity?.();
                  alert("🎉 Great work! Your learning streak has been updated.");
                }}
              >
                ✓ Mark Lesson Complete
              </button>
            </>
          ) : null}

          <div className="personal-tutor">
            <h4>🤖 Personal AI Tutor</h4>
            <p>
              Have a doubt about this topic? Ask your AI tutor and get a
              simple explanation.
            </p>

            <form onSubmit={handleAsk} className="learning-question-form">
              <textarea
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={`💬 Ask anything about ${item}...`}
                rows="2"
                required
              />

              <button type="submit" disabled={loading || !question.trim()}>
                {loading ? "AI is explaining..." : "✨ Ask My Tutor"}
              </button>
            </form>

            {error && <p className="error">{error}</p>}

            {conversation.map((message, index) => (
              <div className="learning-message" key={index}>
                <strong>{message.role}</strong>
                <div className="markdown-answer">
                  <ReactMarkdown
                    remarkPlugins={[remarkMath]}
                    rehypePlugins={[rehypeKatex]}
                  >
                    {message.content}
                  </ReactMarkdown>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
// ======================================
// INTERACTIVE QUIZ INSIDE NEW CHAT
// ======================================

function ChatQuizCard({ quizData, token, onCompleted }) {
  const questions = Array.isArray(quizData?.questions)
    ? quizData.questions
    : [];

  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState("");
  const [answers, setAnswers] = useState([]);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [analysis, setAnalysis] = useState(null);
const [analyzing, setAnalyzing] = useState(false);
const [analysisError, setAnalysisError] = useState("");

  const currentQuestion = questions[questionIndex];

  const getOptionText = (option) => {
    if (typeof option === "string") return option;

    return (
      option?.text ??
      option?.option ??
      option?.label ??
      option?.value ??
      ""
    );
  };

  const isCorrectAnswer = (selected, question) => {
    const correct = String(
      question.correct_answer ?? ""
    ).trim().toLowerCase();

    const selectedText = String(selected).trim().toLowerCase();

    if (selectedText === correct) return true;

    const letterMatch = correct.match(/^([a-d])[\).]?$/i);

    if (letterMatch) {
      const correctIndex =
        letterMatch[1].toUpperCase().charCodeAt(0) - 65;

      const correctOption = question.options?.[correctIndex];

      return (
        String(getOptionText(correctOption))
          .trim()
          .toLowerCase() === selectedText
      );
    }

    return false;
  };

  const handleSelect = (option) => {
    if (selectedAnswer || !currentQuestion) return;

    const optionText = getOptionText(option);
    const correct = isCorrectAnswer(
      optionText,
      currentQuestion
    );

    setSelectedAnswer(optionText);

    if (correct) {
      setScore((previous) => previous + 1);
    }

    setAnswers((previous) => [
      ...previous,
      {
        question: currentQuestion.question,
        selected_answer: optionText,
        correct_answer: String(
          currentQuestion.correct_answer ?? ""
        ),
        is_correct: correct,
        explanation:
          currentQuestion.explanation ||
          currentQuestion.explain ||
          "Review this concept and keep practising.",
      },
    ]);
  };

  const handleNext = async () => {
    if (!selectedAnswer) return;

    if (questionIndex < questions.length - 1) {
      setQuestionIndex((previous) => previous + 1);
      setSelectedAnswer("");
      return;
    }

    setFinished(true);

    if (!quizData.quiz_id || saving) return;

    setSaving(true);
    setSaveError("");

    try {
      const response = await fetch(
        `${API_URL}/quiz/history/${quizData.quiz_id}/complete`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ answers }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Unable to save quiz results."
        );
      }

      onCompleted?.();
    } catch (error) {
      setSaveError(error.message);
    } finally {
      setSaving(false);
    }
  };
  const handleAnalyzeQuiz = async () => {
    if (!quizData.quiz_id || analyzing) return;

    setAnalyzing(true);
    setAnalysisError("");

    try {
      const response = await fetch(
        `${API_URL}/quiz/history/${quizData.quiz_id}/analyze`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Unable to analyse quiz."
        );
      }

      setAnalysis(data.analysis);
    } catch (error) {
      setAnalysisError(error.message);
    } finally {
      setAnalyzing(false);
    }
  };


  if (!questions.length) return null;

  return (
    <div className="chat-quiz-card">
      <div className="chat-quiz-heading">
        <h3>🎯 {quizData.topic || "Practice Quiz"}</h3>
        <span>
          {questions.length} Questions
        </span>
      </div>

      {finished ? (
        <div className="chat-quiz-finished">
          <h3>🎉 Quiz Completed!</h3>

          <h2>
            {score} / {questions.length}
          </h2>

          <p>
            {score === questions.length
              ? "Excellent! You got every question correct."
              : score >= questions.length / 2
              ? "Good work! Keep practising."
              : "Keep learning. You will improve!"}
          </p>

          {saving && <p>Saving your results...</p>}

          {saveError && (
            <p className="error">{saveError}</p>
          )}
          <button
  type="button"
  onClick={handleAnalyzeQuiz}
  disabled={saving || analyzing || !quizData.quiz_id}
>
  {analyzing
    ? "Analysing your performance..."
    : "✨ Analyse My Learning"}
</button>

{analysisError && (
  <p className="error">{analysisError}</p>
)}
{analysis && (
  <div className="chat-ai-analysis">

    <h3>🧠 Your Learning Analysis</h3>

    <h4>💪 Your Strengths</h4>
    <ul>
      {(analysis.strengths || []).map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>

    <h4>📚 Topics to Improve</h4>

    {analysis.weak_topics?.length > 0 ? (
      analysis.weak_topics.map((item, index) => (
        <div key={index}>
          <h4>{item.concept}</h4>
          <p><strong>Why practise:</strong> {item.reason}</p>
          <p><strong>Personalized lesson:</strong> {item.lesson}</p>
        </div>
      ))
    ) : (
      <p>🎉 Excellent! You have mastered all the tested concepts.</p>
    )}

    <h4>🎯 Targeted Practice</h4>

    {analysis.practice_questions?.map((item, index) => (
      <div key={index}>
        <p><strong>{index + 1}. {item.question}</strong></p>
        <ul>
          {item.options?.map((option, optionIndex) => (
            <li key={optionIndex}>{option}</li>
          ))}
        </ul>
        <p><strong>Answer:</strong> {item.correct_answer}</p>
        <p><strong>Explanation:</strong> {item.explanation}</p>
      </div>
    ))}

    <h4>💬 Overall Feedback</h4>
    <p>{analysis.overall_feedback}</p>

  </div>
)}



        </div>
      ) : (
        <>
          <p className="chat-quiz-progress">
            Question {questionIndex + 1} of {questions.length}
          </p>

          <h4 className="chat-quiz-question">
            {currentQuestion.question}
          </h4>

          <div className="chat-quiz-options">
            {(currentQuestion.options || []).map(
              (option, index) => {
                const optionText = getOptionText(option);
                const correct = isCorrectAnswer(
                  optionText,
                  currentQuestion
                );

                const isSelected =
                  selectedAnswer === optionText;

                let optionClass = "";

                if (selectedAnswer && correct) {
                  optionClass = "correct";
                } else if (isSelected && !correct) {
                  optionClass = "incorrect";
                }

                return (
                  <button
                    type="button"
                    key={index}
                    className={optionClass}
                    onClick={() => handleSelect(option)}
                    disabled={Boolean(selectedAnswer)}
                  >
                    <span>
                      {String.fromCharCode(65 + index)}.
                    </span>{" "}
                    {optionText}
                  </button>
                );
              }
            )}
          </div>

          {selectedAnswer && (
            <div className="chat-quiz-feedback">
              {isCorrectAnswer(
                selectedAnswer,
                currentQuestion
              ) ? (
                <h4>✅ Correct answer!</h4>
              ) : (
                <>
                  <h4>❌ Not quite. Keep learning!</h4>
                  <p>
                    Correct answer:{" "}
                    {currentQuestion.correct_answer}
                  </p>
                </>
              )}

              <p>
                <strong>Explanation:</strong>{" "}
                {currentQuestion.explanation ||
                  currentQuestion.explain ||
                  "Review this concept for better understanding."}
              </p>

              <button
                type="button"
                onClick={handleNext}
                disabled={saving}
              >
                {saving
                  ? "Saving..."
                  : questionIndex === questions.length - 1
                  ? "Finish Quiz"
                  : "Next Question →"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}


 // ======================================
 // ROADMAP INSIDE NEW CHAT
 // ======================================

function ChatRoadmapCard({ roadmapData }) {
  const roadmap = roadmapData?.roadmap || roadmapData;
  const weeks = Array.isArray(roadmap?.weeks)
    ? roadmap.weeks
    : [];

  if (!weeks.length) {
    return (
      <div className="chat-roadmap-card">
        <strong>Learning Roadmap</strong>
        <p>
          {roadmapData?.message ||
            "Your roadmap was created, but its details could not be displayed."}
        </p>
      </div>
    );
  }

  return (
    <div className="chat-roadmap-card">
      <h3>
        {roadmap.title ||
          roadmapData.topic ||
          "Your Learning Roadmap"}
      </h3>

      {weeks.map((week, index) => (
        <details className="chat-roadmap-week" key={index}>
          <summary>
            {week.title || `Week ${week.week || index + 1}`}
          </summary>

          {week.goal && <p>{week.goal}</p>}

          {Array.isArray(week.topics) && (
            <ul>
              {week.topics.map((topic, topicIndex) => (
                <li key={topicIndex}>
                  {typeof topic === "string"
                    ? topic
                    : topic.title || topic.name || JSON.stringify(topic)}
                </li>
              ))}
            </ul>
          )}

          {Array.isArray(week.tasks) && (
            <ul>
              {week.tasks.map((task, taskIndex) => (
                <li key={taskIndex}>
                  {typeof task === "string"
                    ? task
                    : task.title || task.description || JSON.stringify(task)}
                </li>
              ))}
            </ul>
          )}
        </details>
      ))}

      {roadmap.mini_project && (
        <p>
          <strong>Mini project:</strong> {roadmap.mini_project}
        </p>
      )}

      {roadmap.final_outcome && (
        <p>
          <strong>Final outcome:</strong> {roadmap.final_outcome}
        </p>
      )}
    </div>
  );
}

 
// ======================================
// ROADMAP STEP HELPER
// ======================================

function getRoadmapSteps(roadmap) {
  const steps = [];

  (roadmap?.weeks || []).forEach((week) => {
    (week.topics || []).forEach((item, index) => {
      steps.push({
        key: `week-${week.week}-topic-${index}`,
        item,
        week: week.week,
        weekTitle: week.title,
        type: "topic",
        goal: week.goal,
      });
    });

    (week.tasks || []).forEach((item, index) => {
      steps.push({
        key: `week-${week.week}-task-${index}`,
        item,
        week: week.week,
        weekTitle: week.title,
        type: "task",
        goal: week.goal,
      });
    });
  });

  if (roadmap?.mini_project) {
    steps.push({
      key: "mini-project",
      item: `Mini Project: ${roadmap.mini_project}`,
      week: "Final",
      weekTitle: "Final Mini Project",
      type: "project",
      goal: "Complete your final project.",
    });
  }

  return steps;
}


// ======================================
// AI LEARNMATE - NEW CHAT INTENT DETECTOR
// ======================================

function detectChatIntent(message) {
  const text = message.trim();
  const lower = text.toLowerCase();

  // Detect quiz requests
  if (/\b(quiz|mcq|mcqs|multiple choice|test me)\b/i.test(lower)) {
    const countMatch = lower.match(
      /\b(\d+)\s*(questions?|mcqs?)\b/i
    );

    const numberWords = {
      one: 1,
      two: 2,
      three: 3,
      four: 4,
      five: 5,
      six: 6,
      seven: 7,
      eight: 8,
      nine: 9,
      ten: 10,
    };

    const wordCountMatch = lower.match(
      /\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+(questions?|mcqs?)\b/i
    );

    const count = countMatch
      ? Number(countMatch[1])
      : wordCountMatch
        ? numberWords[wordCountMatch[1]]
        : 5;

    let topic = text
      .replace(/\b(please|give me|create|generate|make|start|take|conduct|a|an|the|quiz|test|mcq|mcqs|multiple choice|questions?|on|about|for|me|with|one|two|three|four|five|six|seven|eight|nine|ten|\d+)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();

    return {
      type: "quiz",
      topic,
      count: Math.min(10, Math.max(1, count)),
    };
  }

  // Detect roadmap requests
  if (/\b(roadmap|learning plan|study plan)\b/i.test(lower)) {
    const topic = text
      .replace(/\b(please|give me|create|generate|make|show me|a|an|the|roadmap|learning plan|study plan|for|on|about|my|beginner|intermediate|advanced)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();

    const durationMatch = lower.match(
      /\b(\d+)\s*weeks?\b/i
    );

    return {
      type: "roadmap",
      topic,
      duration: durationMatch
        ? Math.min(52, Math.max(1, Number(durationMatch[1])))
        : 4,
    };
  }

  // Detect progress requests
  if (
    /\b(my progress|show progress|check progress|learning progress)\b/i.test(lower)
  ) {
    return { type: "progress" };
  }

  // Detect supported in-app navigation requests
  const navigationPages = [
    {
      page: "home",
      words: ["home", "homepage"],
    },
    {
      page: "dashboard",
      words: ["dashboard"],
    },
    {
      page: "quiz",
      words: ["quiz generator", "quiz page"],
    },
    {
      page: "quiz-history",
      words: ["quiz history", "past quizzes"],
    },
    {
      page: "roadmap",
      words: ["roadmap generator", "roadmap page"],
    },
    {
      page: "roadmap-history",
      words: ["roadmap history", "past roadmaps"],
    },
    {
      page: "progress",
      words: ["progress page", "my progress"],
    },
    {
      page: "settings",
      words: ["settings", "my settings"],
    },
    {
      page: "doubt",
      words: ["new chat", "doubt solver", "ai tutor"],
    },
  ];

  if (/^(open|go to|take me to|show me)\b/i.test(lower)) {
    for (const item of navigationPages) {
      if (item.words.some((word) => lower.includes(word))) {
        return {
          type: "navigation",
          page: item.page,
        };
      }
    }
  }

  // Everything else goes to the normal AI conversation
  return {
    type: "general",
  };
}


// ======================================
// MAIN APP
// ======================================

  function App() {

  const currentHour = new Date().getHours();

  const greeting =
    currentHour < 12
      ? "Good morning"
      : currentHour < 17
      ? "Good afternoon"
      : "Good evening";

  const [status, setStatus] = useState("Checking...");

  // Sidebar navigation
 const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activePage, setActivePage] = useState("home");
  const [pageHistory, setPageHistory] = useState(["home"]);
const [historyIndex, setHistoryIndex] = useState(0);
// ======================================
// AI PERFORMANCE ANALYSIS
// ======================================

const [performanceAnalysis, setPerformanceAnalysis] = useState(null);
const [performanceAnalysisLoading, setPerformanceAnalysisLoading] = useState(false);
const [performanceAnalysisError, setPerformanceAnalysisError] = useState("");
  // ======================================
  // AI WHAT-IF SIMULATION LAB
  // ======================================

  const [simulationSubject, setSimulationSubject] = useState("physics");

  // Physics: Newton's second law
  const [simulationForce, setSimulationForce] = useState(20);
  const [simulationMass, setSimulationMass] = useState(5);

  // Mathematics: linear equation y = mx + c
  const [simulationSlope, setSimulationSlope] = useState(2);
  const [simulationIntercept, setSimulationIntercept] = useState(1);
  const [simulationX, setSimulationX] = useState(5);

  // Economics: illustrative price-demand model
  const [simulationPrice, setSimulationPrice] = useState(40);
  const [simulationBaseDemand, setSimulationBaseDemand] = useState(100);
  const [simulationSensitivity, setSimulationSensitivity] = useState(1);

  // ======================================
  // SIMULATION AI TUTOR
  // ======================================

  const [simulationAIExplanation, setSimulationAIExplanation] = useState("");
  const [simulationAIQuestion, setSimulationAIQuestion] = useState("");
  const [simulationAIHistory, setSimulationAIHistory] = useState([]);
  const [simulationAILoading, setSimulationAILoading] = useState(false);
  const [simulationAIError, setSimulationAIError] = useState("");
  const [simulationScenarioA, setSimulationScenarioA] = useState(null);
const [simulationScenarioB, setSimulationScenarioB] = useState(null);
const [simulationScenarioMessage, setSimulationScenarioMessage] = useState("");

  // ======================================
  // ASK GEMINI ABOUT THE SIMULATION
  // ======================================

  const askSimulationAI = async (questionOverride = "") => {
    const question =
      (questionOverride || simulationAIQuestion).trim() ||
      "Explain this experiment step by step.";

    if (!token) {
      setSimulationAIError("Please sign in to use the AI Tutor.");
      return;
    }

    let experiment = "";
    let variables = {};
    let result = "";

    if (simulationSubject === "physics") {
      experiment = "Newton's Second Law: relationship between force, mass and acceleration";

      variables = {
        force_newtons: simulationForce,
        mass_kg: simulationMass,
      };

      result =
        `Acceleration = Force / Mass = ${simulationForce} / ${simulationMass} = ${(simulationForce / simulationMass).toFixed(2)} m/s²`;
    } else if (simulationSubject === "mathematics") {
      experiment = "Linear equation explorer: y = mx + c";

      variables = {
        slope: simulationSlope,
        intercept: simulationIntercept,
        x_value: simulationX,
      };

      result =
        `y = (${simulationSlope} × ${simulationX}) + (${simulationIntercept}) = ${simulationSlope * simulationX + simulationIntercept}`;
    } else {
      experiment = "Simplified linear price-demand model";

      const demand = Math.max(
        0,
        Math.round(
          simulationBaseDemand -
          simulationSensitivity * (simulationPrice - 40)
        )
      );

      variables = {
        price: simulationPrice,
        base_demand: simulationBaseDemand,
        price_sensitivity: simulationSensitivity,
        reference_price: 40,
      };

      result = `Modeled demand = ${demand} units using the simplified linear demand formula.`;
    }

    setSimulationAILoading(true);
    setSimulationAIError("");

    try {
      const response = await fetch(
        `${API_URL}/simulation/explain`,
        {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({
            subject: simulationSubject,
            experiment,
            variables,
            result,
            user_question: question,
            conversation_history: simulationAIHistory,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Unable to generate the AI explanation."
        );
      }

      if (!data.explanation) {
        throw new Error("The AI returned an empty explanation.");
      }

      setSimulationAIExplanation(data.explanation);

      setSimulationAIHistory((previous) => [
        ...previous,
        { role: "student", content: question },
        { role: "assistant", content: data.explanation },
      ].slice(-16));

      setSimulationAIQuestion("");

    } catch (error) {
      setSimulationAIError(error.message);
    } finally {
      setSimulationAILoading(false);
    }
  };

  // ======================================
  // SAVE AND COMPARE SIMULATION SCENARIOS
  // ======================================

  const getSimulationSnapshot = () => {
    if (simulationSubject === "physics") {
      return {
        subject: "Physics",
        experiment: "Newton's Second Law",
        variables: {
          force: simulationForce,
          mass: simulationMass,
        },
        result: Number(
          (simulationForce / simulationMass).toFixed(2)
        ),
        resultLabel: "Acceleration",
        unit: "m/s²",
      };
    }

    if (simulationSubject === "mathematics") {
      return {
        subject: "Mathematics",
        experiment: "Linear Equation",
        variables: {
          slope: simulationSlope,
          intercept: simulationIntercept,
          x: simulationX,
        },
        result:
          simulationSlope * simulationX + simulationIntercept,
        resultLabel: "Calculated Y",
        unit: "",
      };
    }

    return {
      subject: "Economics",
      experiment: "Simplified Price-Demand Model",
      variables: {
        price: simulationPrice,
        baseDemand: simulationBaseDemand,
        sensitivity: simulationSensitivity,
      },
      result: Math.max(
        0,
        Math.round(
          simulationBaseDemand -
            simulationSensitivity * (simulationPrice - 40)
        )
      ),
      resultLabel: "Modeled Demand",
      unit: "units",
    };
  };

  const saveSimulationScenario = (slot) => {
    const snapshot = getSimulationSnapshot();

    const otherScenario =
      slot === "A" ? simulationScenarioB : simulationScenarioA;

    if (
      otherScenario &&
      otherScenario.subject !== snapshot.subject
    ) {
      setSimulationScenarioMessage(
        "Please compare experiments from the same subject."
      );
      return;
    }

    if (slot === "A") {
      setSimulationScenarioA(snapshot);
    } else {
      setSimulationScenarioB(snapshot);
    }

    setSimulationScenarioMessage(
      `Scenario ${slot} saved successfully.`
    );
  };

  const clearSimulationScenarios = () => {
    setSimulationScenarioA(null);
    setSimulationScenarioB(null);
    setSimulationScenarioMessage("Both scenarios cleared.");
  };


  // ======================================
  // AUTHENTICATION
  // ======================================

  // Persistent login: prefer localStorage.
  // The sessionStorage fallback migrates older saved sessions.
  const [token, setToken] = useState(
    () =>
      localStorage.getItem("learnmate_token") ||
      sessionStorage.getItem("learnmate_token") ||
      ""
  );

  const [user, setUser] = useState(null);
  const [authMode, setAuthMode] = useState("login");
  const [securityQuestions, setSecurityQuestions] = useState([]);
  const [setupQuestion1, setSetupQuestion1] = useState("pet_name");
  const [setupQuestion2, setSetupQuestion2] = useState("favourite_colour");

  const [setupAnswer2, setSetupAnswer2] = useState("");
  const [setupAnswer1, setSetupAnswer1] = useState("");
const [setupSecurityLoading, setSetupSecurityLoading] = useState(false);
const [setupSecurityError, setSetupSecurityError] = useState("");
const [setupSecurityMessage, setSetupSecurityMessage] = useState("");
const [securityAnswers, setSecurityAnswers] = useState(["", ""]);
const [recoveryToken, setRecoveryToken] = useState("");
const [securityLoading, setSecurityLoading] = useState(false);
const [securityQuestionIds, setSecurityQuestionIds] = useState([]);
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authChecking, setAuthChecking] = useState(true);
  const googleButtonRef = useRef(null);

  // Login password visibility
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // ======================================
  // UPDATE PASSWORD SETTINGS
  // ======================================

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");

  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] =
    useState(false);

  const [changePasswordLoading, setChangePasswordLoading] =
    useState(false);
  const [changePasswordMessage, setChangePasswordMessage] = useState("");
  const [changePasswordError, setChangePasswordError] = useState("");

  // ======================================
  // PASSWORD RECOVERY
  // ======================================

  const [resetOTP, setResetOTP] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [confirmResetPassword, setConfirmResetPassword] = useState("");
  const [resetLoading, setResetLoading] = useState(false);
  const [resetMessage, setResetMessage] = useState("");

  // Chat history
  const [chats, setChats] = useState([]);
  const [currentChatId, setCurrentChatId] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatError, setChatError] = useState("");

  // Navigation
  const navigateToPage = (page) => {
  if (page === activePage) return;

  const newHistory = pageHistory.slice(0, historyIndex + 1);
  newHistory.push(page);

  setPageHistory(newHistory);
  setHistoryIndex(newHistory.length - 1);
  setActivePage(page);
  setSidebarOpen(false);

  window.scrollTo({ top: 0, behavior: "smooth" });
};
  
const goBack = () => {
  if (historyIndex > 0) {
    const newIndex = historyIndex - 1;
    setHistoryIndex(newIndex);
    setActivePage(pageHistory[newIndex]);
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
};

const goForward = () => {
  if (historyIndex < pageHistory.length - 1) {
    const newIndex = historyIndex + 1;
    setHistoryIndex(newIndex);
    setActivePage(pageHistory[newIndex]);
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
};

const handleCardKeyDown = (e, page) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    navigateToPage(page);
  }
};


  // Doubt Solver
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);

  // Camera, gallery and microphone
  const [selectedImage, setSelectedImage] = useState(null);
  const [imageError, setImageError] = useState("");
  const galleryInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  // Microphone states
  const [isListening, setIsListening] = useState(false);
  const [speechError, setSpeechError] = useState("");
  const recognitionRef = useRef(null);

  // Quiz
  const [topic, setTopic] = useState("");
  const [numQuestions, setNumQuestions] = useState(5);
  const [quiz, setQuiz] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState("");
  const [score, setScore] = useState(0);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizFinished, setQuizFinished] = useState(false);
  const [quizError, setQuizError] = useState("");
  const [quizId, setQuizId] = useState(null);
  const [quizAnswers, setQuizAnswers] = useState([]);
  const [quizHistory, setQuizHistory] = useState([]);
  const [quizHistoryLoading, setQuizHistoryLoading] = useState(false);
  const [quizSaving, setQuizSaving] = useState(false);

  // Roadmap
  const [roadmapTopic, setRoadmapTopic] = useState("");
  const [duration, setDuration] = useState(4);
  const [skillLevel, setSkillLevel] = useState("Beginner");
  const [roadmap, setRoadmap] = useState(null);
  const [roadmapLoading, setRoadmapLoading] = useState(false);
  const [roadmapError, setRoadmapError] = useState("");
  const [currentRoadmapStep, setCurrentRoadmapStep] = useState(0);
  const [roadmapHistory, setRoadmapHistory] = useState([]);
  const [roadmapHistoryLoading, setRoadmapHistoryLoading] = useState(false);
  const [roadmapCompletedItems, setRoadmapCompletedItems] = useState([]);

  // Learning progress
  const [progressData, setProgressData] = useState(null);
  const [progressLoading, setProgressLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  // Learning streak
const [streakData, setStreakData] = useState({
  currentStreak: 0,
  totalActiveDays: 0,
  weeklyActivity: [0, 0, 0, 0, 0, 0, 0],
});

  const authHeaders = () => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  });
  // Record a successful learning activity
const getLearningDateKey = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const calculateStreak = (savedDays) => {
  const activeDates = new Set(savedDays);
  const today = new Date();

  const weeklyActivity = [];

  for (let i = 6; i >= 0; i--) {
    const date = new Date(today);
    date.setDate(date.getDate() - i);

    weeklyActivity.push(
      activeDates.has(getLearningDateKey(date)) ? 1 : 0
    );
  }

  let currentStreak = 0;
  const checkDate = new Date(today);

  if (!activeDates.has(getLearningDateKey(today))) {
    checkDate.setDate(checkDate.getDate() - 1);
  }

  while (activeDates.has(getLearningDateKey(checkDate))) {
    currentStreak++;
    checkDate.setDate(checkDate.getDate() - 1);
  }

  return {
    currentStreak,
    totalActiveDays: savedDays.length,
    weeklyActivity,
  };
};

const recordLearningActivity = () => {
  const userKey = user?.id || user?.email;

  if (!userKey) return;

  const storageKey = `learnmate_activity_${userKey}`;

  let savedDays = [];

  try {
    const stored = JSON.parse(
      localStorage.getItem(storageKey) || "[]"
    );

    if (Array.isArray(stored)) {
      savedDays = stored.filter(
        (day) => typeof day === "string"
      );
    }
  } catch {
    savedDays = [];
  }

  const today = getLearningDateKey();

  if (!savedDays.includes(today)) {
    savedDays.push(today);
  }

  savedDays = [...new Set(savedDays)].sort();

  try {
    localStorage.setItem(
      storageKey,
      JSON.stringify(savedDays)
    );
  } catch (error) {
    console.error("Unable to save streak:", error);
  }

  setStreakData(calculateStreak(savedDays));
};

useEffect(() => {
  const userKey = user?.id || user?.email;

  if (!userKey) {
    setStreakData({
      currentStreak: 0,
      totalActiveDays: 0,
      weeklyActivity: [0, 0, 0, 0, 0, 0, 0],
    });
    return;
  }

  const storageKey = `learnmate_activity_${userKey}`;

  try {
    const stored = JSON.parse(
      localStorage.getItem(storageKey) || "[]"
    );

    const savedDays = Array.isArray(stored)
      ? [...new Set(
          stored.filter((day) => typeof day === "string")
        )].sort()
      : [];

    setStreakData(calculateStreak(savedDays));
  } catch {
    setStreakData({
      currentStreak: 0,
      totalActiveDays: 0,
      weeklyActivity: [0, 0, 0, 0, 0, 0, 0],
    });
  }
}, [user?.id, user?.email]);
  // ======================================
  // UPDATE PASSWORD HANDLER
  // ======================================


const handleChangePassword = async (e) => {
  e.preventDefault();

  setChangePasswordError("");
  setChangePasswordMessage("");

  if (!currentPassword || !newPassword || !confirmNewPassword) {
    setChangePasswordError("Please fill in all password fields.");
    return;
  }

  if (newPassword.length < 8) {
    setChangePasswordError(
      "Your new password must contain at least 8 characters."
    );
    return;
  }

  if (newPassword !== confirmNewPassword) {
    setChangePasswordError("Your new passwords do not match.");
    return;
  }

  if (currentPassword === newPassword) {
    setChangePasswordError(
      "Your new password must be different from your current password."
    );
    return;
  }

  setChangePasswordLoading(true);

  try {
    const response = await fetch(`${API_URL}/auth/change-password`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.detail || "Unable to update password.");
    }

    setCurrentPassword("");
    setNewPassword("");
    setConfirmNewPassword("");

    setChangePasswordMessage(
      data.message || "Your password has been updated successfully."
    );
  } catch (error) {
    setChangePasswordError(
      error.message || "Unable to update password."
    );
  } finally {
    setChangePasswordLoading(false);
  }
};


  // ======================================
  // LOAD HISTORY AND PROGRESS
  // ======================================

  const loadQuizHistory = async () => {
    if (!token) return;

    setQuizHistoryLoading(true);

    try {
      const response = await fetch(`${API_URL}/quiz/history`, {
        headers: authHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to load quiz history.");
      }

      setQuizHistory(Array.isArray(data) ? data : data.history || []);
    } catch (error) {
      setHistoryError(error.message);
    } finally {
      setQuizHistoryLoading(false);
    }
  };

  const loadRoadmapHistory = async () => {
    if (!token) return;

    setRoadmapHistoryLoading(true);

    try {
      const response = await fetch(`${API_URL}/roadmaps/history`, {
        headers: authHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to load roadmap history.");
      }

      setRoadmapHistory(Array.isArray(data) ? data : data.history || []);
    } catch (error) {
      setHistoryError(error.message);
    } finally {
      setRoadmapHistoryLoading(false);
    }
  };

  const loadProgress = async () => {
    if (!token) return;

    setProgressLoading(true);

    try {
      const response = await fetch(`${API_URL}/progress`, {
        headers: authHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to load learning progress.");
      }

      setProgressData(data);
    } catch (error) {
      setHistoryError(error.message);
    } finally {
      setProgressLoading(false);
    }
  };

  const refreshLearningData = async () => {
    setHistoryError("");

    await Promise.all([
      loadQuizHistory(),
      loadRoadmapHistory(),
      loadProgress(),
    ]);
  };

// ======================================
// GENERATE AI PERFORMANCE ANALYSIS
// ======================================

const loadPerformanceAnalysis = async () => {
  if (!token) {
    setPerformanceAnalysisError("Please sign in to continue.");
    return;
  }

  setPerformanceAnalysisLoading(true);
  setPerformanceAnalysisError("");

  try {
    const response = await fetch(
      `${API_URL}/performance/analyze`,
      {
        method: "POST",
        headers: authHeaders(),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.detail || "Unable to generate performance analysis."
      );
    }

    if (!data.analysis) {
      throw new Error("Analysis data was not returned.");
    }

    setPerformanceAnalysis(data);
  } catch (error) {
    setPerformanceAnalysisError(error.message);
  } finally {
    setPerformanceAnalysisLoading(false);
  }
};


  useEffect(() => {
    if (token) {
      refreshLearningData();
    } else {
      setQuizHistory([]);
      setRoadmapHistory([]);
      setProgressData(null);
    }
  }, [token]);

  // ======================================
  // DELETE QUIZ HISTORY
  // ======================================

  const deleteQuiz = async (id) => {
    if (!window.confirm("Permanently delete this quiz record?")) return;

    try {
      const response = await fetch(`${API_URL}/quiz/history/${id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to delete quiz.");
      }

      await refreshLearningData();
    } catch (error) {
      alert(error.message);
    }
  };

  const clearQuizHistory = async () => {
    if (!quizHistory.length) return;

    if (!window.confirm("Permanently delete ALL your quiz history?")) {
      return;
    }

    try {
      const response = await fetch(`${API_URL}/quiz/history`, {
        method: "DELETE",
        headers: authHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to clear quiz history.");
      }

      await refreshLearningData();
    } catch (error) {
      alert(error.message);
    }
  };

  // ======================================
  // DELETE AND RESUME ROADMAPS
  // ======================================

  const deleteRoadmap = async (id) => {
    if (
      !window.confirm(
        "Permanently delete this roadmap and its progress?"
      )
    ) {
      return;
    }

    try {
      const response = await fetch(`${API_URL}/roadmaps/history/${id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to delete roadmap.");
      }

      if (String(roadmap?.roadmap_id || roadmap?.id) === String(id)) {
        setRoadmap(null);
        setRoadmapCompletedItems([]);
        setCurrentRoadmapStep(0);
      }

      await refreshLearningData();
    } catch (error) {
      alert(error.message);
    }
  };

  const clearRoadmapHistory = async () => {
    if (!roadmapHistory.length) return;

    if (
      !window.confirm(
        "Permanently delete ALL your saved roadmaps and their progress?"
      )
    ) {
      return;
    }

    try {
      const response = await fetch(`${API_URL}/roadmaps/history`, {
        method: "DELETE",
        headers: authHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to clear roadmap history.");
      }

      setRoadmap(null);
      setRoadmapCompletedItems([]);
      setCurrentRoadmapStep(0);

      await refreshLearningData();
    } catch (error) {
      alert(error.message);
    }
  };

  const resumeRoadmap = (record) => {
    let savedRoadmap = record.roadmap ?? record.roadmap_json;

    if (typeof savedRoadmap === "string") {
      try {
        savedRoadmap = JSON.parse(savedRoadmap);
      } catch {
        savedRoadmap = null;
      }
    }

    if (!savedRoadmap || typeof savedRoadmap !== "object") {
      alert("Unable to open this saved roadmap.");
      return;
    }

    const normalizedRoadmap = {
      ...savedRoadmap,
      roadmap_id: record.id || record.roadmap_id,
    };

    setRoadmap(normalizedRoadmap);
    setRoadmapTopic(record.topic || savedRoadmap.topic || "");

    let completedItems =
      record.completed_items ?? record.completed_items_json ?? [];

    if (typeof completedItems === "string") {
      try {
        completedItems = JSON.parse(completedItems);
      } catch {
        completedItems = [];
      }
    }

    const normalizedCompletedItems = Array.isArray(completedItems)
      ? completedItems
      : [];

    setRoadmapCompletedItems(normalizedCompletedItems);

    const savedSteps = getRoadmapSteps(normalizedRoadmap);

    const firstIncompleteStep = savedSteps.findIndex(
      (step) => !normalizedCompletedItems.includes(step.key)
    );

    setCurrentRoadmapStep(
      firstIncompleteStep === -1 ? savedSteps.length : firstIncompleteStep
    );

    navigateToPage("interactive-learning");
  };

  const handleRoadmapCompletionChange = (itemKey, completed) => {
    setRoadmapCompletedItems((previous) => {
      if (completed) {
        return previous.includes(itemKey)
          ? previous
          : [...previous, itemKey];
      }

      return previous.filter((key) => key !== itemKey);
    });

    const steps = getRoadmapSteps(roadmap);
    const stepIndex = steps.findIndex((step) => step.key === itemKey);

    if (stepIndex !== -1) {
      if (completed) {
        setCurrentRoadmapStep((previous) =>
          Math.max(previous, stepIndex + 1)
        );
      } else {
        setCurrentRoadmapStep(stepIndex);
      }
    }

    loadRoadmapHistory();
    loadProgress();
  };

  // ======================================
  // IMAGE UPLOAD
  // ======================================

  const handleImageChange = (e) => {
    const file = e.target.files?.[0];

    if (!file) return;

    setImageError("");

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

    if (!allowedTypes.includes(file.type)) {
      setImageError("Please select a JPG, PNG, or WEBP image.");
      e.target.value = "";
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      setImageError("Image must be smaller than 8 MB.");
      e.target.value = "";
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      const dataUrl = reader.result;

      if (typeof dataUrl !== "string") {
        setImageError("Unable to read this image. Please try again.");
        return;
      }

      setSelectedImage({
        name: file.name || "Camera photo",
        dataUrl,
        base64: dataUrl.split(",")[1],
        mimeType: file.type,
      });
    };

    reader.onerror = () => {
      setImageError("Unable to read this image. Please try another one.");
    };

    reader.readAsDataURL(file);
  };

  // ======================================
  // MICROPHONE / VOICE INPUT
  // ======================================

  const startVoiceInput = () => {
    setSpeechError("");

    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setSpeechError(
        "Voice recognition is not supported. Please use Chrome or Edge."
      );
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Recognition may already be stopped.
      }
    }

    const recognition = new SpeechRecognition();

    recognition.lang = "en-IN";
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0].transcript)
        .join(" ");

      setQuestion((previous) =>
        previous.trim()
          ? `${previous.trim()} ${transcript}`
          : transcript
      );
    };

    recognition.onerror = (event) => {
      if (event.error === "not-allowed") {
        setSpeechError("Please allow microphone permission.");
      } else if (event.error !== "aborted") {
        setSpeechError("Voice recognition failed. Please try again.");
      }

      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);

      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
              }
    };

    recognitionRef.current = recognition;

    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setSpeechError("Unable to start microphone. Please try again.");
      recognitionRef.current = null;
    }
  };

  const stopVoiceInput = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Recognition may already be stopped.
      }
    }

    setIsListening(false);
  };

  // Stop microphone safely when the component is removed.
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore cleanup errors.
        }

        recognitionRef.current = null;
      }
    };
  }, []);

  // ======================================
  // RESTORE SESSION AND CHECK BACKEND
  // ======================================

  useEffect(() => {
  const check = async () => {
    try {
      const result = await checkBackend();
      setStatus(result ? "Connected" : "Disconnected");
    } catch {
      setStatus("Disconnected");
    }
  };

  check();

  setAuthChecking(false);
}, []);

// ======================================
// CHAT HISTORY
// ======================================

useEffect(() => {
  if (!token) return;

  const loadChats = async () => {
    try {
      const response = await fetch(`${API_URL}/chats`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error("Unable to load chat history.");
      }

      const data = await response.json();
      setChats(Array.isArray(data) ? data : []);
    } catch (error) {
      setChatError(error.message);
    }
  };

  loadChats();
}, [token]);

// ======================================
// AUTHENTICATION
// ======================================

// ======================================
// START SECURITY QUESTION RECOVERY
// ======================================

const handleStartSecurityRecovery = async () => {
  setAuthError("");
  setResetMessage("");

  if (!authEmail.trim()) {
    setAuthError("Please enter your registered email first.");
    return;
  }

  setSecurityLoading(true);

  try {
    const response = await fetch(
      `${API_URL}/auth/security-questions/recovery-questions`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: authEmail.trim() }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.detail || "Unable to load security questions.");
    }

    setSecurityQuestions(data.questions || []);
    setSecurityQuestionIds(
      (data.questions || []).map((question) => question.id)
    );
    setSecurityAnswers(["", ""]);
    setAuthMode("security-questions");
  } catch (error) {
    setAuthError(error.message);
  } finally {
    setSecurityLoading(false);
  }
};


// ======================================
// VERIFY SECURITY ANSWERS
// ======================================

const handleSecurityRecovery = async (e) => {
  e.preventDefault();
  setAuthError("");
  setResetMessage("");

  if (securityAnswers.some((answer) => !answer.trim())) {
    setAuthError("Please answer both security questions.");
    return;
  }

  setSecurityLoading(true);

  try {
    const response = await fetch(
      `${API_URL}/auth/security-questions/recover`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: authEmail.trim(),
          answers: securityQuestionIds.map((questionId, index) => ({
            question_id: questionId,
            answer: securityAnswers[index],
          })),
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.detail || "Security verification failed.");
    }

    setRecoveryToken(data.recovery_token);
    setResetPassword("");
    setConfirmResetPassword("");
    setAuthMode("security-reset");
    setResetMessage("Security verification successful. Create a new password.");
  } catch (error) {
    setAuthError(error.message);
  } finally {
    setSecurityLoading(false);
  }
};


// ======================================
// RESET PASSWORD USING SECURITY QUESTIONS
// ======================================

const handleSecurityResetPassword = async (e) => {
  e.preventDefault();
  setAuthError("");
  setResetMessage("");

  if (resetPassword.length < 8) {
    setAuthError("Password must contain at least 8 characters.");
    return;
  }

  if (resetPassword !== confirmResetPassword) {
    setAuthError("Passwords do not match.");
    return;
  }

  setSecurityLoading(true);

  try {
    const response = await fetch(
      `${API_URL}/auth/security-questions/reset-password`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: authEmail.trim(),
          recovery_token: recoveryToken,
          new_password: resetPassword,
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.detail || "Unable to reset password.");
    }

    setAuthMode("login");
    setAuthPassword("");
    setResetPassword("");
    setConfirmResetPassword("");
    setRecoveryToken("");
    setSecurityAnswers(["", ""]);
    setSecurityQuestions([]);
    setSecurityQuestionIds([]);

    setResetMessage(
      "Password changed successfully! Please log in with your new password."
    );
  } catch (error) {
    setAuthError(error.message);
  } finally {
    setSecurityLoading(false);
  }
};

  const handleGoogleCredential = async (response) => {
  try {
    setAuthLoading(true);
    setAuthError("");

    const res = await fetch(`${API_URL}/auth/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        credential: response.credential,
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.detail || "Google login failed.");
    }

    if (!data.access_token) {
      throw new Error("No access token received.");
    }

    localStorage.setItem("learnmate_token", data.access_token);
    setToken(data.access_token);
    setUser(data.user);

  } catch (error) {
    setAuthError(error.message || "Google login failed.");
  } finally {
    setAuthLoading(false);
  }
};

  const handleAuthentication = async (e) => {
    e.preventDefault();
    setAuthError("");

    if (authMode === "register" && !authName.trim()) {
      setAuthError("Please enter your name.");
      return;
    }

    if (authPassword.length < 8) {
      setAuthError("Password must contain at least 8 characters.");
      return;
    }

    setAuthLoading(true);

    try {
      const endpoint =
        authMode === "register" ? "/auth/register" : "/auth/login";

      const body =
        authMode === "register"
          ? {
              name: authName.trim(),
              email: authEmail.trim(),
              password: authPassword,
            }
          : {
              email: authEmail.trim(),
              password: authPassword,
            };

      const response = await fetch(`${API_URL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Authentication failed.");
      }

      if (!data.access_token) {
        throw new Error("The server did not return an access token.");
      }

      // Save login session based on Remember Me
if (rememberMe) {
  localStorage.setItem("learnmate_token", data.access_token);
  sessionStorage.removeItem("learnmate_token");
} else {
  sessionStorage.setItem("learnmate_token", data.access_token);
  localStorage.removeItem("learnmate_token");
}

      setToken(data.access_token);
      setUser(data.user || null);
      setAuthPassword("");
      setAuthError("");
      setResetMessage("");
    } catch (error) {
      setAuthError(error.message);
    } finally {
      setAuthLoading(false);
    }
  };

  // ======================================
  // FORGOT PASSWORD
  // ======================================

  const handleForgotPassword = async (e) => {
    if (e) e.preventDefault();

    setAuthError("");
    setResetMessage("");

    if (!authEmail.trim()) {
      setAuthError("Please enter your registered email.");
      return;
    }

    setResetLoading(true);

    try {
      const response = await fetch(`${API_URL}/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: authEmail.trim() }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Unable to send verification code."
        );
      }

      setAuthMode("forgot-otp");
      setResetMessage(
        "If your account exists, a verification code has been sent to your email."
      );
      setResetOTP("");
      setResetPassword("");
      setConfirmResetPassword("");
    } catch (error) {
      setAuthError(error.message);
    } finally {
      setResetLoading(false);
    }
  };

  const handleVerifyOTP = (e) => {
    e.preventDefault();
    setAuthError("");
    setResetMessage("");

    if (!/^\d{6}$/.test(resetOTP)) {
      setAuthError("Please enter a valid 6-digit code.");
      return;
    }

    setAuthMode("forgot-reset");
    setResetMessage("Code entered. Now create your new password.");
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setAuthError("");
    setResetMessage("");

    if (!/^\d{6}$/.test(resetOTP)) {
      setAuthError("Please enter a valid 6-digit verification code.");
      setAuthMode("forgot-otp");
      return;
    }

    if (resetPassword.length < 8) {
      setAuthError("Password must contain at least 8 characters.");
      return;
    }

    if (resetPassword !== confirmResetPassword) {
      setAuthError("Passwords do not match.");
      return;
    }

    setResetLoading(true);

    try {
      const response = await fetch(`${API_URL}/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: authEmail.trim(),
          code: resetOTP,
          new_password: resetPassword,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to reset password.");
      }

      setAuthMode("login");
      setAuthPassword("");
      setResetPassword("");
      setConfirmResetPassword("");
      setResetOTP("");
      setResetMessage(
        "Password changed successfully! Please sign in with your new password."
      );
      setAuthError("");
    } catch (error) {
      setAuthError(error.message);
    } finally {
      setResetLoading(false);
    }
  };

  // ======================================
  // LOGOUT
  // ======================================

const handleLogout = () => {
  stopVoiceInput();

  // Remove saved login token
  localStorage.removeItem("learnmate_token");
  sessionStorage.removeItem("learnmate_token");

  // Clear user information
  setToken("");
  setUser(null);

  // Clear chat data
  setChats([]);
  setCurrentChatId(null);
  setChatMessages([]);

  // Clear question and answer
  setQuestion("");
  setAnswer("");
  setSelectedImage(null);

  // Clear roadmap data
  setRoadmap(null);
  setRoadmapCompletedItems([]);
  setCurrentRoadmapStep(0);

  // Clear quiz data
  setQuiz([]);
  setQuizFinished(false);
  setQuizAnswers([]);

  // Clear password fields
  setCurrentPassword("");
  setNewPassword("");
  setConfirmNewPassword("");
  setChangePasswordMessage("");
  setChangePasswordError("");

  // Return to login screen
  setAuthMode("login");
  setAuthPassword("");
  setAuthError("");

  setActivePage("home");
};

  // ======================================
  // PART 2: CHAT FUNCTIONS
  // ======================================

  const handleNewChat = () => {
    stopVoiceInput();

    setCurrentChatId(null);
    setChatMessages([]);
    setQuestion("");
    setAnswer("");
    setSelectedImage(null);
    setImageError("");
    setChatError("");
    setSpeechError("");

    if (galleryInputRef.current) {
      galleryInputRef.current.value = "";
    }

    if (cameraInputRef.current) {
      cameraInputRef.current.value = "";
    }

    navigateToPage("doubt");
  };

  const handleOpenChat = async (chatId) => {
    setChatError("");

    try {
      const response = await fetch(`${API_URL}/chats/${chatId}`, {
        headers: authHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to open conversation.");
      }

      setCurrentChatId(chatId);
      setChatMessages(data.messages || []);
      setQuestion("");
      setAnswer("");
      setSelectedImage(null);
      setImageError("");
            navigateToPage("doubt");
    } catch (error) {
      setChatError(error.message);
    }
  };

  const handleDeleteChat = async (chatId) => {
    if (!window.confirm("Are you sure you want to delete this conversation?")) {
      return;
    }

    try {
      const response = await fetch(`${API_URL}/chats/${chatId}`, {
        method: "DELETE",
        headers: authHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to delete conversation.");
      }

      setChats((previous) =>
        previous.filter((chat) => chat.id !== chatId)
      );

      if (currentChatId === chatId) {
        setCurrentChatId(null);
        setChatMessages([]);
        setQuestion("");
        setAnswer("");
        setSelectedImage(null);
        setImageError("");

        if (galleryInputRef.current) {
          galleryInputRef.current.value = "";
        }

        if (cameraInputRef.current) {
          cameraInputRef.current.value = "";
        }
      }

      setChatError("");
    } catch (error) {
      setChatError(error.message);
    }
  };

  const handleClearAllChats = async () => {
    if (!chats.length) return;

    if (
      !window.confirm(
        "Are you sure you want to permanently delete ALL your chat history? This cannot be undone."
      )
    ) {
      return;
    }

    try {
      const response = await fetch(`${API_URL}/chats`, {
        method: "DELETE",
        headers: authHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to clear chat history.");
      }

      setChats([]);
      setCurrentChatId(null);
      setChatMessages([]);
      setQuestion("");
      setAnswer("");
      setSelectedImage(null);
      setImageError("");
      setChatError("");

      if (galleryInputRef.current) {
        galleryInputRef.current.value = "";
      }

      if (cameraInputRef.current) {
        cameraInputRef.current.value = "";
      }
    } catch (error) {
      setChatError(error.message);
    }
  };

  // ======================================
  // ASK AI / IMAGE DOUBT SOLVER
  // ======================================

  const handleAsk = async (e) => {
    e.preventDefault();

    if ((!question.trim() && !selectedImage) || loading) return;

    const studentQuestion =
      question.trim() || "Please explain the attached image.";
      const intent = detectChatIntent(studentQuestion);

    const imageToSend = selectedImage;

    setQuestion("");
    setAnswer("");
    setChatError("");
    setImageError("");
    setLoading(true);

    try {
      let chatId = currentChatId;

      if (!chatId) {
        const createResponse = await fetch(`${API_URL}/chats`, {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({
            title: studentQuestion.slice(0, 55),
          }),
        });

        const createData = await createResponse.json();

        if (!createResponse.ok) {
          throw new Error(
            createData.detail || "Unable to create conversation."
          );
        }

        chatId = createData.chat_id;

        if (!chatId) {
          throw new Error("The server did not return a chat ID.");
        }

        setCurrentChatId(chatId);
      } 
        
      // Handle quiz requests directly inside New Chat
      if (intent.type === "quiz") {
        if (!intent.topic) {
          setChatMessages((previous) => [
            ...previous,
            { role: "user", content: studentQuestion },
            {
              role: "assistant",
              content: "Which topic would you like the quiz to cover?",
            },
          ]);
          return;
        }

        const quizResponse = await fetch(`${API_URL}/quiz`, {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({
            topic: intent.topic,
            num_questions: intent.count,
          }),
        });

        const quizData = await quizResponse.json();

        if (!quizResponse.ok) {
          throw new Error(
            quizData.detail || "Unable to generate your quiz."
          );
        }

        setChatMessages((previous) => [
          ...previous,
          { role: "user", content: studentQuestion },
          {
            role: "assistant",
            content: "Your interactive quiz is ready!",
            type: "quiz",
            quizData,
          },
        ]);

        recordLearningActivity();
        setSelectedImage(null);

        await refreshLearningData();
        return;
      }


      // Handle roadmap requests directly inside New Chat
      if (intent.type === "roadmap") {
        if (!intent.topic) {
          setChatMessages((previous) => [
            ...previous,
            { role: "user", content: studentQuestion },
            {
              role: "assistant",
              content: "Which subject would you like a learning roadmap for?",
            },
          ]);
          return;
        }

        const roadmapResponse = await fetch(`${API_URL}/roadmap`, {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({
            topic: intent.topic,
            duration: intent.duration,
            skill_level: "Beginner",
          }),
        });

        const roadmapData = await roadmapResponse.json();

        if (!roadmapResponse.ok) {
          throw new Error(
            roadmapData.detail || "Unable to generate your roadmap."
          );
        }

        setChatMessages((previous) => [
          ...previous,
          { role: "user", content: studentQuestion },
          {
            role: "assistant",
            content: "Your learning roadmap is ready!",
            type: "roadmap",
            roadmapData,
          },
        ]);

        recordLearningActivity();
        await refreshLearningData();
        return;
      }



      const response = await fetch(
        `${API_URL}/chats/${chatId}/messages`,
        {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({
            message: studentQuestion,
            image_base64: imageToSend?.base64 || null,
            image_mime_type: imageToSend?.mimeType || null,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to get an answer.");
      }

     const aiAnswer = data.answer || "No answer received.";

setAnswer(aiAnswer);
recordLearningActivity();

setChatMessages((previous) => [
        ...previous,
        {
          role: "user",
          content:
            studentQuestion +
            (imageToSend ? "\n\n📷 [Image attached]" : ""),
        },
        { role: "assistant", content: aiAnswer },
      ]);

      setSelectedImage(null);

      if (galleryInputRef.current) {
        galleryInputRef.current.value = "";
      }

      if (cameraInputRef.current) {
        cameraInputRef.current.value = "";
      }

      const historyResponse = await fetch(`${API_URL}/chats`, {
        headers: authHeaders(),
      });

      if (historyResponse.ok) {
        const historyData = await historyResponse.json();
        setChats(Array.isArray(historyData) ? historyData : []);
      }
    } catch (error) {
      setChatError(error.message);
      setQuestion(studentQuestion);
    } finally {
      setLoading(false);
    }
  };

  // ======================================
  // QUIZ GENERATOR
  // ======================================

  const handleGenerateQuiz = async (e) => {
    e.preventDefault();

    if (!topic.trim()) {
      setQuizError("Please enter a topic.");
      return;
    }

    if (!token) {
      setQuizError("Please sign in to generate a quiz.");
      return;
    }

    setQuizLoading(true);
    setQuizError("");
    setQuiz([]);
    setQuizFinished(false);
    setCurrentIndex(0);
    setSelectedAnswer("");
    setScore(0);
    setQuizId(null);
    setQuizAnswers([]);

    try {
      const response = await fetch(`${API_URL}/quiz`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          topic: topic.trim(),
          num_questions: Number(numQuestions),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to generate quiz.");
      }

      const questions = Array.isArray(data)
        ? data
        : data.questions || data.quiz || [];

      if (!Array.isArray(questions) || !questions.length) {
        throw new Error("No quiz questions received.");
      }

      setQuiz(questions);
      setQuizId(data.quiz_id || data.id || null);
    } catch (error) {
      setQuizError(error.message);
    } finally {
      setQuizLoading(false);
    }
  };

  const getCorrectAnswer = (questionItem) => {
    if (!questionItem) return null;

    return (
      questionItem.correct_answer ??
      questionItem.answer ??
      questionItem.correctAnswer ??
      questionItem.correct_option ??
      questionItem.correct ??
      null
    );
  };

  const currentQuestion = quiz[currentIndex] || null;

  const getOptionText = (option) => {
    if (typeof option === "string") return option;

    return (
      option?.text ??
      option?.option ??
      option?.label ??
      option?.value ??
      ""
    );
  };

  const isAnswerCorrect = (
    selected,
    correct,
    option,
    options = []
  ) => {
    if (correct === undefined || correct === null) return false;

    const selectedText = String(selected).trim().toLowerCase();
    const correctText = String(correct).trim().toLowerCase();
    const optionText = String(getOptionText(option))
      .trim()
      .toLowerCase();

    if (
      selectedText === correctText ||
      optionText === correctText
    ) {
      return true;
    }

    const letterMatch = correctText.match(/^([a-d])[\).]?$/i);

    if (letterMatch) {
      const correctIndex =
        letterMatch[1].toUpperCase().charCodeAt(0) - 65;

      const correctOption = options[correctIndex];

      if (
        correctOption !== undefined &&
        String(getOptionText(correctOption)).trim().toLowerCase() ===
          selectedText
      ) {
        return true;
      }

      if (
        option?.value &&
        String(option.value).trim().toLowerCase() === correctText
      ) {
        return true;
      }
    }

    if (/^\d+$/.test(correctText)) {
      const correctIndex = Number(correctText);

      if (
        options[correctIndex] !== undefined &&
        String(getOptionText(options[correctIndex]))
          .trim()
          .toLowerCase() === selectedText
      ) {
        return true;
      }

      if (
        options[correctIndex - 1] !== undefined &&
        String(getOptionText(options[correctIndex - 1]))
          .trim()
          .toLowerCase() === selectedText
      ) {
        return true;
      }
    }

    if (
      option &&
      typeof option === "object" &&
      option.value !== undefined &&
      String(option.value).trim().toLowerCase() === correctText
    ) {
      return true;
    }

    return false;
  };

  const handleAnswer = (option) => {
    if (selectedAnswer || !currentQuestion) return;

    setSelectedAnswer(option);

    const correct = getCorrectAnswer(currentQuestion);
    const options = Array.isArray(currentQuestion.options)
      ? currentQuestion.options
      : [];

    const selectedOption = options.find(
      (item) =>
        String(getOptionText(item)).trim().toLowerCase() ===
        String(option).trim().toLowerCase()
    );

    const correctResult = isAnswerCorrect(
      option,
      correct,
      selectedOption,
      options
    );

    if (correctResult) {
      setScore((previous) => previous + 1);
    }

    setQuizAnswers((previous) => [
      ...previous,
      {
        question: currentQuestion.question,
        selected_answer: option,
        correct_answer: String(correct ?? ""),
        is_correct: correctResult,
        explanation:
          currentQuestion.explanation ||
          currentQuestion.explain ||
          "Review this concept and try again.",
      },
    ]);
  };

  const handleNextQuestion = async () => {
    if (!selectedAnswer) return;

    if (currentIndex < quiz.length - 1) {
      setCurrentIndex((previous) => previous + 1);
      setSelectedAnswer("");
      return;
    }

    setQuizFinished(true);
    recordLearningActivity();

    if (!quizId || quizSaving) return;

    setQuizSaving(true);
    setQuizError("");

    try {
      const response = await fetch(
        `${API_URL}/quiz/history/${quizId}/complete`,
        {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({
            answers: quizAnswers,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to save quiz results.");
      }

      await refreshLearningData();
    } catch (error) {
      setQuizError(
        `Quiz finished, but saving the result failed: ${error.message}`
      );
    } finally {
      setQuizSaving(false);
    }
  };

  // ======================================
  // ROADMAP GENERATOR
  // ======================================

  const handleGenerateRoadmap = async (e) => {
    e.preventDefault();

    if (!roadmapTopic.trim()) {
      setRoadmapError("Please enter a learning topic.");
      return;
    }

    if (!token) {
      setRoadmapError("Please sign in to generate a roadmap.");
      return;
    }

    setRoadmapLoading(true);
    setRoadmapError("");
    setRoadmap(null);
    setRoadmapCompletedItems([]);
    setCurrentRoadmapStep(0);

    try {
      const response = await fetch(`${API_URL}/roadmap`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          topic: roadmapTopic.trim(),
          duration: Number(duration),
          skill_level: skillLevel,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to generate roadmap.");
      }

      setRoadmap({
        ...data,
        roadmap_id: data.roadmap_id || data.id,
      });

      setRoadmapCompletedItems([]);
      setCurrentRoadmapStep(0);

      await refreshLearningData();
    } catch (error) {
      setRoadmapError(error.message);
    } finally {
      setRoadmapLoading(false);
    }
  };

  // ======================================
  // QUIZ ANSWER DISPLAY
  // ======================================

  const correctAnswer = currentQuestion
    ? getCorrectAnswer(currentQuestion)
    : null;

  const selectedOption = currentQuestion
    ? (Array.isArray(currentQuestion.options)
        ? currentQuestion.options
        : []
      ).find(
        (option) =>
          String(getOptionText(option)).trim().toLowerCase() ===
          String(selectedAnswer).trim().toLowerCase()
      )
    : null;

  const answerIsCorrect =
    Boolean(selectedAnswer) &&
    Boolean(currentQuestion) &&
    isAnswerCorrect(
      selectedAnswer,
      correctAnswer,
      selectedOption,
      Array.isArray(currentQuestion?.options)
        ? currentQuestion.options
        : []
    );

  // ======================================
  // ROADMAP PROGRESS CALCULATIONS
  // ======================================

  const roadmapSteps = getRoadmapSteps(roadmap);

  const completedRoadmapStepCount = roadmapSteps.filter((step) =>
    roadmapCompletedItems.includes(step.key)
  ).length;

  const activeRoadmapStep = roadmapSteps[currentRoadmapStep];

  const roadmapProgress =
    roadmapSteps.length > 0
      ? Math.round(
          (completedRoadmapStepCount / roadmapSteps.length) * 100
        )
      : 0;


  // ======================================
  // LOGIN / REGISTER / PASSWORD RECOVERY
  // ======================================

  if (!user) {
    return (
      <div className="auth-screen">
        <div className="auth-box">
          <h1>AI LearnMate</h1>

          <p className="auth-subtitle">
            Your Personal AI Learning Assistant
          </p>

          {authMode === "login" && (
            <>
              <h2>Welcome Back!</h2>

              <p className="auth-description">
                Sign in to continue your learning journey.
              </p>
                            <form onSubmit={handleAuthentication}>
                <input
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="Email address"
                  autoComplete="username"
                  required
                />
                <div className="remember-me">
  <label>
    <input
      type="checkbox"
      name="rememberMe"
      checked={rememberMe}
      onChange={(e) => setRememberMe(e.target.checked)}
    />
    Remember me
  </label>
</div>

                <div className="password-field">
                  <input
                    type={showAuthPassword ? "text" : "password"}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="Password"
                    autoComplete="current-password"
                    required
                  />

                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() =>
                      setShowAuthPassword((previous) => !previous)
                    }
                    aria-label={
                      showAuthPassword ? "Hide password" : "Show password"
                    }
                  >
                    {showAuthPassword ? "🙈" : "👁️"}
                  </button>
                </div>

                <div className="forgot-password-link">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode("forgot-email");
                      setAuthError("");
                      setResetMessage("");
                    }}
                  >
                    Forgot Password?
                  </button>
                </div>

                {authError && (
                  <p className="auth-error">{authError}</p>
                )}

                {resetMessage && (
                  <p className="reset-success">{resetMessage}</p>
                )}

                <button type="submit" disabled={authLoading}>
                  {authLoading ? "Please wait..." : "Sign In"}
                </button>
              </form>
                            <div className="auth-divider">
                <span>OR</span>
              </div>

              <div className="google-login-container">
                <GoogleLogin
                  onSuccess={handleGoogleCredential}
                  onError={() => {
                    setAuthError("Google sign-in failed. Please try again.");
                  }}
                  theme="outline"
                  size="large"
                  text="signin_with"
                  shape="rectangular"
                  width="300"
                />
              </div>

             
<div className="auth-switch">
  Don't have an account?{" "}
  <button
    type="button"
    onClick={() => {
      setAuthMode("register");
      setAuthError("");
      setResetMessage("");
    }}
  >
    Sign Up
  </button>
</div>
</>
)}


          {authMode === "register" && (
            <>
              <h2>Create Your Account</h2>

              <p className="auth-description">
                Create an account to save your learning conversations.
              </p>

              <form onSubmit={handleAuthentication}>
                <input
                  type="text"
                  value={authName}
                  onChange={(e) => setAuthName(e.target.value)}
                  placeholder="Your name"
                  autoComplete="name"
                  required
                />

                <input
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="Email address"
                  autoComplete="email"
                  required
                />

                <input
                  type="password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Password (minimum 8 characters)"
                  autoComplete="new-password"
                  minLength="8"
                  required
                />

                {authError && (
                  <p className="auth-error">{authError}</p>
                )}

                <button type="submit" disabled={authLoading}>
                  {authLoading ? "Please wait..." : "Create Account"}
                </button>
              </form>

              <div className="auth-divider">
                <span>OR CONTINUE WITH</span>
              </div>

              <div className="google-login-container">
                <GoogleLogin
                  onSuccess={handleGoogleCredential}
                  onError={() => {
                    setAuthError("Google login failed. Please try again.");
                  }}
                  theme="outline"
                  size="large"
                  text="continue_with"
                  shape="rectangular"
                  width="100%"
                />
              </div>

              <div className="auth-switch">
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("login");
                    setAuthError("");
                  }}
                >
                  Sign In
                </button>
              </div>
            </>
          )}

          {authMode === "forgot-email" && (
            <>
              <h2>Forgot Password?</h2>

              <p className="auth-description">
                Enter your registered email address. We'll send you a
                6-digit verification code.
              </p>

              <form onSubmit={handleForgotPassword}>
                <input
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="Registered email address"
                  autoComplete="email"
                  required
                />

                {authError && (
                  <p className="auth-error">{authError}</p>
                )}

                {resetMessage && (
                  <p className="reset-success">{resetMessage}</p>
                )}

                <button type="submit" disabled={resetLoading}>
                  {resetLoading
                    ? "Sending Code..."
                    : "Send Verification Code"}
                </button>
              </form>
              <div className="auth-switch">
  <button
    type="button"
    disabled={securityLoading}
    onClick={handleStartSecurityRecovery}
  >
    {securityLoading
      ? "Loading..."
      : "Recover using Security Questions"}
  </button>
</div>

              <div className="auth-divider">
                <span>OR CONTINUE WITH</span>
              </div>

              <div className="google-login-container">
                <GoogleLogin
                  onSuccess={handleGoogleCredential}
                  onError={() => {
                    setAuthError("Google login failed. Please try again.");
                  }}
                  theme="outline"
                  size="large"
                  text="continue_with"
                  shape="rectangular"
                  width="100%"
                />
              </div>

              <div className="auth-switch">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("login");
                    setAuthError("");
                    setResetMessage("");
                  }}
                >
                  ← Back to Login
                </button>
              </div>
            </>
          )}

          {authMode === "forgot-otp" && (
            <>
              <h2>Verify Your Email</h2>

              <p className="auth-description">
                Enter the 6-digit verification code sent to your email.
                The code expires in 10 minutes.
              </p>

              <form onSubmit={handleVerifyOTP}>
                <input
                  type="text"
                  value={resetOTP}
                  onChange={(e) =>
                    setResetOTP(
                      e.target.value.replace(/\D/g, "").slice(0, 6)
                    )
                  }
                  placeholder="Enter 6-digit OTP"
                  inputMode="numeric"
                  maxLength="6"
                  required
                />

                {authError && (
                  <p className="auth-error">{authError}</p>
                )}

                {resetMessage && (
                  <p className="reset-success">{resetMessage}</p>
                )}

                <button type="submit">Continue</button>
              </form>

              <div className="auth-switch">
                <button
                  type="button"
                  disabled={resetLoading}
                  onClick={() => handleForgotPassword()}
                >
                  Resend Verification Code
                </button>
              </div>

              <div className="auth-switch">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("login");
                    setAuthError("");
                    setResetMessage("");
                    setResetOTP("");
                  }}
                >
                  ← Back to Login
                </button>
              </div>
            </>
          )}

          {authMode === "forgot-reset" && (
            <>
              <h2>Create New Password</h2>

              <p className="auth-description">
                Enter your new password. Your verification code will be
                checked when you submit this form.
              </p>

              <form onSubmit={handleResetPassword}>
                <input
                  type="password"
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="New password (minimum 8 characters)"
                  autoComplete="new-password"
                  minLength="8"
                  required
                />

                <input
                  type="password"
                  value={confirmResetPassword}
                  onChange={(e) =>
                    setConfirmResetPassword(e.target.value)
                  }
                  placeholder="Confirm new password"
                  autoComplete="new-password"
                  minLength="8"
                  required
                />

                {authError && (
                  <p className="auth-error">{authError}</p>
                )}

                {resetMessage && (
                  <p className="reset-success">{resetMessage}</p>
                )}

                <button type="submit" disabled={resetLoading}>
                  {resetLoading
                    ? "Updating Password..."
                    : "Reset Password"}
                </button>
              </form>

              <div className="auth-switch">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("forgot-otp");
                    setAuthError("");
                    setResetMessage("");
                  }}
                >
                  ← Back to Verification Code
                </button>
              </div>
            </>
          )}

          {/* SECURITY QUESTIONS */}
          {authMode === "security-questions" && (
            <>
              <h2>Security Questions</h2>

              <p className="auth-description">
                Answer both questions to verify your account.
              </p>

              <form onSubmit={handleSecurityRecovery}>
                {securityQuestions.map((question, index) => (
                  <div key={question.id}>
                    <p>{question.question}</p>

                    <input
                      type="text"
                      value={securityAnswers[index]}
                      onChange={(e) => {
                        const updated = [...securityAnswers];
                        updated[index] = e.target.value;
                        setSecurityAnswers(updated);
                      }}
                      placeholder="Enter your answer"
                      required
                    />
                  </div>
                ))}

                {authError && (
                  <p className="auth-error">{authError}</p>
                )}

                <button type="submit" disabled={securityLoading}>
                  {securityLoading ? "Verifying..." : "Verify Answers"}
                </button>
              </form>

              <div className="auth-switch">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("forgot-email");
                    setAuthError("");
                    setResetMessage("");
                  }}
                >
                  ← Back
                </button>
              </div>
            </>
          )}

          {/* SECURITY PASSWORD RESET */}
          {authMode === "security-reset" && (
            <>
              <h2>Create New Password</h2>

              <p className="auth-description">
                Security verification successful. Enter your new password.
              </p>

              <form onSubmit={handleSecurityResetPassword}>
                <input
                  type="password"
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="New password (minimum 8 characters)"
                  autoComplete="new-password"
                  minLength="8"
                  required
                />

                <input
                  type="password"
                  value={confirmResetPassword}
                  onChange={(e) =>
                    setConfirmResetPassword(e.target.value)
                  }
                  placeholder="Confirm new password"
                  autoComplete="new-password"
                  minLength="8"
                  required
                />

                {authError && (
                  <p className="auth-error">{authError}</p>
                )}

                {resetMessage && (
                  <p className="reset-success">{resetMessage}</p>
                )}

                <button type="submit" disabled={securityLoading}>
                  {securityLoading ? "Updating..." : "Update Password"}
                </button>
              </form>
            </>
          )}

        </div>
      </div>
    );
  }
  const handleSetupSecurityQuestions = async (e) => {
    e.preventDefault();

    setSetupSecurityError("");
    setSetupSecurityMessage("");

    if (setupQuestion1 === setupQuestion2) {
      setSetupSecurityError("Please select two different questions.");
      return;
    }

    setSetupSecurityLoading(true);

    try {
      const savedToken =
        localStorage.getItem("learnmate_token") ||
        sessionStorage.getItem("learnmate_token");
      const response = await fetch(
        `${API_URL}/auth/security-questions/setup`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${savedToken}`,
          },
          body: JSON.stringify({
            question_1: setupQuestion1,
            answer_1: setupAnswer1,
            question_2: setupQuestion2,
            answer_2: setupAnswer2,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to save security questions.");
      }

      setSetupSecurityMessage("Security questions saved successfully.");
      setSetupAnswer1("");
      setSetupAnswer2("");
    } catch (error) {
      setSetupSecurityError(error.message);
    } finally {
      setSetupSecurityLoading(false);
    }
  };

  // ======================================
  // MAIN DASHBOARD
  // ======================================

  return (
    <div className="dashboard">
      <header className="header">
        <div className="header-brand">
          <button
            type="button"
            className="history-toggle"
            onClick={() => setSidebarOpen((previous) => !previous)}
            aria-label="Toggle navigation sidebar"
          >
            ☰
          </button>

          <h1>AI LearnMate</h1>
        </div>

        <span>Your Personal AI Learning Assistant</span>
      </header>

      <div
        className={`app-layout ${
          sidebarOpen ? "sidebar-expanded" : "sidebar-collapsed"
        }`}
      >
        <aside className={`app-sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
          <div className="sidebar-brand">
            <div className="sidebar-brand-icon">A</div>
            <div>
              <strong>AI LearnMate</strong>
              <small>SMART LEARNING PLATFORM</small>
            </div>
          </div>

          <button
            type="button"
            className="sidebar-item new-chat-button"
            onClick={handleNewChat}
          >
            + <span>New Chat</span>
          </button>

          <div className="sidebar-divider" />

          <p className="sidebar-section-label">WORKSPACE</p>

          <button
            type="button"
            onClick={() => navigateToPage("home")}
            className={
              activePage === "home"
                ? "sidebar-item active"
                : "sidebar-item"
            }
          >
            ⌂ <span>Home</span>
          </button>

          <button
            type="button"
            onClick={() => navigateToPage("dashboard")}
            className={
              activePage === "dashboard"
                ? "sidebar-item active"
                : "sidebar-item"
            }
          >
            ▦ <span>Dashboard</span>
          </button>

          <p className="sidebar-section-label">LEARNING TOOLS</p>

          <button
            type="button"
            onClick={() => navigateToPage("quiz")}
                className={activePage === "quiz" ? "sidebar-item active" : "sidebar-item"}>
    ◈ <span>Quiz Generator</span>
  </button>

  <button type="button" onClick={() => navigateToPage("quiz-history")}
    className={activePage === "quiz-history" ? "sidebar-item active" : "sidebar-item"}>
    ▤ <span>Quiz History</span>
  </button>

  <button type="button" onClick={() => navigateToPage("roadmap")}
    className={activePage === "roadmap" ? "sidebar-item active" : "sidebar-item"}>
    ⌁ <span>Learning Roadmap</span>
  </button>

  <button type="button" onClick={() => navigateToPage("roadmap-history")}
    className={activePage === "roadmap-history" ? "sidebar-item active" : "sidebar-item"}>
    ▧ <span>Roadmap History</span>
  </button>

  <button type="button" onClick={() => navigateToPage("doubt")}
    className={activePage === "doubt" ? "sidebar-item active" : "sidebar-item"}>
    ◎ <span>AI Doubt Solver</span>
  </button>

  <button type="button" onClick={() => navigateToPage("progress")}
    className={activePage === "progress" ? "sidebar-item active" : "sidebar-item"}>
    ↗ <span>My Progress</span>
  </button>

  <div className="sidebar-divider" />

  <p className="sidebar-section-label">YOUR ACTIVITY</p>
  <h3 className="sidebar-history-heading">Recent Chats</h3>

  <div className="sidebar-chat-history">
    {chats.length === 0 ? (
      <p className="sidebar-empty">No conversations yet.</p>
    ) : (
      chats.map((chat) => (
        <div className="sidebar-chat-item" key={chat.id}>
          <button
            type="button"
            className={currentChatId === chat.id ? "sidebar-chat-link active" : "sidebar-chat-link"}
            onClick={() => handleOpenChat(chat.id)}
            title={chat.title}
          >
            💬 <span>{chat.title || "New Chat"}</span>
          </button>

          <button
            type="button"
            className="sidebar-chat-delete"
            onClick={() => handleDeleteChat(chat.id)}
            title="Delete conversation"
          >
            🗑️
          </button>
        </div>
      ))
    )}
  </div>

  <button
    type="button"
    className="sidebar-clear-history"
    onClick={handleClearAllChats}
    disabled={!chats.length}
  >
    ⌫ <span>Clear All History</span>
  </button>

  <div className="sidebar-divider" />

  <button type="button"
    onClick={() => {
      setChangePasswordMessage("");
      setChangePasswordError("");
      navigateToPage("settings");
    }}
    className={activePage === "settings" ? "sidebar-item active" : "sidebar-item"}>
    ⚙ <span>Settings</span>
  </button>

  <div className="sidebar-user">
    <div className="sidebar-user-avatar">
      {user?.name?.charAt(0)?.toUpperCase() || "U"}
    </div>
    <div className="sidebar-user-info">
      <strong>{user?.name}</strong>
      <span>{user?.email}</span>
    </div>
    <button type="button" onClick={handleLogout}>
      Sign Out
    </button>
  </div>
</aside>
        <main className="main app-main">
          {/* SETTINGS PAGE */}

          {activePage === "settings" && (
            <section className="card">
              <h2>⚙️ Account Settings</h2>
              <p>Update your account password securely.</p>

              <form onSubmit={handleChangePassword}>
                <label>Current Password</label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  autoComplete="current-password"
                  required
                />

                <label>New Password</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password (minimum 8 characters)"
                  autoComplete="new-password"
                  minLength="8"
                  required
                />

                <label>Confirm New Password</label>
                <input
                  type="password"
                  value={confirmNewPassword}
                  onChange={(e) =>
                    setConfirmNewPassword(e.target.value)
                  }
                  placeholder="Confirm your new password"
                  autoComplete="new-password"
                  minLength="8"
                  required
                />

                {changePasswordError && (
                  <p className="error">{changePasswordError}</p>
                )}

                {changePasswordMessage && (
                  <p className="reset-success">
                    ✓ {changePasswordMessage}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={changePasswordLoading}
                >
                  {changePasswordLoading
                    ? "Updating Password..."
                    : "🔒 Update Password"}
                </button>
              </form>
              <h3>Security Questions</h3>

<p>
  Set two security questions to recover your account if you forget your password.
</p>

<form onSubmit={handleSetupSecurityQuestions}>

  <label>First Security Question</label>

  <select
    value={setupQuestion1}
    onChange={(e) => setSetupQuestion1(e.target.value)}
    required
  >
    <option value="pet_name">What was the name of your first pet?</option>
    <option value="favourite_colour">What is your favourite colour?</option>
    <option value="first_school">What was the name of your first school?</option>
    <option value="favourite_teacher">Who was your favourite teacher?</option>
    <option value="birth_city">In which city were you born?</option>
  </select>

  <label>First Answer</label>

  <input
    type="text"
    value={setupAnswer1}
    onChange={(e) => setSetupAnswer1(e.target.value)}
    placeholder="Enter your first answer"
    minLength="2"
    required
  />

  <label>Second Security Question</label>

  <select
    value={setupQuestion2}
    onChange={(e) => setSetupQuestion2(e.target.value)}
    required
  >
    <option value="pet_name">What was the name of your first pet?</option>
    <option value="favourite_colour">What is your favourite colour?</option>
    <option value="first_school">What was the name of your first school?</option>
    <option value="favourite_teacher">Who was your favourite teacher?</option>
    <option value="birth_city">In which city were you born?</option>
  </select>

  <label>Second Answer</label>

  <input
    type="text"
    value={setupAnswer2}
    onChange={(e) => setSetupAnswer2(e.target.value)}
    placeholder="Enter your second answer"
    minLength="2"
    required
  />

  {setupSecurityError && (
    <p className="error">{setupSecurityError}</p>
  )}

  {setupSecurityMessage && (
    <p className="reset-success">{setupSecurityMessage}</p>
  )}

  <button type="submit" disabled={setupSecurityLoading}>
    {setupSecurityLoading
      ? "Saving..."
      : "Save Security Questions"}
  </button>

</form>
            </section>
          )}

          {/* PAGE BACK / FORWARD NAVIGATION */}
<div className="page-history-controls">
  <button
    type="button"
    onClick={goBack}
    disabled={historyIndex === 0}
    aria-label="Go to previous page"
  >
    ← Back
  </button>

  <button
    type="button"
    onClick={goForward}
    disabled={historyIndex === pageHistory.length - 1}
    aria-label="Go to next page"
  >
    Forward →
  </button>
</div>

          {/* HOME PAGE */}
          {activePage === "home" && (
            <section className="home-dashboard">
              <section className="home-hero">
                <div className="home-hero-copy">
                  <span className="home-eyebrow">YOUR PERSONAL LEARNING SPACE</span>
                  <h2>{greeting}, {user?.name?.split(" ")[0] || "there"}.</h2>
                  <p>
                    Build consistent study habits, understand difficult topics,
                    and make measurable progress with AI-LearnMate.
                  </p>
                  <div className="home-hero-actions">
                    <button
                      type="button"
                      className="primary-action"
                      onClick={() => navigateToPage("doubt")}
                    >
                      Start learning <span aria-hidden="true">→</span>
                    </button>
                    <span
                      className={`connection-pill ${
                        status === "Connected" ? "is-online" : "is-offline"
                      }`}
                    >
                      <span className="connection-dot" /> Backend {status}
                    </span>
                  </div>
                </div>
                <div className="home-hero-art" aria-hidden="true">
                  <div className="hero-orbit hero-orbit-one" />
                  <div className="hero-orbit hero-orbit-two" />
                  <div className="hero-symbol">A</div>
                  <span className="hero-art-label">LEARN · PRACTICE · GROW</span>
                </div>
              </section>
              
<section className="home-stats-grid" aria-label="Learning statistics">

  <article
    className="home-stat-card stat-violet"
    role="button"
    tabIndex={0}
    onClick={() => navigateToPage("quiz-history")}
    onKeyDown={(e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        navigateToPage("quiz-history");
      }
    }}
  >
    <span className="stat-icon" aria-hidden="true">▦</span>
    <div>
      <p>Total quizzes</p>
      <strong>{progressData?.total_quizzes ?? quizHistory.length}</strong>
    </div>
    <span className="stat-caption">Completed assessments</span>
  </article>

  <article
    className="home-stat-card stat-blue"
    role="button"
    tabIndex={0}
    onClick={() => navigateToPage("progress")}
    onKeyDown={(e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        navigateToPage("progress");
      }
    }}
  >
    <span className="stat-icon" aria-hidden="true">≡</span>
    <div>
      <p>Questions answered</p>
      <strong>{progressData?.total_questions ?? "—"}</strong>
    </div>
    <span className="stat-caption">Across your quizzes</span>
  </article>

  <article
    className="home-stat-card stat-green"
    role="button"
    tabIndex={0}
    onClick={() => navigateToPage("progress")}
    onKeyDown={(e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        navigateToPage("progress");
      }
    }}
  >
    <span className="stat-icon" aria-hidden="true">↗</span>
    <div>
      <p>Quiz accuracy</p>
      <strong>
        {progressData?.accuracy != null
          ? `${progressData.accuracy}%`
          : "—"}
      </strong>
    </div>
    <span className="stat-caption">Based on saved results</span>
  </article>

  <article
    className="home-stat-card stat-amber"
    role="button"
    tabIndex={0}
    onClick={() => navigateToPage("roadmap-history")}
    onKeyDown={(e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        navigateToPage("roadmap-history");
      }
    }}
  >
    <span className="stat-icon" aria-hidden="true">◇</span>
    <div>
      <p>Saved roadmaps</p>
      <strong>{roadmapHistory.length}</strong>
    </div>
    <span className="stat-caption">Personal learning paths</span>
  </article>

</section>



{/* ======================================
    AI PERFORMANCE ANALYSIS
====================================== */}
<section className="ai-performance-section">
  <div className="ai-performance-card">
    <div className="ai-performance-content">
      <span className="ai-performance-label">
        ✦ YOUR PERSONAL AI INSIGHT
      </span>

      <h2>AI Performance Analysis</h2>

      <p>
        Discover your learning strengths, identify improvement
        areas, and get a personalized study plan powered by AI.
      </p>

      <button
        type="button"
        className="ai-performance-button"
        onClick={() => {
  navigateToPage("performance-analysis");
  loadPerformanceAnalysis();
}}
      >
        Explore Analysis <span aria-hidden="true">→</span>
      </button>
    </div>

    <div className="ai-performance-icon" aria-hidden="true">
      ✧
    </div>
  </div>
</section>


{/* ======================================
    AI MISTAKE-TO-MASTERY
====================================== */}
<section className="mistake-mastery-section">
  <div className="mistake-mastery-card">
    <div className="mistake-mastery-content">
      <span className="mistake-mastery-label">
        ✦ YOUR PERSONAL AI IMPROVEMENT COACH
      </span>

      <h2>AI Mistake-to-Mastery</h2>

      <p>
        Turn your mistakes into progress. Understand difficult
        concepts, receive personalized guidance, and practice
        until you master them.
      </p>

      <button
        type="button"
        className="mistake-mastery-button"
        onClick={() => navigateToPage("mistake-to-mastery")}
      >
        Explore Mastery <span aria-hidden="true">→</span>
      </button>
    </div>

    <div className="mistake-mastery-icon" aria-hidden="true">
      ✦
    </div>
  </div>
</section>



{/* ======================================
    AI WHAT-IF SIMULATION LAB
====================================== */}
<section className="simulation-lab-section">
  <div className="simulation-lab-card">
    <div className="simulation-lab-content">
      <span className="simulation-lab-label">
        ✦ EXPERIMENT · EXPLORE · DISCOVER
      </span>

      <h2>AI What-If Simulation Lab</h2>

      <p>
        What happens when you change the variables?
        Experiment with different scenarios, explore possibilities,
        and understand concepts through interactive simulations.
      </p>

      <button
        type="button"
        className="simulation-lab-button"
        onClick={() => navigateToPage("simulation-lab")}
      >
        Explore Lab <span aria-hidden="true">→</span>
      </button>
    </div>

    <div className="simulation-lab-icon" aria-hidden="true">
      ⚛
    </div>
  </div>
</section>

{/* ======================================
    LEARNING STREAK AND WEEKLY PROGRESS
====================================== */}

<section className="learning-streak-panel">

  <div className="streak-panel-header">
    <div>
      <span className="streak-eyebrow">YOUR CONSISTENCY</span>
      <h3>🔥 Your Learning Streak</h3>
      <p>Every small step takes you closer to your goals.</p>
    </div>

    <div className="streak-flame">🔥</div>
  </div>

  <div className="streak-metrics">

    <div className="streak-metric-card">
      <span className="streak-metric-icon">🔥</span>
      <strong>{streakData.currentStreak}</strong>
      <span>Day streak</span>
      <small>
        {streakData.currentStreak === 0
          ? "Start your streak today!"
          : "Keep your momentum!"}
      </small>
    </div>

    <div className="streak-metric-card">
      <span className="streak-metric-icon">📅</span>
      <strong>{streakData.totalActiveDays}</strong>
      <span>Total active days</span>
      <small>Your learning journey</small>
    </div>

  </div>

  <div className="streak-weekly-section">

    <div className="streak-weekly-heading">
      <div>
        <h4>Your weekly activity</h4>
        <p>Your learning activity over the last 7 days.</p>
      </div>

      <span className="streak-weekly-badge">
        {streakData.weeklyActivity.filter(Boolean).length}/7 days
      </span>
    </div>

    <div className="streak-chart">

      {streakData.weeklyActivity.map((active, index) => {
        const date = new Date();
        date.setDate(date.getDate() - (6 - index));

        const dayName = date.toLocaleDateString("en-US", {
          weekday: "short",
        });

        return (
          <div className="streak-chart-day" key={index}>

            <div className="streak-chart-track">
              <div
                className={
                  active
                    ? "streak-chart-bar active"
                    : "streak-chart-bar"
                }
                style={{
                  height: active ? "100%" : "12%",
                }}
              />
            </div>

            <span>{dayName}</span>
            <small>{active ? "✓" : "—"}</small>

          </div>
        );
      })}

    </div>
  </div>

  <div className="streak-encouragement">
    ✨ Consistency matters more than perfection. Keep learning!
  </div>

</section>

              <div className="home-content-grid">
                <section className="home-panel study-flow-panel">
                  <div className="home-panel-heading">
                    <div>
                      <span className="panel-kicker">A CLEAR WAY FORWARD</span>
                      <h3>Your study flow</h3>
                      <p>Use these tools to structure your next study session.</p>
                    </div>
                    <span className="panel-heading-mark" aria-hidden="true">01</span>
                  </div>

                  <div className="study-flow-list">
                    <button
                      type="button"
                      className="study-flow-item"
                      onClick={() => navigateToPage("roadmap")}
                    >
                      <span className="flow-number">01</span>
                      <span className="flow-copy">
                        <strong>Set a learning goal</strong>
                        <small>Create a roadmap for a subject you want to master.</small>
                      </span>
                      <span className="flow-arrow" aria-hidden="true">→</span>
                    </button>

                    <button
                      type="button"
                      className="study-flow-item"
                      onClick={() => navigateToPage("quiz")}
                    >
                      <span className="flow-number">02</span>
                      <span className="flow-copy">
                        <strong>Practice what you learn</strong>
                        <small>Generate a quiz and check your understanding.</small>
                      </span>
                      <span className="flow-arrow" aria-hidden="true">→</span>
                    </button>

                    <button
                      type="button"
                      className="study-flow-item"
                      onClick={() => navigateToPage("doubt")}
                    >
                      <span className="flow-number">03</span>
                      <span className="flow-copy">
                        <strong>Resolve your doubts</strong>
                        <small>Ask the AI tutor for a clear, step-by-step explanation.</small>
                      </span>
                      <span className="flow-arrow" aria-hidden="true">→</span>
                    </button>
                  </div>
                </section>

                <section className="home-panel continue-panel">
                  <div className="home-panel-heading compact-heading">
                    <div>
                      <span className="panel-kicker">PICK UP WHERE YOU LEFT OFF</span>
                      <h3>Continue learning</h3>
                    </div>
                    <span className="continue-icon" aria-hidden="true">▶</span>
                  </div>

                  <div className="continue-course-art" aria-hidden="true">
                    <div className="course-art-core">AI</div>
                    <span className="course-art-ring ring-a" />
                    <span className="course-art-ring ring-b" />
                  </div>

                  <h4>
                    {roadmap?.title || roadmapHistory[0]?.topic || "Create your first learning roadmap"}
                  </h4>
                  <p className="continue-description">
                    {activeRoadmapStep?.item ||
                      (roadmap
                        ? "Your roadmap is ready. Continue with the next learning step."
                        : "Build a guided learning path and return to it whenever you need.")}
                  </p>
                  <div className="continue-progress-track">
                    <span
                      style={{
                        width: `${roadmap ? roadmapProgress : (progressData?.roadmap_progress || 0)}%`,
                      }}
                    />
                  </div>
                  <div className="continue-progress-meta">
                    <span>Roadmap progress</span>
                    <strong>
                      {roadmap
                        ? roadmapProgress
                        : (progressData?.roadmap_progress || 0)}%
                    </strong>
                  </div>
                  <button
                    type="button"
                    className="secondary-action continue-button"
                    onClick={() => {
                      if (roadmap) {
                        navigateToPage("interactive-learning");
                      } else if (roadmapHistory[0]) {
                        resumeRoadmap(roadmapHistory[0]);
                      } else {
                        navigateToPage("roadmap");
                      }
                    }}
                  >
                    {roadmap
                      ? "Resume roadmap"
                      : roadmapHistory[0]
                      ? "Resume saved roadmap"
                      : "Create a roadmap"}
                    <span aria-hidden="true">→</span>
                  </button>
                </section>
              </div>

              <div className="home-bottom-grid">
                <section className="home-panel quick-actions-panel">
                  <div className="home-panel-heading">
                    <div>
                      <span className="panel-kicker">YOUR WORKSPACE</span>
                      <h3>Quick actions</h3>
                    </div>
                  </div>
                  <div className="quick-actions-grid">
                    <button type="button" className="quick-action" onClick={() => navigateToPage("doubt")}>
                      <span className="quick-action-icon icon-violet">◎</span>
                      <span><strong>Ask AI Tutor</strong><small>Understand a topic</small></span>
                      <span className="quick-action-arrow">↗</span>
                    </button>
                    <button type="button" className="quick-action" onClick={() => navigateToPage("quiz")}>
                      <span className="quick-action-icon icon-blue">▤</span>
                      <span><strong>Create a quiz</strong><small>Test your knowledge</small></span>
                      <span className="quick-action-arrow">↗</span>
                    </button>
                    <button type="button" className="quick-action" onClick={() => navigateToPage("roadmap")}>
                      <span className="quick-action-icon icon-green">⌁</span>
                      <span><strong>Build a roadmap</strong><small>Plan your learning</small></span>
                      <span className="quick-action-arrow">↗</span>
                    </button>
                    <button type="button" className="quick-action" onClick={() => navigateToPage("progress")}>
                      <span className="quick-action-icon icon-amber">↗</span>
                      <span><strong>View progress</strong><small>Review performance</small></span>
                      <span className="quick-action-arrow">↗</span>
                    </button>
                  </div>
                </section>

                <section className="home-panel recent-quizzes-panel">
                  <div className="home-panel-heading">
                    <div>
                      <span className="panel-kicker">RECENT PERFORMANCE</span>
                      <h3>Recent quiz activity</h3>
                    </div>
                    <button
                      type="button"
                      className="text-action"
                      onClick={() => navigateToPage("quiz-history")}
                    >
                      View history →
                    </button>
                  </div>

                  {quizHistory.length > 0 ? (
                    <div className="recent-quiz-list">
                      {quizHistory.slice(0, 3).map((record, index) => {
                        const total = Number(record.total_questions) || 0;
                        const earned = Number(record.score) || 0;
                        const percentage = total > 0
                          ? Math.round((earned / total) * 100)
                          : 0;

                        return (
                          <div className="recent-quiz-row" key={record.id || index}>
                            <div className="recent-quiz-copy">
                              <strong>{record.topic || "Practice quiz"}</strong>
                              <small>{earned} of {total} correct</small>
                            </div>
                            <div className="recent-quiz-result">
                              <div className="mini-progress-track">
                                <span style={{ width: `${percentage}%` }} />
                              </div>
                              <strong>{percentage}%</strong>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="empty-activity-state">
                      <span className="empty-state-mark" aria-hidden="true">▤</span>
                      <p>Your quiz results will appear here after your first practice test.</p>
                      <button type="button" className="text-action" onClick={() => navigateToPage("quiz")}>
                        Create your first quiz →
                      </button>
                    </div>
                  )}
                </section>

                <section className="home-panel next-steps-panel">
                  <div className="home-panel-heading">
                    <div>
                      <span className="panel-kicker">RECOMMENDED NEXT STEP</span>
                      <h3>Keep your momentum</h3>
                    </div>
                  </div>
                  <p className="next-step-copy">
                    {roadmap
                      ? "Continue your current lesson, then check your understanding with a short quiz."
                      : "Choose a subject and create a roadmap to give your study sessions a clear direction."}
                  </p>
                  <button
                    type="button"
                    className="secondary-action full-width-action"
                    onClick={() => navigateToPage(roadmap ? "interactive-learning" : "roadmap")}
                  >
                    {roadmap ? "Continue current lesson" : "Create learning roadmap"}
                    <span aria-hidden="true">→</span>
                  </button>
                  <button
                    type="button"
                    className="plain-action"
                    onClick={() => navigateToPage("progress")}
                  >
                    Review my progress
                  </button>
                </section>
              </div>
            </section>
          )}

          {/* DASHBOARD AND PROGRESS */}
          {(activePage === "dashboard" || activePage === "progress") && (
            <section className="card" id="progress-section">
              <h2>📊 My Learning Progress</h2>
              <p>Track your quiz performance and roadmap completion.</p>

              {progressLoading ? (
                <p>Loading your learning progress...</p>
              ) : progressData ? (
                <>
                  <div className="cards">
                    <div className="card">
                      <h3>🎯 Total Quizzes</h3>
                      <h2>{progressData.total_quizzes || 0}</h2>
                    </div>

                    <div className="card">
                      <h3>📝 Questions Answered</h3>
                      <h2>{progressData.total_questions || 0}</h2>
                    </div>

                    <div className="card">
                      <h3>⭐ Quiz Accuracy</h3>
                      <h2>{progressData.accuracy || 0}%</h2>
                    </div>

                    <div className="card">
                      <h3>🗺️ Roadmap Progress</h3>
                      <h2>{progressData.roadmap_progress || 0}%</h2>
                    </div>
                  </div>

                  <div style={{ marginTop: "24px" }}>
                    <h3>💪 Strong Topics</h3>

                    {(progressData.strong_topics || []).length > 0 ? (
                      <ul>
                        {progressData.strong_topics.map((item, index) => (
                          <li key={index}>
                            🌟{" "}
                            {typeof item === "string"
                              ? item
                              : <>
                                  {item.topic}
                                  {item.accuracy != null &&
                                    ` — ${item.accuracy}% accuracy`}
                                </>}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p>
                        Complete some quizzes to discover your strong topics.
                      </p>
                    )}
                  </div>

                  <div style={{ marginTop: "20px" }}>
                    <h3>📚 Topics to Practise</h3>

                    {(progressData.weak_topics || []).length > 0 ? (
                      <ul>
                        {progressData.weak_topics.map((item, index) => (
                          <li key={index}>
                            📌{" "}
                            {typeof item === "string"
                              ? item
                              : <>
                                  {item.topic}
                                  {item.accuracy != null &&
                                    ` — ${item.accuracy}% accuracy`}
                                </>}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p>No weak topics identified yet. Keep practising!</p>
                    )}
                  </div>
                </>
              ) : (
                <p>Your learning progress will appear here.</p>
              )}

              {historyError && <p className="error">{historyError}</p>}

              <button type="button" onClick={refreshLearningData}>
                🔄 Refresh Progress
              </button>
            </section>
          )}

          {/* QUIZ HISTORY */}
          {activePage === "quiz-history" && (
            <section className="card" id="quiz-history-section">
              <div className="chat-section-heading">
                <div>
                  <h2>📜 My Quiz History</h2>
                  <p>Review your previous quizzes and answers.</p>
                </div>

                <button
                  type="button"
                  onClick={clearQuizHistory}
                  disabled={!quizHistory.length}
                >
                  🗑️ Clear All
                </button>
              </div>

              {quizHistoryLoading ? (
                <p>Loading quiz history...</p>
              ) : quizHistory.length === 0 ? (
                <p>You haven't completed any quizzes yet.</p>
              ) : (
                quizHistory.map((record) => {
                  let parsedAnswers = [];

                  try {
                    const answers =
                      record.answers ?? record.answers_json ?? [];

                    parsedAnswers =
                      typeof answers === "string"
                        ? JSON.parse(answers)
                        : answers;
                  } catch {
                    parsedAnswers = [];
                  }

                  return (
                    <div
                      key={record.id}
                      className="roadmap-week"
                      style={{ marginTop: "18px" }}
                    >
                      <div className="chat-section-heading">
                        <div>
                          <h3>🎯 {record.topic || "Quiz"}</h3>

                          <p>
                            Score: {record.score ?? 0} /{" "}
                            {record.total_questions ?? 0}
                          </p>

                          <p>
                            {record.created_at
                              ? new Date(record.created_at).toLocaleString()
                              : ""}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => deleteQuiz(record.id)}
                        >
                          🗑️ Delete
                        </button>
                      </div>

                      {Array.isArray(parsedAnswers) &&
                        parsedAnswers.length > 0 && (
                          <details style={{ marginTop: "12px" }}>
                            <summary style={{ cursor: "pointer" }}>
                              View your answers
                            </summary>

                            {parsedAnswers.map((answerItem, index) => (
                              <div
                                key={index}
                                style={{ marginTop: "14px" }}
                              >
                                <p>
                                  <strong>
                                    {index + 1}. {answerItem.question}
                                  </strong>
                                </p>

                                <p>
                                  Your answer:{" "}
                                  {answerItem.selected_answer || "Not answered"}
                                </p>

                                <p>
                                  Correct answer:{" "}
                                  {answerItem.correct_answer || "Not available"}
                                </p>

                                <p>
                                  {answerItem.is_correct
                                    ? "✅ Correct"
                                    : "❌ Incorrect"}
                                </p>

                                {answerItem.explanation && (
                                  <p>💡 {answerItem.explanation}</p>
                                )}
                              </div>
                            ))}
                          </details>
                        )}
                    </div>
                  );
                })
              )}
            </section>
          )}

          {/* ROADMAP HISTORY */}
          {activePage === "roadmap-history" && (
            <section className="card" id="roadmap-history-section">
              <div className="chat-section-heading">
                <div>
                  <h2>🗂️ My Roadmap History</h2>
                  <p>
                    Continue your previous learning plans whenever you want.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={clearRoadmapHistory}
                  disabled={!roadmapHistory.length}
                >
                  🗑️ Clear All
                </button>
              </div>

             {roadmapHistoryLoading ? (
  <p>Loading roadmap history...</p>
) : roadmapHistory.length === 0 ? (
  <p>Your saved roadmaps will appear here.</p>
) : (
  roadmapHistory.map((record) => {
    return (
      <div
        key={record.id}
        className="roadmap-week"
        style={{ marginTop: "18px" }}
      >
        <h3>🗺️ {record.title || record.topic}</h3>

        <p>Topic: {record.topic}</p>

        <p>
          Completed: {record.completed_count || 0} /{" "}
          {record.total_items || 0} learning items
        </p>

        <div
          style={{
            width: "100%",
            height: "12px",
            background: "#333",
            borderRadius: "20px",
            overflow: "hidden",
            margin: "12px 0",
          }}
        >
          <div
            style={{
              width: `${Math.min(
                100,
                Math.max(0, Number(record.progress_percent || 0))
              )}%`,
              height: "100%",
              background: "#c4f45d",
              borderRadius: "20px",
            }}
          />
        </div>

        <p>{record.progress_percent || 0}% completed</p>

        <div
          style={{
            display: "flex",
            gap: "10px",
            flexWrap: "wrap",
            marginTop: "14px",
          }}
        >
          <button
            type="button"
            onClick={() => resumeRoadmap(record)}
          >
            ▶ Resume Learning
          </button>

          <button
            type="button"
            onClick={() => deleteRoadmap(record.id)}
          >
            🗑️ Delete
          </button>
        </div>
      </div>
    );
  })
)}
            </section>
          )}


{/* ======================================
    AI MISTAKE-TO-MASTERY PAGE
====================================== */}
{activePage === "mistake-to-mastery" && (
  <section className="mistake-mastery-page">
    <div className="mistake-page-heading">
      <span className="mistake-mastery-label">
        ✦ YOUR PERSONAL AI IMPROVEMENT COACH
      </span>

      <h2>AI Mistake-to-Mastery</h2>

      <p>
        Understand your mistakes, strengthen difficult concepts,
        and turn every wrong answer into progress.
      </p>
    </div>

    {quizHistoryLoading ? (
      <p>Loading your learning history...</p>
    ) : (
      (() => {
        const mistakes = quizHistory.flatMap((quiz) =>
          (Array.isArray(quiz.answers) ? quiz.answers : [])
            .filter((answer) => answer?.is_correct === false)
            .map((answer, index) => ({
              ...answer,
              id: `${quiz.id}-${index}`,
              topic: quiz.topic || "General",
              date: quiz.completed_at || quiz.created_at,
            }))
        );

        const completedQuizzes = quizHistory.filter(
          (quiz) => quiz.completed
        ).length;

        return (
          <>
            <div className="mistake-overview-grid">
              <article className="mistake-overview-card">
                <span>Identified mistakes</span>
                <strong>{mistakes.length}</strong>
              </article>

              <article className="mistake-overview-card">
                <span>Quizzes reviewed</span>
                <strong>{completedQuizzes}</strong>
              </article>
            </div>

            <div className="mistake-history-heading">
              <h3>Your Learning Mistakes</h3>
              <p>Every mistake is an opportunity to improve.</p>
            </div>

            {mistakes.length === 0 ? (
              <div className="mistake-empty-state">
                <h3>No mistakes to review yet!</h3>
                <p>
                  Complete a quiz and your incorrect answers
                  will appear here for personalized learning.
                </p>
              </div>
            ) : (
              <div className="mistake-list">
                {mistakes.map((mistake) => (
                  <article
                    className="mistake-item-card"
                    key={mistake.id}
                  >
                    <span className="mistake-topic">
                      {mistake.topic}
                    </span>

                    <h4>{mistake.question}</h4>

                    <div className="mistake-answer">
                      <strong>Your answer</strong>
                      <p>{mistake.selected_answer || "Not recorded"}</p>
                    </div>

                    <div className="mastery-correct-answer">
                      <strong>Correct answer</strong>
                      <p>{mistake.correct_answer || "Not available"}</p>
                    </div>

                    <div className="mistake-explanation">
                      <strong>Explanation</strong>
                      <p>
                        {mistake.explanation ||
                          "Review this concept and keep practising."}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        );
      })()
    )}
  </section>
)}



{/* ======================================
    AI WHAT-IF SIMULATION LAB PAGE
====================================== */}
{activePage === "simulation-lab" && (
  <section className="simulation-page">

    <div className="simulation-page-hero">
      <span className="simulation-page-label">
        ✦ EXPERIMENT · EXPLORE · DISCOVER
      </span>

      <h2>AI What-If Simulation Lab</h2>

      <p>
        Change variables, experiment with different scenarios,
        and discover how the world works.
      </p>
    </div>

    <div className="simulation-subject-selector">
      <button
        type="button"
        className={simulationSubject === "physics" ? "simulation-subject active" : "simulation-subject"}
        onClick={() => setSimulationSubject("physics")}
      >
        ⚛ Physics
      </button>

      <button
        type="button"
        className={simulationSubject === "mathematics" ? "simulation-subject active" : "simulation-subject"}
        onClick={() => setSimulationSubject("mathematics")}
      >
        ∑ Mathematics
      </button>

      <button
        type="button"
        className={simulationSubject === "economics" ? "simulation-subject active" : "simulation-subject"}
        onClick={() => setSimulationSubject("economics")}
      >
        ◈ Economics
      </button>
    </div>

    {simulationSubject === "physics" && (
      <div className="simulation-workspace">
        <div className="simulation-controls">
          <h3>Newton's Second Law</h3>
          <p>Experiment with force and mass to observe acceleration.</p>

          <label>
            Force: <strong>{simulationForce} N</strong>
          </label>

          <input
            type="range"
            min="0"
            max="100"
            value={simulationForce}
            onChange={(e) => setSimulationForce(Number(e.target.value))}
          />

          <label>
            Mass: <strong>{simulationMass} kg</strong>
          </label>

          <input
            type="range"
            min="1"
            max="50"
            value={simulationMass}
            onChange={(e) => setSimulationMass(Number(e.target.value))}
          />

          <p className="simulation-formula">
            Formula: F = m × a
          </p>
        </div>

        <div className="simulation-result">
          <span>RESULTING ACCELERATION</span>

          <strong>
            {(simulationForce / simulationMass).toFixed(2)}
          </strong>

          <span>m/s²</span>

          <p>
            {simulationForce === 0
              ? "There is no applied force, so acceleration is zero."
              : `A force of ${simulationForce} N acting on ${simulationMass} kg produces ${(
                  simulationForce / simulationMass
                ).toFixed(2)} m/s² acceleration.`}
          </p>
        </div>
      </div>
    )}

    {simulationSubject === "mathematics" && (
      <div className="simulation-workspace">
        <div className="simulation-controls">
          <h3>Linear Equation Explorer</h3>
          <p>Change the slope, intercept, and x-value.</p>

          <label>
            Slope (m): <strong>{simulationSlope}</strong>
          </label>

          <input
            type="range"
            min="-10"
            max="10"
            value={simulationSlope}
            onChange={(e) => setSimulationSlope(Number(e.target.value))}
          />

          <label>
            Intercept (c): <strong>{simulationIntercept}</strong>
          </label>

          <input
            type="range"
            min="-20"
            max="20"
            value={simulationIntercept}
            onChange={(e) => setSimulationIntercept(Number(e.target.value))}
          />

          <label>
            X value: <strong>{simulationX}</strong>
          </label>

          <input
            type="range"
            min="-10"
            max="10"
            value={simulationX}
            onChange={(e) => setSimulationX(Number(e.target.value))}
          />

          <p className="simulation-formula">
            Formula: y = mx + c
          </p>
        </div>

        <div className="simulation-result">
          <span>CALCULATED OUTPUT</span>

          <strong>
            {simulationSlope * simulationX + simulationIntercept}
          </strong>

          <span>
            y = {simulationSlope} × {simulationX} + {simulationIntercept}
          </span>

          <p>
            Your selected values produce an output of{" "}
            {simulationSlope * simulationX + simulationIntercept}.
            Changing the slope changes the rate of the line.
          </p>
        </div>
      </div>
    )}

    {simulationSubject === "economics" && (
      <div className="simulation-workspace">
        <div className="simulation-controls">
          <h3>Price and Demand Explorer</h3>
          <p>
            Explore an illustrative linear demand model by changing
            the price and demand sensitivity.
          </p>

          <label>
            Product price: <strong>₹{simulationPrice}</strong>
          </label>

          <input
            type="range"
            min="0"
            max="100"
            value={simulationPrice}
            onChange={(e) => setSimulationPrice(Number(e.target.value))}
          />

          <label>
            Base demand: <strong>{simulationBaseDemand}</strong>
          </label>

          <input
            type="range"
            min="0"
            max="200"
            value={simulationBaseDemand}
            onChange={(e) => setSimulationBaseDemand(Number(e.target.value))}
          />

          <label>
            Price sensitivity: <strong>{simulationSensitivity}</strong>
          </label>

          <input
            type="range"
            min="0"
            max="5"
            step="0.5"
            value={simulationSensitivity}
            onChange={(e) => setSimulationSensitivity(Number(e.target.value))}
          />
        </div>

        <div className="simulation-result">
          <span>MODELED DEMAND</span>

          <strong>
            {Math.max(
              0,
              Math.round(
                simulationBaseDemand -
                simulationSensitivity * (simulationPrice - 40)
              )
            )}
          </strong>

          <span>Illustrative demand units</span>

          <p>
            In this simplified model, changing the price changes
            modeled demand according to your selected sensitivity.
            Actual markets may behave differently.
          </p>
        </div>
      </div>
    )}
{/* ======================================
    LIVE SIMULATION GRAPHS
====================================== */}
<section className="simulation-analysis-section">

  <div className="simulation-chart-card">
    <span className="simulation-section-label">
      LIVE VISUALIZATION
    </span>

    <h3>How your variables affect the result</h3>

    {simulationSubject === "physics" && (
      <>
        <p>Acceleration versus applied force</p>

        <svg viewBox="0 0 360 220" className="simulation-chart">
          {[0, 1, 2, 3].map((index) => (
            <line
              key={index}
              x1="40"
              x2="320"
              y1={180 - index * 40}
              y2={180 - index * 40}
              stroke="#DDE2E8"
              strokeDasharray="4 4"
            />
          ))}

          <line x1="40" y1="20" x2="40" y2="180" stroke="#8A9298" />
          <line x1="40" y1="180" x2="320" y2="180" stroke="#8A9298" />

          <polyline
            points={Array.from(
              { length: 11 },
              (_, index) =>
                `${40 + index * 28},${180 - index * 12}`
            ).join(" ")}
            fill="none"
            stroke="#A4D32E"
            strokeWidth="4"
            strokeLinecap="round"
          />

          <circle
            cx={40 + (simulationForce / 100) * 280}
            cy={180 - (simulationForce / 100) * 120}
            r="7"
            fill="#191D22"
            stroke="#C6F04A"
            strokeWidth="4"
          />

          <text x="180" y="210" textAnchor="middle" fill="#626A72" fontSize="11">
            Force (N)
          </text>

          <text x="45" y="14" fill="#626A72" fontSize="11">
            Acceleration (m/s²)
          </text>
        </svg>

        <p className="simulation-chart-caption">
          The graph shows how acceleration increases with force
          when mass remains constant.
        </p>
      </>
    )}

    {simulationSubject === "mathematics" && (
      <>
        <p>Visualizing your linear equation</p>

        <svg viewBox="0 0 360 220" className="simulation-chart">
          {[0, 1, 2, 3].map((index) => (
            <line
              key={index}
              x1="40"
              x2="320"
              y1={30 + index * 45}
              y2={30 + index * 45}
              stroke="#DDE2E8"
              strokeDasharray="4 4"
            />
          ))}

          <line x1="40" y1="110" x2="320" y2="110" stroke="#8A9298" />
          <line x1="180" y1="20" x2="180" y2="200" stroke="#8A9298" />

          <polyline
            points={Array.from(
              { length: 21 },
              (_, index) => {
                const xValue = -10 + index;
                const yValue =
                  simulationSlope * xValue + simulationIntercept;

                const maxValue = Math.max(
                  1,
                  Math.abs(-10 * simulationSlope + simulationIntercept),
                  Math.abs(10 * simulationSlope + simulationIntercept)
                );

                return `${40 + index * 14},${110 - (yValue / maxValue) * 85}`;
              }
            ).join(" ")}
            fill="none"
            stroke="#A4D32E"
            strokeWidth="4"
            strokeLinecap="round"
          />

          <circle
            cx={40 + ((simulationX + 10) / 20) * 280}
            cy={
              110 -
              ((simulationSlope * simulationX + simulationIntercept) /
                Math.max(
                  1,
                  Math.abs(-10 * simulationSlope + simulationIntercept),
                  Math.abs(10 * simulationSlope + simulationIntercept)
                )) * 85
            }
            r="7"
            fill="#191D22"
            stroke="#C6F04A"
            strokeWidth="4"
          />

          <text x="180" y="215" textAnchor="middle" fill="#626A72" fontSize="11">
            X value
          </text>
        </svg>

        <p className="simulation-chart-caption">
          Watch how changing the slope and intercept changes
          the line and its selected point.
        </p>
      </>
    )}

    {simulationSubject === "economics" && (
      <>
        <p>Price versus modeled demand</p>

        <svg viewBox="0 0 360 220" className="simulation-chart">
          {[0, 1, 2, 3].map((index) => (
            <line
              key={index}
              x1="40"
              x2="320"
              y1={180 - index * 40}
              y2={180 - index * 40}
              stroke="#DDE2E8"
              strokeDasharray="4 4"
            />
          ))}

          <line x1="40" y1="20" x2="40" y2="180" stroke="#8A9298" />
          <line x1="40" y1="180" x2="320" y2="180" stroke="#8A9298" />

          <polyline
            points={Array.from(
              { length: 11 },
              (_, index) => {
                const price = index * 10;
                const demand = Math.max(
                  0,
                  simulationBaseDemand -
                    simulationSensitivity * (price - 40)
                );

                const maxDemand = Math.max(
                  1,
                  simulationBaseDemand +
                    40 * simulationSensitivity
                );

                return `${40 + index * 28},${180 - (demand / maxDemand) * 120}`;
              }
            ).join(" ")}
            fill="none"
            stroke="#A4D32E"
            strokeWidth="4"
            strokeLinecap="round"
          />

          <circle
            cx={40 + (simulationPrice / 100) * 280}
            cy={
              180 -
              (Math.max(
                0,
                simulationBaseDemand -
                  simulationSensitivity * (simulationPrice - 40)
              ) /
                Math.max(
                  1,
                  simulationBaseDemand +
                    40 * simulationSensitivity
                )) * 120
            }
            r="7"
            fill="#191D22"
            stroke="#C6F04A"
            strokeWidth="4"
          />

          <text x="180" y="210" textAnchor="middle" fill="#626A72" fontSize="11">
            Price (₹)
          </text>

          <text x="45" y="14" fill="#626A72" fontSize="11">
            Modeled demand
          </text>
        </svg>

        <p className="simulation-chart-caption">
          This simplified model illustrates how price and
          demand sensitivity affect modeled demand.
        </p>
      </>
    )}
  </div>

  {/* STEP-BY-STEP EXPLANATION */}

  <div className="simulation-explanation-card">
    <span className="simulation-section-label">
      UNDERSTAND THE RESULT
    </span>

    <h3>Step-by-Step Explanation</h3>

    {simulationSubject === "physics" && (
      <ol>
        <li>
          Applied force:
          <strong> {simulationForce} N</strong>
        </li>
        <li>
          Object mass:
          <strong> {simulationMass} kg</strong>
        </li>
        <li>
          Newton's second law:
          <strong> a = F ÷ m</strong>
        </li>
        <li>
          Substitute the values:
          <strong>
            {" "}a = {simulationForce} ÷ {simulationMass}
          </strong>
        </li>
        <li>
          Final acceleration:
          <strong>
            {" "}{(simulationForce / simulationMass).toFixed(2)} m/s²
          </strong>
        </li>
      </ol>
    )}

    {simulationSubject === "mathematics" && (
      <ol>
        <li>
          Your equation:
          <strong>
            {" "}y = {simulationSlope}x + ({simulationIntercept})
          </strong>
        </li>
        <li>
          Selected X value:
          <strong> {simulationX}</strong>
        </li>
        <li>
          Substitute X:
          <strong>
            {" "}y = ({simulationSlope} × {simulationX}) + ({simulationIntercept})
          </strong>
        </li>
        <li>
          Calculate the result:
          <strong>
            {" "}y = {simulationSlope * simulationX + simulationIntercept}
          </strong>
        </li>
      </ol>
    )}

    {simulationSubject === "economics" && (
      <ol>
        <li>
          Reference price:
          <strong> ₹40</strong>
        </li>
        <li>
          Selected price:
          <strong> ₹{simulationPrice}</strong>
        </li>
        <li>
          Base demand:
          <strong> {simulationBaseDemand} units</strong>
        </li>
        <li>
          Change in price:
          <strong> ₹{simulationPrice - 40}</strong>
        </li>
        <li>
          Apply the simplified demand model:
          <strong>
            {" "}Base demand − sensitivity × price difference
          </strong>
        </li>
        <li>
          Resulting modeled demand:
          <strong>
            {" "}{Math.max(
              0,
              Math.round(
                simulationBaseDemand -
                  simulationSensitivity * (simulationPrice - 40)
              )
            )} units
          </strong>
        </li>
      </ol>
    )}

    <p className="simulation-explanation-note">
      Change any variable to recalculate the result and
      update this explanation. These are model-based
      demonstrations, not real-world measurements.
    </p>
  </div>

</section>


{/* ======================================
    GEMINI AI SIMULATION TUTOR
====================================== */}

<section className="simulation-ai-tutor">

  <div className="simulation-ai-heading">
    <span className="simulation-section-label">
      ✦ POWERED BY GEMINI AI
    </span>

    <h3>Your AI Experiment Teacher</h3>

    <p>
      Ask why something happened, understand the science
      behind your result, and explore new possibilities.
    </p>
  </div>

  <button
    type="button"
    className="simulation-ai-explain-button"
    onClick={() =>
      askSimulationAI("Explain this experiment step by step with a real-world example.")
    }
    disabled={simulationAILoading}
  >
    {simulationAILoading
      ? "AI is thinking..."
      : "✦ Explain My Experiment"}
  </button>

  <form
    className="simulation-ai-question-form"
    onSubmit={(e) => {
      e.preventDefault();
      askSimulationAI();
    }}
  >
    <input
      type="text"
      value={simulationAIQuestion}
      onChange={(e) => setSimulationAIQuestion(e.target.value)}
      placeholder="Ask anything about your experiment..."
      disabled={simulationAILoading}
    />

    <button
      type="submit"
      disabled={
        simulationAILoading || !simulationAIQuestion.trim()
      }
    >
      Ask AI →
    </button>
  </form>

  {simulationAIError && (
    <p className="simulation-ai-error" role="alert">
      {simulationAIError}
    </p>
  )}

  {simulationAIExplanation && (
    <div className="simulation-ai-response-card">
      <h4>✦ AI Explanation</h4>

      <div className="simulation-ai-response">
        {simulationAIExplanation}
      </div>
    </div>
  )}

</section>

{/* ======================================
    WHAT-IF SCENARIO COMPARISON
====================================== */}

<section className="simulation-comparison">

  <div className="simulation-comparison-heading">
    <span className="simulation-section-label">
      ✦ EXPERIMENT COMPARISON
    </span>

    <h3>What happens if you change the conditions?</h3>

    <p>
      Save two experiments and compare their results
      to understand how changing variables affects outcomes.
    </p>
  </div>

  <div className="simulation-save-actions">
    <button
      type="button"
      onClick={() => saveSimulationScenario("A")}
    >
      Save as Scenario A
    </button>

    <button
      type="button"
      onClick={() => saveSimulationScenario("B")}
    >
      Save as Scenario B
    </button>
  </div>

  {simulationScenarioMessage && (
    <p className="simulation-scenario-message" role="status">
      {simulationScenarioMessage}
    </p>
  )}

  <div className="simulation-scenario-grid">

    {[
      { name: "Scenario A", data: simulationScenarioA },
      { name: "Scenario B", data: simulationScenarioB },
    ].map((scenario) => (
      <article
        className="simulation-scenario-card"
        key={scenario.name}
      >
        <span>{scenario.name}</span>

        {scenario.data ? (
          <>
            <h4>{scenario.data.subject}</h4>
            <p>{scenario.data.experiment}</p>

            <div className="simulation-scenario-result">
              <strong>{scenario.data.result}</strong>
              <span>
                {scenario.data.unit} {scenario.data.resultLabel}
              </span>
            </div>

            <div className="simulation-scenario-variables">
              {Object.entries(scenario.data.variables).map(
                ([key, value]) => (
                  <div key={key}>
                    <span>{key}</span>
                    <strong>{value}</strong>
                  </div>
                )
              )}
            </div>
          </>
        ) : (
          <p className="simulation-scenario-empty">
            No experiment saved yet.
            Use the button above to capture your current settings.
          </p>
        )}
      </article>
    ))}

  </div>

  {simulationScenarioA && simulationScenarioB && (
    <div className="simulation-comparison-result">
      <h4>✦ Experiment Comparison</h4>

      {(() => {
        const difference = Number(
          (
            simulationScenarioB.result -
            simulationScenarioA.result
          ).toFixed(2)
        );

        return (
          <>
            <strong>
              {difference > 0 ? "+" : ""}
              {difference} {simulationScenarioA.unit}
            </strong>

            <p>
              Scenario B changed the{" "}
              {simulationScenarioA.resultLabel.toLowerCase()} by{" "}
              {Math.abs(difference)} compared with Scenario A.
              {difference > 0
                ? " The resulting value increased."
                : difference < 0
                  ? " The resulting value decreased."
                  : " Both scenarios produced the same result."}
            </p>
          </>
        );
      })()}
    </div>
  )}

  {(simulationScenarioA || simulationScenarioB) && (
    <button
      type="button"
      className="simulation-clear-button"
      onClick={clearSimulationScenarios}
    >
      Clear Saved Scenarios
    </button>
  )}

</section>



    <div className="simulation-footer-note">
      <span>✦</span>
      Change any slider to experiment and instantly observe the result.
    </div>

  </section>
)}


{/* ======================================
    AI PERFORMANCE ANALYSIS PAGE
====================================== */}

{activePage === "performance-analysis" && (
  <section className="performance-analysis-page">

    <div className="performance-page-heading">
      <span className="ai-performance-label">
        ✦ YOUR PERSONAL AI INSIGHT
      </span>
      <h2>AI Performance Analysis</h2>
      <p>
        Discover your learning strengths, identify improvement
        areas, and receive a personalized study plan.
      </p>

      <button
        type="button"
        className="ai-performance-button"
        onClick={loadPerformanceAnalysis}
        disabled={performanceAnalysisLoading}
      >
        {performanceAnalysisLoading
          ? "Analyzing your performance..."
          : "✦ Generate My Analysis"}
      </button>
    </div>

    {performanceAnalysisError && (
      <div className="performance-error" role="alert">
        {performanceAnalysisError}
      </div>
    )}

    {performanceAnalysisLoading && (
      <div className="performance-loading">
        Analyzing your completed quizzes with AI...
      </div>
    )}

    {performanceAnalysis?.analysis && (
      <div className="performance-results">

        <article className="performance-summary-card">
          <h3>Overall Performance</h3>
          <p>
            {performanceAnalysis.analysis.overall_summary}
          </p>
          <span>
            Based on {performanceAnalysis.quiz_count} completed quizzes
          </span>
        </article>

        <div className="performance-result-grid">

          <article className="performance-result-card">
            <h3>✦ Your Strengths</h3>
            {Array.isArray(performanceAnalysis.analysis.strengths) &&
              performanceAnalysis.analysis.strengths.map((item, index) => (
                <p key={index}>✓ {item}</p>
              ))}
          </article>

          <article className="performance-result-card">
            <h3>Areas to Improve</h3>
            {Array.isArray(performanceAnalysis.analysis.improvement_areas) &&
              performanceAnalysis.analysis.improvement_areas.map((item, index) => (
                <div className="performance-detail-item" key={index}>
                  <h4>{item.topic}</h4>
                  <p>{item.reason}</p>
                  <strong>Recommendation:</strong>
                  <p>{item.recommendation}</p>
                </div>
              ))}
          </article>

          <article className="performance-result-card">
            <h3>Learning Patterns</h3>
            {Array.isArray(performanceAnalysis.analysis.learning_patterns) &&
              performanceAnalysis.analysis.learning_patterns.map((item, index) => (
                <p key={index}>• {item}</p>
              ))}
          </article>

          <article className="performance-result-card">
            <h3>Your Personalized Study Plan</h3>
            {Array.isArray(performanceAnalysis.analysis.personalized_plan) &&
              performanceAnalysis.analysis.personalized_plan.map((item, index) => (
                <div className="performance-detail-item" key={index}>
                  <h4>Step {index + 1}: {item.step}</h4>
                  <p>{item.reason}</p>
                </div>
              ))}
          </article>

        </div>

        <article className="performance-focus-card">
          <h3>Your Next Learning Focus</h3>
          <p>{performanceAnalysis.analysis.next_focus}</p>
          <strong>
            {performanceAnalysis.analysis.encouragement}
          </strong>
        </article>

      </div>
    )}

  </section>
)}



          
{/* DOUBT SOLVER */}
{activePage === "doubt" && (
  <section id="doubt-section" className="card doubt-section">
    <div className="chat-section-heading">
      <div>
        <h2>🤖 AI Doubt Solver</h2>
        <p>
          Ask any question and get an easy-to-understand explanation.
        </p>
      </div>

      <button
        type="button"
        className="new-chat-inline"
        onClick={handleNewChat}
      >
        + New Chat
      </button>
    </div>

    {chatMessages.length > 0 && (
      <div className="saved-chat-messages">
        {chatMessages.map((message, index) => (
          <div className="saved-chat-message" key={index}>
            <strong>
              {message.role === "user" || message.role === "You"
                ? "You"
                : "AI LearnMate"}
            </strong>

            {message.type === "quiz" && message.quizData ? (
              <ChatQuizCard
                quizData={message.quizData}
                token={token}
                onCompleted={refreshLearningData}
              />
            ) : message.type === "roadmap" && message.roadmapData ? (
              <ChatRoadmapCard roadmapData={message.roadmapData} />
            ) : (
              <div className="markdown-answer">
                <ReactMarkdown
                  remarkPlugins={[remarkMath]}
                  rehypePlugins={[rehypeKatex]}
                >
                  {message.content || ""}
                </ReactMarkdown>
              </div>
            )}
          </div>
        ))}
      </div>
    )}

    {answer && chatMessages.length === 0 && (
      <div className="answer">
        <h3>AI Answer</h3>
        <div className="markdown-answer">
          <ReactMarkdown
            remarkPlugins={[remarkMath]}
            rehypePlugins={[rehypeKatex]}
          >
            {answer}
          </ReactMarkdown>
        </div>
      </div>
    )}

    {chatError && <p className="error">{chatError}</p>}

    <form onSubmit={handleAsk} className="chat-composer">
      <textarea
        className="chat-composer-input"
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        onInput={(e) => {
          e.currentTarget.style.height = "auto";
          e.currentTarget.style.height =
            `${Math.min(e.currentTarget.scrollHeight, 140)}px`;
        }}
        placeholder="💬 Ask anything..."
        rows="1"
      />

      <input
        ref={galleryInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleImageChange}
        style={{ display: "none" }}
      />

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        onChange={handleImageChange}
        style={{ display: "none" }}
      />

      <div className="chat-composer-tools">
        <button
          type="button"
          className="composer-tool-button"
          onClick={() => cameraInputRef.current?.click()}
          disabled={loading}
        >
          📷 Take Photo
        </button>

        <button
          type="button"
          className="composer-tool-button"
          onClick={() => galleryInputRef.current?.click()}
          disabled={loading || isListening}
        >
          🖼️ Choose from Gallery
        </button>

        <button
          type="button"
          className="composer-mic-button"
          onClick={isListening ? stopVoiceInput : startVoiceInput}
          disabled={loading}
          title={isListening ? "Stop recording" : "Use microphone"}
          aria-label={isListening ? "Stop recording" : "Use microphone"}
          style={{
            width: "44px",
            height: "44px",
            borderRadius: "50%",
            border: "none",
            background: isListening ? "#dc3545" : "#6c63ff",
            color: "white",
            fontSize: "20px",
            cursor: "pointer",
          }}
        >
          {isListening ? "⏹️" : "🎤"}
        </button>
      </div>

      {isListening && (
        <p style={{ color: "#6c63ff", fontWeight: "bold" }}>
          Listening...
        </p>
      )}

      {speechError && <p className="error">{speechError}</p>}

      {selectedImage && (
        <div
          style={{
            margin: "15px 0",
            padding: "12px",
            border: "1px solid #c4f45d",
            borderRadius: "12px",
            maxWidth: "300px",
          }}
        >
          <img
            src={selectedImage.dataUrl}
            alt="Selected doubt"
            style={{
              width: "100%",
              maxHeight: "220px",
              objectFit: "contain",
              borderRadius: "8px",
            }}
          />

          <p
            style={{
              margin: "8px 0",
              wordBreak: "break-word",
            }}
          >
            {selectedImage.name}
          </p>

          <button
            type="button"
            onClick={() => {
              setSelectedImage(null);

              if (galleryInputRef.current) {
                galleryInputRef.current.value = "";
              }

              if (cameraInputRef.current) {
                cameraInputRef.current.value = "";
              }
            }}
            disabled={loading}
          >
            ✕ Remove Photo
          </button>
        </div>
      )}

      {imageError && <p className="error">{imageError}</p>}

      <button
        type="submit"
        className="composer-send-button"
        disabled={loading || (!question.trim() && !selectedImage)}
      >
        {loading ? "Thinking..." : "✨ Ask AI"}
      </button>
    </form>
  </section>
)}

          {/* QUIZ GENERATOR */}
          {activePage === "quiz" && (
            <section id="quiz-section" className="card quiz-section">
              <h2>🎯 AI Quiz Generator</h2>

              <p>
                Challenge yourself! Generate questions, earn points, and
                check your understanding.
              </p>

              <form onSubmit={handleGenerateQuiz}>
                <input
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Enter topic (e.g. Python Basics)"
                  required
                />

                <select
                  value={numQuestions}
                  onChange={(e) => setNumQuestions(e.target.value)}
                >
                  <option value="5">5 Questions</option>
                  <option value="10">10 Questions</option>
                </select>

                <button type="submit" disabled={quizLoading}>
                  {quizLoading
                    ? "✨ Creating Your Quiz..."
                    : "🚀 Start Quiz"}
                </button>
              </form>

              {quizError && <p className="error">{quizError}</p>}

              {quiz.length > 0 && !quizFinished && currentQuestion && (
                <div className="quiz-result">
                  <p>
                    🏁 Question {currentIndex + 1} of {quiz.length}
                  </p>

                  <h3>{currentQuestion.question}</h3>

                  <div className="quiz-options">
                    {(Array.isArray(currentQuestion.options)
                      ? currentQuestion.options
                      : []
                    ).map((option, index) => {
                      const optionText = getOptionText(option);

                      const isCorrect = isAnswerCorrect(
                        optionText,
                        correctAnswer,
                        option,
                        currentQuestion.options
                      );

                      const isSelected =
                        selectedAnswer &&
                        String(selectedAnswer).trim().toLowerCase() ===
                          String(optionText).trim().toLowerCase();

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
                          className={optionClass}
                          onClick={() => handleAnswer(optionText)}
                          disabled={Boolean(selectedAnswer)}
                        >
                          <span>{optionText}</span>

                          {selectedAnswer && isCorrect && (
                            <strong
                              style={{
                                color: "#4caf50",
                                marginLeft: "10px",
                                fontSize: "19px",
                              }}
                            >
                              ✓
                            </strong>
                          )}

                          {selectedAnswer && isSelected && !isCorrect && (
                            <strong
                              style={{
                                color: "#f44336",
                                marginLeft: "10px",
                                fontSize: "19px",
                              }}
                            >
                              ✗
                            </strong>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {selectedAnswer && (
                    <div
                      className="quiz-explanation"
                      style={{
                        marginTop: "20px",
                        padding: "18px",
                        borderRadius: "12px",
                        background: answerIsCorrect
                          ? "rgba(76, 175, 80, 0.12)"
                          : "rgba(244, 67, 54, 0.12)",
                        border: answerIsCorrect
                          ? "1px solid #4caf50"
                          : "1px solid #f44336",
                      }}
                    >
                      <h3
                        style={{
                          color: answerIsCorrect ? "#4caf50" : "#f44336",
                          marginBottom: "12px",
                        }}
                      >
                        {answerIsCorrect
                          ? "✓ Correct Answer! Excellent work!"
                          : "✗ Wrong Answer! Don't give up!"}
                      </h3>

                      {!answerIsCorrect && (
                        <p style={{ marginBottom: "12px" }}>
                          <strong style={{ color: "#4caf50" }}>
                            ✓ Correct option:
                          </strong>{" "}
                          {String(correctAnswer ?? "Not provided")}
                        </p>
                      )}

                      <p style={{ lineHeight: "1.7" }}>
                        <strong>💡 Explanation:</strong>{" "}
                        {currentQuestion.explanation ||
                          currentQuestion.explain ||
                          "Review this concept and try again next time."}
                      </p>

                      <button
                        type="button"
                        onClick={handleNextQuestion}
                        disabled={quizSaving}
                        style={{ marginTop: "16px" }}
                      >
                        {quizSaving
                          ? "Saving Results..."
                          : currentIndex === quiz.length - 1
                          ? "🏆 Finish Quiz"
                          : "Next Question →"}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {quizFinished && (
                <div className="quiz-result">
                  <h3>🎉 Quiz Completed!</h3>
                  <p>Your Score: {score} / {quiz.length}</p>

                  <p>
                    {score === quiz.length
                      ? "🌟 Perfect score! Amazing work!"
                      : score >= quiz.length / 2
                      ? "👏 Good job! Keep practising."
                      : "💪 Keep learning. You will improve!"}
                  </p>

                  {quizSaving && <p>Saving your quiz results...</p>}

                  <button
                    type="button"
                    onClick={() => {
                      setQuiz([]);
                      setQuizFinished(false);
                      setSelectedAnswer("");
                      setCurrentIndex(0);
                      setScore(0);
                      setQuizId(null);
                      setQuizAnswers([]);
                      setQuizError("");
                    }}
                    disabled={quizSaving}
                  >
                    🔄 Try Another Quiz
                  </button>
                </div>
              )}
            </section>
          )}

          {/* ROADMAP GENERATOR */}
          {activePage === "roadmap" && (
            <section id="roadmap-section" className="card roadmap-section">
              <h2>🗺️ Personalized Learning Roadmap</h2>

              <p>
                Tell us what you want to learn. AI will create a personalized
                learning plan just for you.
              </p>

              <form onSubmit={handleGenerateRoadmap}>
                <input
                  id="roadmap-topic-input"
                  value={roadmapTopic}
                  onChange={(e) => setRoadmapTopic(e.target.value)}
                  placeholder="Enter topic (e.g. Python Programming)"
                  required
                />

                <select
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                >
                  {[1, 2, 3, 4, 5, 6, 8, 12].map((week) => (
                    <option key={week} value={week}>
                      {week} {week === 1 ? "Week" : "Weeks"}
                    </option>
                  ))}
                </select>

                <select
                  value={skillLevel}
                  onChange={(e) => setSkillLevel(e.target.value)}
                >
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced</option>
                </select>

                <button type="submit" disabled={roadmapLoading}>
                  {roadmapLoading
                    ? "✨ Creating Your Roadmap..."
                    : "🚀 Generate My Roadmap"}
                </button>
              </form>

              {roadmapError && <p className="error">{roadmapError}</p>}

              {roadmap && (
                <div className="roadmap-result">
                  <div className="roadmap-intro">
                    <h2>{roadmap.title}</h2>
                    <p>{roadmap.introduction}</p>
                  </div>

                  <h3>📅 Your Learning Plan</h3>

                  {roadmap.weeks?.map((week) => (
                    <div className="roadmap-week" key={week.week}>
                      <h3>
                        Week {week.week}: {week.title}
                      </h3>

                      <h4>📚 Topics to Learn</h4>

                      <ul>
                        {week.topics?.map((item, index) => (
                          <li key={index}>📘 {item}</li>
                        ))}
                      </ul>

                      <h4>🧠 Practice Tasks</h4>

                      <ul>
                        {week.tasks?.map((item, index) => (
                          <li key={index}>✏️ {item}</li>
                        ))}
                      </ul>

                      <p>
                        <strong>🎯 Weekly Goal:</strong> {week.goal}
                      </p>
                    </div>
                  ))}

                  <div className="roadmap-project">
                    <h3>🏆 Mini Project</h3>
                    <p>{roadmap.mini_project}</p>

                    <h3>🎉 Final Outcome</h3>
                    <p>{roadmap.final_outcome}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigateToPage("interactive-learning")}
                  >
                    🚀 Start Interactive Learning
                  </button>
                </div>
              )}
            </section>
          )}

          {/* INTERACTIVE LEARNING ZONE */}
          {activePage === "interactive-learning" && (
            <section
              id="interactive-learning-section"
              className="card roadmap-section"
            >
              <h2>🎮 Interactive Learning Zone</h2>

              <p>
                Learn step by step with fun facts, practical examples,
                exciting challenges, and your own Personal AI Tutor.
              </p>

              {!roadmap ? (
                <div className="interactive-empty">
                  <h3>🌱 Your Learning Adventure Starts Here!</h3>

                  <p>
                    First, create your personalized Learning Roadmap.
                    Your topics and practice tasks will appear here.
                  </p>

                  <button
                    type="button"
                    onClick={() => navigateToPage("roadmap")}
                  >
                    ✨ Create My Learning Roadmap
                  </button>
                </div>
              ) : (
                <div className="interactive-learning-content">
                  <div className="roadmap-intro">
                    <h2>🚀 {roadmap.title}</h2>
                    <p>{roadmap.introduction}</p>
                    <p>
                      🌱 Learn at your own pace. Complete one step to unlock
                      the next one.
                    </p>
                  </div>

                  <div className="roadmap-week">
                    <h3>📊 Your Learning Progress</h3>

                    <h2>
                      {completedRoadmapStepCount} / {roadmapSteps.length} Steps
                      Completed
                    </h2>

                    <div
                      style={{
                        width: "100%",
                        height: "12px",
                        background: "#333",
                        borderRadius: "20px",
                        overflow: "hidden",
                        margin: "12px 0",
                      }}
                    >
                      <div
                        style={{
                          width: `${roadmapProgress}%`,
                          height: "100%",
                          background: "#c4f45d",
                          transition: "width 0.3s ease",
                        }}
                      />
                    </div>

                    <p>{roadmapProgress}% completed</p>
                  </div>

                  {activeRoadmapStep ? (
                    <div className="roadmap-week">
                      <p>
                        📅 Week {activeRoadmapStep.week}:{" "}
                        {activeRoadmapStep.weekTitle}
                      </p>

                      <h2>
                        {activeRoadmapStep.type === "project"
                          ? "🏆 Final Project"
                          : activeRoadmapStep.type === "task"
                          ? "🧠 Practice Challenge"
                          : "📚 Your Current Lesson"}
                      </h2>

                      <p>
                        Step {currentRoadmapStep + 1} of {roadmapSteps.length}
                      </p>

                      <div className="learning-items">
                        <LearningItem
                          key={activeRoadmapStep.key}
                          item={activeRoadmapStep.item}
                          week={activeRoadmapStep.week}
                          roadmapTopic={roadmapTopic}
                          token={token}
                          roadmapId={roadmap.roadmap_id || roadmap.id}
                          itemKey={activeRoadmapStep.key}
                          initiallyCompleted={roadmapCompletedItems.includes(
                            activeRoadmapStep.key
                          )}
                          onLearningActivity={recordLearningActivity}
                          onCompletionChange={handleRoadmapCompletionChange}
                        />
                      </div>

                      <div className="interactive-fun-fact">
                        💡 <strong>Weekly Goal:</strong>{" "}
                        {activeRoadmapStep.goal}
                      </div>

                      <p style={{ marginTop: "18px" }}>
                        {roadmapCompletedItems.includes(activeRoadmapStep.key)
                          ? "🎉 Great job! Your next lesson is ready."
                          : "🌱 Understand this lesson and mark it completed to continue."}
                      </p>
                    </div>
                  ) : (
                    <div className="roadmap-project">
                      <h2>🎉 Congratulations!</h2>
                      <h3>You have completed your learning roadmap!</h3>

                      <p>
                        Amazing work! You completed all your lessons,
                        practice challenges, and your final project.
                      </p>

                      <h3>🏆 Your Final Mini Project</h3>
                      <p>{roadmap.mini_project}</p>

                      <h3>🌟 Your Final Outcome</h3>
                      <p>{roadmap.final_outcome}</p>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;