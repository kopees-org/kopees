import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { IconAlert, IconCheck, IconPlus, IconUndo } from '../icons';
import {
  streamAgentChat,
  toolLabel,
  type AgentHistoryMessage,
  type AgentStatus,
  type AgentStopReason,
  type AgentStreamEvent,
} from './agentClient';

/** How Studio starts, finishes and reverts an agent turn (App owns the flow and its undo history). */
export interface AgentTurnHooks<Token> {
  /** Pushes the latest canvas edits to the API and remembers the draft as it is now. */
  beginTurn(): Promise<Token>;
  /** Collapses the turn's edits into one Studio undo step when `changed`. */
  endTurn(token: Token, changed: boolean): void;
  /** Puts the draft back as it was before the turn ("Undo all"). */
  revertTurn(token: Token): void;
}

interface AgentStep {
  id: string;
  name: string;
  ok?: boolean;
  summary?: string;
}

export interface AgentTurn {
  id: string;
  user: string;
  assistant: string;
  steps: AgentStep[];
  status: 'running' | 'done' | 'error';
  stopReason?: AgentStopReason;
  error?: string;
  changed?: boolean;
  reverted?: boolean;
}

interface AgentPanelProps {
  status: AgentStatus;
  /** The live workspace connection is up (the agent's edits arrive over it). */
  live: boolean;
  turns: AgentTurnHooks<unknown>;
  onTurnFinished: () => void;
  canPublish: boolean;
  publishing: boolean;
  onPublish: () => void;
}

const CHAT_STORAGE = 'kopees.agent.chat';
const MAX_STORED_TURNS = 30;

const SUGGESTIONS = [
  'Add a 3-question goal quiz after the welcome screen',
  'Make the copy on every screen shorter and friendlier',
  'Switch the theme to a calm dark style',
];

const STOP_NOTES: Partial<Record<AgentStopReason, string>> = {
  tool_limit: 'Stopped at the limit of tool calls for one reply. Ask it to continue.',
  model_call_limit: 'Stopped at the limit of steps for one reply. Ask it to continue.',
  timeout: 'This reply took too long and stopped. Try a smaller request.',
  aborted: 'Stopped.',
  refusal: 'The agent declined this request.',
  max_tokens: 'The reply was cut off. Try a smaller request.',
};

function loadTurns(): AgentTurn[] {
  try {
    const raw = window.localStorage.getItem(CHAT_STORAGE);
    const turns = raw ? (JSON.parse(raw) as AgentTurn[]) : [];
    // A reply that was running when the page closed can't resume.
    return turns.map((t) => (t.status === 'running' ? { ...t, status: 'done', stopReason: 'aborted' } : t));
  } catch {
    return [];
  }
}

function saveTurns(turns: AgentTurn[]): void {
  try {
    window.localStorage.setItem(CHAT_STORAGE, JSON.stringify(turns.slice(-MAX_STORED_TURNS)));
  } catch {
    // Storage full or blocked: the chat just isn't remembered.
  }
}

/** Earlier turns as plain text, the way the API expects them. */
export function historyOf(turns: AgentTurn[]): AgentHistoryMessage[] {
  return turns.flatMap((t) => [
    { role: 'user' as const, text: t.user },
    ...(t.assistant.trim() ? [{ role: 'assistant' as const, text: t.assistant }] : []),
  ]);
}

/** Applies one streamed event to the running turn. */
export function applyAgentEvent(turn: AgentTurn, event: AgentStreamEvent, textSinceTools: { length: number }): AgentTurn {
  switch (event.type) {
    case 'text':
      textSinceTools.length += event.delta.length;
      return { ...turn, assistant: turn.assistant + event.delta };
    case 'retry': {
      const kept = turn.assistant.slice(0, turn.assistant.length - textSinceTools.length);
      textSinceTools.length = 0;
      return { ...turn, assistant: kept };
    }
    case 'tool_call':
      textSinceTools.length = 0;
      return {
        ...turn,
        // Text before a tool round stays, on its own line.
        assistant: turn.assistant && !turn.assistant.endsWith('\n') ? `${turn.assistant}\n` : turn.assistant,
        steps: [...turn.steps, { id: event.id, name: event.name }],
      };
    case 'tool_result':
      return {
        ...turn,
        steps: turn.steps.map((s) => (s.id === event.id ? { ...s, ok: event.ok, summary: event.ok ? event.summary : event.error ?? event.summary } : s)),
      };
    case 'error':
      return { ...turn, status: 'error', error: event.message };
    case 'done':
      return {
        ...turn,
        status: turn.status === 'error' ? 'error' : 'done',
        stopReason: event.stopReason,
        changed: event.changed,
      };
  }
}

export function AgentPanel({ status, live, turns: hooks, onTurnFinished, canPublish, publishing, onPublish }: AgentPanelProps) {
  const [turns, setTurns] = useState<AgentTurn[]>(loadTurns);
  const [draft, setDraft] = useState('');
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  /** Draft snapshots by turn id, for "Undo all" (this session only). */
  const tokensRef = useRef(new Map<string, unknown>());
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const running = turns.some((t) => t.status === 'running');
  const remaining = status.remainingToday ?? 0;
  const outOfQuota = status.dailyLimit !== undefined && remaining <= 0;

  useEffect(() => saveTurns(turns), [turns]);
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [turns]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || running || outOfQuota || !live) return;
      const id = `turn_${Date.now().toString(36)}`;
      const history = historyOf(turns.filter((t) => t.status !== 'running'));
      setDraft('');
      setConfirmPublish(false);
      setTurns((prev) => [...prev, { id, user: message, assistant: '', steps: [], status: 'running' }]);
      setAnnouncement('The agent is working on it.');

      const controller = new AbortController();
      abortRef.current = controller;
      const token = await hooks.beginTurn();
      tokensRef.current.set(id, token);
      const textSinceTools = { length: 0 };
      // The turn is kept here and copied into state, so its final value is known when the stream ends.
      let current: AgentTurn = { id, user: message, assistant: '', steps: [], status: 'running' };
      const update = (fn: (t: AgentTurn) => AgentTurn) => {
        current = fn(current);
        const snapshot = current;
        setTurns((prev) => prev.map((t) => (t.id === id ? snapshot : t)));
      };

      const result = await streamAgentChat({
        message,
        history,
        signal: controller.signal,
        onEvent: (event) => update((t) => applyAgentEvent(t, event, textSinceTools)),
      });
      if (!result.ok) {
        update((t) => ({ ...t, status: 'error', error: result.error }));
      }
      // A turn whose stream ended without `done` (Stop, a dropped connection) still ends here.
      update((t) => (t.status === 'running' ? { ...t, status: 'done', stopReason: controller.signal.aborted ? 'aborted' : t.stopReason } : t));
      abortRef.current = null;

      const final = current;
      hooks.endTurn(token, Boolean(final.changed));
      setAnnouncement(
        final.status === 'error'
          ? `The agent hit a problem: ${final.error ?? ''}`
          : final.changed
            ? 'The agent finished and changed the flow.'
            : 'The agent finished.',
      );
      onTurnFinished();
      inputRef.current?.focus();
    },
    [running, outOfQuota, live, turns, hooks, onTurnFinished],
  );

  const stop = () => abortRef.current?.abort();

  const newChat = () => {
    if (running) return;
    setTurns([]);
    tokensRef.current.clear();
    setConfirmPublish(false);
    inputRef.current?.focus();
  };

  const undoTurn = (turn: AgentTurn) => {
    const token = tokensRef.current.get(turn.id);
    if (token === undefined) return;
    hooks.revertTurn(token);
    setTurns((prev) => prev.map((t) => (t.id === turn.id ? { ...t, reverted: true } : t)));
    setAnnouncement('Undid all changes from that reply.');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send(draft);
    }
  };

  const last = turns[turns.length - 1];
  const lastCanUndo = Boolean(last && last.status !== 'running' && last.changed && !last.reverted && tokensRef.current.has(last.id));
  const lastCanPublish = Boolean(last && last.status === 'done' && last.changed && !last.reverted);

  return (
    <div className="agent-panel" role="tabpanel" aria-label="Agent">
      <div className="agent-head">
        <span className="agent-quota" aria-label="Agent replies used today">
          {status.dailyLimit !== undefined ? `${status.usedToday ?? 0} of ${status.dailyLimit} today` : ''}
        </span>
        <button type="button" className="ghost-sm-btn" onClick={newChat} disabled={running || turns.length === 0}>
          <IconPlus size={12} /> New chat
        </button>
      </div>

      <div className="agent-log" ref={logRef} aria-label="Conversation with the agent">
        {turns.length === 0 && (
          <div className="agent-empty">
            <p>Describe a change and the agent edits this flow for you. You can undo a whole reply at once.</p>
            <ul className="agent-suggestions" aria-label="Suggestions">
              {SUGGESTIONS.map((s) => (
                <li key={s}>
                  <button type="button" className="agent-suggestion" onClick={() => void send(s)} disabled={!live || outOfQuota}>
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {turns.map((turn) => (
          <article key={turn.id} className="agent-turn" aria-label={`You: ${turn.user}`}>
            <p className="agent-msg agent-msg-user">{turn.user}</p>
            {turn.steps.length > 0 && (
              <ol className="agent-steps" aria-label="Steps">
                {turn.steps.map((step) => (
                  <li key={step.id} className={`agent-step ${step.ok === false ? 'is-error' : ''}`}>
                    <span className="agent-step-icon" aria-hidden="true">
                      {step.ok === undefined ? <span className="agent-spinner" /> : step.ok ? <IconCheck size={12} /> : <IconAlert size={12} />}
                    </span>
                    <span>
                      {step.summary ?? `${toolLabel(step.name)}…`}
                      <span className="sr-only">{step.ok === undefined ? ' (running)' : step.ok ? ' (done)' : ' (failed)'}</span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {turn.assistant && <p className="agent-msg agent-msg-assistant">{turn.assistant}</p>}
            {turn.status === 'running' && !turn.assistant && turn.steps.length === 0 && (
              <p className="agent-thinking">Thinking…</p>
            )}
            {turn.status === 'error' && (
              <p className="agent-note is-error" role="alert">
                {turn.error}
              </p>
            )}
            {turn.status === 'done' && turn.stopReason && STOP_NOTES[turn.stopReason] && (
              <p className="agent-note">{STOP_NOTES[turn.stopReason]}</p>
            )}
            {turn.reverted && <p className="agent-note">Changes from this reply were undone.</p>}
          </article>
        ))}
      </div>

      {(lastCanUndo || lastCanPublish) && (
        <div className="agent-actions">
          {lastCanUndo && last && (
            <button type="button" className="ghost-sm-btn" onClick={() => undoTurn(last)}>
              <IconUndo size={12} /> Undo all
            </button>
          )}
          {lastCanPublish && !confirmPublish && (
            <button type="button" className="ghost-sm-btn" onClick={() => setConfirmPublish(true)} disabled={!canPublish || publishing}>
              Publish…
            </button>
          )}
          {confirmPublish && (
            <div className="agent-confirm" role="group" aria-label="Confirm publish">
              <span>Publish to live apps? People using your app will see this flow.</span>
              <button
                type="button"
                className="publish-btn"
                disabled={publishing}
                onClick={() => {
                  setConfirmPublish(false);
                  onPublish();
                }}
              >
                Publish
              </button>
              <button type="button" className="ghost-sm-btn" onClick={() => setConfirmPublish(false)}>
                Cancel
              </button>
            </div>
          )}
        </div>
      )}

      <form
        className="agent-composer"
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        {!live && <p className="agent-note">Reconnecting to your workspace… The agent needs a live connection.</p>}
        {outOfQuota && <p className="agent-note">You've used today's {status.dailyLimit} agent replies. The limit resets at 00:00 UTC.</p>}
        <label htmlFor="agent-input" className="sr-only">
          Message the agent
        </label>
        <textarea
          id="agent-input"
          ref={inputRef}
          className="agent-input"
          rows={3}
          maxLength={4000}
          placeholder="Ask for a change… (Enter to send, Shift+Enter for a new line)"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          disabled={!live || outOfQuota}
        />
        {running ? (
          <button type="button" className="ghost-sm-btn agent-send" onClick={stop}>
            Stop
          </button>
        ) : (
          <button type="submit" className="publish-btn agent-send" disabled={!draft.trim() || !live || outOfQuota}>
            Send
          </button>
        )}
      </form>
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
    </div>
  );
}
