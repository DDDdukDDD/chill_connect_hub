import type { Metadata } from 'next';
import { PRIVATE_PAGE } from '@/lib/site';
import { ChatScreen } from '@/components/chat/ChatScreen';

// Private: a member's own chats, never in search or the sitemap
export const metadata: Metadata = { ...PRIVATE_PAGE, title: 'แชต' };

export default function ChatPage() {
  return <ChatScreen />;
}
