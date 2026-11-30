
const API_URL = (
  import.meta.env.VITE_API_URL ||
  "https://ai-learnmate-6q4b.onrender.com"
).replace(/\/+$/, "");

export async function checkBackend() {
  try {
    const response = await fetch(`${API_URL}/health`);

    if (!response.ok) {
      throw new Error(`Backend returned status ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    console.error("Backend connection error:", error);
    throw new Error(
      `Cannot connect to AI-LearnMate backend: ${error.message}`
    );
  }
}

export { API_URL };
