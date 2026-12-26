// Shared by the messaging Server Actions and the chat UI.
// (A "use server" file may only export async functions, so constants live here.)
export const MAX_MESSAGE = 5000;

export type ChatMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  sent_at: string;
};
