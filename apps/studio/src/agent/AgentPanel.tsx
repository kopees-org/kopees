import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import { IconAlert, IconCheck, IconPlus, IconUndo } from '../icons';
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_LIMITS,
  fetchAgentMemory,
  forgetAgentMemory,
  readAttachment,
  streamAgentChat,
  toolLabel,
  type AgentAttachmentPayload,
  type AgentMemoryFile,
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
  /** Names of files sent with the message (the files themselves aren't kept). */
  attachments?: string[];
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

/** A paperclip (local: the shared icon set is being edited elsewhere). */
const IconAttach = () => (
  <svg
    width={14}
    height={14}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.75}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M21 12.5l-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8l9-9a3.7 3.7 0 0 1 5.2 5.2l-9 9a1.8 1.8 0 0 1-2.6-2.6l8.3-8.3" />
  </svg>
);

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
    {
      role: 'user' as const,
      text: t.attachments?.length ? `${t.user}\n[Attached: ${t.attachments.join(', ')}]` : t.user,
    },
    ...(t.assistant.trim() ? [{ role: 'assistant' as const, text: t.assistant }] : []),
  ]);
}

/** Applies one streamed event to the running turn. */
export function applyAgentEvent(
  turn: AgentTurn,
  event: AgentStreamEvent,
  textSinceTools: { length: number },
): AgentTurn {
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
        steps: turn.steps.map((s) =>
          s.id === event.id
            ? { ...s, ok: event.ok, summary: event.ok ? event.summary : (event.error ?? event.summary) }
            : s,
        ),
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

export function AgentPanel({
  status,
  live,
  turns: hooks,
  onTurnFinished,
  canPublish,
  publishing,
  onPublish,
}: AgentPanelProps) {
  const [turns, setTurns] = useState<AgentTurn[]>(loadTurns);
  const [draft, setDraft] = useState('');
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [pending, setPending] = useState<AgentAttachmentPayload[]>([]);
  const [attachError, setAttachError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [memoryFiles, setMemoryFiles] = useState<AgentMemoryFile[] | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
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
      const files = pending;
      const message = text.trim() || (files.length ? 'Take a look at the attached file(s).' : '');
      if (!message || running || outOfQuota || !live) return;
      const id = `turn_${Date.now().toString(36)}`;
      const history = historyOf(turns.filter((t) => t.status !== 'running'));
      const attachmentNames = files.map((f) => f.name);
      setDraft('');
      setPending([]);
      setAttachError('');
      setConfirmPublish(false);
      setTurns((prev) => [
        ...prev,
        {
          id,
          user: message,
          ...(attachmentNames.length ? { attachments: attachmentNames } : {}),
          assistant: '',
          steps: [],
          status: 'running',
        },
      ]);
      setAnnouncement('The agent is working on it.');

      const controller = new AbortController();
      abortRef.current = controller;
      const token = await hooks.beginTurn();
      tokensRef.current.set(id, token);
      const textSinceTools = { length: 0 };
      // The turn is kept here and copied into state, so its final value is known when the stream ends.
      let current: AgentTurn = {
        id,
        user: message,
        ...(attachmentNames.length ? { attachments: attachmentNames } : {}),
        assistant: '',
        steps: [],
        status: 'running',
      };
      const update = (fn: (t: AgentTurn) => AgentTurn) => {
        current = fn(current);
        const snapshot = current;
        setTurns((prev) => prev.map((t) => (t.id === id ? snapshot : t)));
      };

      const result = await streamAgentChat({
        message,
        history,
        attachments: files,
        signal: controller.signal,
        onEvent: (event) => update((t) => applyAgentEvent(t, event, textSinceTools)),
      });
      if (!result.ok) {
        update((t) => ({ ...t, status: 'error', error: result.error }));
      }
      // A turn whose stream ended without `done` (Stop, a dropped connection) still ends here.
      update((t) =>
        t.status === 'running'
          ? { ...t, status: 'done', stopReason: controller.signal.aborted ? 'aborted' : t.stopReason }
          : t,
      );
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
    [running, outOfQuota, live, turns, hooks, onTurnFinished, pending],
  );

  const addFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setAttachError('');
      const room = ATTACHMENT_LIMITS.files - pending.length;
      if (room <= 0) {
        setAttachError(`Attach at most ${ATTACHMENT_LIMITS.files} files.`);
        return;
      }
      const read = await Promise.all(files.slice(0, room).map(readAttachment));
      const ok = read.flatMap((r) => (r.ok ? [r.attachment] : []));
      const errors = read.flatMap((r) => (r.ok ? [] : [r.error]));
      if (files.length > room) errors.push(`Only ${ATTACHMENT_LIMITS.files} files can be attached.`);
      setPending((prev) => [...prev, ...ok].slice(0, ATTACHMENT_LIMITS.files));
      setAttachError(errors.join(' '));
      if (ok.length) setAnnouncement(`Attached ${ok.map((a) => a.name).join(', ')}.`);
    },
    [pending.length],
  );

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData.files);
    if (files.length) {
      e.preventDefault();
      void addFiles(files);
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setDragging(false);
    if (live && !outOfQuota && !running) void addFiles(Array.from(e.dataTransfer.files));
  };

  const toggleMemory = async () => {
    const next = !memoryOpen;
    setMemoryOpen(next);
    if (next) setMemoryFiles(await fetchAgentMemory());
  };

  const forget = async (path?: string) => {
    if (await forgetAgentMemory(path)) {
      setMemoryFiles(path ? (files) => (files ?? []).filter((f) => f.path !== path) : []);
      setAnnouncement(path ? `Forgot ${path}.` : 'The agent forgot everything it had saved.');
    }
  };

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
  const lastCanUndo = Boolean(
    last && last.status !== 'running' && last.changed && !last.reverted && tokensRef.current.has(last.id),
  );
  const lastCanPublish = Boolean(last && last.status === 'done' && last.changed && !last.reverted);

  return (
    <div
      className={`agent-panel ${dragging ? 'is-dragging' : ''}`}
      role="tabpanel"
      aria-label="Agent"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <div className="agent-head">
        <span className="agent-quota" aria-label="Agent replies used today">
          {status.dailyLimit !== undefined ? `${status.usedToday ?? 0} of ${status.dailyLimit} today` : ''}
        </span>
        <span className="agent-head-actions">
          <button
            type="button"
            className="ghost-sm-btn"
            aria-expanded={memoryOpen}
            aria-controls="agent-memory"
            onClick={() => void toggleMemory()}
          >
            Memory
          </button>
          <button type="button" className="ghost-sm-btn" onClick={newChat} disabled={running || turns.length === 0}>
            <IconPlus size={12} /> New chat
          </button>
        </span>
      </div>

      {memoryOpen && (
        <section id="agent-memory" className="agent-memory" aria-label="What the agent remembers">
          <p className="agent-note">
            Notes the agent keeps about this workspace across chats. Everyone in the workspace shares them.
          </p>
          {memoryFiles === null ? (
            <p className="agent-note">Loading…</p>
          ) : memoryFiles.length === 0 ? (
            <p className="agent-note">
              Nothing saved yet. Tell the agent what to remember, such as your audience or brand voice.
            </p>
          ) : (
            <>
              <ul className="agent-memory-list">
                {memoryFiles.map((file) => (
                  <li key={file.path}>
                    <div className="agent-memory-row">
                      <code>{file.path.replace(/^\/memories\//, '')}</code>
                      <button
                        type="button"
                        className="ghost-sm-btn"
                        onClick={() => void forget(file.path)}
                        aria-label={`Forget ${file.path}`}
                      >
                        Forget
                      </button>
                    </div>
                    <pre className="agent-memory-text">{file.content}</pre>
                  </li>
                ))}
              </ul>
              <button type="button" className="ghost-sm-btn" onClick={() => void forget()}>
                Forget everything
              </button>
            </>
          )}
        </section>
      )}

      <div className="agent-log" ref={logRef} aria-label="Conversation with the agent">
        {turns.length === 0 && (
          <div className="agent-empty">
            <p>Describe a change and the agent edits this flow for you. You can undo a whole reply at once.</p>
            <ul className="agent-suggestions" aria-label="Suggestions">
              {SUGGESTIONS.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    className="agent-suggestion"
                    onClick={() => void send(s)}
                    disabled={!live || outOfQuota}
                  >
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
            {turn.attachments && turn.attachments.length > 0 && (
              <p className="agent-attached">
                <IconAttach /> {turn.attachments.join(', ')}
              </p>
            )}
            {turn.steps.length > 0 && (
              <ol className="agent-steps" aria-label="Steps">
                {turn.steps.map((step) => (
                  <li key={step.id} className={`agent-step ${step.ok === false ? 'is-error' : ''}`}>
                    <span className="agent-step-icon" aria-hidden="true">
                      {step.ok === undefined ? (
                        <span className="agent-spinner" />
                      ) : step.ok ? (
                        <IconCheck size={12} />
                      ) : (
                        <IconAlert size={12} />
                      )}
                    </span>
                    <span>
                      {step.summary ?? `${toolLabel(step.name)}…`}
                      <span className="sr-only">
                        {step.ok === undefined ? ' (running)' : step.ok ? ' (done)' : ' (failed)'}
                      </span>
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
            <button
              type="button"
              className="ghost-sm-btn"
              onClick={() => setConfirmPublish(true)}
              disabled={!canPublish || publishing}
            >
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
        {outOfQuota && (
          <p className="agent-note">
            You've used today's {status.dailyLimit} agent replies. The limit resets at 00:00 UTC.
          </p>
        )}
        {pending.length > 0 && (
          <ul className="agent-chips" aria-label="Attached files">
            {pending.map((file, index) => (
              <li key={`${file.name}-${index}`} className="agent-chip">
                {file.mediaType.startsWith('image/') ? (
                  <img src={`data:${file.mediaType};base64,${file.data}`} alt="" className="agent-chip-thumb" />
                ) : (
                  <IconAttach />
                )}
                <span className="agent-chip-name">{file.name}</span>
                <button
                  type="button"
                  className="agent-chip-remove"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => setPending((prev) => prev.filter((_, i) => i !== index))}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        {attachError && (
          <p className="agent-note is-error" role="alert">
            {attachError}
          </p>
        )}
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
          onPaste={onPaste}
          disabled={!live || outOfQuota}
        />
        <input
          ref={fileInputRef}
          type="file"
          multiple
          hidden
          accept={ATTACHMENT_ACCEPT}
          onChange={(e) => {
            void addFiles(Array.from(e.target.files ?? []));
            e.target.value = '';
          }}
        />
        <div className="agent-composer-row">
          <button
            type="button"
            className="ghost-sm-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={!live || outOfQuota || running || pending.length >= ATTACHMENT_LIMITS.files}
            aria-label="Attach images, PDFs or text files"
            title="Attach images, PDFs or text files (or paste or drop them here)"
          >
            <IconAttach /> Attach
          </button>
          {running ? (
            <button type="button" className="ghost-sm-btn agent-send" onClick={stop}>
              Stop
            </button>
          ) : (
            <button
              type="submit"
              className="publish-btn agent-send"
              disabled={(!draft.trim() && pending.length === 0) || !live || outOfQuota}
            >
              Send
            </button>
          )}
        </div>
      </form>
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
    </div>
  );
}
