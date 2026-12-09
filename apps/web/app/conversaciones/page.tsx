import { redirect } from "next/navigation";

/** Conversaciones lived here; chat is now the candidatos side panel. */
export default function ConversationsRedirect() {
  redirect("/candidatos");
}
