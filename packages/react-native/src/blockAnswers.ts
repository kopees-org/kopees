import type { AnswerMap, Block } from '@kopees/core';

const usesAnyAnswer = new WeakMap<Block, boolean>();

/** Whether a block looks the same with either set of answers, so it doesn't have to be drawn again. */
export function sameAnswersFor(block: Block, before: AnswerMap, after: AnswerMap): boolean {
  if (before === after) return true;
  let any = usesAnyAnswer.get(block);
  if (any === undefined) {
    // Custom screens get every answer, and copy can mention any of them ("Hi {{answers.name}}").
    any = block.type === 'custom' || JSON.stringify(block).includes('{{');
    usesAnyAnswer.set(block, any);
  }
  if (any) return false;
  const own = 'answerKey' in block && block.answerKey ? block.answerKey : block.id;
  return before[own] === after[own];
}
