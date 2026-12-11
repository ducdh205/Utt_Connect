'use client';

/* eslint-disable @next/next/no-img-element */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BIO_MAX, type AttachmentDto, type ConversationDto, type ProfileDto } from '@utt/shared';
import { Camera, GraduationCap, MessageCircle, Pencil, ShieldCheck } from 'lucide-react';
import { useRef, useState } from 'react';
import { BadgeChips } from '@/components/community/BadgeChips';
import { useChatDock } from '@/components/chat/ChatDock';
import { ComposerBox } from '@/components/feed/ComposerBox';
import { PostList } from '@/components/feed/FeedView';
import { PostComposer } from '@/components/feed/PostComposer';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { ComposerDialog } from '@/components/ui/ComposerDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { Skeleton } from '@/components/ui/Skeleton';
import { Tabs } from '@/components/ui/Tabs';
import { ApiError, apiFetch } from '@/lib/api';
import { meKey, useMe } from '@/lib/chat';

export const ROLE_LABELS: Record<ProfileDto['role'], string> = {
  STUDENT: 'Sinh viên',
  LECTURER: 'Giảng viên',
  MODERATOR: 'Điều hành viên',
  ADMIN: 'Quản trị viên',
};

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
  const q = useQuery({ queryKey: profileKey(id), queryFn: () => apiFetch<ProfileDto>(`/users/${encodeURIComponent(id)}`) });
  const profile = q.data;
  const isMe = !!me && me.id === id;

  async function message() {
    setBusy(true);
    setNote(null);
    try {
      const conv = await apiFetch<ConversationDto>('/conversations/direct', { method: 'POST', body: JSON.stringify({ userId: id }) });
      dock.open(conv.id);
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : 'Không mở được hội thoại.');
    } finally {
      setBusy(false);
    }
  }

  function saved(p: ProfileDto) {
    qc.setQueryData(profileKey(id), p);
    void qc.invalidateQueries({ queryKey: meKey });
    void qc.invalidateQueries({ queryKey: ['feed'] });
    void qc.invalidateQueries({ queryKey: ['user-posts', id] });
  }

  if (q.error) {
    return (
      <div className="mx-auto max-w-[680px] px-4 pt-4">
        <p role="alert" className="rounded-lg bg-surface p-4 shadow-[0_1px_2px_rgb(0_0_0/0.12)]">
          {q.error instanceof ApiError ? q.error.message : 'Không tải được hồ sơ.'}
        </p>
      </div>
    );
  }

  return (
    <div className="pb-24 lg:pb-8">
      <div className="bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)]">
        <div className="mx-auto max-w-[1000px]">
          <div className="relative">
            <div className="aspect-[3/1] max-h-[360px] w-full overflow-hidden bg-linear-to-br from-brand to-av6 lg:rounded-b-lg">
              {profile?.coverUrl && <img src={profile.coverUrl} alt="Ảnh bìa" className="h-full w-full object-cover" />}
            </div>
            {isMe && <ImageButton kind="cover" label="Đổi ảnh bìa" onSaved={saved} onError={setNote} className="absolute right-4 bottom-4" />}
          </div>
          <div className="flex flex-col items-center gap-3 px-4 pb-4 lg:flex-row lg:items-end lg:gap-4 lg:px-8">
            <div className="relative -mt-16 lg:-mt-10">
              {profile ? <Avatar name={profile.name} id={profile.id} src={profile.avatarUrl} size="hero" ring /> : <Skeleton className="h-32 w-32 rounded-full lg:h-40 lg:w-40" />}
              {isMe && <ImageButton kind="avatar" label="Đổi ảnh đại diện" onSaved={saved} onError={setNote} className="absolute right-1 bottom-1" />}
            </div>
            <div className="flex min-w-0 flex-1 flex-col items-center gap-1 lg:items-start lg:pb-2">
              {profile ? <h1 className="text-center text-3xl font-bold text-ink lg:text-left">{profile.name}</h1> : <Skeleton className="h-8 w-56" />}
              {profile && (
                <p className="text-center text-muted lg:text-left">
                  <span>{ROLE_LABELS[profile.role]}</span>
                  {profile.department && <span> · {profile.department.name}</span>}
                </p>
              )}
              {profile && <BadgeChips userId={profile.id} />}
            </div>
            <div className="flex items-center gap-2 lg:pb-3">
              {isMe ? (
                <button type="button" onClick={() => setEditing(true)} className="flex min-h-10 items-center gap-2 rounded-md bg-hover px-4 font-semibold text-ink">
                  <Pencil size={18} aria-hidden />
                  Chỉnh sửa trang cá nhân
                </button>
              ) : (
                profile &&
                !blocked && (
                  <>
                    <button type="button" disabled={busy} onClick={() => void message()} className="flex min-h-10 items-center gap-2 rounded-md bg-accent px-4 font-bold text-brand disabled:opacity-50">
                      <MessageCircle size={18} aria-hidden />
                      Nhắn tin
                    </button>
                    <SafetyMenu targetType="USER" targetId={profile.id} noun="người dùng" block={{ userId: profile.id, name: profile.name }} onBlocked={() => setBlocked(true)} />
                  </>
                )
              )}
            </div>
          </div>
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
        {blocked && <p role="status">Bạn đã chặn người này.</p>}
        {profile && (tab === 'about' || tab === 'posts') && (
          <Card as="aside" className={`flex flex-col gap-3 p-4 lg:sticky lg:top-18 lg:w-[360px] lg:shrink-0 ${tab === 'posts' ? 'hidden lg:flex' : ''}`}>
            <h2 className="text-xl font-bold text-ink">Giới thiệu</h2>
            {profile.bio ? <p className="text-center break-words whitespace-pre-wrap text-ink">{profile.bio}</p> : isMe && <p className="text-center text-muted">Thêm vài dòng giới thiệu về bạn.</p>}
            {isMe && (
              <button type="button" onClick={() => setEditing(true)} className="min-h-10 rounded-md bg-hover font-semibold text-ink">
                {profile.bio ? 'Chỉnh sửa tiểu sử' : 'Thêm tiểu sử'}
              </button>
            )}
            <ul className="flex flex-col gap-2 text-ink">
              {profile.department && (
                <li className="flex items-center gap-2">
                  <GraduationCap size={20} aria-hidden className="text-muted" />
                  {profile.department.name}
                </li>
              )}
              {(profile.role === 'MODERATOR' || profile.role === 'ADMIN') && (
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
            {!blocked && <PostList queryKey={['user-posts', id]} path={`/users/${encodeURIComponent(id)}/posts`} emptyText="Chưa có bài viết nào." />}
          </section>
        )}
      </div>

      {isMe && (
        <PostComposer
          open={composing !== false}
          pickOnOpen={composing === 'image'}
          onClose={() => setComposing(false)}
          onPosted={() => {
            void qc.resetQueries({ queryKey: ['user-posts', id] });
            void qc.resetQueries({ queryKey: ['feed'] });
          }}
        />
      )}
      {isMe && profile && <EditProfileDialog open={editing} profile={profile} onClose={() => setEditing(false)} onSaved={saved} />}
      {!profile && !q.error && <span className="sr-only">Đang tải...</span>}
    </div>
  );
}

/** Nút máy ảnh tròn: chọn ảnh, tải lên, đặt làm ảnh đại diện hoặc ảnh bìa. */
function ImageButton({
  kind,
  label,
  onSaved,
  onError,
  className = '',
}: {
  kind: 'avatar' | 'cover';
  label: string;
  onSaved: (p: ProfileDto) => void;
  onError: (m: string | null) => void;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    onError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const att = await apiFetch<AttachmentDto>('/uploads', { method: 'POST', body: form });
      onSaved(await apiFetch<ProfileDto>('/me/profile', { method: 'PATCH', body: JSON.stringify(kind === 'avatar' ? { avatarId: att.id } : { coverId: att.id }) }));
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Không đổi được ảnh.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <input ref={input} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => void pick(e)} data-testid={`${kind}-input`} />
      <button
        type="button"
        aria-label={label}
        title={label}
        disabled={busy}
        onClick={() => input.current?.click()}
        className={`flex items-center gap-2 rounded-full bg-hover font-semibold text-ink shadow disabled:opacity-60 ${kind === 'avatar' ? 'h-10 w-10 justify-center' : 'min-h-10 px-3'} ${className}`}
      >
        <Camera size={20} aria-hidden />
        {kind === 'cover' && <span className="hidden sm:inline">{busy ? 'Đang tải...' : 'Đổi ảnh bìa'}</span>}
      </button>
    </>
  );
}

function EditProfileDialog({ open, profile, onClose, onSaved }: { open: boolean; profile: ProfileDto; onClose: () => void; onSaved: (p: ProfileDto) => void }) {
  const [bio, setBio] = useState(profile.bio ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved(await apiFetch<ProfileDto>('/me/profile', { method: 'PATCH', body: JSON.stringify({ bio }) }));
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không lưu được.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ComposerDialog open={open} title="Chỉnh sửa trang cá nhân" onClose={onClose} dirty={bio !== (profile.bio ?? '')} busy={busy} onSubmit={(e) => void submit(e)}>
      <p className="text-muted">Đổi ảnh đại diện và ảnh bìa bằng nút máy ảnh trên trang cá nhân.</p>
      <label className="flex flex-col gap-1">
        <span className="font-semibold text-ink">Tiểu sử</span>
        <textarea
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          maxLength={BIO_MAX}
          rows={4}
          placeholder="Mô tả về bạn"
          className="resize-none rounded-lg border border-line bg-surface px-3 py-2 text-base text-ink"
        />
        <span className="self-end text-sm text-muted">
          {bio.length}/{BIO_MAX}
        </span>
      </label>
      {error && <ErrorNote>{error}</ErrorNote>}
      <button type="submit" disabled={busy} className="min-h-10 w-full rounded-md bg-accent font-bold text-brand disabled:opacity-50">
        Lưu
      </button>
    </ComposerDialog>
  );
}
