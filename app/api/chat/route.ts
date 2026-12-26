import { NextRequest } from "next/server";
import { groq } from "@ai-sdk/groq";
import {
  streamText,
  createUIMessageStream,
  createUIMessageStreamResponse,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { getSupabaseServer } from "@/utils/supabaseServer";
import { embedText } from "@/utils/embedding";
import { MatchDocument } from "@/types/types";

let temp :boolean = true;
export async function POST(req: NextRequest) {
  const supabase = await getSupabaseServer();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { messages, chatId }: { messages: UIMessage[]; chatId: string } =
    await req.json();

  // Ensure chat belongs to the authenticated user
  const { data: chat } = await supabase
    .from("chats")
    .select("id")
    .eq("id", chatId)
    .eq("user_id", user.id)
    .single();

  if (!chat) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const lastMessage = messages.at(-1);
const question =
  lastMessage?.parts.find((p) => p.type === "text")?.text?.trim() ?? "";

  if (!question.trim()) {
    return Response.json({ error: "Empty question" }, { status: 400 });
  }

  await supabase.from("messages").insert({
    chat_id: chatId,
    role: "user",
    content: question,
    user_id: user.id,
  });

  const queryVector = await embedText(question,"RETRIEVAL_QUERY");

  // const { data } = await supabase.rpc("match_documents", {
  //   query_embedding: queryVector,
  //   match_count: 3,
  //   chat_id_input: chatId,
  // });

  const { data, error } = await supabase.rpc("hybrid_search", {
  query_text: question,
  query_embedding: queryVector,
  match_count: 3,
  chat_id_input: chatId,
});

if (error) {
  console.error("hybrid_search error:", error);
}

  const matches = (data as MatchDocument[] | null) ?? [];
//   console.log("[hybrid_search]", {
//   chatId,
//   userId: user.id,
//   count: matches.length,
//   chunks: matches.map((m) => ({
//     id: m.id,
//     file_name: m.file_name,
//     preview: (m.content ?? "").slice(0, 120).replace(/\s+/g, " "),
//   })),
// });

  if (matches.length === 0) {
    const fallback = "No relevant information found in the document.";
    await supabase.from("messages").insert({
      chat_id: chatId,
      role: "assistant",
      content: fallback,
      user_id: user.id,
    });
    return createUIMessageStreamResponse({
  stream: createUIMessageStream({
    execute: ({ writer }) => {
      writer.write({ type: "text-start", id: "fallback" });
      writer.write({ type: "text-delta", id: "fallback", delta: fallback });
      writer.write({ type: "text-end", id: "fallback" });
    },
  }),
});
  }

  const context = matches.map((d) => d.content).join("\n\n");

  const result = streamText({
    model: groq("openai/gpt-oss-120b"),
    abortSignal: req.signal,
    system: `
You are a helpful assistant.
Answer ONLY from the provided context.
If the answer is not in the context, say "I don't know".
`,
    prompt: `Context: ${context}\n\nQuestion: ${question}`,
    temperature: 0.5,
    onFinish: async ({ text }) => {
      await supabase.from("messages").insert({
        chat_id: chatId,
        role: "assistant",
        content: text || "I don't know",
        user_id: user.id,
      });
    },
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}