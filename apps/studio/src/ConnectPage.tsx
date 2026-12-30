import React, { useEffect, useState } from 'react';
import { PageTitle } from './shell/PageTitle';
import { BrandIconAndroid, BrandIconFlutter, BrandIconReact, BrandIconSwift, type BrandIconProps } from './BrandIcons';
import { agentPrompt } from './agentPrompt';
import { PUBLIC_API_URL } from './apiConfig';
import { CodeBlock, CopyButton } from './CodeBlock';
import { IconAlert, IconAndroid, IconApple, IconCheck, IconPhone } from './icons';
import { KeyStep, useNewKey } from './NewKey';
import { PLATFORM_LABEL, isInstallLive, timeAgo, type SdkCheck, type SdkInstallReport } from './sdkInstalls';
import { savedSdk, saveSdk, sdkSetup, type Sdk } from './sdkSetup';
import './connectPage.css';
import './styles/integrations-page.css';

export const SDK_CARDS: Array<{ id: Sdk; label: string; detail: string; Logo: React.FC<BrandIconProps> }> = [
  { id: 'react-native', label: 'React Native', detail: 'With or without Expo', Logo: BrandIconReact },
  { id: 'ios', label: 'iOS · Swift', detail: 'Drawn with SwiftUI', Logo: BrandIconSwift },
  { id: 'android', label: 'Android · Kotlin', detail: 'Drawn with Jetpack Compose', Logo: BrandIconAndroid },
  { id: 'flutter', label: 'Flutter', detail: 'Drawn with Flutter widgets', Logo: BrandIconFlutter },
];

interface ConnectPageProps {
  placement: string;
  installs: SdkInstallReport[];
  statusLoaded: boolean;
  /** True while Studio's live event stream is connected. */
  liveConnected: boolean;
  onRefresh: () => void;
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
  const { keyState, createKey } = useNewKey('publishable', 'Mobile app');

  // Re-render relative times ("12s ago", Live → idle) without refetching.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(timer);
  }, []);

  const hasKey = keyState.status === 'known';
  const usesKeys = keyState.status !== 'unavailable';
  const target = { apiUrl: PUBLIC_API_URL, placement, key: hasKey ? keyState.key : usesKeys ? 'kp_pub_…' : null };
  const setup = sdkSetup(sdk, target);
  const prompt = agentPrompt(sdk, { ...target, hasKey });
  const sdkName = SDK_CARDS.find((card) => card.id === sdk)?.label;

  const liveCount = installs.filter((i) => isInstallLive(i, now)).length;

  return (
    <main id="studio-main" className="connect-page">
      <header className="connect-hero">
        <PageTitle>Connect your app</PageTitle>
        <p>Add the SDK and run your app. It shows up here the moment it asks for a flow.</p>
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
          <h2 id="connect-setup-heading" className="connect-section-title">
            Set up
          </h2>
          <div className="connect-agent">
            <div className="connect-agent-head">
              <div>
                <h3>Let your AI agent do it</h3>
                <p className="connect-note">
                  Open your app’s project in Claude Code, Cursor, Codex or another coding agent, and paste this prompt for {sdkName}.
                </p>
              </div>
              <CopyButton key={sdk} text={prompt} label={`Copy the prompt for ${sdkName}`} className="connect-primary connect-agent-copy" name="Copy prompt" />
            </div>
            {usesKeys && (
              <p className="connect-note" role="status">
                {hasKey
                  ? 'Your publishable key is in it.'
                  : keyState.status === 'ready' && keyState.keys.length > 0
                    ? 'Your agent will ask for your publishable key, so have the one you saved ready.'
                    : 'Your agent will ask for your publishable key. Create one in step 2 first, and it’s filled in.'}
              </p>
            )}
            <details className="ai-local">
              <summary>Read the prompt</summary>
              <pre translate="no" tabIndex={0} aria-label="Prompt for your AI agent">
                {prompt}
              </pre>
            </details>
          </div>
          <h3 className="connect-manual">Or do it yourself</h3>
          <ol>
            <li className="connect-step">
              <span className="connect-step-num" aria-hidden="true">1</span>
              <div>
                <h3>Install the SDK</h3>
                <CodeBlock code={setup.install.code} label="Copy install command" />
                {setup.install.note && <p className="connect-note">{setup.install.note}</p>}
              </div>
            </li>

            <li className="connect-step">
              <span className="connect-step-num" aria-hidden="true">2</span>
              <div>
                <h3>Get a publishable key</h3>
                <KeyStep state={keyState} kind="publishable" onCreate={createKey} none="This server runs a single workspace, so apps don’t need a key.">
                  Your app uses it to read flows and send results. It can’t change anything, so it’s safe to ship.
                </KeyStep>
              </div>
            </li>

            {setup.offline && (
              <li className="connect-step">
                <span className="connect-step-num" aria-hidden="true">3</span>
                <div>
                  <h3>Save the live flow in your app</h3>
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
                <h3>Show the flow</h3>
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
                <h3>Run your app</h3>
                <p className="connect-note">
                  It appears under “Your apps” as soon as it loads the flow. To check from code instead, such as in a test:
                </p>
                <CodeBlock code={setup.verify} label="Copy verify snippet" />
              </div>
            </li>
          </ol>
        </section>

        <section className="connect-status" aria-labelledby="connect-status-heading" aria-live="polite">
          <div className="connect-status-head">
            <h2 id="connect-status-heading" className="connect-section-title">
              Your apps
            </h2>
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
                Open it on a phone or simulator. It shows up here when it asks for <code translate="no">{placement}</code>.
              </p>
            </div>
          ) : (
            <>
              <p className="connect-summary">
                {liveCount > 0
                  ? `${liveCount} ${liveCount === 1 ? 'app version is' : 'app versions are'} live right now.`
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
