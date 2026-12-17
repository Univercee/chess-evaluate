/**
 * Publishing helpers: picking and uploading a post's files, what a network can take, TikTok's
 * options. Used by the content plan's cell cards (PlanPage.tsx) and the Social tab.
 */

import { useState } from 'react';
import type { PostOptions } from '../../src/social/adapter';
import { isVideo, TELEGRAM_MAX_BYTES, type Kind, type Network } from '../../src/social/common';
import type { MediaRecord } from '../../src/social/media';
import type { SocialStatus } from '../../src/social/routes';
import type { CreatorInfo } from '../../src/social/tiktok';
import { uploadFile } from './api';
import { button, inline, message } from './ui';

const MAX_VIDEO_BYTES = 1024 * 1024 * 1024;
const TIKTOK_PRIVACY: Record<string, string> = {
  PUBLIC_TO_EVERYONE: 'Все',
  MUTUAL_FOLLOW_FRIENDS: 'Друзья',
  FOLLOWER_OF_CREATOR: 'Подписчики',
  SELF_ONLY: 'Только я',
};

const formatSize = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} МБ`;

/** A photo that isn't JPEG becomes one (Instagram's feed takes only JPEG) */
async function toJpeg(file: File): Promise<File> {
  if (file.type === 'image/jpeg') return file;
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d')!;
  // Transparent areas become the brand's ink, not black
  context.fillStyle = '#0b0f17';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  if (!blob) throw new Error('Не удалось перевести фото в JPEG');
  return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
}

/** Size and length of a video, read by the browser before the upload */
function videoMeta(file: File): Promise<{ width: number; height: number; duration: number } | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const done = (value: { width: number; height: number; duration: number } | null) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    video.preload = 'metadata';
    video.onloadedmetadata = () => done({ width: video.videoWidth, height: video.videoHeight, duration: video.duration });
    video.onerror = () => done(null);
    video.src = url;
  });
}

async function uploadMedia(file: File, { jpeg = false } = {}): Promise<MediaRecord> {
  if (isVideo(file.type)) {
    if (file.size > MAX_VIDEO_BYTES) throw new Error('Видео больше 1 ГБ');
    const meta = await videoMeta(file);
    const headers: Record<string, string> = meta
      ? { 'X-Media-Width': String(meta.width), 'X-Media-Height': String(meta.height), 'X-Media-Duration': String(meta.duration) }
      : {};
    return uploadFile<MediaRecord>('/api/admin/social/media', file, headers);
  }
  return uploadFile<MediaRecord>('/api/admin/social/media', jpeg ? await toJpeg(file) : file);
}

/** Picks a file and uploads it; shows its name */
export function FilePicker({
  label,
  accept,
  media,
  jpeg,
  onUploaded,
  onClear,
}: {
  label: string;
  accept: string;
  media: MediaRecord | null;
  jpeg?: boolean;
  onUploaded: (m: MediaRecord) => void;
  onClear: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onUploaded(await uploadMedia(file, { jpeg }));
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2 text-sm">
        <label className={`${button} cursor-pointer`}>
          {busy ? 'Загрузка…' : label}
          <input type="file" accept={accept} className="hidden" disabled={busy} onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ''))} />
        </label>
        {media && (
          <>
            <span className="truncate text-gray-300">
              {media.name} · {formatSize(media.size)}
              {media.width && media.height ? ` · ${media.width}×${media.height}` : ''}
              {media.duration ? ` · ${Math.round(media.duration)} с` : ''}
            </span>
            <button className="text-gray-400 hover:text-white" onClick={onClear}>
              Убрать
            </button>
          </>
        )}
      </div>
      {error && <span className="text-xs text-red-400">{error}</span>}
    </div>
  );
}

export function MediaPreview({ media }: { media: MediaRecord }) {
  const src = `/api/admin/social/media/${media.id}`;
  return isVideo(media.type) ? (
    <video src={src} controls className="max-h-72 rounded-md bg-black self-start" />
  ) : (
    <img src={src} alt="" className="max-h-72 rounded-md object-contain bg-gray-900 self-start" />
  );
}

/** Value of a datetime-local input, an hour from now */
export const inAnHour = () => {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setSeconds(0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export const usable = (status: SocialStatus, network: Network) => !!status.networks[network].account && !status.networks[network].account!.needsReconnect;

/** VK linked with the community's own key (src/social/vk.ts): text posts only */
export const vkGroupKey = (status: SocialStatus) => status.networks.vk.account?.extra.mode === 'group';

/** Whether a network can take this kind now */
export const canTake = (status: SocialStatus, network: Network, kind: Kind) => usable(status, network) && !(network === 'vk' && kind !== 'post' && vkGroupKey(status));

/** What the networks will think of this video, before it is sent */
export function videoWarnings(kind: Kind, media: MediaRecord, networks: Network[], creator: CreatorInfo | null): string[] {
  const warnings: string[] = [];
  const vertical = media.width && media.height ? media.height > media.width : null;
  const duration = media.duration ?? 0;
  if (kind === 'short' && vertical === false) warnings.push('Видео не вертикальное: Shorts, Reels и TikTok ждут 9:16');
  if (kind === 'video' && vertical === true) warnings.push('Видео вертикальное: может, это «Короткое видео»?');
  if (kind === 'short' && networks.includes('youtube') && duration > 180) warnings.push('YouTube: Shorts — до 3 минут, длиннее будет обычным видео');
  if (kind === 'short' && networks.includes('instagram') && duration > 900) warnings.push('Instagram: Reels через API — до 15 минут');
  if (networks.includes('tiktok') && creator && duration > creator.maxDurationSec) warnings.push(`TikTok: этому аккаунту можно до ${creator.maxDurationSec} с`);
  if (networks.includes('telegram') && media.size > TELEGRAM_MAX_BYTES) warnings.push('Telegram: бот отправляет файлы до 50 МБ, уберите Telegram');
  return warnings;
}

/** What TikTok will label the video with, from the disclosure choices (null: not disclosed) */
function disclosureLabel(options: PostOptions): string | null {
  if (options.tiktokBrandContent) return '«Paid partnership» (оплаченное партнёрство)';
  if (options.tiktokBrandOrganic) return '«Promotional content» (продвижение)';
  return null;
}

export function TikTokOptions({
  options,
  setOptions,
  creator,
  error,
  disclose,
  setDisclose,
}: {
  options: PostOptions;
  setOptions: (o: PostOptions) => void;
  creator: CreatorInfo | null;
  error: string | null;
  disclose: boolean;
  setDisclose: (on: boolean) => void;
}) {
  if (error) return <p className="text-xs text-red-400">{error}</p>;
  if (!creator) return <p className="text-xs text-gray-400">TikTok: загрузка настроек аккаунта…</p>;
  const toggle = (key: 'tiktokComments' | 'tiktokDuet' | 'tiktokStitch', disabled: boolean, label: string) => (
    <label className={`flex items-center gap-2 ${disabled ? 'opacity-40' : ''}`}>
      <input type="checkbox" disabled={disabled} checked={!disabled && options[key] !== false} onChange={(e) => setOptions({ ...options, [key]: e.target.checked })} />
      {label}
    </label>
  );
  return (
    <div className="flex flex-col gap-2 text-sm bg-gray-900/50 rounded-md p-3">
      <span className="text-gray-300">
        TikTok: публикация от <b>{creator.nickname}</b> (@{creator.username})
      </span>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2">
          Кто увидит
          <select className={inline} value={options.tiktokPrivacy ?? ''} onChange={(e) => setOptions({ ...options, tiktokPrivacy: e.target.value || undefined })}>
            <option value="">— выберите —</option>
            {creator.privacyOptions.map((p) => (
              // Branded content can't be private (TikTok's rule)
              <option key={p} value={p} disabled={p === 'SELF_ONLY' && !!options.tiktokBrandContent}>
                {TIKTOK_PRIVACY[p] ?? p}
                {p === 'SELF_ONLY' && options.tiktokBrandContent ? ' (недоступно для брендированного контента)' : ''}
              </option>
            ))}
          </select>
        </label>
        {toggle('tiktokComments', creator.commentDisabled, 'Комментарии')}
        {toggle('tiktokDuet', creator.duetDisabled, 'Дуэты')}
        {toggle('tiktokStitch', creator.stitchDisabled, 'Склейки')}
      </div>
      {/* Commercial content disclosure, as TikTok's posting rules require */}
      <div className="flex flex-col gap-1.5 border-t border-gray-700 pt-2">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={disclose}
            onChange={(e) => {
              setDisclose(e.target.checked);
              if (!e.target.checked) setOptions({ ...options, tiktokBrandOrganic: false, tiktokBrandContent: false });
            }}
          />
          Раскрыть коммерческий контент (Disclose video content)
        </label>
        {disclose && (
          <div className="flex flex-col gap-1 pl-6">
            <span className="text-xs text-gray-400">Отметьте, что продвигает видео. Можно оба варианта.</span>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={!!options.tiktokBrandOrganic} onChange={(e) => setOptions({ ...options, tiktokBrandOrganic: e.target.checked })} />
              Ваш бренд (Your brand) — вы продвигаете себя или свой бизнес
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={!!options.tiktokBrandContent}
                onChange={(e) =>
                  setOptions({
                    ...options,
                    tiktokBrandContent: e.target.checked,
                    // Branded content can't stay private
                    tiktokPrivacy: e.target.checked && options.tiktokPrivacy === 'SELF_ONLY' ? undefined : options.tiktokPrivacy,
                  })
                }
              />
              Брендированный контент (Branded content) — оплаченное сотрудничество с брендом
            </label>
            {disclosureLabel(options) && <span className="text-xs text-amber-300">Видео получит пометку {disclosureLabel(options)}.</span>}
          </div>
        )}
      </div>
      <span className="text-xs text-gray-500">
        {options.tiktokBrandContent
          ? "Публикуя, вы соглашаетесь с Branded Content Policy и Music Usage Confirmation TikTok (By posting, you agree to TikTok's Branded Content Policy and Music Usage Confirmation)."
          : "Публикуя, вы соглашаетесь с Music Usage Confirmation TikTok (By posting, you agree to TikTok's Music Usage Confirmation)."}
      </span>
    </div>
  );
}

