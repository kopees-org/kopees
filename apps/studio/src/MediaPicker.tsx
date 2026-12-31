import React, { useMemo, useState } from 'react';
import type { VisualMedia } from '@kopees/core';
import { FileLibrary, naturalSize } from './FileLibrary';
import { PhotoField } from './LookFields';
import { fileUrl, firstFrame, fitPicture, previewUrl, uploadFile } from './uploads';
import {
  ICON_3D_CATALOG,
  ILLUSTRATION_CATALOG,
  Icon3DGraphic,
  IllustrationGraphic,
} from './VisualAssets';

interface MediaPickerProps {
  value?: VisualMedia;
  onChange: (next: VisualMedia | undefined) => void;
  primaryColor: string;
  accentColor: string;
}

const EMOJI_CATEGORIES: Array<{ label: string; items: Array<{ emoji: string; tags: string }> }> = [
  {
    label: 'Popular',
    items: [
      { emoji: '🚀', tags: 'rocket launch fast ship' },
      { emoji: '✨', tags: 'sparkle magic ai' },
      { emoji: '🌿', tags: 'leaf calm nature forest green' },
      { emoji: '⚡️', tags: 'bolt energy speed' },
      { emoji: '🎯', tags: 'target goal focus' },
      { emoji: '🔥', tags: 'fire streak hot' },
      { emoji: '🏆', tags: 'trophy win award' },
      { emoji: '🔔', tags: 'bell notification reminder' },
    ],
  },
  {
    label: 'Wellness & Focus',
    items: [
      { emoji: '🧠', tags: 'brain mind learn' },
      { emoji: '🧘', tags: 'meditate calm zen' },
      { emoji: '🌙', tags: 'moon sleep night' },
      { emoji: '☀️', tags: 'sun morning routine' },
      { emoji: '💚', tags: 'heart health green' },
      { emoji: '📚', tags: 'books study read' },
      { emoji: '⏱️', tags: 'timer focus pomodoro' },
      { emoji: '🎧', tags: 'headphones audio flow' },
    ],
  },
  {
    label: 'Growth & Security',
    items: [
      { emoji: '📈', tags: 'chart growth metrics' },
      { emoji: '🛡️', tags: 'shield privacy security' },
      { emoji: '🔒', tags: 'lock private safe' },
      { emoji: '👑', tags: 'crown pro premium' },
      { emoji: '💎', tags: 'gem value premium' },
      { emoji: '🎉', tags: 'party celebrate done' },
      { emoji: '📱', tags: 'phone mobile app' },
      { emoji: '💬', tags: 'chat message social' },
    ],
  },
];

type PickerMode = 'icon3d' | 'illustration' | 'emoji' | 'image_url' | 'video' | 'device_asset' | 'lottie';

function modeFromMedia(media?: VisualMedia): PickerMode {
  if (!media) return 'icon3d';
  if (media.kind === 'image_url' && media.video) return 'video';
  if (media.kind === 'lottie_url' || media.kind === 'lottie_asset') return 'lottie';
  return media.kind;
}

export function MediaPicker({
  value,
  onChange,
  primaryColor,
  accentColor,
}: MediaPickerProps) {
  const [mode, setMode] = useState<PickerMode>(() => modeFromMedia(value));
  const [emojiSearch, setEmojiSearch] = useState('');

  const filteredEmojis = useMemo(() => {
    const q = emojiSearch.trim().toLowerCase();
    if (!q) return EMOJI_CATEGORIES;
    return EMOJI_CATEGORIES.map((cat) => ({
      ...cat,
      items: cat.items.filter((i) => i.tags.includes(q) || i.emoji.includes(q)),
    })).filter((cat) => cat.items.length > 0);
  }, [emojiSearch]);

  const switchMode = (nextMode: PickerMode) => {
    setMode(nextMode);
    if (nextMode === 'icon3d' && value?.kind !== 'icon3d') {
      onChange({ kind: 'icon3d', name: 'rocket', size: 80 });
    } else if (nextMode === 'illustration' && value?.kind !== 'illustration') {
      onChange({ kind: 'illustration', name: 'focus_orbit', height: 148 });
    } else if (nextMode === 'emoji' && value?.kind !== 'emoji') {
      onChange({ kind: 'emoji', value: '🚀' });
    } else if (nextMode === 'image_url' && value?.kind === 'image_url' && value.video) {
      onChange({ ...value, video: undefined });
    } else if ((nextMode === 'image_url' || nextMode === 'video') && value?.kind !== 'image_url') {
      onChange({
        kind: 'image_url',
        url: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&w=600&q=80',
        alt: 'Onboarding hero graphic',
        cacheWithNextImage: true,
        width: 240,
        height: 150,
        fit: 'cover',
      });
    } else if (nextMode === 'device_asset' && value?.kind !== 'device_asset') {
      onChange({
        kind: 'device_asset',
        assetKey: 'assets/onboarding/hero.png',
        alt: 'Bundled app illustration',
        width: 220,
        height: 150,
      });
    } else if (nextMode === 'lottie' && value?.kind !== 'lottie_url' && value?.kind !== 'lottie_asset') {
      onChange({
        kind: 'lottie_url',
        url: 'https://assets2.lottiefiles.com/packages/lf20_touohxv0.json',
        loop: true,
        speed: 1,
        height: 150,
      });
    }
  };

  return (
    <div className="media-picker">
      <div className="media-picker-tabs" role="tablist" aria-label="Visual Asset Type">
        {(
          [
            ['icon3d', '3D'],
            ['illustration', 'Art'],
            ['emoji', 'Emoji'],
            ['image_url', 'Image'],
            ['video', 'Video'],
            ['device_asset', 'Device'],
            ['lottie', 'Lottie'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={mode === id}
            className={`mp-tab ${mode === id ? 'active' : ''}`}
            onClick={() => switchMode(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === 'icon3d' && (
        <div className="mp-body">
          <div className="icon3d-grid">
            {ICON_3D_CATALOG.map((item) => {
              const active = value?.kind === 'icon3d' && value.name === item.name;
              return (
                <button
                  key={item.name}
                  type="button"
                  className={`icon3d-tile ${active ? 'active' : ''}`}
                  onClick={() =>
                    onChange({
                      kind: 'icon3d',
                      name: item.name,
                      size: value?.kind === 'icon3d' ? value.size : 80,
                    })
                  }
                >
                  <Icon3DGraphic name={item.name} size={36} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
          {value?.kind === 'icon3d' && (
            <div className="field">
              <label htmlFor="icon3d-size">
                Icon Size (<span className="tabular">{value.size} px</span>)
              </label>
              <input
                id="icon3d-size"
                type="range"
                min={44}
                max={140}
                value={value.size}
                onChange={(e) => onChange({ ...value, size: Number(e.target.value) })}
              />
            </div>
          )}
        </div>
      )}

      {mode === 'illustration' && (
        <div className="mp-body">
          <div className="illu-grid">
            {ILLUSTRATION_CATALOG.map((item) => {
              const active = value?.kind === 'illustration' && value.name === item.name;
              return (
                <button
                  key={item.name}
                  type="button"
                  className={`illu-tile ${active ? 'active' : ''}`}
                  onClick={() =>
                    onChange({
                      kind: 'illustration',
                      name: item.name,
                      height: value?.kind === 'illustration' ? value.height : 148,
                    })
                  }
                >
                  <IllustrationGraphic
                    name={item.name}
                    height={52}
                    primary={primaryColor}
                    accent={accentColor}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {mode === 'emoji' && (
        <div className="mp-body">
          <div className="field">
            <label htmlFor="emoji-search" className="sr-only">
              Search Emoji
            </label>
            <input
              id="emoji-search"
              autoComplete="off"
              placeholder="Search emoji (rocket, calm, chart…)"
              value={emojiSearch}
              onChange={(e) => setEmojiSearch(e.target.value)}
            />
          </div>
          <div className="emoji-picker-scroll">
            {filteredEmojis.map((cat) => (
              <div key={cat.label} className="emoji-cat">
                <span className="emoji-cat-label">{cat.label}</span>
                <div className="emoji-grid">
                  {cat.items.map((item) => {
                    const active = value?.kind === 'emoji' && value.value === item.emoji;
                    return (
                      <button
                        key={item.emoji}
                        type="button"
                        aria-label={`Select emoji ${item.emoji}`}
                        className={`emoji-cell ${active ? 'active' : ''}`}
                        onClick={() => onChange({ kind: 'emoji', value: item.emoji })}
                      >
                        {item.emoji}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {mode === 'image_url' && value?.kind === 'image_url' && (
        <div className="mp-body">
          <FileLibrary
            kind="picture"
            current={value.url}
            onPick={(url, name, natural) =>
              onChange({
                ...value,
                url,
                alt: name.replace(/\.[a-z]+$/i, '').replace(/[-_]+/g, ' '),
                cacheWithNextImage: false,
                ...(natural && fitPicture(natural, value.width)),
              })
            }
          />
          <div className="field">
            <label htmlFor="media-img-url">Image URL</label>
            <input
              id="media-img-url"
              type="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="https://cdn.example.com/hero.png…"
              value={value.url}
              onChange={(e) => onChange({ ...value, url: e.target.value })}
            />
          </div>
          <label className="checkbox-chip">
            <input
              type="checkbox"
              checked={value.cacheWithNextImage}
              onChange={(e) => onChange({ ...value, cacheWithNextImage: e.target.checked })}
            />
            <span>Cache &amp; Optimize via Next.js Image</span>
          </label>
          <div className="field-row-2">
            <div className="field">
              <label htmlFor="media-img-w">W (px)</label>
              <input
                id="media-img-w"
                type="number"
                min={60}
                max={380}
                value={value.width}
                onChange={(e) => onChange({ ...value, width: Math.max(60, Number(e.target.value) || 220) })}
              />
            </div>
            <div className="field">
              <label htmlFor="media-img-h">H (px)</label>
              <input
                id="media-img-h"
                type="number"
                min={60}
                max={300}
                value={value.height}
                onChange={(e) => onChange({ ...value, height: Math.max(60, Number(e.target.value) || 150) })}
              />
            </div>
          </div>
        </div>
      )}

      {mode === 'video' && value?.kind === 'image_url' && (
        <div className="mp-body">
          <FileLibrary
            kind="video"
            current={value.video?.url ?? ''}
            onPick={async (url, name) => {
              const file = await firstFrame(previewUrl(new URL(url).pathname), name);
              const still = await uploadFile(file);
              const size = await naturalSize(previewUrl(still.path));
              onChange({
                ...value,
                url: fileUrl(still.path),
                alt: name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' '),
                cacheWithNextImage: false,
                ...(size && fitPicture(size, value.width)),
                video: { url, loop: value.video?.loop ?? true },
              });
            }}
          />
          <div className="field">
            <label htmlFor="media-video-url">Video URL (MP4)</label>
            <input
              id="media-video-url"
              type="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="https://cdn.example.com/hero.mp4…"
              value={value.video?.url ?? ''}
              onChange={(e) => onChange({ ...value, video: e.target.value ? { url: e.target.value, loop: value.video?.loop ?? true } : undefined })}
            />
          </div>
          <div className="field">
            <span className="color-field-label">Still picture</span>
            <PhotoField label="Still picture" value={value.url} onChange={(url) => url && onChange({ ...value, url, cacheWithNextImage: false })} />
          </div>
          {value.video && (
            <label className="checkbox-chip">
              <input
                type="checkbox"
                checked={value.video.loop}
                onChange={(e) => value.video && onChange({ ...value, video: { ...value.video, loop: e.target.checked } })}
              />
              <span>Loop</span>
            </label>
          )}
          <p className="helper-copy">
            People see the still picture first. The video takes over when it has loaded, and never with “reduce motion” on. In
            React Native and Flutter, your app passes a video player.
          </p>
        </div>
      )}

      {mode === 'device_asset' && value?.kind === 'device_asset' && (
        <div className="mp-body">
          <div className="field">
            <label htmlFor="media-device-key">Device Asset Key (Bundled in App)</label>
            <input
              id="media-device-key"
              autoComplete="off"
              spellCheck={false}
              placeholder="assets/onboarding/hero.png…"
              value={value.assetKey}
              onChange={(e) => onChange({ ...value, assetKey: e.target.value })}
            />
          </div>
          <p className="helper-copy">
            Your app finds the picture by this name: <code translate="no">assetResolver</code> in React Native,
            the asset catalog on iOS and drawables on Android. It loads at once, also offline.
          </p>
          <div className="field-row-2">
            <div className="field">
              <label htmlFor="media-dev-w">W (px)</label>
              <input
                id="media-dev-w"
                type="number"
                min={60}
                max={380}
                value={value.width}
                onChange={(e) => onChange({ ...value, width: Math.max(60, Number(e.target.value) || 220) })}
              />
            </div>
            <div className="field">
              <label htmlFor="media-dev-h">H (px)</label>
              <input
                id="media-dev-h"
                type="number"
                min={60}
                max={300}
                value={value.height}
                onChange={(e) => onChange({ ...value, height: Math.max(60, Number(e.target.value) || 150) })}
              />
            </div>
          </div>
        </div>
      )}

      {mode === 'lottie' && (value?.kind === 'lottie_url' || value?.kind === 'lottie_asset') && (
        <div className="mp-body">
          <div className="inline-seg">
            <button
              type="button"
              className={value.kind === 'lottie_url' ? 'active' : ''}
              onClick={() =>
                onChange({
                  kind: 'lottie_url',
                  url: 'https://assets2.lottiefiles.com/packages/lf20_touohxv0.json',
                  loop: value.loop,
                  speed: value.speed,
                  height: value.height,
                  stillUrl: value.stillUrl,
                })
              }
            >
              Remote URL
            </button>
            <button
              type="button"
              className={value.kind === 'lottie_asset' ? 'active' : ''}
              onClick={() =>
                onChange({
                  kind: 'lottie_asset',
                  assetKey: 'assets/lottie/confetti.json',
                  loop: value.loop,
                  speed: value.speed,
                  height: value.height,
                  stillUrl: value.stillUrl,
                })
              }
            >
              Device Bundle
            </button>
          </div>

          {value.kind === 'lottie_url' && (
            <FileLibrary kind="lottie" current={value.url} onPick={(url) => onChange({ ...value, url })} />
          )}

          {value.kind === 'lottie_url' ? (
            <div className="field">
              <label htmlFor="lottie-url">Lottie JSON URL</label>
              <input
                id="lottie-url"
                type="url"
                autoComplete="off"
                spellCheck={false}
                placeholder="https://assets.example.com/anim.json…"
                value={value.url}
                onChange={(e) => onChange({ ...value, url: e.target.value })}
              />
            </div>
          ) : (
            <div className="field">
              <label htmlFor="lottie-asset">Device Lottie Asset Key</label>
              <input
                id="lottie-asset"
                autoComplete="off"
                spellCheck={false}
                placeholder="assets/lottie/welcome.json…"
                value={value.assetKey}
                onChange={(e) => onChange({ ...value, assetKey: e.target.value })}
              />
            </div>
          )}

          <div className="field-row-2">
            <label className="checkbox-chip">
              <input
                type="checkbox"
                checked={value.loop}
                onChange={(e) => onChange({ ...value, loop: e.target.checked })}
              />
              <span>Loop</span>
            </label>
            <div className="field">
              <label htmlFor="lottie-speed">Speed ({value.speed}x)</label>
              <input
                id="lottie-speed"
                type="number"
                step={0.25}
                min={0.25}
                max={3}
                value={value.speed}
                onChange={(e) =>
                  onChange({ ...value, speed: Math.min(3, Math.max(0.25, Number(e.target.value) || 1)) })
                }
              />
            </div>
          </div>
        </div>
      )}

      {mode === 'lottie' && (value?.kind === 'lottie_url' || value?.kind === 'lottie_asset') && (
        <div className="mp-body">
          <div className="field">
            <span className="color-field-label">Still picture (optional)</span>
            <PhotoField label="Still picture" value={value.stillUrl} onChange={(stillUrl) => onChange({ ...value, stillUrl })} />
          </div>
          <p className="helper-copy">Shown until the animation has loaded, and in its place with “reduce motion” on.</p>
        </div>
      )}

      {value && (
        <button
          type="button"
          className="mp-clear-btn"
          onClick={() => onChange(undefined)}
        >
          Remove Visual
        </button>
      )}
    </div>
  );
}
