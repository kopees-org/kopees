import 'dart:convert';

import 'flow_engine.dart';
import 'generated_data.dart';
import 'json.dart';

/// A problem with the first field that doesn't fit, such as `screens[2].blocks[0].text`.
class FlowProblem implements Exception {
  const FlowProblem(this.path, this.problem);

  final String path;
  final String problem;

  @override
  String toString() => '${path.isEmpty ? 'The flow' : path} $problem.';
}

/// Stands for a field that isn't there, which isn't the same as null.
const _missing = Object();

/// Checks a flow against the rules in `packages/core/src/schema.ts`, which are written to [flowFormatSpec].
/// Fills in defaults and leaves out unknown fields, like `FlowSchema.safeParse`.
class FlowFormat {
  FlowFormat._(Object? spec) : version = spec.number('version')!.toInt() {
    // Each definition only uses the ones before it.
    for (final def in spec.list('defs')) {
      _defs.add(_rule(def));
    }
    _flow = _rule(spec['flow']);
  }

  static final FlowFormat shared = FlowFormat._(jsonDecode(flowFormatSpec));

  /// The newest `schemaVersion` this SDK can show.
  final int version;
  final List<_Rule> _defs = [];
  late final _Rule _flow;

  _Rule _rule(Object? spec) {
    if (spec is num) return _defs[spec.toInt()];
    _Rule inner() => _rule(spec['of']);
    Map<String, _Rule> rules() => spec['of'].fields.map((key, value) => MapEntry(key, _rule(value)));
    return switch (spec.text('t')) {
      'object' => _Fields(Map.fromEntries(rules().entries.toList()..sort((a, b) => a.key.compareTo(b.key)))),
      'array' => _Items(inner(), spec.number('min') ?? 0, spec.number('max') ?? double.infinity),
      'record' => _Record(inner()),
      'kinds' => _Kinds(spec.text('key')!, rules()),
      'any_of' => _AnyOf([for (final each in spec.list('of')) _rule(each)]),
      'enum' => _OneOf(spec.list('of').toSet()),
      'literal' => _Literal(spec['is']),
      'string' => _Text(
        spec.number('min') ?? 0,
        spec.number('max') ?? double.infinity,
        hex: spec.flag('hex'),
        url: spec.flag('url'),
        datetime: spec.flag('datetime'),
      ),
      'number' => _Number(spec.number('min') ?? double.negativeInfinity, spec.number('max') ?? double.infinity, int: spec.flag('int')),
      'boolean' => const _Bool(),
      'unknown' => const _Unknown(),
      'optional' => _Optional(inner()),
      'nullable' => _Nullable(inner()),
      'default' => _Default(inner(), spec['is']),
      final type => throw StateError('Unknown rule $type'),
    };
  }

  /// The flow with defaults filled in. Throws a [FlowProblem].
  Map<String, Object?> check(Object? value) {
    final flow = _flow.apply(value, '');
    _checkScreens(flow);
    return flow.fields;
  }

  /// The refinement at the end of `FlowSchema`: screens have their own ids, and links lead somewhere.
  void _checkScreens(Object? flow) {
    final screens = flow.list('screens');
    final ids = {for (final screen in screens) screen.text('id')};
    if (ids.length != screens.length) throw const FlowProblem('screens', 'have the same id twice');
    if (!ids.contains(flow.text('entryScreenId'))) throw const FlowProblem('entryScreenId', "isn't a screen");
    for (final rule in screens.expand((screen) => screen.list('next'))) {
      final target = rule.text('target');
      if (target != FlowEngine.complete && !ids.contains(target)) throw const FlowProblem('screens', "lead to a screen that doesn't exist");
    }
  }
}

sealed class _Rule {
  const _Rule();

  /// Returns [_missing] for a field that may be left out, and is.
  Object? apply(Object? value, String path) {
    if (identical(value, _missing)) throw FlowProblem(path, 'is missing');
    return read(value, path);
  }

  Object? read(Object? value, String path);
}

class _Optional extends _Rule {
  const _Optional(this.inner);
  final _Rule inner;

  @override
  Object? apply(Object? value, String path) => identical(value, _missing) ? value : inner.apply(value, path);
  @override
  Object? read(Object? value, String path) => inner.read(value, path);
}

class _Nullable extends _Rule {
  const _Nullable(this.inner);
  final _Rule inner;

  @override
  Object? apply(Object? value, String path) => value == null ? null : inner.apply(value, path);
  @override
  Object? read(Object? value, String path) => inner.read(value, path);
}

class _Default extends _Rule {
  const _Default(this.inner, this.value);
  final _Rule inner;
  final Object? value;

  @override
  Object? apply(Object? value, String path) => inner.apply(identical(value, _missing) ? this.value : value, path);
  @override
  Object? read(Object? value, String path) => inner.read(value, path);
}

class _Unknown extends _Rule {
  const _Unknown();

  @override
  Object? apply(Object? value, String path) => value;
  @override
  Object? read(Object? value, String path) => value;
}

class _Fields extends _Rule {
  const _Fields(this.rules);
  final Map<String, _Rule> rules;

  @override
  Object? read(Object? value, String path) {
    if (value is! Map<String, Object?>) throw FlowProblem(path, "isn't an object");
    final out = <String, Object?>{};
    for (final MapEntry(:key, value: rule) in rules.entries) {
      final field = value[key];
      final given = field == null && !value.containsKey(key) ? _missing : field;
      final checked = rule.apply(given, path.isEmpty ? key : '$path.$key');
      if (!identical(checked, _missing)) out[key] = checked;
    }
    return out;
  }
}

class _Items extends _Rule {
  const _Items(this.inner, this.min, this.max);
  final _Rule inner;
  final double min;
  final double max;

  @override
  Object? read(Object? value, String path) {
    if (value is! List<Object?>) throw FlowProblem(path, "isn't a list");
    if (value.length < min || value.length > max) throw FlowProblem(path, 'has ${value.length} items');
    return <Object?>[for (final (index, item) in value.indexed) inner.apply(item, '$path[$index]')];
  }
}

class _Record extends _Rule {
  const _Record(this.inner);
  final _Rule inner;

  @override
  Object? read(Object? value, String path) {
    if (value is! Map<String, Object?>) throw FlowProblem(path, "isn't an object");
    return <String, Object?>{for (final MapEntry(:key, value: field) in value.entries) key: inner.apply(field, '$path.$key')};
  }
}

class _Kinds extends _Rule {
  const _Kinds(this.key, this.rules);
  final String key;
  final Map<String, _Rule> rules;

  @override
  Object? read(Object? value, String path) {
    final rule = rules[value.text(key)];
    if (rule == null) throw FlowProblem(path, "has a $key this version doesn't know");
    return rule.apply(value, path);
  }
}

class _AnyOf extends _Rule {
  const _AnyOf(this.rules);
  final List<_Rule> rules;

  @override
  Object? read(Object? value, String path) {
    for (final rule in rules) {
      try {
        return rule.apply(value, path);
      } on FlowProblem {
        // The next one may fit.
      }
    }
    throw FlowProblem(path, 'fits none of its kinds');
  }
}

class _OneOf extends _Rule {
  const _OneOf(this.choices);
  final Set<Object?> choices;

  @override
  Object? read(Object? value, String path) =>
      value is String && choices.contains(value) ? value : throw FlowProblem(path, "isn't one of its choices");
}

class _Literal extends _Rule {
  const _Literal(this.only);
  final Object? only;

  @override
  Object? read(Object? value, String path) => sameJson(value, only) ? value : throw FlowProblem(path, "isn't ${jsonEncode(only)}");
}

class _Bool extends _Rule {
  const _Bool();

  @override
  Object? read(Object? value, String path) => value is bool ? value : throw FlowProblem(path, "isn't true or false");
}

class _Number extends _Rule {
  const _Number(this.min, this.max, {required this.int});
  final double min;
  final double max;
  final bool int;

  @override
  Object? read(Object? value, String path) {
    if (value is! num || !value.isFinite) throw FlowProblem(path, "isn't a number");
    if (value < min || value > max || (int && value != value.floorToDouble())) throw FlowProblem(path, 'is out of range');
    return value;
  }
}

class _Text extends _Rule {
  const _Text(this.min, this.max, {required this.hex, required this.url, required this.datetime});
  final double min;
  final double max;
  final bool hex;
  final bool url;
  final bool datetime;

  @override
  Object? read(Object? value, String path) {
    if (value is! String) throw FlowProblem(path, "isn't text");
    if (value.length < min || value.length > max) throw FlowProblem(path, 'is too short or too long');
    if (hex && !_hex.hasMatch(value)) throw FlowProblem(path, "isn't a hex color");
    if (url && !_isUrl(value)) throw FlowProblem(path, "isn't a web address");
    if (datetime && !_datetime.hasMatch(value)) throw FlowProblem(path, "isn't a date and time");
    return value;
  }
}

final _hex = RegExp(r'^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$');
final _scheme = RegExp(r'^([a-z][a-z0-9+.-]*):(.*)$', caseSensitive: false, dotAll: true);
final _host = RegExp(r'^(.*@)?(\[[0-9a-fA-F:.]+\]|[^\s:@#%/<>?\[\\\]^|]+)(:[0-9]*)?$');
final _hostStart = RegExp(r'^[/\\]+');
final _hostEnd = RegExp(r'[/\\?#]');
final _datetime = RegExp(
  r'^((\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-((0[13578]|1[02])-(0[1-9]|[12]\d|3[01])|(0[469]|11)-(0[1-9]|[12]\d|30)|(02)-(0[1-9]|1\d|2[0-8])))T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?Z$',
);

/// Close to what `new URL(text)` takes: a scheme, and a host for the web's own schemes.
bool _isUrl(String text) {
  final match = _scheme.firstMatch(text.trim());
  if (match == null) return false;
  if (!const {'http', 'https', 'ws', 'wss', 'ftp'}.contains(match[1]!.toLowerCase())) return true;
  return _host.hasMatch(match[2]!.replaceFirst(_hostStart, '').split(_hostEnd).first);
}
