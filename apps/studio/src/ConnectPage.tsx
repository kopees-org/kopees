import React, { useEffect, useState } from 'react';
import { PageTitle } from './shell/PageTitle';
import { BrandIconAndroid, BrandIconFlutter, BrandIconReact, BrandIconSwift, type BrandIconProps } from './BrandIcons';
import { PUBLIC_API_URL, apiFetch } from './apiConfig';
import { IconAlert, IconAndroid, IconApple, IconCheck, IconCopy, IconPhone } from './icons';
import { savedSdk, saveSdk, sdkSetup, type Sdk } from './sdkSetup';
import './connectPage.css';

/** Mirrors SdkInstallReport in apps/api/src/sdkHealth.ts (GET /v1/studio/sdk-status). */
export interface SdkCheck {
  id: 'connected' | 'flow' | 'analytics' | 'sdk_version';
  label: string;
  state: 'pass' | 'warn' | 'fail' | 'pending';
  detail: string;
}

export interface SdkInstallReport {
  installKey: string;
  placement: string;
  sdk: string;
  platform: string;
  osVersion: string | null;
  appVersion: string | null;
  keyPrefix: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  lastEventAt: string | null;
  lastStatus: number | null;
  flowVersion: number | null;
  activity: 'live' | 'recent' | 'stale';
  health: 'healthy' | 'warning' | 'error';
  checks: SdkCheck[];
}

const SDK_CARDS: Array<{ id: Sdk; label: string; detail: string; Logo: React.FC<BrandIconProps> }> = [
  { id: 'react-native', label: 'React Native', detail: 'With or without Expo', Logo: BrandIconReact },
  { id: 'ios', label: 'iOS · Swift', detail: 'Drawn with SwiftUI', Logo: BrandIconSwift },
  { id: 'android', label: 'Android · Kotlin', detail: 'Drawn with Jetpack Compose', Logo: BrandIconAndroid },
  { id: 'flutter', label: 'Flutter', detail: 'Drawn with Flutter widgets', Logo: BrandIconFlutter },
];

/** Same window as the API: seen in the last 2 minutes counts as live. */
const LIVE_WINDOW_MS = 2 * 60_000;

export function isInstallLive(install: Pick<SdkInstallReport, 'lastSeenAt'>, now = Date.now()): boolean {
  return now - Date.parse(install.lastSeenAt) <= LIVE_WINDOW_MS;
}

/** Newest first, one entry per install. Used to merge `sdk_heartbeat` SSE events. */
export function mergeInstall(list: SdkInstallReport[], next: SdkInstallReport): SdkInstallReport[] {
  return [next, ...list.filter((i) => i.installKey !== next.installKey)].sort((a, b) =>
    b.lastSeenAt.localeCompare(a.lastSeenAt),
  );
}

function timeAgo(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

const PLATFORM_LABEL: Record<string, string> = { ios: 'iOS', android: 'Android', web: 'Web' };

type KeyState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'ready'; activePublishable: number }
  | { status: 'created'; key: string }
  | { status: 'error'; message: string };

interface ConnectPageProps {
  placement: string;
  installs: SdkInstallReport[];
  statusLoaded: boolean;
  /** True while Studio's live event stream is connected. */
  liveConnected: boolean;
  onRefresh: () => void;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="connect-copy"
      aria-label={copied ? 'Copied' : label}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
      <span>{copied ? 'Copied' : 'Copy'}</span>
    </button>
  );
}

function CodeBlock({ code, label }: { code: string; label: string }) {
  return (
    <div className="connect-code">
      <pre translate="no" tabIndex={0} aria-label={label}>
        <code>{code}</code>
      </pre>
      <CopyButton text={code} label={label} />
    </div>
  );
}

function CheckIcon({ state }: { state: SdkCheck['state'] }) {
  if (state === 'pass') return <IconCheck size={12} />;
  if (state === 'pending') return <span className="connect-check-spinner" aria-hidden="true" />;
  return <IconAlert size={12} />;
}

function InstallCard({ install, now }: { install: SdkInstallReport; now: number }) {
  const live = isInstallLive(install, now);
  const platform = PLATFORM_LABEL[install.platform] ?? 'Unknown platform';
  const PlatformIcon = install.platform === 'ios' ? IconApple : install.platform === 'android' ? IconAndroid : IconPhone;
  const title = [platform + (install.osVersion ? ` ${install.osVersion}` : ''), install.appVersion ? `app ${install.appVersion}` : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <li className={`connect-install health-${install.health}`}>
      <header className="connect-install-head">
        <span className="connect-install-icon" aria-hidden="true">
          <PlatformIcon size={15} />
        </span>
        <div className="connect-install-title">
          <strong>{title}</strong>
          <span className="tabular" translate="no">
            {install.placement} · {install.sdk}
            {install.keyPrefix ? ` · ${install.keyPrefix}…` : ''}
          </span>
        </div>
        <span className={`connect-activity ${live ? 'is-live' : ''}`}>
          {live && <span className="connect-pulse" aria-hidden="true" />}
          {live ? 'Live' : timeAgo(install.lastSeenAt, now)}
        </span>
      </header>
      <ul className="connect-checks" aria-label={`Health checks for ${title}`}>
        {install.checks.map((check) => (
          <li key={check.id} className={`connect-check state-${check.state}`}>
            <span className="connect-check-icon">
              <CheckIcon state={check.state} />
            </span>
            <span className="connect-check-label">{check.label}</span>
            <span className="connect-check-detail">
              {check.id === 'connected' ? `Last request ${timeAgo(install.lastSeenAt, now)}.` : check.detail}
            </span>
          </li>
        ))}
      </ul>
    </li>
  );
}

/**
 * Connect app: SDK setup snippets plus a live view of every app that has talked to this
 * workspace. Updates arrive over the workspace SSE stream (`sdk_heartbeat`), so the page
 * turns green the moment a phone loads its flow.
 */
export function ConnectPage({ placement, installs, statusLoaded, liveConnected, onRefresh }: ConnectPageProps) {
  const [now, setNow] = useState(() => Date.now());
  const [sdk, setSdk] = useState<Sdk>(savedSdk);
  const [keyState, setKeyState] = useState<KeyState>({ status: 'loading' });

  // Re-render relative times ("12s ago", Live → idle) without refetching.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    void apiFetch('/v1/keys')
      .then(async (res) => {
        if (!active) return;
        if (res.status === 501) return setKeyState({ status: 'unavailable' });
        if (!res.ok) return setKeyState({ status: 'error', message: `Couldn't load keys (HTTP ${res.status}).` });
        const body = (await res.json()) as { keys: Array<{ kind: string; revokedAt: string | null }> };
        setKeyState({
          status: 'ready',
          activePublishable: body.keys.filter((k) => k.kind === 'publishable' && !k.revokedAt).length,
        });
      })
      .catch(() => active && setKeyState({ status: 'error', message: "Couldn't reach the API." }));
    return () => {
      active = false;
    };
  }, []);

  const createKey = async () => {
    try {
      const res = await apiFetch('/v1/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'publishable', name: 'Mobile app' }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { key: string };
      setKeyState({ status: 'created', key: body.key });
    } catch (err) {
      setKeyState({ status: 'error', message: `Couldn't create a key (${(err as Error).message}).` });
    }
  };

  const keyForSnippet = keyState.status === 'created' ? keyState.key : 'kp_pub_…';
  const usesKeys = keyState.status !== 'unavailable';
  const setup = sdkSetup(sdk, { apiUrl: PUBLIC_API_URL, placement, key: usesKeys ? keyForSnippet : null });

  const liveCount = installs.filter((i) => isInstallLive(i, now)).length;

  return (
    <main id="studio-main" className="connect-page">
      <header className="connect-hero">
        <PageTitle>Connect your app</PageTitle>
        <p>Add the SDK, run your app, and watch it check in here in real time.</p>
        <div className="connect-sdks" role="group" aria-label="Your app is built with">
          {SDK_CARDS.map(({ id, label, detail, Logo }) => (
            <button
              key={id}
              type="button"
              className="connect-sdk"
              aria-pressed={sdk === id}
              onClick={() => {
                setSdk(id);
                saveSdk(id);
              }}
            >
              <Logo size={28} />
              <span>
                <strong>{label}</strong>
                <span>{detail}</span>
              </span>
            </button>
          ))}
        </div>
      </header>

      <div className="connect-grid">
        <section className="connect-steps" aria-labelledby="connect-setup-heading">
          <h3 id="connect-setup-heading" className="connect-section-title">
            Set up
          </h3>
          <ol>
            <li className="connect-step">
              <span className="connect-step-num" aria-hidden="true">1</span>
              <div>
                <h4>Install the SDK</h4>
                <CodeBlock code={setup.install.code} label="Copy install command" />
                {setup.install.project && <CodeBlock code={setup.install.project} label="Copy Gradle lines" />}
                {setup.install.note && <p className="connect-note">{setup.install.note}</p>}
              </div>
            </li>

            <li className="connect-step">
              <span className="connect-step-num" aria-hidden="true">2</span>
              <div>
                <h4>Get a publishable key</h4>
                {keyState.status === 'loading' && <p className="connect-note">Checking keys…</p>}
                {keyState.status === 'unavailable' && (
                  <p className="connect-note">This server runs a single workspace, so apps don't need a key.</p>
                )}
                {keyState.status === 'ready' && (
                  <>
                    <p className="connect-note">
                      Publishable keys can only read flows and send analytics, so they're safe to ship in your app.
                      {keyState.activePublishable > 0 &&
                        ` This workspace has ${keyState.activePublishable} active. Keys are shown once, so create a new one if you didn't save it.`}
                    </p>
                    <button type="button" className="connect-primary" onClick={() => void createKey()}>
                      Create publishable key
                    </button>
                  </>
                )}
                {keyState.status === 'created' && (
                  <>
                    <p className="connect-note connect-note-strong" role="status">
                      Copy this key now. Only its hash is stored, so it won't be shown again.
                    </p>
                    <CodeBlock code={keyState.key} label="Copy publishable key" />
                  </>
                )}
                {keyState.status === 'error' && (
                  <p className="connect-note connect-note-error" role="alert">
                    {keyState.message}
                  </p>
                )}
              </div>
            </li>

            {setup.offline && (
              <li className="connect-step">
                <span className="connect-step-num" aria-hidden="true">3</span>
                <div>
                  <h4>Save the live flow in your app</h4>
                  <CodeBlock code={setup.offline.code} label="Copy download command" />
                  <p className="connect-note">
                    {setup.offline.note} Publish the flow first, and run this again before each release.
                  </p>
                </div>
              </li>
            )}

            <li className="connect-step">
              <span className="connect-step-num" aria-hidden="true">{setup.offline ? 4 : 3}</span>
              <div>
                <h4>Render the flow</h4>
                <CodeBlock code={setup.render.code} label="Copy component snippet" />
                <p className="connect-note">
                  With <code>debug</code> on, {setup.render.note}
                </p>
                {setup.localNote && <p className="connect-note">{setup.localNote}</p>}
              </div>
            </li>

            <li className="connect-step">
              <span className="connect-step-num" aria-hidden="true">{setup.offline ? 5 : 4}</span>
              <div>
                <h4>Run your app</h4>
                <p className="connect-note">
                  It appears on the right as soon as it loads the flow. To check from code instead (a debug screen, a test):
                </p>
                <CodeBlock code={setup.verify} label="Copy verify snippet" />
              </div>
            </li>
          </ol>
        </section>

        <section className="connect-status" aria-labelledby="connect-status-heading" aria-live="polite">
          <div className="connect-status-head">
            <h3 id="connect-status-heading" className="connect-section-title">
              Live status
            </h3>
            <span className={`connect-stream ${liveConnected ? 'is-on' : ''}`}>
              <span className="connect-stream-dot" aria-hidden="true" />
              {liveConnected ? 'Listening' : 'Reconnecting…'}
            </span>
            <button type="button" className="connect-refresh" onClick={onRefresh}>
              Refresh
            </button>
          </div>

          {!statusLoaded ? (
            <p className="connect-note">Loading…</p>
          ) : installs.length === 0 ? (
            <div className="connect-empty">
              <span className="connect-radar" aria-hidden="true" />
              <strong>Waiting for your app…</strong>
              <p>
                Open your app on a phone or simulator. It checks in the moment it requests <code translate="no">{placement}</code>.
              </p>
            </div>
          ) : (
            <>
              <p className="connect-summary">
                {liveCount > 0
                  ? `${liveCount} live ${liveCount === 1 ? 'install' : 'installs'} right now.`
                  : 'No app has checked in during the last 2 minutes.'}
              </p>
              <ul className="connect-installs">
                {installs.map((install) => (
                  <InstallCard key={install.installKey} install={install} now={now} />
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
