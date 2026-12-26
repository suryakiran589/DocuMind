const GEMINI_EMBED_URL =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent";

function normalizeVector(values: number[]): number[] {
  const norm = Math.hypot(...values);
  if (!norm) return values;
  return values.map((v) => v / norm);
}

export async function embedText(
  text: string,
  taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY" = "RETRIEVAL_DOCUMENT"
): Promise<number[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY environment variable");
  }

  const outputDimensionality = 384; // Match your Supabase vector(384) column, or change to 768/1536 if migrated

  const res = await fetch(
    `${GEMINI_EMBED_URL}?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "models/gemini-embedding-001",
        content: {
          parts: [{ text }],
        },
        taskType,
        outputDimensionality,
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini embeddings failed (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const values: number[] | undefined = data?.embedding?.values;
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error("Gemini embeddings response missing vector values");
  }

  return  normalizeVector(values);
}
export async function embedBatch(texts: string[]): Promise<number[][]> {
  const res = await fetch(
    GEMINI_EMBED_URL.replace(":embedContent", ":batchEmbedContents") +
      `?key=${encodeURIComponent(process.env.GEMINI_API_KEY!)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requests: texts.map((text) => ({
          model: "models/gemini-embedding-001",
          content: { parts: [{ text }] },
          taskType: "RETRIEVAL_DOCUMENT",
          outputDimensionality: 384,
        })),
      }),
    }
  );

  if (!res.ok) {
    throw new Error(`Gemini batch failed (${res.status}): ${await res.text()}`);
  }

  const data = await res.json();
  return data.embeddings.map((e: { values: number[] }) =>
    normalizeVector(e.values)
  );
}