import 'dart:convert';

/// Short ways to read decoded JSON. A flow is checked before it's read, so a missing field is an optional one.
extension JsonFields on Object? {
  /// A field, or null when it isn't there.
  Object? operator [](String key) {
    final self = this;
    return self is Map<String, Object?> ? self[key] : null;
  }

  Map<String, Object?> get fields {
    final self = this;
    return self is Map<String, Object?> ? self : const {};
  }

  String? text(String key) {
    final value = this[key];
    return value is String ? value : null;
  }

  double? number(String key) {
    final value = this[key];
    return value is num ? value.toDouble() : null;
  }

  bool flag(String key) => this[key] == true;

  List<Object?> list(String key) {
    final value = this[key];
    return value is List<Object?> ? value : const [];
  }
}

/// Whether two JSON values are the same.
bool sameJson(Object? a, Object? b) {
  if (a is List<Object?> && b is List<Object?>) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (!sameJson(a[i], b[i])) return false;
    }
    return true;
  }
  if (a is Map<String, Object?> && b is Map<String, Object?>) {
    if (a.length != b.length) return false;
    for (final MapEntry(:key, :value) in a.entries) {
      if (!b.containsKey(key) || !sameJson(value, b[key])) return false;
    }
    return true;
  }
  return a == b;
}

/// A value that can be sent as JSON, or null for anything else.
Object? toJson(Object? value) {
  try {
    return jsonDecode(jsonEncode(value));
  } catch (_) {
    return null;
  }
}

/// A number as text, the way JavaScript writes it, so copy like "{{answers.weight}}" reads the same everywhere.
String jsText(num value) {
  final number = value.toDouble();
  if (number == 0) return '0';
  final text = number.toString();
  return text.endsWith('.0') ? text.substring(0, text.length - 2) : text;
}

/// `Math.round`: halves go up, also below zero.
double jsRound(double value) => (value + 0.5).floorToDouble();

/// The value as a person reads it. Null for nothing.
String? plainText(Object? value) => switch (value) {
  null => null,
  final num number => jsText(number),
  final List<Object?> items => items.map((item) => plainText(item) ?? '').join(', '),
  Map<Object?, Object?>() => '[object Object]',
  _ => value.toString(),
};
