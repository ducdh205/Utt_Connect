'use client';

/* eslint-disable @next/next/no-img-element */
import { useQueryClient } from '@tanstack/react-query';
import {
  COMMUNITY_BODY_MAX,
  COMMUNITY_KIND_LABELS,
  COMMUNITY_PHOTOS_MAX,
  COMMUNITY_PLACE_MAX,
  COMMUNITY_RULES,
  COMMUNITY_SIDE_LABEL,
  COMMUNITY_SIDES,
  COMMUNITY_TITLE_MAX,
  fieldLabel,
  isRequired,
  PAY_UNIT_LABELS,
  PAY_UNITS,
  type CommunityField,
  type CommunityKind,
  type CommunityPostDto,
  type CommunitySide,
} from '@utt/shared';
import { ImagePlus, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Button } from '@/components/ui/Button';
import { ComposerDialog } from '@/components/ui/ComposerDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { UploadStatus } from '@/components/ui/UploadStatus';
import { ApiError, apiFetch, errorMessage } from '@/lib/api';
import { communityKeys, filtersPrice } from '@/lib/community';
import { formatVnd } from '@/lib/format';
import { vnDayKey } from '@/lib/time';
import { pickImages, useUpload } from '@/lib/upload';
import { CourseSelect, type Course } from './CourseSelect';
import { AmountField, amountText, Field, FIELD, FieldHint, readAmount } from './fields';

/** Giá thuê thấp hơn mức này thường là gõ thiếu chữ "tr". */
const LOW_RENT = 100_000;

/** Tên các ô có thể báo lỗi, theo thứ tự trên màn hình. */
const NAMES = ['side', 'title', 'price', 'payUnit', 'place', 'happenedOn', 'body', 'course'] as const;
type Errors = Partial<Record<(typeof NAMES)[number], string>>;

const empty = (label: string) => `${label} không được để trống.`;
const askLowRent = (price: number) => `Giá ${formatVnd(price)} mỗi tháng có đúng không? Ví dụ 2,5 triệu thì gõ 2,5tr.`;

/** Giá trị gửi lên máy chủ. Số tiền chưa hiểu được thì `price` là câu báo lỗi. */
const toFields = (form: ReturnType<typeof formOf>) => ({
  side: form.side,
  title: form.title.trim() || null,
  price: readAmount(form.price, 1),
  // Không ghi lương thì đơn vị chẳng để làm gì.
  payUnit: (form.price.trim() && form.payUnit) || null,
  place: form.place.trim() || null,
  happenedOn: form.happenedOn || null,
  body: form.body.trim() || null,
  courseId: form.course?.id ?? null,
  photoIds: form.photos.map((p) => p.id),
});

const formOf = (post?: CommunityPostDto) => ({
  side: post?.side ?? (null as CommunitySide | null),
  title: post?.title ?? '',
  price: amountText(post?.price ?? null),
  payUnit: post?.payUnit ?? '',
  place: post?.place ?? '',
  happenedOn: post?.happenedOn ?? '',
  body: post?.body ?? '',
  course: post?.course ?? (null as Course | null),
  /** Chữ đang gõ ở ô tìm môn, chưa chọn môn nào. */
  courseText: '',
  photos: post?.photos.map((p, i) => ({ id: p.id, name: `Ảnh ${i + 1}` })) ?? [],
});

interface Draft {
  kind: CommunityKind;
  form: ReturnType<typeof formOf>;
  /** Đang gửi: chưa biết có lên không, nên không mở ra để khỏi gửi hai lần. */
  sending: boolean;
  /** Đã gửi mà mất kết nối: bài có thể đã lên rồi. */
  lost: boolean;
}
/** Bài mới soạn dở, mới nhất trước. Chỉ trong bộ nhớ, như nháp tin nhắn: đăng xuất hay hết phiên đều tải lại trang. */
let drafts: Draft[] = [];

/** Đăng bài vào mục `kind`, hoặc sửa bài khi có `post`. Ô nào hiện theo COMMUNITY_RULES. Chỉ gắn vào trang khi đang mở. */
export function CommunityForm({
  kind,
  post,
  onClose,
  onSaved,
}: {
  kind: CommunityKind;
  post?: CommunityPostDto;
  /** Đóng mà không đăng, không lưu. */
  onClose: () => void;
  onSaved: (p: CommunityPostDto) => void;
}) {
  const rule = COMMUNITY_RULES[kind];
  // Giữ bản lúc mở: bài tải lại phía sau thì chữ đang gõ không mất.
  const [initial] = useState(() => formOf(post));
  const [draft] = useState<Draft>(
    () =>
      (!post && drafts.find((d) => d.kind === kind && !d.sending)) || {
        kind,
        form: initial,
        sending: false,
        lost: false,
      },
  );
  const [form, setForm] = useState(draft.form);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const qc = useQueryClient();
  const { percent, upload, cancel } = useUpload();
  const fileRef = useRef<HTMLInputElement>(null);
  const sideHint = useId();
  const busy = sending || percent !== null;
  const { side, photos } = form;

  const fields = toFields(form);
  // Chỉ gửi ô đã đổi: máy khác vừa sửa ô khác thì không bị ghi đè.
  const before = toFields(initial);
  const changes = Object.fromEntries(
    Object.entries(fields).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k as keyof typeof before])),
  );
  const dirty = Object.keys(changes).length > 0 || !!form.courseText.trim();

  // Rời trang bằng nút quay lại thì không ai hỏi: giữ lại để mở form ra là còn.
  useEffect(() => {
    if (post) return;
    draft.form = form;
    if (!dirty) forget();
    else if (!drafts.includes(draft)) drafts.unshift(draft);
  }, [form]);
  const forget = () => void (drafts = drafts.filter((d) => d !== draft));

  function set(change: Partial<typeof form>) {
    setForm((f) => ({ ...f, ...change }));
    // Đổi bên đăng thì ô giá, nơi, ngày đổi cả nhãn lẫn việc bắt buộc.
    const stale = 'side' in change ? ['side', 'price', 'place', 'happenedOn'] : Object.keys(change);
    if ('courseText' in change) stale.push('course');
    if ('price' in change) stale.push('payUnit');
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !stale.includes(k))));
  }

  /** Nhãn của ô; ô không bắt buộc thì ghi rõ. Chưa chọn bên đăng thì tính như bên có, để không nói nhầm là tùy chọn. */
  const labelOf = (field: CommunityField) =>
    `${fieldLabel(field, side)}${isRequired(field, side ?? 'OFFER') ? '' : ' (tùy chọn)'}`;

  function check(): Errors {
    const found: Errors = {};
    const need = (name: 'price' | 'place' | 'happenedOn', field: CommunityField | null) => {
      if (field && isRequired(field, side) && fields[name] === null) found[name] = empty(fieldLabel(field, side));
    };
    if (rule.sides && !side)
      found.side = `Hãy chọn ${COMMUNITY_SIDES.map((s) => `"${rule.sides![s]}"`).join(' hoặc ')}.`;
    if (rule.title && !fields.title) found.title = empty('Tiêu đề');
    need('price', rule.price);
    need('place', rule.place);
    need('happenedOn', rule.date);
    if (!fields.body) found.body = empty('Nội dung');
    if (form.courseText.trim()) found.course = 'Hãy chọn một môn trong danh sách, hoặc xóa chữ ở ô này.';
    const { price } = fields;
    if (typeof price === 'string') found.price = price;
    else if (rule.payUnit && price !== null && !fields.payUnit)
      found.payUnit = 'Hãy chọn lương tính theo giờ, ca hay tháng.';
    // Hỏi sau cùng, khi không còn gì khác phải sửa. Câu hỏi đang hiện mà vẫn gửi là đã đồng ý với giá đó.
    else if (filtersPrice(kind) && price !== null && price < LOW_RENT && price !== before.price) {
      const question = askLowRent(price);
      if (Object.keys(found).length === 0 && errors.price !== question) found.price = question;
    }
    return found;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const box = e.currentTarget;
    const found = check();
    flushSync(() => {
      setErrors(found);
      setError(null);
    });
    const first = NAMES.find((name) => found[name]);
    if (first) return box.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    if (post && !dirty) return onClose();
    setSending(true);
    draft.sending = true;
    try {
      const saved = await apiFetch<CommunityPostDto>(post ? `/community/posts/${post.id}` : '/community/posts', {
        method: post ? 'PATCH' : 'POST',
        body: JSON.stringify(post ? changes : { kind, ...changes }),
      });
      forget();
      // Đã bấm nút quay lại trong lúc gửi: chỉ tải lại danh sách cho đúng, ngoài ra đừng đổi gì của trang đang xem.
      if (box.isConnected) onSaved(saved);
      else void qc.invalidateQueries({ queryKey: communityKeys.all });
    } catch (err) {
      draft.sending = false;
      if (!post && err instanceof ApiError && err.code === 'NETWORK') draft.lost = true;
      else setError(errorMessage(err, post ? 'Không lưu được bài.' : 'Không đăng được bài.'));
      setSending(false);
    }
  }

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    const room = COMMUNITY_PHOTOS_MAX - photos.length;
    const picked = pickImages(files, room, `Mỗi bài tối đa ${COMMUNITY_PHOTOS_MAX} ảnh.`);
    setError(picked.error);
    if (picked.images.length === 0) return;
    try {
      await upload(picked.images, (img) => setForm((f) => ({ ...f, photos: [...f.photos, img] })));
    } catch (err) {
      setError(errorMessage(err, 'Không tải được ảnh lên.'));
    }
  }

  /** Bỏ một ảnh; tiêu điểm sang ảnh bên cạnh, hết ảnh thì sang nút thêm. */
  function removePhoto(e: React.MouseEvent<HTMLButtonElement>, id: string) {
    const li = e.currentTarget.closest('li')!;
    const near = (li.nextElementSibling ?? li.previousElementSibling)?.querySelector('button');
    (near ?? e.currentTarget.form!.querySelector<HTMLElement>('[name=photos]'))?.focus();
    set({ photos: photos.filter((x) => x.id !== id) });
  }

  return (
    <ComposerDialog
      open
      title={post ? 'Sửa bài' : `Đăng bài: ${COMMUNITY_KIND_LABELS[kind]}`}
      onClose={onClose}
      dirty={dirty}
      discardText={post && 'Đóng mà không lưu? Nội dung bạn vừa sửa sẽ mất.'}
      busy={sending}
      onDiscard={post ? undefined : forget}
      onSubmit={(e) => void submit(e)}
    >
      {rule.sides && (
        <fieldset
          role="radiogroup"
          aria-invalid={!!errors.side}
          aria-describedby={sideHint}
          className="flex flex-col gap-1"
        >
          <legend className="mb-1 text-sm font-bold">{COMMUNITY_SIDE_LABEL}</legend>
          <div className="flex flex-wrap gap-2 *:flex-1 *:basis-32">
            {COMMUNITY_SIDES.map((s) => (
              <label
                key={s}
                className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 ${side === s ? 'border-brand bg-brand-soft' : 'border-field'}`}
              >
                <input
                  type="radio"
                  name="side"
                  checked={side === s}
                  onChange={() => set({ side: s })}
                  className="h-5 w-5 shrink-0 accent-brand"
                />
                {rule.sides![s]}
              </label>
            ))}
          </div>
          <FieldHint id={sideHint} error={errors.side} />
        </fieldset>
      )}
      {rule.title && (
        <Field label="Tiêu đề" error={errors.title}>
          {(aria) => (
            <input
              {...aria}
              name="title"
              value={form.title}
              onChange={(e) => set({ title: e.target.value })}
              maxLength={COMMUNITY_TITLE_MAX}
              className={FIELD}
            />
          )}
        </Field>
      )}
      {rule.price && (
        <div className="flex flex-wrap gap-2 *:flex-1 *:basis-32">
          <AmountField
            label={labelOf(rule.price)}
            name="price"
            text={form.price}
            min={1}
            error={errors.price}
            onChange={(price) => set({ price })}
          />
          {rule.payUnit && (
            <Field label="Tính theo" error={errors.payUnit}>
              {(aria) => (
                <select
                  {...aria}
                  name="payUnit"
                  value={form.payUnit}
                  onChange={(e) => set({ payUnit: e.target.value as typeof form.payUnit })}
                  className={FIELD}
                >
                  <option value="">Chưa chọn</option>
                  {PAY_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {PAY_UNIT_LABELS[u]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
        </div>
      )}
      {rule.place && (
        <Field label={labelOf(rule.place)} error={errors.place}>
          {(aria) => (
            <input
              {...aria}
              name="place"
              value={form.place}
              onChange={(e) => set({ place: e.target.value })}
              maxLength={COMMUNITY_PLACE_MAX}
              className={FIELD}
            />
          )}
        </Field>
      )}
      {rule.date && (
        <Field label={labelOf(rule.date)} error={errors.happenedOn}>
          {(aria) => (
            <input
              {...aria}
              name="happenedOn"
              type="date"
              max={vnDayKey(new Date())}
              value={form.happenedOn}
              onChange={(e) => set({ happenedOn: e.target.value })}
              className={FIELD}
            />
          )}
        </Field>
      )}
      <Field
        label="Nội dung"
        error={errors.body}
        hint={
          kind === 'LOST_FOUND' && side === 'OFFER'
            ? 'Đừng ghi hết đặc điểm. Hãy hỏi người nhận trước khi trả.'
            : undefined
        }
      >
        {(aria) => (
          <textarea
            {...aria}
            name="body"
            value={form.body}
            onChange={(e) => set({ body: e.target.value })}
            maxLength={COMMUNITY_BODY_MAX}
            rows={5}
            className="w-full resize-y rounded-lg border border-field bg-surface p-3 text-base"
          />
        )}
      </Field>
      {rule.course && (
        <CourseSelect
          value={form.course}
          text={form.courseText}
          error={errors.course}
          onChange={(course) => set({ course, courseText: '' })}
          onText={(courseText) => set({ courseText })}
        />
      )}
      {photos.length > 0 && (
        <ul className="flex flex-wrap gap-3">
          {photos.map((p) => (
            <li key={p.id} className="relative">
              <img
                src={`/api/attachments/${p.id}/content`}
                alt={p.name}
                className="size-20 rounded-lg border border-line object-cover"
              />
              <button
                type="button"
                aria-label={`Bỏ ảnh ${p.name}`}
                onClick={(e) => removePhoto(e, p.id)}
                className="absolute -top-3 -right-3 flex size-[44px] items-center justify-center"
              >
                <span className="flex size-6 items-center justify-center rounded-full bg-brand text-on-brand">
                  <X size={14} aria-hidden />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {kind === 'LOST_FOUND' && (
        <p className="text-sm text-muted">Che số thẻ sinh viên, căn cước trong ảnh trước khi đăng.</p>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg"
        multiple
        hidden
        onChange={(e) => void pick(e)}
        data-testid="community-photos"
      />
      <Button
        name="photos"
        variant="outline"
        onClick={() => fileRef.current?.click()}
        disabled={busy || photos.length >= COMMUNITY_PHOTOS_MAX}
        className="self-start"
      >
        <ImagePlus size={20} aria-hidden />
        Thêm ảnh ({photos.length}/{COMMUNITY_PHOTOS_MAX})
      </Button>
      <UploadStatus percent={percent} onCancel={cancel} />
      <p className="text-sm text-muted">Ai xem bài cũng nhắn được cho bạn, kể cả khi bạn đang tắt nhận tin nhắn.</p>
      {error && <ErrorNote>{error}</ErrorNote>}
      {draft.lost && !sending && (
        <ErrorNote>
          Mất kết nối. Hãy xem &quot;
          <a
            href="/community?view=mine"
            target="_blank"
            className="-my-2.5 inline-block py-2.5 font-semibold text-brand underline"
          >
            Bài của tôi
          </a>
          &quot; trước khi đăng lại, để không đăng trùng.
        </ErrorNote>
      )}
      <Button type="submit" busy={sending} busyLabel={post ? 'Đang lưu…' : 'Đang đăng…'} disabled={busy}>
        {post ? 'Lưu' : 'Đăng bài'}
      </Button>
    </ComposerDialog>
  );
}
