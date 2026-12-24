import { GROUP_VISIBILITY_HINTS, GROUP_VISIBILITY_LABELS, type SocialGroupDto } from '@utt/shared';
import { Card } from '@/components/ui/Card';
import { formatDate } from '@/lib/time';

export function GroupAbout({ group: g }: { group: SocialGroupDto }) {
  return (
    <Card as="section" className="flex flex-col gap-3 p-4">
      <h2 className="text-lg font-bold text-ink">Giới thiệu</h2>
      <p className={`break-words whitespace-pre-wrap ${g.description ? 'text-ink' : 'text-muted'}`}>
        {g.description || 'Nhóm chưa có lời giới thiệu.'}
      </p>
      {g.rules && (
        <>
          <h3 className="font-bold text-ink">Nội quy</h3>
          <p className="break-words whitespace-pre-wrap text-ink">{g.rules}</p>
        </>
      )}
      <div className="border-t border-line pt-3">
        <p className="font-semibold text-ink">{GROUP_VISIBILITY_LABELS[g.visibility]}</p>
        <p className="text-sm text-muted">{GROUP_VISIBILITY_HINTS[g.visibility]}</p>
        <p className="mt-2 text-sm text-muted">Lập ngày {formatDate(g.createdAt)}</p>
      </div>
    </Card>
  );
}
