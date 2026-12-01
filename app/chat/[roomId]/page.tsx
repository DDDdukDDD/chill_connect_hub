import type { Metadata } from 'next';
import { PRIVATE_PAGE } from '@/lib/site';
import { ChatScreen } from '@/components/chat/ChatScreen';

type Props = { params: Promise<{ roomId: string }> };

// Private: one chat room; who may read it is checked by GET /api/chat/[roomId]
export const metadata: Metadata = { ...PRIVATE_PAGE, title: 'แชต' };

export default async function ChatRoomPage({ params }: Props) {
  const { roomId } = await params;
  return <ChatScreen roomId={decodeURIComponent(roomId)} />;
}
