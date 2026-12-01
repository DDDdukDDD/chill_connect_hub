import type { Metadata } from 'next';
import { PRIVATE_PAGE } from '@/lib/site';
import { ChatScreen } from '@/components/chat/ChatScreen';

type Props = { params: Promise<{ roomId: string }>; searchParams: Promise<{ text?: string | string[] }> };

// Private: one chat room; who may read it is checked by GET /api/chat/[roomId]
export const metadata: Metadata = { ...PRIVATE_PAGE, title: 'แชต' };

export default async function ChatRoomPage({ params, searchParams }: Props) {
  const { roomId } = await params;
  // ?text= : words typed in the box, waiting for the member to send (a plan's "เราสะดวก …" from My Hub)
  const { text } = await searchParams;
  const draft = typeof text === 'string' ? text.slice(0, 500) : undefined;
  // A broken link (a lone "%") opens the room's own "cannot open" state instead of an error page
  let room = roomId;
  try {
    room = decodeURIComponent(roomId);
  } catch {
    // keep it as it came
  }
  return <ChatScreen roomId={room} draft={draft} />;
}
