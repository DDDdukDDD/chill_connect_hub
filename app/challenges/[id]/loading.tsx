import { DetailLoading } from '@/components/detail/DetailLoading';

/** Shown the moment the page is opened, while it renders on the server (the list cards do not load it ahead, BE-537) */
export default function Loading() {
  return <DetailLoading />;
}
