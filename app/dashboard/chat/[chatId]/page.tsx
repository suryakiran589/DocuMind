import { getSupabaseServer } from "@/utils/supabaseServer";
import { redirect } from "next/navigation";
import ChatWindow from "@/components/ChatWindow";

export default async function ChatPage({
  params,
}: {
  params: Promise<{ chatId: string }>;
}) {
  const supabase = await getSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { chatId } = await params;

  if (!user) redirect("/");

  // Verify this chat belongs to this user and fetch ingestion state
  const { data: chat } = await supabase
    .from("chats")
    .select("id, file_name, status, error_message")
    .eq("id", chatId)
    .eq("user_id", user.id)
    .single();

  if (!chat) redirect("/dashboard");

  // Load existing messages
  const { data: messages } = await supabase
    .from("messages")
    .select("role, content")
    .eq("chat_id", chatId)
    .order("created_at", { ascending: true });

  return (
    <ChatWindow
      chatId={chat.id}
      fileName={chat.file_name}
      initialStatus={chat.status ?? "ready"}
      initialError={chat.error_message ?? null}
      initialMessages={messages ?? []}
    />
  );
}