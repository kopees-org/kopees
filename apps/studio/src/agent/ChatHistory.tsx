import { useEffect, useState } from 'react';
import { IconEdit, IconTrash } from '../icons';
import { deleteChat, fetchChats, forgetOldChat, oldChat, renameChat, type AgentChatSummary } from './agentChats';

const day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

interface ChatHistoryProps {
  draftId: string | null;
  openId: string;
  /** A reply is running: chats can't be switched. */
  busy: boolean;
  onOpen: (id: string) => void;
  onOpenOld: () => void;
  onDeleted: (id: string) => void;
}

/** Earlier chats about the open flow. */
export function ChatHistory({ draftId, openId, busy, onOpen, onOpenOld, onDeleted }: ChatHistoryProps) {
  const [chats, setChats] = useState<AgentChatSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const [hasOld, setHasOld] = useState(() => oldChat().length > 0);

  useEffect(() => {
    let active = true;
    if (!draftId) {
      setChats([]);
      return;
    }
    void fetchChats(draftId).then((list) => {
      if (!active) return;
      setFailed(list === null);
      setChats(list ?? []);
    });
    return () => {
      active = false;
    };
  }, [draftId]);

  const rename = async () => {
    if (!editing) return;
    const { id } = editing;
    const title = editing.title.trim();
    setEditing(null);
    if (!title) return;
    const ok = await renameChat(id, title);
    setProblem(ok ? '' : "Couldn't rename the chat. Try again.");
    if (ok) setChats((list) => (list ?? []).map((c) => (c.id === id ? { ...c, title } : c)));
  };

  const remove = async (id: string) => {
    setDeleting(null);
    const ok = await deleteChat(id);
    setProblem(ok ? '' : "Couldn't delete the chat. Try again.");
    if (!ok) return;
    setChats((list) => (list ?? []).filter((c) => c.id !== id));
    onDeleted(id);
  };

  const words = query.trim().toLowerCase();
  const shown = (chats ?? []).filter((c) => c.title.toLowerCase().includes(words));

  return (
    <section id="agent-history" className="agent-memory" aria-label="Earlier chats about this flow">
      <p className="agent-note">Chats about this flow. Everyone in the workspace can see them.</p>
      {problem && (
        <p className="agent-note is-error" role="alert">
          {problem}
        </p>
      )}
      {(chats?.length ?? 0) > 5 && (
        <input
          type="search"
          className="agent-history-field"
          aria-label="Search chats"
          placeholder="Search chats"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {chats === null ? (
        <p className="agent-note">Loading…</p>
      ) : failed ? (
        <p className="agent-note is-error" role="alert">
          Couldn't load the chats. Close History and open it again.
        </p>
      ) : shown.length === 0 ? (
        <p className="agent-note">{words ? 'No chat has that name.' : 'No chats yet. Your first message starts one.'}</p>
      ) : (
        <ul className="agent-memory-list">
          {shown.map((chat) => (
            <li key={chat.id} className={`agent-history-row ${chat.id === openId ? 'is-open' : ''}`}>
              {editing?.id === chat.id ? (
                <input
                  className="agent-history-field"
                  aria-label="Chat name"
                  autoFocus
                  maxLength={80}
                  value={editing.title}
                  onChange={(e) => setEditing({ id: chat.id, title: e.target.value })}
                  onBlur={() => void rename()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') setEditing(null);
                  }}
                />
              ) : (
                <button
                  type="button"
                  className="agent-history-open"
                  aria-current={chat.id === openId || undefined}
                  disabled={busy}
                  onClick={() => onOpen(chat.id)}
                >
                  <span className="agent-history-title">{chat.title}</span>
                  <span className="agent-history-meta">
                    {day.format(new Date(chat.updatedAt))} · {chat.turnCount} {chat.turnCount === 1 ? 'message' : 'messages'}
                  </span>
                </button>
              )}
              {deleting === chat.id ? (
                <span className="agent-history-actions" role="group" aria-label={`Delete ${chat.title}?`}>
                  <button type="button" className="ghost-sm-btn" onClick={() => void remove(chat.id)}>
                    Delete for everyone
                  </button>
                  <button type="button" className="ghost-sm-btn" onClick={() => setDeleting(null)}>
                    Keep
                  </button>
                </span>
              ) : (
                <span className="agent-history-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Rename ${chat.title}`}
                    title="Rename"
                    onClick={() => setEditing({ id: chat.id, title: chat.title })}
                  >
                    <IconEdit />
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    aria-label={`Delete ${chat.title}`}
                    title="Delete"
                    disabled={busy && chat.id === openId}
                    onClick={() => setDeleting(chat.id)}
                  >
                    <IconTrash />
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {hasOld && (
        <div className="agent-history-row">
          <button type="button" className="agent-history-open" disabled={busy} onClick={onOpenOld}>
            <span className="agent-history-title">Your chat from before</span>
            <span className="agent-history-meta">Only in this browser. It can be about any flow.</span>
          </button>
          <button
            type="button"
            className="icon-btn danger"
            aria-label="Delete your chat from before"
            onClick={() => {
              forgetOldChat();
              setHasOld(false);
            }}
          >
            <IconTrash />
          </button>
        </div>
      )}
    </section>
  );
}
