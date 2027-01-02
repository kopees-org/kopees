import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import type { Flow } from '@kopees/core';
import type { StudioViewState } from '@kopees/mcp/engine';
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
import { askToUpgrade } from '../apiConfig';
import { activeDraft } from '../draftSync';
import { ChatHistory } from './ChatHistory';
import { useAgentChat } from './useAgentChat';
import {
  diffFlowScreens,
  formatScreenFocusPrompt,
  type ScreenChange,
  type ScreenFocusTarget,
} from './screenDiff';

/** Loaded with the first reply, so the editor doesn't wait for the Markdown parser. */
const ReplyText = lazy(() => import('./ReplyText').then((m) => ({ default: m.ReplyText })));

/** How Studio starts, applies, finishes and reverts an agent turn (App owns the flow and its undo history). */
export interface AgentTurnHooks<Token> {
  /** Pushes the latest canvas edits to the API, pauses outbound sync, and snapshots the pre-turn draft. */
  beginTurn(): Promise<Token>;
  /** Applies an in-band flow update streamed directly over /v1/agent/chat. */
  applyFlow?(flow: Flow, revision: number, studioState?: StudioViewState): void;
  /**
   * Finalizes the turn into one Studio undo step when `changed`, syncing the final flow if needed.
   * Returns `{ before, after }` so the panel can build a per-screen review checklist.
   */
  endTurn(
    token: Token,
    changed: boolean,
    finalFlow?: Flow,
    revision?: number,
  ): Promise<{ before: Flow; after: Flow } | null> | void;
  /** Puts the entire draft back as it was before the turn ("Undo all" / "Decline all"). */
  revertTurn(token: Token): void;
  /** Reverts only one changed screen from the turn back to its pre-turn state. */
  revertScreen?(token: Token, screenId: string): boolean;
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
  /** Screens explicitly targeted by the user in this message. */
  focusScreens?: ScreenFocusTarget[];
  assistant: string;
  steps: AgentStep[];
  status: 'running' | 'done' | 'error';
  stopReason?: AgentStopReason;
  error?: string;
  changed?: boolean;
  reverted?: boolean;
  screenChanges?: ScreenChange[];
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
  /** Currently selected screen in Studio (highlighted in the per-screen review list). */
  selectedScreenId?: string;
  /** Available screens in the current flow (for quick focus targeting). */
  screens?: ScreenFocusTarget[];
  /** Jump Studio's canvas to a screen from the review list. */
  onSelectScreen?: (screenId: string) => void;
  /** The open flow. Its chats are listed under History; without it, chats aren't saved. */
  draftId?: string | null;
}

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

/** Earlier turns as plain text, the way the API expects them. */
export function historyOf(turns: AgentTurn[]): AgentHistoryMessage[] {
  return turns.flatMap((t) => {
    const base = t.focusScreens?.length ? formatScreenFocusPrompt(t.focusScreens, t.user) : t.user;
    return [
      {
        role: 'user' as const,
        text: t.attachments?.length ? `${base}\n[Attached: ${t.attachments.join(', ')}]` : base,
      },
      ...(t.assistant.trim() ? [{ role: 'assistant' as const, text: t.assistant }] : []),
    ];
  });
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
    case 'flow':
      return turn;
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
  selectedScreenId,
  screens,
  onSelectScreen,
  draftId = null,
}: AgentPanelProps) {
  const { turns, setTurns, chatId, loading, saveProblem, openChat, openOldChat, startChat, saveNow } = useAgentChat(draftId);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [pending, setPending] = useState<AgentAttachmentPayload[]>([]);
  const [attachError, setAttachError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [memoryFiles, setMemoryFiles] = useState<AgentMemoryFile[] | null>(null);
  /** One or more screens selected by the user for follow-up edits. */
  const [focusScreens, setFocusScreens] = useState<ScreenFocusTarget[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  /** Draft snapshots by turn id, for per-screen decline and "Undo all" (this session only). */
  const tokensRef = useRef(new Map<string, unknown>());
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const running = turns.some((t) => t.status === 'running');
  const remaining = status.remaining ?? 0;
  const outOfQuota = status.limit !== undefined && remaining <= 0;
  const canUpgrade = outOfQuota && status.canUpgrade === true;
  /** With an upgrade on offer, people can still write: sending opens the Upgrade dialog and keeps the message. */
  const stopped = outOfQuota && !canUpgrade;
  const turnEnded = useRef(false);

  // The status is loaded again after each turn. If that turn was the last one, say so right away.
  useEffect(() => {
    if (!turnEnded.current) return;
    turnEnded.current = false;
    if (canUpgrade) askToUpgrade('aiReplies');
  }, [status, canUpgrade]);

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [turns]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const toggleFocusScreen = useCallback((target: ScreenFocusTarget) => {
    setFocusScreens((prev) =>
      prev.some((s) => s.id === target.id)
        ? prev.filter((s) => s.id !== target.id)
        : [...prev, target],
    );
  }, []);

  const addFocusAndCompose = useCallback(
    (target: ScreenFocusTarget) => {
      setFocusScreens((prev) => (prev.some((s) => s.id === target.id) ? prev : [...prev, target]));
      onSelectScreen?.(target.id);
      inputRef.current?.focus();
    },
    [onSelectScreen],
  );

  const send = useCallback(
    async (text: string) => {
      const files = pending;
      const targets = focusScreens;
      const userText = text.trim() || (files.length ? 'Take a look at the attached file(s).' : '');
      if (!userText || running || loading || stopped || !live) return;
      if (canUpgrade) return askToUpgrade('aiReplies');
      setHistoryOpen(false);
      // The reply belongs to this flow, also when another one is opened before it ends.
      const sentTo = activeDraft();
      const stillOpen = () => activeDraft() === sentTo;
      const messageForApi = formatScreenFocusPrompt(targets, userText);
      const id = `turn_${Date.now().toString(36)}`;
      const history = historyOf(turns.filter((t) => t.status !== 'running'));
      const attachmentNames = files.map((f) => f.name);
      setDraft('');
      setPending([]);
      setFocusScreens([]);
      setAttachError('');
      setConfirmPublish(false);
      setTurns((prev) => [
        ...prev,
        {
          id,
          user: userText,
          ...(attachmentNames.length ? { attachments: attachmentNames } : {}),
          ...(targets.length ? { focusScreens: targets } : {}),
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
      let latestFlow: Flow | undefined;
      let latestRevision: number | undefined;
      // The turn is kept here and copied into state, so its final value is known when the stream ends.
      let current: AgentTurn = {
        id,
        user: userText,
        ...(attachmentNames.length ? { attachments: attachmentNames } : {}),
        ...(targets.length ? { focusScreens: targets } : {}),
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
        message: messageForApi,
        history,
        attachments: files,
        signal: controller.signal,
        onEvent: (event) => {
          if (event.type === 'flow') {
            latestFlow = event.flow;
            latestRevision = event.revision;
            if (stillOpen()) hooks.applyFlow?.(event.flow, event.revision, event.studioState);
          } else if (event.type === 'done') {
            if (event.flow) latestFlow = event.flow;
            latestRevision = event.revision;
          }
          update((t) => applyAgentEvent(t, event, textSinceTools));
        },
      });
      if (!result.ok) {
        update((t) => ({ ...t, status: 'error', error: result.error }));
      }
      // A turn whose stream ended without `done` (Stop, a dropped connection) still ends here.
      update((t) =>
        t.status === 'running'
          ? {
              ...t,
              status: 'done',
              stopReason: controller.signal.aborted ? 'aborted' : t.stopReason,
              ...(latestFlow ? { changed: true } : {}),
            }
          : t,
      );
      abortRef.current = null;

      const final = current;
      const didChange = Boolean(final.changed || latestFlow);
      // Another flow is on the canvas now: this one's changes are in its draft on the server.
      const diffPair = await hooks.endTurn(token, didChange && stillOpen(), latestFlow, latestRevision);
      if (diffPair && didChange) {
        const screenChanges = diffFlowScreens(diffPair.before, diffPair.after);
        if (screenChanges.length > 0) {
          update((t) => ({ ...t, screenChanges }));
        }
      }
      saveNow(current);
      setAnnouncement(
        final.status === 'error'
          ? `The agent hit a problem: ${final.error ?? ''}`
          : final.changed
            ? 'The agent finished and changed the flow.'
            : 'The agent finished.',
      );
      turnEnded.current = true;
      onTurnFinished();
      inputRef.current?.focus();
    },
    [running, loading, stopped, canUpgrade, live, turns, setTurns, saveNow, hooks, onTurnFinished, pending, focusScreens],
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
    if (live && !stopped && !running) void addFiles(Array.from(e.dataTransfer.files));
  };

  const toggleMemory = async () => {
    const next = !memoryOpen;
    setMemoryOpen(next);
    if (next) setHistoryOpen(false);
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
    startChat();
    leaveChat();
    inputRef.current?.focus();
  };

  const leaveChat = () => {
    setHistoryOpen(false);
    setFocusScreens([]);
    setConfirmPublish(false);
  };

  const pickChat = async (id: string) => {
    if (running) return;
    if (!(await openChat(id))) {
      setAnnouncement("Couldn't open that chat.");
      return;
    }
    leaveChat();
    setAnnouncement('Opened the chat.');
    inputRef.current?.focus();
  };

  const undoTurn = (turn: AgentTurn) => {
    const token = tokensRef.current.get(turn.id);
    if (token === undefined) return;
    hooks.revertTurn(token);
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turn.id
          ? {
              ...t,
              reverted: true,
              screenChanges: t.screenChanges?.map((c) => ({ ...c, decision: 'declined' })),
            }
          : t,
      ),
    );
    setAnnouncement('Undid all changes from that reply.');
  };

  const acceptScreen = (turnId: string, screenId: string, screenName: string) => {
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId
          ? {
              ...t,
              screenChanges: t.screenChanges?.map((c) =>
                c.screenId === screenId ? { ...c, decision: 'accepted' } : c,
              ),
            }
          : t,
      ),
    );
    setAnnouncement(`Accepted changes on ${screenName}.`);
  };

  const acceptAllScreens = (turnId: string) => {
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId
          ? {
              ...t,
              screenChanges: t.screenChanges?.map((c) =>
                c.decision === 'pending' ? { ...c, decision: 'accepted' } : c,
              ),
            }
          : t,
      ),
    );
    setAnnouncement('Accepted all remaining screen changes.');
  };

  const declineScreen = (turn: AgentTurn, change: ScreenChange) => {
    const token = tokensRef.current.get(turn.id);
    if (token === undefined || !hooks.revertScreen) return;
    const reverted = hooks.revertScreen(token, change.screenId);
    if (!reverted) return;
    setTurns((prev) =>
      prev.map((t) => {
        if (t.id !== turn.id) return t;
        const nextChanges = t.screenChanges?.map((c) =>
          c.screenId === change.screenId ? { ...c, decision: 'declined' as const } : c,
        );
        const allDeclined = Boolean(nextChanges?.length && nextChanges.every((c) => c.decision === 'declined'));
        return { ...t, screenChanges: nextChanges, ...(allDeclined ? { reverted: true } : {}) };
      }),
    );
    setAnnouncement(`Reverted changes on ${change.screenName}.`);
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
  const activeScreenTarget = screens?.find((s) => s.id === selectedScreenId);
  const activeScreenFocused = Boolean(
    activeScreenTarget && focusScreens.some((s) => s.id === activeScreenTarget.id),
  );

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
        <span className="agent-quota" aria-label="Agent replies used">
          {status.limit !== undefined ? `${status.used ?? 0} of ${status.limit} ${status.period === 'month' ? 'this month' : 'today'}` : ''}
        </span>
        <span className="agent-head-actions">
          <button
            type="button"
            className="ghost-sm-btn"
            aria-expanded={historyOpen}
            aria-controls="agent-history"
            onClick={() => {
              setHistoryOpen(!historyOpen);
              setMemoryOpen(false);
            }}
          >
            History
          </button>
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

      {historyOpen && (
        <ChatHistory
          draftId={draftId}
          openId={chatId}
          busy={running}
          onOpen={(id) => void pickChat(id)}
          onOpenOld={() => {
            openOldChat();
            leaveChat();
          }}
          onDeleted={(id) => id === chatId && startChat()}
        />
      )}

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
        {loading && <p className="agent-note">Opening your last chat…</p>}
        {turns.length === 0 && !loading && (
          <div className="agent-empty">
            <p>Describe a change and the agent edits this flow for you. You can accept or decline each screen afterwards.</p>
            <p>Chats are saved with this flow, and everyone in the workspace can see them.</p>
            <ul className="agent-suggestions" aria-label="Suggestions">
              {SUGGESTIONS.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    className="agent-suggestion"
                    onClick={() => void send(s)}
                    disabled={!live || stopped}
                  >
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {turns.map((turn) => {
          const canRevert = tokensRef.current.has(turn.id) && !running;
          const pendingReviewCount = turn.screenChanges?.filter((c) => c.decision === 'pending').length ?? 0;
          return (
            <article key={turn.id} className="agent-turn" aria-label={`You: ${turn.user}`}>
              {turn.focusScreens && turn.focusScreens.length > 0 && (
                <p className="agent-attached">
                  Screens: {turn.focusScreens.map((s) => s.name).join(', ')}
                </p>
              )}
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
              {turn.assistant && (
                <Suspense fallback={<p className="agent-msg">{turn.assistant}</p>}>
                  <ReplyText text={turn.assistant} streaming={turn.status === 'running'} />
                </Suspense>
              )}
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
              {turn.screenChanges && turn.screenChanges.length > 0 && (
                <section className="agent-review" aria-label="Review changed screens">
                  <div className="agent-review-head">
                    <span className="agent-review-title">
                      Changed screens ({turn.screenChanges.length})
                    </span>
                    {pendingReviewCount > 0 && !turn.reverted && (
                      <span className="agent-review-bulk">
                        <button
                          type="button"
                          className="ghost-sm-btn"
                          onClick={() => acceptAllScreens(turn.id)}
                        >
                          Accept all
                        </button>
                        {canRevert && (
                          <button
                            type="button"
                            className="ghost-sm-btn"
                            onClick={() => undoTurn(turn)}
                          >
                            Decline all
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                  <ul className="agent-review-list">
                    {turn.screenChanges.map((change) => {
                      const isSelectedForFollowUp = focusScreens.some((s) => s.id === change.screenId);
                      const isViewing = selectedScreenId === change.screenId;
                      return (
                        <li
                          key={change.screenId}
                          className={`agent-review-row is-${change.decision} ${isViewing ? 'is-viewing' : ''}`}
                        >
                          <div className="agent-review-main">
                            <button
                              type="button"
                              className={`agent-review-pick ${isSelectedForFollowUp ? 'is-picked' : ''}`}
                              aria-pressed={isSelectedForFollowUp}
                              aria-label={`Select ${change.screenName} for follow-up changes`}
                              title="Select for follow-up changes"
                              disabled={running}
                              onClick={() =>
                                toggleFocusScreen({ id: change.screenId, name: change.screenName })
                              }
                            >
                              {isSelectedForFollowUp ? '✓' : ''}
                            </button>
                            <button
                              type="button"
                              className="agent-review-screen"
                              disabled={change.status === 'removed' && change.decision !== 'declined'}
                              onClick={() => onSelectScreen?.(change.screenId)}
                              title={`Jump to ${change.screenName}`}
                            >
                              <span className="agent-review-name">{change.screenName}</span>
                              <span className="agent-review-meta">{change.summary}</span>
                            </button>
                          </div>
                          <div className="agent-review-actions">
                            {change.decision === 'accepted' ? (
                              <span className="agent-review-badge is-accepted">Accepted</span>
                            ) : change.decision === 'declined' ? (
                              <span className="agent-review-badge is-declined">Declined</span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="agent-review-btn is-accept"
                                  aria-label={`Accept changes to ${change.screenName}`}
                                  title="Accept changes"
                                  onClick={() => acceptScreen(turn.id, change.screenId, change.screenName)}
                                >
                                  <IconCheck size={12} />
                                </button>
                                {canRevert && hooks.revertScreen && (
                                  <button
                                    type="button"
                                    className="agent-review-btn is-decline"
                                    aria-label={`Decline changes to ${change.screenName}`}
                                    title="Decline and revert this screen"
                                    onClick={() => declineScreen(turn, change)}
                                  >
                                    ×
                                  </button>
                                )}
                              </>
                            )}
                            <button
                              type="button"
                              className="ghost-sm-btn"
                              disabled={running}
                              aria-label={`Request additional changes on ${change.screenName}`}
                              onClick={() =>
                                addFocusAndCompose({ id: change.screenId, name: change.screenName })
                              }
                            >
                              Revise
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
              {turn.reverted && <p className="agent-note">Changes from this reply were undone.</p>}
            </article>
          );
        })}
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
        {saveProblem && <p className="agent-note is-error">{saveProblem}</p>}
        {!live && <p className="agent-note">Reconnecting to your workspace… The agent needs a live connection.</p>}
        {outOfQuota && (
          <div className="agent-quota-note">
            <p className="agent-note">
              {status.period === 'month'
                ? `This workspace has used its ${status.limit} agent replies for this month. New ones come on the 1st, at 00:00 UTC.`
                : `You've used today's ${status.limit} agent replies. The limit resets at 00:00 UTC.`}
            </p>
            {canUpgrade && (
              <button type="button" className="publish-btn" onClick={() => askToUpgrade('aiReplies')}>
                Upgrade
              </button>
            )}
          </div>
        )}
        {focusScreens.length > 0 && (
          <div className="agent-focus-bar" aria-label="Selected screens for follow-up">
            <span className="agent-focus-label">Changes for:</span>
            <ul className="agent-chips">
              {focusScreens.map((screen) => (
                <li key={screen.id} className="agent-chip">
                  <span className="agent-chip-name">{screen.name}</span>
                  <button
                    type="button"
                    className="agent-chip-remove"
                    aria-label={`Remove ${screen.name} from selection`}
                    onClick={() => setFocusScreens((prev) => prev.filter((s) => s.id !== screen.id))}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="ghost-sm-btn"
              onClick={() => setFocusScreens([])}
            >
              Clear
            </button>
          </div>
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
          placeholder={
            focusScreens.length > 0
              ? `Describe changes for ${focusScreens.map((s) => s.name).join(', ')}…`
              : 'Ask for a change… (Enter to send, Shift+Enter for a new line)'
          }
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          disabled={!live || stopped}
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
          <span className="agent-composer-tools">
            <button
              type="button"
              className="ghost-sm-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={!live || stopped || running || pending.length >= ATTACHMENT_LIMITS.files}
              aria-label="Attach images, PDFs or text files"
              title="Attach images, PDFs or text files (or paste or drop them here)"
            >
              <IconAttach /> Attach
            </button>
            {activeScreenTarget && (
              <button
                type="button"
                className="ghost-sm-btn"
                aria-pressed={activeScreenFocused}
                disabled={!live || stopped || running}
                title="Target the currently open screen in your next message"
                onClick={() => toggleFocusScreen(activeScreenTarget)}
              >
                {activeScreenFocused ? '✓ ' : '+ '}
                This screen
              </button>
            )}
          </span>
          {running ? (
            <button type="button" className="ghost-sm-btn agent-send" onClick={stop}>
              Stop
            </button>
          ) : (
            <button
              type="submit"
              className="publish-btn agent-send"
              disabled={(!draft.trim() && pending.length === 0) || !live || stopped}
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
