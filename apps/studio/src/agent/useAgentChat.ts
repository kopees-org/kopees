import { useCallback, useEffect, useRef, useState } from 'react';
import type { AgentTurn } from './AgentPanel';
import { fetchChat, fetchChats, newChatId, oldChat, saveChat } from './agentChats';

/** Which chat was open in each flow. Empty when the person had started a new one. */
const openKey = (draftId: string) => `kopees.agent.open.${draftId}`;

function remembered(draftId: string): string | null {
  try {
    return window.localStorage.getItem(openKey(draftId));
  } catch {
    return null;
  }
}

function remember(draftId: string | null, chatId: string): void {
  if (!draftId) return;
  try {
    window.localStorage.setItem(openKey(draftId), chatId);
  } catch {
    // Storage full or blocked: the newest chat opens next time.
  }
}

/** The open chat of one flow: loads the last one, and saves it to the workspace as it changes. */
export function useAgentChat(draftId: string | null) {
  const [turns, setTurns] = useState<AgentTurn[]>([]);
  const [chatId, setChatId] = useState(newChatId);
  const [loading, setLoading] = useState(draftId !== null);
  const [saveProblem, setSaveProblem] = useState('');
  /** The turns the server has, so opening a chat doesn't save it again. */
  const savedTurns = useRef<AgentTurn[] | null>(null);
  const mounted = useRef(true);
  const latest = useRef(turns);
  latest.current = turns;

  const show = useCallback((id: string, next: AgentTurn[]) => {
    savedTurns.current = next;
    setChatId(id);
    setTurns(next);
    setSaveProblem('');
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!draftId) return;
    let active = true;
    void (async () => {
      const last = remembered(draftId);
      let found: { id: string; turns: AgentTurn[] } | null = null;
      if (last !== '') {
        const kept = last ? await fetchChat(last) : null;
        if (last && kept) found = { id: last, turns: kept };
        else {
          const newest = (await fetchChats(draftId))?.[0];
          const loaded = newest ? await fetchChat(newest.id) : null;
          if (newest && loaded) found = { id: newest.id, turns: loaded };
        }
      }
      if (!active) return;
      if (found) show(found.id, found.turns);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [draftId, show]);

  const save = useCallback(
    async (next: AgentTurn[]) => {
      if (!draftId || next.length === 0) return;
      savedTurns.current = next;
      const ok = await saveChat(chatId, draftId, next);
      if (mounted.current) setSaveProblem(ok ? '' : "This chat isn't saved right now. It stays here until you close the page.");
    },
    [chatId, draftId],
  );

  const running = turns.some((t) => t.status === 'running');
  const count = turns.length;
  // While a reply streams in, only its start is saved. `saveNow` saves the end.
  useEffect(() => {
    if (count === 0 || savedTurns.current === latest.current) return;
    remember(draftId, chatId);
    void save(latest.current);
  }, [count, running, save, chatId, draftId]);
  useEffect(() => {
    if (!running && turns.length > 0 && savedTurns.current !== turns) void save(turns);
  }, [turns, running, save]);

  /** Saves the finished reply when the panel was closed meanwhile: its state no longer updates then. */
  const saveNow = useCallback(
    (turn: AgentTurn) => {
      if (!mounted.current) void save(latest.current.map((t) => (t.id === turn.id ? turn : t)));
    },
    [save],
  );

  const openChat = useCallback(
    async (id: string) => {
      const next = await fetchChat(id);
      if (!next) return false;
      show(id, next);
      remember(draftId, id);
      return true;
    },
    [draftId, show],
  );

  /** Shows the old chat of this browser. It joins this flow's chats only when something is added to it. */
  const openOldChat = useCallback(() => show(newChatId(), oldChat()), [show]);

  const startChat = useCallback(() => {
    show(newChatId(), []);
    remember(draftId, '');
  }, [draftId, show]);

  return { turns, setTurns, chatId, loading, saveProblem, openChat, openOldChat, startChat, saveNow };
}
