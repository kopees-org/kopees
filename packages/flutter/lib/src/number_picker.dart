import 'dart:math' as math;

import 'json.dart';

/// A ruler or slider for a number. The same steps as `packages/core/src/picker.ts`.
class NumberPicker {
  NumberPicker(Object? json)
    : style = json.text('style') ?? 'ruler',
      min = json.number('min') ?? 0,
      max = json.number('max') ?? 100,
      step = json.number('step') ?? 1,
      initial = json.number('initial') ?? 0,
      unit = json.text('unit') ?? '',
      _altUnit = json.text('altUnit'),
      stickers = json.list('stickers').whereType<String>().toList(),
      minLabel = json.text('minLabel'),
      maxLabel = json.text('maxLabel');

  final String style;
  final double min;
  final double max;
  final double step;
  final double initial;
  final String unit;
  final String? _altUnit;
  final List<String> stickers;
  final String? minLabel;
  final String? maxLabel;

  /// The label of the second unit, when there is one.
  String? get altLabel => switch (_altUnit) {
    'ft_in' => 'ft',
    'lb' => 'lb',
    _ => null,
  };

  /// Each step is a mark on the ruler, so there has to be an end to them.
  late final int steps = () {
    final count = _tidy((max - min) / step);
    return count.isFinite ? count.floor().clamp(1, 600) : 1;
  }();

  /// Rounds away what adding steps like 0.1 leaves behind.
  static double _tidy(double number) => jsRound(number * 1000) / 1000;

  double valueAt(double step) => _tidy(min + jsRound(step).clamp(0, steps) * this.step);

  int stepOf(double value) {
    final step = (value - min) / this.step;
    return step.isNaN ? 0 : jsRound(step.clamp(0, steps.toDouble())).toInt();
  }

  /// The number to show: the person's answer, or where the picker starts.
  double valueFor(Object? answer) => valueAt(stepOf(answer is num ? answer.toDouble() : initial).toDouble());

  /// How far along a value is, from 0 to 1.
  double shareOf(double value) => stepOf(value) / steps;

  /// A number and its unit, such as `172` and `cm`, or `5′ 8″` and nothing.
  ({String number, String unit}) textOf(double value, {bool alt = false}) {
    if (alt && _altUnit == 'ft_in') {
      final inches = jsRound(value / 2.54).toInt();
      return (number: '${(inches / 12).floor()}′ ${inches.remainder(12)}″', unit: '');
    }
    if (alt && _altUnit == 'lb') return (number: jsText(jsRound(value * 2.20462)), unit: 'lb');
    return (number: _withCommas(value), unit: unit);
  }

  /// The first sticker at the low end, the last at the high end.
  String? stickerAt(double value) =>
      stickers.isEmpty ? null : stickers[math.min(stickers.length - 1, (shareOf(value) * stickers.length).toInt())];

  static final _thousands = RegExp(r'\B(?=(\d{3})+$)');

  static String _withCommas(double value) {
    final [whole, ...rest] = jsText(value).split('.');
    return [whole.replaceAll(_thousands, ','), ...rest].join('.');
  }
}
