
const API_URL = "https://ai-learnmate-6q4b.onrender.com";

export async function checkBackend() {
  const response = await fetch(`${API_URL}/health`);

  if (!response.ok) {
    throw new Error("Backend connection failed");
  }

  return response.json();
}

export { API_URL };
