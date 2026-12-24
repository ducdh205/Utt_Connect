'use client';

/* eslint-disable @next/next/no-img-element */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isStaff, type ConversationDto, type ProfileDto } from '@utt/shared';
import { GraduationCap, MessageCircle, Pencil, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { BadgeChips } from '@/components/community/BadgeChips';
import { useChatDock } from '@/components/chat/ChatDock';
import { ComposerBox } from '@/components/feed/ComposerBox';
import { PostList } from '@/components/feed/PostList';
import { PostComposer } from '@/components/feed/PostComposer';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { loadFailed, LoadState } from '@/components/ui/LoadState';
import { Skeleton } from '@/components/ui/Skeleton';
import { Tabs } from '@/components/ui/Tabs';
import { apiFetch, errorMessage } from '@/lib/api';
import { meKey, useMe } from '@/lib/chat';
import { reloadPosts } from '@/lib/post-cache';
import { ROLE_LABELS } from '@/lib/labels';
import { ImageButton } from './ImageButton';
import { EditProfileDialog } from './EditProfileDialog';

type Tab = 'posts' | 'about';

const profileKey = (id: string) => ['profile', id] as const;

export function ProfileView({ id }: { id: string }) {
  const { data: me } = useMe();
  const qc = useQueryClient();

  const dock = useChatDock();
  const [tab, setTab] = useState<Tab>('posts');
  const [blocked, setBlocked] = useState(false);
  const [editing, setEditing] = useState(false);
  const [composing, setComposing] = useState<false | 'text' | 'image'>(false);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: profileKey(id),
    queryFn: () => apiFetch<ProfileDto>(`/users/${encodeURIComponent(id)}`),
  });
  const profile = q.data;
  const isMe = !!me && me.id === id;

  async function message() {
    setBusy(true);
    setNote(null);
    try {
      const conv = await apiFetch<ConversationDto>('/conversations/direct', {
        method: 'POST',
        body: JSON.stringify({ userId: id }),
      });
      dock.open(conv.id);
    } catch (e) {
      setNote(errorMessage(e, 'Không mở được hội thoại.'));
    } finally {
      setBusy(false);
    }
  }

  const saveImage = (field: 'avatarId' | 'coverId') => async (attachmentId: string) =>
    saved(
      await apiFetch<ProfileDto>('/me/profile', { method: 'PATCH', body: JSON.stringify({ [field]: attachmentId }) }),
    );

  function saved(p: ProfileDto) {
    qc.setQueryData(profileKey(id), p);
    void qc.invalidateQueries({ queryKey: meKey });
    void qc.invalidateQueries({ queryKey: ['feed'] });
    void qc.invalidateQueries({ queryKey: ['user-posts', id] });
  }

  const head = 'flex flex-col items-center gap-3 px-4 pb-4 lg:flex-row lg:items-end lg:gap-4 lg:px-8';

  if (loadFailed(q)) {
    return (
      <div className="mx-auto max-w-[680px] px-4 pt-4">
        <LoadState
          q={q}
          label="Đang tải hồ sơ…"
          message="Không tải được hồ sơ."
          back={
            <Link href="/" className="flex min-h-11 items-center font-semibold text-info hover:underline">
              Về bảng tin
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="pb-24">
      <div className="bg-surface">
        <div className="mx-auto max-w-[1000px]">
          <div className="relative">
            <div className="aspect-[3/1] max-h-[360px] w-full overflow-hidden bg-linear-to-br from-av1 to-av6 lg:rounded-b-lg">
              {profile?.coverUrl && <img src={profile.coverUrl} alt="Ảnh bìa" className="h-full w-full object-cover" />}
            </div>
            {isMe && (
              <ImageButton
                kind="cover"
                label="Đổi ảnh bìa"
                save={saveImage('coverId')}
                onError={setNote}
                className="absolute right-4 bottom-4"
              />
            )}
          </div>
          {profile ? (
            <div className={head}>
              <div data-testid="profile-avatar" className="relative -mt-[64px] lg:-mt-[40px]">
                <Avatar name={profile.name} id={profile.id} src={profile.avatarUrl} size="hero" ring />
                {isMe && (
                  <ImageButton
                    kind="avatar"
                    label="Đổi ảnh đại diện"
                    save={saveImage('avatarId')}
                    onError={setNote}
                    className="absolute right-1 bottom-1"
                  />
                )}
              </div>
              <div className="flex max-w-full min-w-0 flex-1 flex-col items-center gap-1 lg:items-start lg:pb-2">
                <h1 className="max-w-full text-center text-3xl font-bold break-words text-ink lg:text-left">
                  {profile.name}
                </h1>
                <p className="max-w-full text-center text-muted lg:text-left">
                  <span>{ROLE_LABELS[profile.role]}</span>
                  {profile.department && <span> · {profile.department.name}</span>}
                </p>
                <BadgeChips userId={profile.id} />
              </div>
              <div className="flex items-center gap-2 lg:pb-3">
                {isMe ? (
                  <Button variant="quiet" onClick={() => setEditing(true)}>
                    <Pencil size={18} aria-hidden />
                    Chỉnh sửa trang cá nhân
                  </Button>
                ) : (
                  !blocked && (
                    <>
                      <Button busy={busy} busyLabel="Đang mở…" onClick={() => void message()}>
                        <MessageCircle size={18} aria-hidden />
                        Nhắn tin
                      </Button>
                      <SafetyMenu
                        targetType="USER"
                        targetId={profile.id}
                        noun="người dùng"
                        block={{ userId: profile.id, name: profile.name }}
                        onBlocked={() => setBlocked(true)}
                      />
                    </>
                  )
                )}
              </div>
            </div>
          ) : (
            <LoadState q={q} label="Đang tải hồ sơ…" message="Không tải được hồ sơ.">
              <div aria-hidden className={head}>
                <Skeleton className="relative -mt-[64px] size-[128px] rounded-full ring-4 ring-surface lg:-mt-[40px] lg:size-[160px]" />
                <div className="flex flex-col items-center gap-2 lg:items-start lg:pb-3">
                  <Skeleton className="h-8 w-56" />
                  <Skeleton className="h-4 w-40" />
                </div>
              </div>
            </LoadState>
          )}
          <div className="mx-4 border-t border-line lg:mx-8">
            <Tabs<Tab>
              label="Mục trên trang cá nhân"
              value={tab}
              onChange={setTab}
              items={[
                { value: 'posts', label: 'Bài viết' },
                { value: 'about', label: 'Giới thiệu' },
              ]}
            />
          </div>
        </div>
      </div>

      <div className="mx-auto flex max-w-[1000px] flex-col gap-4 px-4 pt-4 lg:flex-row lg:items-start lg:px-8">
        {note && (
          <div className="lg:hidden">
            <ErrorNote>{note}</ErrorNote>
          </div>
        )}
        {blocked && (
          <Card role="status" className="p-4">
            Bạn đã chặn người này.
          </Card>
        )}
        {profile && (tab === 'about' || tab === 'posts') && (
          <Card
            as="aside"
            className={`flex flex-col gap-3 p-4 lg:sticky lg:top-4 lg:w-[360px] lg:shrink-0 ${tab === 'posts' ? 'hidden lg:flex' : ''}`}
          >
            <h2 className="text-xl font-bold text-ink">Giới thiệu</h2>
            {profile.bio ? (
              <p className="text-center break-words whitespace-pre-wrap text-ink">{profile.bio}</p>
            ) : (
              isMe && <p className="text-center text-muted">Thêm vài dòng giới thiệu về bạn.</p>
            )}
            {isMe && (
              <Button variant="quiet" onClick={() => setEditing(true)}>
                {profile.bio ? 'Chỉnh sửa tiểu sử' : 'Thêm tiểu sử'}
              </Button>
            )}
            <ul className="flex flex-col gap-2 text-ink">
              {profile.department && (
                <li className="flex items-center gap-2 wrap-anywhere">
                  <GraduationCap size={20} aria-hidden className="text-muted" />
                  {profile.department.name}
                </li>
              )}
              {isStaff(profile.role) && (
                <li className="flex items-center gap-2">
                  <ShieldCheck size={20} aria-hidden className="text-muted" />
                  Thành viên ban điều hành UTT Connect
                </li>
              )}
            </ul>
          </Card>
        )}
        {tab === 'posts' && (
          <section aria-label="Bài viết" className="flex min-w-0 flex-1 flex-col gap-4">
            {note && (
              <div className="hidden lg:block">
                <ErrorNote>{note}</ErrorNote>
              </div>
            )}
            {isMe && <ComposerBox onOpen={(img) => setComposing(img ? 'image' : 'text')} />}
            {!blocked && (
              <PostList
                queryKey={['user-posts', id]}
                path={`/users/${encodeURIComponent(id)}/posts`}
                emptyText="Chưa có bài viết nào."
              />
            )}
          </section>
        )}
      </div>

      {isMe && (
        <PostComposer
          open={composing !== false}
          pickOnOpen={composing === 'image'}
          onClose={() => setComposing(false)}
          onPosted={() => {
            void reloadPosts(qc, ['user-posts', id]);
            void qc.resetQueries({ queryKey: ['feed'] });
          }}
        />
      )}
      {isMe && profile && (
        <EditProfileDialog open={editing} profile={profile} onClose={() => setEditing(false)} onSaved={saved} />
      )}
    </div>
  );
}
