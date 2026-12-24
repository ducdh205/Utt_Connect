import { formatDayHeading, formatTime, vnDayKey } from '@/lib/time';
import { type GroupPos } from './MessageBubble';

/** Tin cách nhau quá 5 phút thì tách cụm; quá 15 phút (hoặc sang ngày) thì chèn mốc thời gian. */
const GROUP_GAP = 5 * 60_000;

const STAMP_GAP = 15 * 60_000;

interface Item {
  createdAt: string;
  sender: { id: string };
  pollId?: string | null;
}

export function threadLayout(messages: Item[]): { pos: GroupPos; stamp: string | null }[] {
  return messages.map((m, i) => {
    const prev = messages[i - 1];
    const next = messages[i + 1];
    const t = new Date(m.createdAt).getTime();
    const newDay = !prev || vnDayKey(prev.createdAt) !== vnDayKey(m.createdAt);
    const stampBefore = !prev || newDay || t - new Date(prev.createdAt).getTime() > STAMP_GAP;
    const joinsPrev =
      !!prev &&
      !stampBefore &&
      prev.sender.id === m.sender.id &&
      t - new Date(prev.createdAt).getTime() <= GROUP_GAP &&
      !m.pollId &&
      !prev.pollId;
    const nextT = next ? new Date(next.createdAt).getTime() : 0;
    const nextStamp = !next || vnDayKey(next.createdAt) !== vnDayKey(m.createdAt) || nextT - t > STAMP_GAP;
    const joinsNext =
      !!next && !nextStamp && next.sender.id === m.sender.id && nextT - t <= GROUP_GAP && !m.pollId && !next.pollId;
    const pos: GroupPos = joinsPrev ? (joinsNext ? 'middle' : 'last') : joinsNext ? 'first' : 'single';
    return {
      pos,
      stamp: stampBefore
        ? newDay
          ? `${formatDayHeading(m.createdAt)} lúc ${formatTime(m.createdAt)}`
          : formatTime(m.createdAt)
        : null,
    };
  });
}
