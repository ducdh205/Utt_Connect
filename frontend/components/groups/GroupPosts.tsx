'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { SocialGroupDto } from '@utt/shared';
import { useState } from 'react';
import { ComposerBox } from '@/components/feed/ComposerBox';
import { PostComposer } from '@/components/feed/PostComposer';
import { PostList } from '@/components/feed/PostList';
import { groupPostsKey, isManager, refreshGroup } from '@/lib/groups';

/** Thẻ Bài viết: ô soạn bài (thành viên), bài của mình đang chờ duyệt, bài ghim, rồi các bài khác. */
export function GroupPosts({ group }: { group: SocialGroupDto }) {
  const qc = useQueryClient();
  const [composing, setComposing] = useState<false | 'text' | 'image'>(false);
  const member = group.myStatus === 'ACTIVE';
  const key = groupPostsKey(group.id);
  const path = `/groups/${group.id}/posts`;
  return (
    <div className="flex flex-col gap-4">
      {member && <ComposerBox onOpen={(img) => setComposing(img ? 'image' : 'text')} />}
      {!member && <p className="text-muted">Vào nhóm để đăng bài, bình luận và thả cảm xúc.</p>}
      {member && !isManager(group) && <PostList queryKey={[...key, 'pending']} path={`${path}/pending`} inGroup />}
      <PostList queryKey={[...key, 'pinned']} path={`${path}/pinned`} inGroup />
      <PostList queryKey={[...key, 'all']} path={path} emptyText="Chưa có bài viết nào khác." inGroup />
      {member && (
        <PostComposer
          open={composing !== false}
          pickOnOpen={composing === 'image'}
          groupId={group.id}
          onClose={() => setComposing(false)}
          onPosted={() => {
            void refreshGroup(qc, group.id);
            void qc.resetQueries({ queryKey: ['feed'] });
          }}
        />
      )}
    </div>
  );
}
