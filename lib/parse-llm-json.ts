/**
 * Extract and parse JSON from an LLM response that may contain
 * markdown fences, extra text, or be truncated.
 */
export function parseLLMJson<T>(text: string, fallback: T): T {
  // Strip markdown code fences
  let cleaned = text.replace(/```(?:json)?\s*/g, "").replace(/```\s*/g, "").trim();

  // Try direct parse first
  try {
    return JSON.parse(cleaned);
  } catch {}

  // Try extracting array
  const arrayMatch = cleaned.match(/\[[\s\S]*\]/);
  if (arrayMatch) {
    try {
      return JSON.parse(arrayMatch[0]);
    } catch {
      // Try fixing truncated array
      const truncated = arrayMatch[0];
      const lastBrace = truncated.lastIndexOf("}");
      if (lastBrace > 0) {
        try {
          return JSON.parse(truncated.slice(0, lastBrace + 1) + "]");
        } catch {}
      }
    }
  }

  // Try extracting object
  const objMatch = cleaned.match(/\{[\s\S]*\}/);
  if (objMatch) {
    try {
      return JSON.parse(objMatch[0]);
    } catch {
      const truncated = objMatch[0];
      const lastBrace = truncated.lastIndexOf("}");
      if (lastBrace > 0) {
        try {
          return JSON.parse(truncated.slice(0, lastBrace + 1) + "}");
        } catch {}
      }
    }
  }

  console.warn("[parseLLMJson] Failed to parse JSON from LLM response:", text.slice(0, 200));
  return fallback;
}
