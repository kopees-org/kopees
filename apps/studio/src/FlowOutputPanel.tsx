import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Flow } from '@kopees/core';
import { useAuth } from './AuthGate';
import { PUBLIC_API_URL } from './apiConfig';
import { agentBrief, answersCode, flowOutput, resultJson, typeLabel, valuesLabel, type AnswerField } from './flowOutput';
import { IconCheck, IconCopy, IconPlay } from './icons';
import type { PreviewRunStore } from './previewRun';
import { SDKS, savedSdk, saveSdk, type Sdk } from './sdkSetup';
import './flowOutputPanel.css';

const SDK_LABELS: Record<Sdk, string> = { 'react-native': 'React Native', ios: 'Swift', android: 'Kotlin', flutter: 'Flutter' };

interface FlowOutputPanelProps {
  flow: Flow;
  /** Where apps ask for this flow. */
  placement: string;
  previewRun: PreviewRunStore;
  onPreview: () => void;
  onSelectBlock: (screenId: string, blockId: string) => void;
  onClose: () => void;
}

type CopyState = 'idle' | 'copied' | 'failed';

function CopyButton({ text, label, className, children }: { text: () => string; label?: string; className: string; children: string }) {
  const [state, setState] = useState<CopyState>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const timer = window.setTimeout(() => setState('idle'), 1800);
    return () => window.clearTimeout(timer);
  }, [state]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setState('copied');
    } catch {
      setState('failed');
    }
  };
  return (
    <button type="button" className={className} aria-label={state === 'idle' ? label : undefined} onClick={() => void copy()}>
      {state === 'copied' ? <IconCheck size={13} /> : <IconCopy size={13} />}
      <span aria-live="polite">{state === 'copied' ? 'Copied' : state === 'failed' ? "Couldn't copy" : children}</span>
    </button>
  );
}

/** JSON whose lines light up for a moment when they change. */
function LiveJson({ json, label }: { json: string; label: string }) {
  const lines = json.split('\n');
  const before = useRef<Set<string> | null>(null);
  const isNew = (line: string) => before.current !== null && !before.current.has(line.replace(/,$/, ''));
  useEffect(() => {
    before.current = new Set(lines.map((line) => line.replace(/,$/, '')));
  });
  return (
    <pre className="output-code" translate="no" tabIndex={0} aria-label={label}>
      <code>
        {lines.map((line, index) => (
          <JsonLine key={`${index}:${line}`} text={line} isNew={isNew(line)} />
        ))}
      </code>
    </pre>
  );
}

function JsonLine({ text, isNew }: { text: string; isNew: boolean }) {
  // Decided once, so drawing the panel again doesn't cut the highlight short.
  const [lit] = useState(isNew);
  return <span className={lit ? 'output-line is-new' : 'output-line'}>{text}</span>;
}

function FieldRow({ field, onSelect }: { field: AnswerField; onSelect: FlowOutputPanelProps['onSelectBlock'] }) {
  const values = valuesLabel(field);
  const [first] = field.askedOn;
  const facts = (
    <>
      <span className="output-field-head">
        <code translate="no">{field.key}</code>
        <span className="output-field-type">{typeLabel(field)}</span>
        {!field.always && <span className="output-field-maybe">May be missing</span>}
      </span>
      {values && <span className="output-field-values">{values}</span>}
    </>
  );
  // A calculated result isn't asked on a screen, so there is nowhere to go.
  if (!first) {
    return (
      <li>
        <div className="output-field is-worked-out">
          {facts}
          <span className="output-field-screen">Worked out: {field.formula}</span>
        </div>
      </li>
    );
  }
  return (
    <li>
      <button type="button" className="output-field" onClick={() => onSelect(first.screenId, first.blockId)}>
        {facts}
        <span className="output-field-screen">
          <span className="sr-only">Go to </span>
          {field.askedOn.map((a) => a.screenName).join(', ')}
        </span>
        {field.askedOn.length > 1 && <span className="output-field-note">These share a key, so the last answer wins.</span>}
      </button>
    </li>
  );
}

/**
 * What the app gets from this flow, kept in step with every edit. While the preview runs, it shows
 * the answers given on the phone instead of an example.
 */
export function FlowOutputPanel({ flow, placement, previewRun, onPreview, onSelectBlock, onClose }: FlowOutputPanelProps) {
  const auth = useAuth();
  const [sdk, setSdk] = useState<Sdk>(savedSdk);
  const run = useSyncExternalStore(previewRun.subscribe, previewRun.get, previewRun.get);
  const output = useMemo(() => flowOutput(flow), [flow]);
  const result = run ? { ...output.example, answers: run.answers } : output.example;
  const json = resultJson(result);
  const code = useMemo(() => answersCode(sdk, output), [sdk, output]);
  const brief = () => agentBrief(flow, output, { sdk, apiUrl: PUBLIC_API_URL, placement, key: auth.mode === 'session' ? 'kp_pub_…' : null });

  return (
    <aside className="output-panel" aria-label="Flow output">
      <header className="output-head">
        <h2>Output</h2>
        <button type="button" className="icon-btn" aria-label="Close output" title="Close" onClick={onClose}>
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="m2 2 8 8M10 2l-8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      <div className="output-body">
        <p className="output-intro">What your app gets when someone finishes this flow. It updates as you edit.</p>

        <section aria-labelledby="output-result">
          <div className="output-section-head">
            <h3 id="output-result">{run ? 'From the preview' : 'Example result'}</h3>
            {run && (
              <span className="output-live" role="status">
                <span className="live-dot" aria-hidden="true" />
                {run.completed ? 'Finished' : 'Live'}
              </span>
            )}
            <CopyButton className="output-copy" label="Copy result as JSON" text={() => json}>
              Copy
            </CopyButton>
          </div>
          <LiveJson json={json} label="Result as JSON" />
          {!run && (
            <button type="button" className="output-try" onClick={onPreview}>
              <IconPlay size={11} />
              Play the flow to see real answers
            </button>
          )}
        </section>

        <section aria-labelledby="output-answers">
          <div className="output-section-head">
            <h3 id="output-answers">Answers</h3>
            <span className="output-count tabular">{output.fields.length}</span>
          </div>
          {output.fields.length > 0 ? (
            <ul className="output-fields">
              {output.fields.map((field) => (
                <FieldRow key={field.key} field={field} onSelect={onSelectBlock} />
              ))}
            </ul>
          ) : (
            <p className="output-note">This flow doesn't ask anything yet. Add a question, a text field or a switch, and its answer shows up here.</p>
          )}
          {output.asksPermission && <p className="output-note">Whether people allow a system permission isn't in the answers. Your app can ask the phone.</p>}
          {output.ownScreens.length > 0 && <p className="output-note">Your own screens ({output.ownScreens.join(', ')}) can add more answers.</p>}
        </section>

        <section aria-labelledby="output-code">
          <div className="output-section-head">
            <h3 id="output-code">Code</h3>
            <label htmlFor="output-sdk" className="sr-only">
              SDK
            </label>
            <select
              id="output-sdk"
              className="output-sdk"
              value={sdk}
              onChange={(e) => {
                const next = e.target.value as Sdk;
                setSdk(next);
                saveSdk(next);
              }}
            >
              {SDKS.map((id) => (
                <option key={id} value={id}>
                  {SDK_LABELS[id]}
                </option>
              ))}
            </select>
            <CopyButton className="output-copy" label="Copy code" text={() => code}>
              Copy
            </CopyButton>
          </div>
          <pre className="output-code" translate="no" tabIndex={0} aria-label="Code that reads the answers">
            <code>{code}</code>
          </pre>
        </section>
      </div>

      <footer className="output-foot">
        <CopyButton className="primary-btn output-agent" text={brief}>
          Copy for AI agent
        </CopyButton>
        <p>Setup, answers and {SDK_LABELS[sdk]} code in one text for your coding agent.</p>
      </footer>
    </aside>
  );
}
