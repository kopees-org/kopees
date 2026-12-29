import 'dart:math';

import 'flow.dart';
import 'json.dart';
import 'number_picker.dart';

/// Results worked out from answers, such as a BMI or a quiz score. The same steps as `packages/core/src/calculations.ts`.
abstract final class Calculations {
  static const _prefix = 'calc.';
  static final _typed = RegExp(r'^[+-]?[0-9]{1,15}([.,][0-9]{1,15})?$');

  /// A number, or text a person typed as one ("72" or "72,5").
  static double? number(Object? value) {
    if (value is num) return value.isFinite ? value.toDouble() : null;
    if (value is! String) return null;
    final text = value.trim();
    return _typed.hasMatch(text) ? double.parse(text.replaceAll(',', '.')) : null;
  }

  static Map<String, Object?> withPickedNumbers(Object? screen, Map<String, Object?> answers) {
    final all = {...answers};
    for (final block in screen.list('blocks')) {
      final picker = block['picker'];
      if (block.text('type') != 'text_input' || picker == null) continue;
      final key = block.text('answerKey')!;
      if (all[key] is! num) all[key] = NumberPicker(picker).valueFor(null);
    }
    return all;
  }

  /// The answers with the flow's results added, as `calc.<key>` and `calc.<key>.label`.
  static Map<String, Object?> withResults(KopeesFlow flow, Map<String, Object?> answers, [Object? screen]) {
    final calculations = flow.json.list('calculations');
    if (calculations.isEmpty) return answers;
    final given = withPickedNumbers(screen, answers);
    final all = {...answers}..removeWhere((key, _) => key.startsWith(_prefix));
    final switches = {
      for (final block in flow.screens.expand((each) => each.list('blocks')))
        if (block.text('type') == 'switch') block.text('answerKey') ?? block.text('id')!: block.flag('defaultChecked'),
    };
    final results = <String, double>{};
    for (final calculation in calculations) {
      final key = calculation.text('key')!;
      final value = Formula(
        calculation.text('formula')!,
        (name) => results[name] ?? _counts(given[name] ?? switches[name], calculation['points']?[name]),
      ).run();
      if (value == null) continue;
      final scale = pow(10, calculation.number('decimals') ?? 0).toDouble();
      final scaled = value * scale + 0.5;
      if (!scaled.isFinite) continue;
      // Adding 0 turns -0 into 0.
      final rounded = scaled.floorToDouble() / scale + 0;
      results[key] = rounded;
      all[_prefix + key] = rounded;
      final label = calculation.list('labels').where((each) => rounded < (each.number('below') ?? double.infinity)).firstOrNull;
      if (label != null) all['$_prefix$key.label'] = label.text('text');
    }
    return all;
  }

  /// The number an answer counts for: its points, its own number, or 1 and 0 for a switch.
  static double? _counts(Object? answer, Object? points) {
    if (answer == null) return null;
    if (points != null) {
      final picked = answer is List<Object?> ? answer : [answer];
      return picked.fold<double>(0, (total, id) => total + (points.number(plainText(id) ?? '') ?? 0));
    }
    if (answer is bool) return answer ? 1 : 0;
    return number(answer);
  }

  /// Null when the rule doesn't ask for a range: from `atLeast` up to, but not including, `below`.
  static bool? inRange(Object? condition, Object? actual) {
    final atLeast = condition.number('atLeast'), below = condition.number('below');
    if (atLeast == null && below == null) return null;
    final value = number(actual);
    return value != null && value >= (atLeast ?? double.negativeInfinity) && value < (below ?? double.infinity);
  }
}

/// Works out one formula. Gives nothing when it isn't one, and NaN when a name has no number.
class Formula {
  Formula(String formula, this._lookup) : _text = formula.trim();

  final String _text;
  final double? Function(String name) _lookup;
  static final _token = RegExp(r'\s*(?:([0-9]+(?:\.[0-9]+)?)|([A-Za-z_][A-Za-z0-9_]*)|\[([^\[\]]+)\]|([-+*/^(),]))');

  /// A number, or a record with a name or a sign.
  var _tokens = <({double? number, String? name, String? sign})>[];
  var _at = 0;

  double? run() {
    try {
      _tokens = _read();
      _at = 0;
      final value = _sum();
      return _at == _tokens.length ? value : null;
    } on FormatException {
      return null;
    }
  }

  static Never _fail() => throw const FormatException('Not a formula');

  List<({double? number, String? name, String? sign})> _read() {
    final out = <({double? number, String? name, String? sign})>[];
    for (var done = 0; done < _text.length;) {
      final match = _token.matchAsPrefix(_text, done);
      if (match == null) _fail();
      final number = match[1];
      out.add((number: number == null ? null : double.parse(number), name: (match[2] ?? match[3])?.trim(), sign: match[4]));
      done = match.end;
    }
    return out;
  }

  bool _take(String sign) {
    if (_at >= _tokens.length || _tokens[_at].sign != sign) return false;
    _at += 1;
    return true;
  }

  void _need(String sign) {
    if (!_take(sign)) _fail();
  }

  double _sum() {
    var value = _product();
    while (true) {
      if (_take('+')) {
        value += _product();
      } else if (_take('-')) {
        value -= _product();
      } else {
        return value;
      }
    }
  }

  double _product() {
    var value = _signed();
    while (true) {
      if (_take('*')) {
        value *= _signed();
      } else if (_take('/')) {
        value /= _signed();
      } else {
        return value;
      }
    }
  }

  double _signed() => _take('-') ? -_signed() : _power();

  double _power() {
    final base = _single();
    return _take('^') ? pow(base, _signed()).toDouble() : base;
  }

  double _single() {
    if (_take('(')) {
      final value = _sum();
      _need(')');
      return value;
    }
    if (_at >= _tokens.length) _fail();
    final (:number, :name, sign: _) = _tokens[_at++];
    if (number != null) return number;
    if (name == null) _fail();
    if (!_take('(')) return _lookup(name) ?? double.nan;
    final values = [_sum()];
    while (_take(',')) {
      values.add(_sum());
    }
    _need(')');
    return _call(name, values);
  }

  static double _call(String name, List<double> values) {
    if (name == 'min' || name == 'max') return values.reduce(name == 'min' ? min : max);
    if (values.length > 1) _fail();
    return switch (name) {
      'abs' => values.first.abs(),
      'round' => values.first.isFinite ? (values.first + 0.5).floorToDouble() : values.first,
      _ => _fail(),
    };
  }
}
