import React, { useEffect, useMemo, useState } from 'react';
import { MCP_TOOL_CATALOG, type AgentActivityEntry, type McpToolCategory, type McpToolSafetyLevel } from '@kopees/mcp/engine';
import { AI_TOOLS, AI_TOOL_INFO, KEY_PLACEHOLDER, actorName, aiToolSetup, localServerSetup, saveAiTool, savedAiTool, type AiTool } from './aiTools';
import { API_REQUIRES_KEY } from './apiConfig';
import { useAuth } from './AuthGate';
import { CodeBlock, CopyButton } from './CodeBlock';
import { IconAlert, IconCheck } from './icons';
import { KeyStep, useNewKey } from './NewKey';
import { timeAgo } from './sdkInstalls';
import { PageTitle } from './shell/PageTitle';
import './connectPage.css';
import './styles/home-page.css';
import './styles/campaigns-page.css';
import './styles/integrations-page.css';

const CATEGORIES: Record<McpToolCategory, string> = {
  flow: 'Flows and campaigns',
  screens: 'Screens',
  layers: 'Elements',
  theme: 'Theme and fonts',
  prototype: 'Logic and motion',
  flowmap: 'Flow map',
  studio: 'Studio',
  code: 'Checks, code and results',
};

const SAFETY: Record<McpToolSafetyLevel, string> = {
  read_only: 'Only reads',
  safe_draft_edit: 'Edits the draft',
  guarded_publish: 'Changes live apps',
};

const PROMPTS = [
  'Make the welcome screen’s headline shorter and bolder, and add a before-and-after screen near the end.',
  'Add a question about the person’s goal, and show a different next screen for each answer. Then test every path.',
  'Read through my flow like a new user. Tell me where people might leave, and suggest three fixes.',
];

const SHOWN_ACTIVITY = 8;

/** Integrations → AI tools: connect an assistant over MCP, and see what it does. */
export function McpPage({ activity }: { activity: AgentActivityEntry[] }) {
  const auth = useAuth();
  const [tool, setTool] = useState<AiTool>(savedAiTool);
  const { keyState, createKey } = useNewKey('secret', 'AI tools');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(timer);
  }, []);

  const needsKey = API_REQUIRES_KEY || auth.mode === 'session';
  const key = needsKey ? (keyState.status === 'created' ? keyState.key : KEY_PLACEHOLDER) : null;
  const { name } = AI_TOOL_INFO[tool];
  const setup = aiToolSetup(tool, key);

  return (
    <main id="studio-main" className="connect-page">
      <header className="connect-hero">
        <PageTitle>AI tools</PageTitle>
        <p>Let the assistant you already use design, check and edit your flows. You see each change in Studio as it happens, and can undo it.</p>
        <div className="connect-sdks" role="group" aria-label="Your AI tool">
          {AI_TOOLS.map((id) => {
            const { name: label, detail, Logo } = AI_TOOL_INFO[id];
            return (
              <button
                key={id}
                type="button"
                className="connect-sdk"
                aria-pressed={tool === id}
                onClick={() => {
                  setTool(id);
                  saveAiTool(id);
                }}
              >
                <Logo size={26} />
                <span>
                  <strong>{label}</strong>
                  <span>{detail}</span>
                </span>
              </button>
            );
          })}
        </div>
      </header>

      <div className="connect-grid">
        <section className="connect-steps" aria-labelledby="ai-setup-heading">
          <h2 id="ai-setup-heading" className="connect-section-title">
            Set up
          </h2>
          <ol>
            {needsKey && (
              <Step n={1} title="Get a secret key">
                <KeyStep state={keyState} onCreate={createKey} action="Create secret key" none="Use the workspace key your server was started with.">
                  {name} uses it to sign in to this workspace. It can edit and publish, so don’t share it or put it in your app.
                </KeyStep>
              </Step>
            )}
            <Step n={needsKey ? 2 : 1} title={`Add Kopees to ${name}`}>
              <p className="connect-note">{setup.where}</p>
              <CodeBlock code={setup.code} label="Copy setup" />
              {setup.then && <p className="connect-note">{setup.then}</p>}
              <details className="ai-local">
                <summary>Your tool can’t open a web address?</summary>
                <p className="connect-note">Use this instead. It runs the Kopees server on your computer, and needs Node.js.</p>
                <CodeBlock code={localServerSetup(tool, key)} label="Copy local setup" />
              </details>
            </Step>
            <Step n={needsKey ? 3 : 2} title="Ask for something">
              <ul className="ai-prompts">
                {PROMPTS.map((prompt) => (
                  <li key={prompt}>
                    <p>{prompt}</p>
                    <CopyButton text={prompt} label="Copy prompt" className="connect-refresh" />
                  </li>
                ))}
              </ul>
            </Step>
          </ol>
        </section>

        <section className="connect-steps" aria-labelledby="ai-activity-heading">
          <h2 id="ai-activity-heading" className="connect-section-title">
            Recent activity
          </h2>
          <Activity entries={activity} now={now} name={name} />
        </section>
      </div>

      <Abilities />
    </main>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="connect-step">
      <span className="connect-step-num" aria-hidden="true">
        {n}
      </span>
      <div>
        <h3>{title}</h3>
        {children}
      </div>
    </li>
  );
}

export function Activity({ entries, now, name }: { entries: AgentActivityEntry[]; now: number; name: string }) {
  if (entries.length === 0) {
    return (
      <div className="connect-empty">
        <strong>Nothing yet</strong>
        <p>When {name} reads or changes a flow, it shows up here.</p>
      </div>
    );
  }
  return (
    <ul className="ai-activity" aria-label="What AI tools did">
      {entries.slice(0, SHOWN_ACTIVITY).map((entry) => (
        <li key={entry.id} className={`connect-check state-${entry.ok ? 'pass' : 'warn'}`}>
          <span className="connect-check-icon">{entry.ok ? <IconCheck size={12} /> : <IconAlert size={12} />}</span>
          <div>
            <p>{entry.summary}</p>
            <small>
              {actorName(entry.actor)}
              {!entry.ok && ', not done'} · {timeAgo(entry.timestamp, now)}
            </small>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Everything an AI tool can do here. Closed at first: people come to connect, not to read a list. */
function Abilities() {
  const [query, setQuery] = useState('');
  const groups = useMemo(() => {
    const words = query.trim().toLowerCase();
    const found = MCP_TOOL_CATALOG.filter((t) => !words || `${t.name} ${t.title} ${t.description}`.toLowerCase().includes(words));
    return (Object.keys(CATEGORIES) as McpToolCategory[]).map((id) => ({ id, tools: found.filter((t) => t.category === id) })).filter((g) => g.tools.length > 0);
  }, [query]);
  return (
    <section className="ai-abilities" aria-labelledby="ai-abilities-heading">
      <header>
        <div>
          <h2 id="ai-abilities-heading" className="connect-section-title">
            What it can do
          </h2>
          <p>Edits go to your draft, never straight to your app. Anything that changes live apps has to be confirmed first.</p>
        </div>
        <input type="search" className="campaign-search" aria-label="Search what AI tools can do" placeholder="Search" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
      </header>
      {groups.length === 0 && <p className="connect-note">Nothing matches “{query}”.</p>}
      {groups.map(({ id, tools }) => (
        <details key={id} open={query.trim() ? true : undefined}>
          <summary>
            {CATEGORIES[id]} <span className="home-count">{tools.length}</span>
          </summary>
          <ul>
            {tools.map((t) => (
              <li key={t.name}>
                <div>
                  <strong>{t.title}</strong>
                  <code translate="no">{t.name}</code>
                </div>
                <span className={`ai-safety ${t.safetyLevel}`}>{SAFETY[t.safetyLevel]}</span>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}
