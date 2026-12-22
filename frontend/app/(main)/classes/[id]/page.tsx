'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { CLOSING_DAYS } from '@utt/shared';
import { DocumentsPanel } from '@/components/documents/DocumentsPanel';
import { DeadlinesTab } from '@/components/classes/DeadlinesTab';
import { GroupsTab } from '@/components/classes/GroupsTab';
import { AnnouncementsTab } from '@/components/classes/AnnouncementsTab';
import { MembersTab } from '@/components/classes/MembersTab';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useConversations, useMe } from '@/lib/chat';
import { formatShort } from '@/lib/time';

type Status = 'ACTIVE' | 'CLOSING' | 'ARCHIVED';
interface SectionDetail {
  id: string;
  code: string;
  status: Status;
  closingAt: string | null;
  course: { id: string; code: string; name: string };
  semester: { name: string };
  lecturer: { id: string; name: string };
}

const TABS = [
  { key: 'chat', label: 'Trò chuyện' },
  { key: 'announcements', label: 'Thông báo' },
  { key: 'members', label: 'Thành viên' },
  { key: 'documents', label: 'Tài liệu' },
  { key: 'groups', label: 'Nhóm' },
  { key: 'deadlines', label: 'Hạn nộp' },
] as const;
type TabKey = (typeof TABS)[number]['key'];
const isTab = (v: string | null): v is TabKey => TABS.some((t) => t.key === v);

function SectionView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const search = useSearchParams();
  const tab: TabKey = isTab(search.get('tab')) ? (search.get('tab') as TabKey) : 'chat';
  const [section, setSection] = useState<SectionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const closeRef = useRef<HTMLDialogElement>(null);
  const [members, setMembers] = useState<{ id: string; name: string; isLeader: boolean }[]>([]);
  const { data: me } = useMe();
  const { data: conversations } = useConversations();

  const load = useCallback(
    () =>
      apiFetch<SectionDetail>(`/sections/${id}`)
        .then(setSection)
        .catch((e: unknown) => setError(errorMessage(e, 'Không tải được thông tin lớp.'))),
    [id],
  );
  useEffect(() => {
    void load();
    apiFetch<{ items: { id: string; name: string; isLeader: boolean }[] }>(`/sections/${id}/members`)
      .then((r) => setMembers(r.items))
      .catch(() => undefined);
  }, [load, id]);

  const isLecturer = !!me && !!section && me.id === section.lecturer.id;
  const canManage = !!me && !!section && (me.role === 'ADMIN' || isLecturer);
  const archived = section?.status === 'ARCHIVED';
  const isLeader = !!me && members.some((m) => m.id === me.id && m.isLeader);
  const memberNames = new Map(members.map((m) => [m.id, m.name]));
  const chatConv = conversations?.find((c) => c.sectionId === id && c.type === 'SECTION');
  const annConv = conversations?.find((c) => c.sectionId === id && c.type === 'ANNOUNCEMENT');

  async function act(path: 'close' | 'reopen') {
    setBusy(true);
    setActionError(null);
    try {
      await apiFetch(`/sections/${id}/${path}`, { method: 'POST' });
      closeRef.current?.close();
      await load();
    } catch (e) {
      closeRef.current?.close();
      setActionError(errorMessage(e, 'Không thực hiện được thao tác.'));
    } finally {
      setBusy(false);
    }
  }

  const closingUntil = section?.closingAt
    ? new Date(new Date(section.closingAt).getTime() + CLOSING_DAYS * 86_400_000).toISOString()
    : null;

  return (
    <section className="flex flex-col gap-4">
      <Link href="/classes" className="flex min-h-11 items-center font-semibold text-brand underline">
        Về danh sách lớp
      </Link>
      {error && <ErrorNote>{error}</ErrorNote>}
      {section && (
        <header className="overflow-hidden rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)]">
          <div aria-hidden className="h-24 bg-linear-to-br from-brand to-av2 lg:h-36" />
          <div className="p-4">
            <Link
              href={`/courses/${section.course.id}`}
              data-testid="course-link"
              className="flex min-h-11 items-center text-sm font-semibold text-brand underline"
            >
              {section.course.code} · Trang môn học
            </Link>
            <h1 className="text-2xl font-bold text-brand">{section.course.name}</h1>
            <p>Lớp {section.code}</p>
            <p className="text-muted">Giảng viên: {section.lecturer.name}</p>
          </div>
        </header>
      )}
      {archived && (
        <p
          data-testid="archived-banner"
          className="rounded-lg border-l-4 border-accent bg-surface p-3 font-semibold text-ink"
        >
          Lớp đã lưu trữ, chỉ đọc
        </p>
      )}
      {section?.status === 'CLOSING' && (
        <p data-testid="closing-banner" className="rounded-lg border-l-4 border-accent bg-surface p-3 text-ink">
          Môn đã kết thúc. Lớp vẫn nhắn tin được{closingUntil ? ` đến ${formatShort(closingUntil)}` : ''}, sau đó chuyển
          sang chỉ đọc.
        </p>
      )}
      {actionError && <ErrorNote>{actionError}</ErrorNote>}
      {isLecturer && section?.status === 'ACTIVE' && (
        <button
          type="button"
          onClick={() => closeRef.current?.showModal()}
          className="min-h-11 rounded-lg border border-brand bg-surface px-4 font-bold text-brand"
        >
          Kết thúc môn
        </button>
      )}
      {isLecturer && section?.status === 'CLOSING' && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void act('reopen')}
          className="min-h-11 rounded-lg bg-accent px-4 font-bold text-on-accent disabled:opacity-60"
        >
          Mở lại
        </button>
      )}

      <div
        role="tablist"
        aria-label="Nội dung lớp"
        className="no-scrollbar flex gap-1 overflow-x-auto rounded-lg bg-surface px-2 shadow-[0_1px_2px_rgb(0_0_0/0.12)]"
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls="tabpanel"
            onClick={() => router.replace(`/classes/${id}?tab=${t.key}`, { scroll: false })}
            className={`min-h-12 shrink-0 border-b-[3px] px-3 font-semibold ${tab === t.key ? 'border-accent text-brand' : 'border-transparent text-muted hover:bg-hover'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="tabpanel" aria-labelledby={`tab-${tab}`} className="flex flex-col gap-4">
        {tab === 'chat' && (
          <>
            <h2 className="text-lg font-bold text-brand">Trò chuyện</h2>
            {chatConv ? (
              <Link
                href={`/chat/${chatConv.id}`}
                className="flex min-h-11 items-center rounded-lg bg-accent px-4 font-bold text-on-accent"
                data-testid="open-chat"
              >
                Mở nhóm chat của lớp
              </Link>
            ) : (
              <p className="text-muted">{conversations ? 'Bạn không thuộc nhóm chat của lớp này.' : 'Đang tải...'}</p>
            )}
          </>
        )}
        {tab === 'announcements' &&
          (annConv ? (
            <AnnouncementsTab conversationId={annConv.id} isLecturer={isLecturer} archived={!!archived} meId={me?.id} />
          ) : (
            <>
              <h2 className="text-lg font-bold text-brand">Thông báo của lớp</h2>
              <p className="text-muted">
                {conversations ? 'Bạn không thuộc kênh thông báo của lớp này.' : 'Đang tải...'}
              </p>
            </>
          ))}
        {tab === 'members' && <MembersTab sectionId={id} canManage={canManage && !archived} />}
        {tab === 'documents' && section && (
          <DocumentsPanel courseId={section.course.id} sectionId={id} canUpload={!archived} />
        )}
        {tab === 'groups' && (
          <GroupsTab sectionId={id} canManage={(canManage || isLeader) && !archived} names={memberNames} />
        )}
        {tab === 'deadlines' && <DeadlinesTab sectionId={id} canCreate={canManage && !archived} />}
      </div>

      <dialog
        ref={closeRef}
        aria-label="Xác nhận kết thúc môn"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        className="m-0 mt-auto w-full max-w-none rounded-t-2xl bg-surface p-0 text-ink backdrop:bg-black/50 lg:m-auto lg:max-w-md lg:rounded-2xl"
      >
        <div className="flex flex-col gap-3 p-4">
          <p className="text-lg font-bold text-brand">Kết thúc môn?</p>
          <p>
            Cả lớp sẽ nhận thông báo. Trong {CLOSING_DAYS} ngày tới lớp vẫn nhắn tin được và bạn có thể mở lại. Sau{' '}
            {CLOSING_DAYS} ngày, lớp chuyển sang lưu trữ: chỉ đọc và không mở lại được.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void act('close')}
            className="min-h-11 rounded-lg bg-accent px-3 font-semibold text-on-accent disabled:opacity-60"
          >
            Kết thúc môn
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => closeRef.current?.close()}
            className="min-h-11 rounded-lg border border-brand px-3 font-semibold text-brand disabled:opacity-60"
          >
            Hủy
          </button>
        </div>
      </dialog>
    </section>
  );
}

export default function SectionPage() {
  return (
    <Suspense fallback={<p className="text-muted">Đang tải...</p>}>
      <SectionView />
    </Suspense>
  );
}
