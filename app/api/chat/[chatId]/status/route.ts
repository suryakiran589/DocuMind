import { getSupabaseServer } from "@/utils/supabaseServer";
import { NextRequest } from "next/server";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ chatId: string }> }
) {
  const { chatId } = await context.params;
  const supabase = await getSupabaseServer();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: chat, error } = await supabase
    .from("chats")
    .select("status, error_message")
    .eq("id", chatId)
    .eq("user_id", user.id)
    .single();

  if (error || !chat) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  return Response.json(chat);
}