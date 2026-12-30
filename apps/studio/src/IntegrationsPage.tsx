import React, { useEffect, useState } from 'react';
import type { AgentActivityEntry } from '@kopees/mcp';
import { AI_TOOLS, AI_TOOL_INFO, actorName, saveAiTool } from './aiTools';
import { SDK_CARDS } from './ConnectPage';
import { KeysPanel } from './ApiKeys';
import { PLATFORM_LABEL, isInstallLive, timeAgo, type SdkInstallReport } from './sdkInstalls';
import { saveSdk } from './sdkSetup';
import { PageTitle } from './shell/PageTitle';
import { hrefOf, isPlainClick, type Route } from './shell/route';
import './connectPage.css';
import './styles/home-page.css';
import './styles/integrations-page.css';

interface IntegrationsPageProps {
  installs: SdkInstallReport[];
  statusLoaded: boolean;
  activity: AgentActivityEntry[];
  onNavigate: (to: Route) => void;
}

/** What the apps are doing, in one line. */
export function appStatus(installs: SdkInstallReport[], now: number): { live: boolean; text: string } {
  const [latest] = installs;
  if (!latest) return { live: false, text: 'Not connected yet' };
  const live = installs.some((i) => isInstallLive(i, now));
  const platforms = [...new Set(installs.map((i) => PLATFORM_LABEL[i.platform] ?? 'Other'))].join(' and ');
  return { live, text: live ? `Live on ${platforms}` : `Last seen ${timeAgo(latest.lastSeenAt, now)} on ${platforms}` };
}

/** Everything Kopees works with: the app's SDK, AI tools and keys. Each has its own page behind it. */
export function IntegrationsPage({ installs, statusLoaded, activity, onNavigate }: IntegrationsPageProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  const app = appStatus(installs, now);
  const [lastAction] = activity;

  const card = (to: Route, Logo: React.FC<{ size?: number }>, label: string, detail: string, choose: () => void) => (
    <li key={label}>
      <a
        className="connect-sdk"
        href={hrefOf(to)}
        onClick={(e) => {
          choose();
          if (!isPlainClick(e)) return;
          e.preventDefault();
          onNavigate(to);
        }}
      >
        <Logo size={26} />
        <span>
          <strong>{label}</strong>
          <span>{detail}</span>
        </span>
      </a>
    </li>
  );

  return (
    <main id="studio-main" className="connect-page">
      <header className="connect-hero">
        <PageTitle>Integrations</PageTitle>
        <p>Connect Kopees to your app and to the tools you work with.</p>
      </header>

      <Group id="your-app" title="Your app" hint="Add the SDK once. After that, new flows reach your app without a store release." status={statusLoaded ? app : null}>
        {SDK_CARDS.map(({ id, label, detail, Logo }) => card({ page: 'connect' }, Logo, label, detail, () => saveSdk(id)))}
      </Group>

      <Group
        id="ai-tools"
        title="AI tools"
        hint="Ask Claude, Codex, Cursor and others to design and edit your flows. They connect over MCP."
        status={lastAction ? { live: false, text: `${actorName(lastAction.actor)}, ${timeAgo(lastAction.timestamp, now)}` } : null}
      >
        {AI_TOOLS.map((id) => card({ page: 'mcp' }, AI_TOOL_INFO[id].Logo, AI_TOOL_INFO[id].name, AI_TOOL_INFO[id].detail, () => saveAiTool(id)))}
      </Group>

      <section className="integration-group" aria-labelledby="keys-title">
        <header>
          <div>
            <h2 id="keys-title" className="connect-section-title">
              API keys
            </h2>
            <p>For your app, your servers and anything you build yourself.</p>
          </div>
          <a
            className="ghost-btn"
            href={hrefOf({ page: 'keys' })}
            onClick={(e) => {
              if (!isPlainClick(e)) return;
              e.preventDefault();
              onNavigate({ page: 'keys' });
            }}
          >
            Manage keys
          </a>
        </header>
      </section>
    </main>
  );
}

function Group({ id, title, hint, status, children }: { id: string; title: string; hint: string; status: { live: boolean; text: string } | null; children: React.ReactNode }) {
  return (
    <section className="integration-group" aria-labelledby={id}>
      <header>
        <div>
          <h2 id={id} className="connect-section-title">
            {title}
          </h2>
          <p>{hint}</p>
        </div>
        {status && <span className={`home-status ${status.live ? 'live' : 'stopped'}`}>{status.text}</span>}
      </header>
      <ul className="connect-sdks">{children}</ul>
    </section>
  );
}

/** Integrations → API keys. */
export function KeysPage() {
  return (
    <main id="studio-main" className="connect-page">
      <header className="connect-hero">
        <PageTitle>API keys</PageTitle>
        <p>Give each app, server and tool its own key, so you can revoke one without touching the others.</p>
      </header>
      <KeysPanel />
    </main>
  );
}
