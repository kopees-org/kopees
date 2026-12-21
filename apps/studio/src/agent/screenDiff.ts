import { COMPLETE_TARGET, FlowSchema, type Block, type Flow, type Screen } from '@kopees/core';

export type ScreenChangeStatus = 'added' | 'modified' | 'removed';
export type ScreenReviewDecision = 'pending' | 'accepted' | 'declined';

export interface ScreenChange {
  screenId: string;
  screenName: string;
  status: ScreenChangeStatus;
  summary: string;
  decision: ScreenReviewDecision;
}

export interface ScreenFocusTarget {
  id: string;
  name: string;
}

function blockTypeLabel(type: Block['type']): string {
  switch (type) {
    case 'quiz_single':
    case 'quiz_multi':
      return 'quiz';
    case 'text_input':
      return 'input';
    case 'feature_list':
      return 'features';
    case 'social_proof':
      return 'reviews';
    default:
      return type.replace(/_/g, ' ');
  }
}

function summarizeBlockDelta(before: Screen, after: Screen): string {
  const beforeById = new Map(before.blocks.map((b) => [b.id, b]));
  const afterById = new Map(after.blocks.map((b) => [b.id, b]));

  const addedCounts = new Map<string, number>();
  const removedCounts = new Map<string, number>();
  const updatedTypes = new Set<string>();

  for (const block of after.blocks) {
    const prev = beforeById.get(block.id);
    if (!prev) {
      const label = blockTypeLabel(block.type);
      addedCounts.set(label, (addedCounts.get(label) ?? 0) + 1);
    } else if (JSON.stringify(prev) !== JSON.stringify(block)) {
      updatedTypes.add(blockTypeLabel(block.type));
    }
  }
  for (const block of before.blocks) {
    if (!afterById.has(block.id)) {
      const label = blockTypeLabel(block.type);
      removedCounts.set(label, (removedCounts.get(label) ?? 0) + 1);
    }
  }

  const parts: string[] = [];
  for (const [label, count] of addedCounts) parts.push(`+${count} ${label}`);
  for (const [label, count] of removedCounts) parts.push(`-${count} ${label}`);
  if (updatedTypes.size > 0) {
    const list = Array.from(updatedTypes).slice(0, 2).join(', ');
    parts.push(`updated ${list}${updatedTypes.size > 2 ? '…' : ''}`);
  }
  if (before.ctaLabel !== after.ctaLabel || before.hideCta !== after.hideCta) {
    parts.push('CTA updated');
  }
  if (JSON.stringify(before.next) !== JSON.stringify(after.next)) {
    parts.push('routing updated');
  }
  if (parts.length === 0) {
    if (
      before.blocks.map((b) => b.id).join(',') !== after.blocks.map((b) => b.id).join(',')
    ) {
      return 'reordered layers';
    }
    return 'screen style updated';
  }
  return parts.slice(0, 3).join(', ');
}

/** Computes a per-screen diff between the flow before and after an agent turn. */
export function diffFlowScreens(before: Flow, after: Flow): ScreenChange[] {
  const beforeById = new Map(before.screens.map((s) => [s.id, s]));
  const afterById = new Map(after.screens.map((s) => [s.id, s]));
  const changes: ScreenChange[] = [];

  for (const screen of after.screens) {
    const prev = beforeById.get(screen.id);
    if (!prev) {
      changes.push({
        screenId: screen.id,
        screenName: screen.name,
        status: 'added',
        summary: `New screen (${screen.blocks.length} ${screen.blocks.length === 1 ? 'layer' : 'layers'})`,
        decision: 'pending',
      });
    } else if (JSON.stringify(prev) !== JSON.stringify(screen)) {
      changes.push({
        screenId: screen.id,
        screenName: screen.name,
        status: 'modified',
        summary: summarizeBlockDelta(prev, screen),
        decision: 'pending',
      });
    }
  }

  for (const prev of before.screens) {
    if (!afterById.has(prev.id)) {
      changes.push({
        screenId: prev.id,
        screenName: prev.name,
        status: 'removed',
        summary: 'Removed screen',
        decision: 'pending',
      });
    }
  }

  return changes;
}

/**
 * Reverts only one screen back to its pre-turn state while keeping edits on all other screens.
 * Cleans up or restores transitions so the resulting flow stays schema-valid.
 */
export function revertScreenFromTurn(current: Flow, before: Flow, screenId: string): Flow {
  const next = structuredClone(current);
  const beforeIdx = before.screens.findIndex((s) => s.id === screenId);
  const beforeScreen = beforeIdx >= 0 ? before.screens[beforeIdx] : undefined;
  const currentIdx = next.screens.findIndex((s) => s.id === screenId);

  if (beforeScreen && currentIdx >= 0) {
    // Modified screen: restore pre-turn screen, keeping transitions valid against current screen IDs.
    const validIds = new Set(next.screens.map((s) => s.id));
    const restored = structuredClone(beforeScreen);
    const hasMissingTarget = restored.next.some(
      (r) => r.target !== COMPLETE_TARGET && !validIds.has(r.target),
    );
    if (hasMissingTarget) {
      restored.next = structuredClone(next.screens[currentIdx]!.next);
    }
    next.screens[currentIdx] = restored;
  } else if (!beforeScreen && currentIdx >= 0) {
    // Added screen: remove it and rewire any screen pointing at it.
    if (next.screens.length <= 1) return current;
    const removed = next.screens[currentIdx]!;
    next.screens.splice(currentIdx, 1);
    const validIds = new Set(next.screens.map((s) => s.id));
    const fallbackTarget = removed.next.find((r) => !r.when)?.target ?? removed.next[0]?.target;

    const beforeById = new Map(before.screens.map((s) => [s.id, s]));
    for (const s of next.screens) {
      if (!s.next.some((r) => r.target === screenId)) continue;
      const orig = beforeById.get(s.id);
      const origDefault = orig?.next.find((r) => !r.when)?.target;
      const replacement =
        origDefault && (origDefault === COMPLETE_TARGET || validIds.has(origDefault))
          ? origDefault
          : fallbackTarget && (fallbackTarget === COMPLETE_TARGET || validIds.has(fallbackTarget))
            ? fallbackTarget
            : undefined;
      s.next = s.next.flatMap((r) => {
        if (r.target !== screenId) return [r];
        return replacement ? [{ ...r, target: replacement }] : [];
      });
    }
    if (next.entryScreenId === screenId) {
      next.entryScreenId = validIds.has(before.entryScreenId)
        ? before.entryScreenId
        : next.screens[0]!.id;
    }
  } else if (beforeScreen && currentIdx < 0) {
    // Removed screen: re-insert it at its original position and keep transitions valid.
    const insertAt = Math.max(0, Math.min(next.screens.length, beforeIdx));
    const restored = structuredClone(beforeScreen);
    next.screens.splice(insertAt, 0, restored);
    const validIds = new Set(next.screens.map((s) => s.id));
    restored.next = restored.next.filter((r) => r.target === COMPLETE_TARGET || validIds.has(r.target));

    // Restore any pre-turn rules from surviving screens that originally pointed to this screen.
    const beforeById = new Map(before.screens.map((s) => [s.id, s]));
    for (const s of next.screens) {
      if (s.id === screenId) continue;
      const orig = beforeById.get(s.id);
      if (!orig) continue;
      const origRulesToRestored = orig.next.filter((r) => r.target === screenId);
      if (origRulesToRestored.length === 0) continue;
      if (s.next.some((r) => r.target === screenId)) continue;
      // Put conditional rules before default rules; replace default only if original default pointed here.
      const conditional = origRulesToRestored.filter((r) => Boolean(r.when));
      const defaultRule = origRulesToRestored.find((r) => !r.when);
      if (defaultRule) {
        s.next = [...conditional, ...s.next.filter((r) => Boolean(r.when)), defaultRule];
      } else if (conditional.length > 0) {
        s.next = [...conditional, ...s.next];
      }
    }
  } else {
    return current;
  }

  const parsed = FlowSchema.safeParse(next);
  return parsed.success ? parsed.data : current;
}

/** Prefixes a follow-up prompt with explicit screen IDs when the user targeted one or more screens. */
export function formatScreenFocusPrompt(targets: ScreenFocusTarget[], message: string): string {
  const trimmed = message.trim();
  if (targets.length === 0) return trimmed;
  if (targets.length === 1) {
    const t = targets[0]!;
    return `[Focus on screen "${t.name}" (id: ${t.id})]\n\n${trimmed}`;
  }
  const list = targets.map((t) => `"${t.name}" (id: ${t.id})`).join(', ');
  return `[Focus on these screens: ${list}]\n\n${trimmed}`;
}
