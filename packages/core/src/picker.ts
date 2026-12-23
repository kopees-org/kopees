import type { NumberPicker } from './schema.js';

/** Rounds away what adding steps like 0.1 leaves behind. */
const tidy = (n: number): number => Math.round(n * 1000) / 1000;

/** The highest number, also when a flow has `min` and `max` the wrong way around. */
const topOf = (picker: NumberPicker): number => Math.max(picker.min, picker.max);

/** How many steps there are from the lowest number to the highest. */
export function pickerSteps(picker: NumberPicker): number {
  return Math.min(MAX_PICKER_STEPS, Math.max(1, Math.floor(tidy((topOf(picker) - picker.min) / picker.step))));
}

/** Each step is a mark on the ruler, so there has to be an end to them. */
export const MAX_PICKER_STEPS = 600;

export const pickerValueAt = (picker: NumberPicker, step: number): number =>
  tidy(picker.min + Math.max(0, Math.min(pickerSteps(picker), Math.round(step))) * picker.step);

export const pickerStepOf = (picker: NumberPicker, value: number): number =>
  Math.max(0, Math.min(pickerSteps(picker), Math.round((value - picker.min) / picker.step)));

/** The number to show: the person's answer, or where the picker starts. Always one the picker can reach. */
export function pickerValue(picker: NumberPicker, answer: unknown): number {
  return pickerValueAt(picker, pickerStepOf(picker, typeof answer === 'number' ? answer : picker.initial));
}

/** What the switch above a picker says for its second unit. */
export const ALT_UNIT_LABELS = { ft_in: 'ft', lb: 'lb' } as const;

function withCommas(value: number): string {
  const [whole, part] = String(value).split('.');
  return whole!.replace(/\B(?=(\d{3})+$)/g, ',') + (part ? `.${part}` : '');
}

/** The number and its unit as text, such as `172` and `cm`, or `5′ 8″` and nothing. */
export function formatPicked(picker: NumberPicker, value: number, alt = false): { number: string; unit: string } {
  if (alt && picker.altUnit === 'ft_in') {
    const inches = Math.round(value / 2.54);
    return { number: `${Math.floor(inches / 12)}′ ${inches % 12}″`, unit: '' };
  }
  if (alt && picker.altUnit === 'lb') return { number: String(Math.round(value * 2.20462)), unit: 'lb' };
  return { number: withCommas(value), unit: picker.unit };
}

/** The sticker a slider shows at a number: the first at the low end, the last at the high end. */
export function pickerSticker(picker: NumberPicker, value: number): string | undefined {
  const list = picker.stickers ?? [];
  return list[Math.min(list.length - 1, Math.floor((pickerStepOf(picker, value) / pickerSteps(picker)) * list.length))];
}
