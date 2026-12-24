'use client';

import { useQueryClient } from '@tanstack/react-query';
import { CLOSING_DAYS } from '@utt/shared';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AnnouncementsTab } from '@/components/classes/AnnouncementsTab';
import { ClassCover } from '@/components/classes/ClassCover';
import { DeadlinesTab } from '@/components/classes/DeadlinesTab';
import { GroupsTab } from '@/components/classes/GroupsTab';
import { MembersTab } from '@/components/classes/MembersTab';
import { NextDue } from '@/components/classes/NextDue';
import { DocumentsPanel } from '@/components/documents/DocumentsPanel';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { isDenied, LoadState } from '@/components/ui/LoadState';
import { CardSkeleton, RowSkeleton, TextSkeleton } from '@/components/ui/Skeleton';
import { TabPanels } from '@/components/ui/TabPanels';
import { Tabs } from '@/components/ui/Tabs';
import { apiFetch, errorMessage } from '@/lib/api';
import { useConversations, useMe } from '@/lib/chat';
import { useSectionDeadlines } from '@/lib/deadlines';
import { sectionsKey, useKnownSection, useSection } from '@/lib/sections';
import { formatShort } from '@/lib/time';

const TABS = [
  { value: 'announcements', label: 'Thông báo' },
  { value: 'deadlines', label: 'Hạn nộp' },
  { value: 'chat', label: 'Trò chuyện' },
  { value: 'documents', label: 'Tài liệu' },
  { value: 'members', label: 'Thành viên' },
  { value: 'groups', label: 'Nhóm' },
] as const;
type Tab = (typeof TABS)[number]['value'];

const PageSkeleton = () => (
  <>
    <CardSkeleton />
    <RowSkeleton rows={3} />
  </>
);

function SectionView() {
  const { id } = useParams<{ id: string }>();
  const wanted = useSearchParams().get('tab');
  const tab: Tab = TABS.find((t) => t.value === wanted)?.value ?? 'announcements';
  const qc = useQueryClient();
  const q = useSection(id);
  const detail = q.data;
  const listed = useKnownSection(id);
  const section = detail ?? (isDenied(q.error) ? undefined : listed);
  const deadlines = useSectionDeadlines(id);
  const { data: me } = useMe();
  const chats = useConversations();
  const [closing, setClosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isLecturer = !!me && me.id === section?.lecturer.id;
  // Chưa biết trạng thái thật của lớp thì chưa đưa ra nút nào.
  const open = !!detail && detail.status !== 'ARCHIVED';
  const canManage = open && (me?.role === 'ADMIN' || isLecturer);
  const isLeader = !!detail?.members.some((m) => m.id === me?.id && m.isLeader);
  const chatConv = chats.data?.find((c) => c.sectionId === id && c.type === 'SECTION');
  const annConv = chats.data?.find((c) => c.sectionId === id && c.type === 'ANNOUNCEMENT');

  async function act(path: 'close' | 'reopen') {
    await apiFetch(`/sections/${id}/${path}`, { method: 'POST' });
    await qc.invalidateQueries({ queryKey: sectionsKey });
  }

  async function reopen() {
    setBusy(true);
    setError(null);
    try {
      await act('reopen');
    } catch (e) {
      setError(errorMessage(e, 'Không thực hiện được thao tác.'));
    } finally {
      setBusy(false);
    }
  }

  const closingUntil = detail?.closingAt
    ? new Date(new Date(detail.closingAt).getTime() + CLOSING_DAYS * 86_400_000).toISOString()
    : null;

  return (
    <section className="flex flex-col gap-4">
      {section && (
        <div className="-mx-4 -mt-4 lg:m-0">
          <ClassCover section={section} size="page" />
          <div className="more-right overflow-hidden bg-surface lg:rounded-b-2xl lg:px-3">
            <Tabs
              label="Nội dung lớp"
              idPrefix="tab"
              panelId="tabpanel"
              items={[...TABS]}
              value={tab}
              onChange={(t) => window.history.replaceState(null, '', `/classes/${id}?tab=${t}`)}
            />
          </div>
        </div>
      )}
      <LoadState
        q={q}
        label="Đang tải thông tin lớp…"
        message="Không tải được thông tin lớp."
        back={
          <Link href="/classes" className="flex min-h-11 items-center font-semibold text-brand underline">
            Về danh sách lớp
          </Link>
        }
      >
        {!section ? <PageSkeleton /> : tab === 'members' && <RowSkeleton />}
      </LoadState>
      {detail?.status === 'ARCHIVED' && (
        <Card data-testid="archived-banner" className="p-4 font-semibold text-ink">
          Lớp đã lưu trữ, chỉ đọc
        </Card>
      )}
      {detail?.status === 'CLOSING' && (
        <Card data-testid="closing-banner" className="border-l-4 border-accent p-4 text-ink">
          Môn đã kết thúc. Lớp vẫn nhắn tin được{closingUntil ? ` đến ${formatShort(closingUntil)}` : ''}, sau đó chuyển
          sang chỉ đọc.
        </Card>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      {isLecturer && detail?.status === 'ACTIVE' && (
        <Button variant="outline" onClick={() => setClosing(true)} className="lg:self-start">
          Kết thúc môn
        </Button>
      )}
      {isLecturer && detail?.status === 'CLOSING' && (
        <Button busy={busy} onClick={() => void reopen()} className="lg:self-start">
          Mở lại
        </Button>
      )}

      {section && (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
          <TabPanels tabs={TABS} value={tab}>
            {(shown) => (
              <>
                {shown === 'announcements' && (
                  <>
                    <h2 className="text-lg font-bold text-brand">Thông báo của lớp</h2>
                    {annConv ? (
                      <AnnouncementsTab
                        conversationId={annConv.id}
                        isLecturer={isLecturer}
                        canPost={isLecturer && open}
                        meId={me?.id}
                      />
                    ) : (
                      chats.data && <EmptyState title="Bạn không thuộc kênh thông báo của lớp này." />
                    )}
                  </>
                )}
                {shown === 'deadlines' && <DeadlinesTab sectionId={id} canCreate={canManage} />}
                {shown === 'chat' && (
                  <>
                    <h2 className="text-lg font-bold text-brand">Trò chuyện</h2>
                    {chatConv ? (
                      <Link
                        href={`/chat/${chatConv.id}`}
                        className="flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 font-bold text-on-accent"
                        data-testid="open-chat"
                      >
                        Mở nhóm chat của lớp
                      </Link>
                    ) : (
                      chats.data && <EmptyState title="Bạn không thuộc nhóm chat của lớp này." />
                    )}
                  </>
                )}
                {(shown === 'announcements' || shown === 'chat') && !chats.data && (
                  <LoadState q={chats} label="Đang tải…" message="Không tải được hội thoại của lớp.">
                    <Card className="p-4">
                      <TextSkeleton lines={3} />
                    </Card>
                  </LoadState>
                )}
                {shown === 'documents' && (
                  <DocumentsPanel courseId={section.course.id} sectionId={id} canUpload={open} />
                )}
                {shown === 'members' && detail && <MembersTab sectionId={id} members={detail.members} canManage={canManage} />}
                {shown === 'groups' && (
                  <GroupsTab sectionId={id} canManage={canManage || (isLeader && open)} members={detail?.members ?? []} />
                )}
              </>
            )}
          </TabPanels>
          <Card as="aside" aria-label="Hạn gần nhất" className="hidden flex-col gap-3 p-4 xl:flex">
            <h2 className="font-bold text-ink">Hạn gần nhất</h2>
            <NextDue q={deadlines} sectionId={id} />
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={closing}
        title="Xác nhận kết thúc môn"
        confirmLabel="Kết thúc môn"
        errorFallback="Không thực hiện được thao tác."
        onClose={() => setClosing(false)}
        onConfirm={() => act('close')}
      >
        <p>
          Cả lớp sẽ nhận thông báo. Trong {CLOSING_DAYS} ngày tới lớp vẫn nhắn tin được và bạn có thể mở lại. Sau{' '}
          {CLOSING_DAYS} ngày, lớp chuyển sang lưu trữ: chỉ đọc và không mở lại được.
        </p>
      </ConfirmDialog>
    </section>
  );
}

export default function SectionPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SectionView />
    </Suspense>
  );
}
