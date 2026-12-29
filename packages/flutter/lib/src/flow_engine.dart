import 'dart:math';

import 'flow.dart';
import 'json.dart';
import 'number_picker.dart';

/// Where a person is in a flow. The same steps as `packages/core/src/engine.ts`.
class FlowSession {
  const FlowSession({
    required this.screenId,
    required this.history,
    this.answers = const {},
    this.attributes = const {},
    this.completed = false,
  });

  FlowSession.start(KopeesFlow flow, [Map<String, Object?> attributes = const {}])
    : this(screenId: flow.entryScreenId, history: [flow.entryScreenId], attributes: attributes);

  final String screenId;
  final List<String> history;
  final Map<String, Object?> answers;
  final Map<String, Object?> attributes;
  final bool completed;

  FlowSession copy({String? screenId, List<String>? history, Map<String, Object?>? answers, bool? completed}) => FlowSession(
    screenId: screenId ?? this.screenId,
    history: history ?? this.history,
    answers: answers ?? this.answers,
    attributes: attributes,
    completed: completed ?? this.completed,
  );
}

abstract final class FlowEngine {
  static const complete = '__complete__';

  static bool matches(Object? condition, Map<String, Object?> answers, Map<String, Object?> attributes) {
    final key = condition.text('key')!;
    final actual = key.startsWith('attr.') ? attributes[key.substring(5)] : answers[key];
    final value = condition['value'];
    switch (condition.text('op')) {
      case 'exists':
        return actual is List<Object?> ? actual.isNotEmpty : actual != null && actual != '';
      case 'eq':
        return sameJson(actual, value);
      case 'neq':
        return !sameJson(actual, value);
      case 'contains':
        final wanted = plainText(value);
        if (wanted == null) return false;
        return actual is List<Object?> ? actual.contains(wanted) : actual is String && actual.contains(wanted);
      default:
        return false;
    }
  }

  static String nextScreenId(KopeesFlow flow, Object? screen, Map<String, Object?> answers, Map<String, Object?> attributes) {
    for (final rule in screen.list('next')) {
      final condition = rule['when'];
      if (condition == null || matches(condition, answers, attributes)) return rule.text('target')!;
    }
    return screen.flag('disconnected') ? complete : _following(flow, screen);
  }

  /// The next screen in the list, or the end.
  static String _following(KopeesFlow flow, Object? screen) {
    final index = flow.screens.indexWhere((each) => each.text('id') == screen.text('id'));
    return index + 1 < flow.screens.length ? flow.screens[index + 1].text('id')! : complete;
  }

  /// Every screen that can come right after this one.
  static List<String> targets(KopeesFlow flow, Object? screen) {
    final rules = screen.list('next');
    final always = rules.any((rule) => rule['when'] == null);
    return [for (final rule in rules) rule.text('target')!, if (!always && !screen.flag('disconnected')) _following(flow, screen)];
  }

  static FlowSession advance(KopeesFlow flow, FlowSession before) {
    if (before.completed) return before;
    final screen = flow.screen(before.screenId);
    if (screen == null) return before.copy(completed: true);
    // A picker left as it was still answers with the number it shows.
    final answers = {...before.answers};
    for (final block in screen.list('blocks')) {
      final picker = block['picker'];
      if (block.text('type') != 'text_input' || picker == null) continue;
      final key = block.text('answerKey')!;
      if (answers[key] is! num) answers[key] = NumberPicker(picker).valueFor(null);
    }
    final state = before.copy(answers: answers);
    final target = nextScreenId(flow, screen, answers, state.attributes);
    // The last check guards against rules that lead in circles.
    if (target == complete || flow.screen(target) == null || state.history.length >= flow.screens.length * 2) {
      return state.copy(completed: true);
    }
    return state.copy(screenId: target, history: [...state.history, target]);
  }

  /// Opens a screen by its id. An unknown one changes nothing.
  static FlowSession open(KopeesFlow flow, FlowSession before, String target) {
    if (before.completed) return before;
    if (target == complete) return before.copy(completed: true);
    if (flow.screen(target) == null || target == before.screenId) return before;
    if (before.history.length >= flow.screens.length * 2) return before.copy(completed: true);
    return before.copy(screenId: target, history: [...before.history, target]);
  }

  static FlowSession back(FlowSession before) {
    if (before.history.length <= 1) return before;
    final history = before.history.sublist(0, before.history.length - 1);
    return before.copy(screenId: history.last, history: history, completed: false);
  }

  static double progress(KopeesFlow flow, FlowSession state) {
    if (state.completed) return 1;
    final index = flow.screens.indexWhere((each) => each.text('id') == state.screenId);
    return min(1, (index + 1) / flow.screens.length);
  }

  static bool isValid(Object? screen, Map<String, Object?> answers) => screen.list('blocks').every((block) {
    final answer = answers[block.text('answerKey')];
    switch (block.text('type')) {
      case 'quiz_single':
        return !block.flag('required') || (answer is String && answer.isNotEmpty);
      case 'quiz_multi':
        final count = answer is List<Object?> ? answer.length : 0;
        return count >= (block.number('minSelect') ?? 0) && count <= (block.number('maxSelect') ?? double.infinity);
      case 'text_input':
        return !block.flag('required') || block['picker'] != null || (answer is String && answer.trim().isNotEmpty);
      default:
        return true;
    }
  });
}

/// Fills in texts like "Hi {{answers.name | friend}}".
class FlowCopy {
  const FlowCopy({this.answers = const {}, this.attributes = const {}, this.labels = const {}});

  final Map<String, Object?> answers;
  final Map<String, Object?> attributes;

  /// The words of each quiz option, by answer key and option id.
  final Map<String, Map<String, String>> labels;

  static final _token = RegExp(r'\{\{\s*([^}|]+?)(?:\s*\|\s*([^}]+?))?\s*\}\}');

  String fill(String template) {
    if (!template.contains('{{')) return template;
    return template.replaceAllMapped(_token, (match) {
      final text = plainText(_value(match[1]!.trim())) ?? '';
      return text.isEmpty ? match[2]?.trim() ?? '' : text;
    });
  }

  Object? _value(String path) {
    if (path.startsWith('attr.')) return attributes[path.substring(5)];
    if (!path.startsWith('answers.')) return answers[path] ?? attributes[path];
    final key = path.substring(8);
    if (answers[key] != null) return answers[key];
    if (!key.endsWith('.label')) return null;
    final question = key.substring(0, key.length - 6);
    final answer = answers[question];
    final picked = answer is List<Object?> ? answer : [?answer];
    return [for (final id in picked) ?labels[question]?[plainText(id)]].join(', ');
  }

  static Map<String, Map<String, String>> labelsOf(KopeesFlow flow) {
    final labels = <String, Map<String, String>>{};
    for (final block in flow.screens.expand((screen) => screen.list('blocks'))) {
      if (block.text('type') != 'quiz_single' && block.text('type') != 'quiz_multi') continue;
      final own = labels.putIfAbsent(block.text('answerKey')!, () => {});
      for (final option in block.list('options')) {
        own[option.text('id')!] = option.text('label')!;
      }
    }
    return labels;
  }
}
