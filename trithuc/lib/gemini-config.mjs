export function configuredGeminiModel(env = {}) {
  if (env.TRITHUC_PROTOTYPE === true) return null;
  if (!env.GEMINI_API_KEY?.trim()) return null;
  return env.GEMINI_MODEL?.trim().replace(/^models\//, '') || 'gemini-3.5-flash-lite';
}
