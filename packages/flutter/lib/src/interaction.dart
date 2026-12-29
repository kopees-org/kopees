import 'dart:math';

import 'json.dart';

/// How far something is from its own place, size, angle and opacity.
class Pose {
  const Pose({this.x = 0, this.y = 0, this.scale = 1, this.rotate = 0, this.opacity = 100});

  /// Percent of the screen's width and height.
  final double x;
  final double y;
  final double scale;
  final double rotate;

  /// Percent.
  final double opacity;

  List<double> get numbers => [x, y, scale, rotate, opacity];
}

/// One movement of one thing.
class InteractionStep {
  const InteractionStep(
    this.target, {
    this.x,
    this.y,
    this.scale,
    this.rotate,
    this.opacity,
    this.easing = 'linear',
    this.startMs = 0,
    this.endMs = 0,
  });

  /// `block:title`, `sticker:sun`, `layer:sun` or `cta`.
  final String target;
  final double? x;
  final double? y;
  final double? scale;
  final double? rotate;
  final double? opacity;
  final String easing;
  final double startMs;
  final double endMs;
}

/// A sound that starts with an interaction.
class InteractionSound {
  const InteractionSound(this.url, this.volume, this.delayMs, {required this.loops});

  final String url;

  /// From 0 to 1.
  final double volume;
  final double delayMs;

  /// Goes on until people leave the screen.
  final bool loops;

  /// Null when there is none, or its source is neither a name nor an https address.
  static InteractionSound? of(Object? json) {
    final source = json.text('source');
    if (source == null) return null;
    final isUrl = source.startsWith('https://');
    if (!isUrl && !RegExp(r'^[a-z][a-z0-9_]*$').hasMatch(source)) return null;
    return InteractionSound(
      isUrl ? source : 'https://cdn.jsdelivr.net/gh/kopees-org/kopees@main/packages/core/sounds/$source.m4a',
      (json.number('volume') ?? 100).clamp(0, 100) / 100,
      json.number('delayMs') ?? 0,
      loops: json.flag('loop'),
    );
  }
}

/// Movements after a tap or when a screen opens. The same times and places as `packages/core/src/interactions.ts`.
class Interaction {
  const Interaction._(
    this.id,
    this.on,
    this.tapId,
    this.label,
    this.direction,
    this.value,
    this.screenId,
    this.end,
    this.steps,
    this.totalMs,
    this.sound,
  );

  factory Interaction(Object? json) {
    final steps = <InteractionStep>[];
    var total = 0.0;
    var groupStart = 0.0;
    for (final step in json.list('steps')) {
      if (!step.flag('withPrevious')) groupStart = total;
      final start = min(longestMs, groupStart + (step.number('delayMs') ?? 0));
      final stop = min(longestMs, start + (step.number('durationMs') ?? 400));
      total = max(total, stop);
      final kind = step.text('kind');
      steps.add(
        InteractionStep(
          kind == 'cta' ? 'cta' : '$kind:${step.text('id') ?? ''}',
          x: step.number('x'),
          y: step.number('y'),
          scale: step.number('scale'),
          rotate: step.number('rotate'),
          opacity: step.number('opacity'),
          easing: step.text('easing') ?? 'ease_in_out',
          startMs: start,
          endMs: stop,
        ),
      );
    }
    final on = json.text('on') ?? 'tap';
    final then = json.text('then') ?? 'none';
    return Interaction._(
      json.text('id') ?? '',
      on,
      json.text('tapId'),
      json.text('label'),
      json.text('direction'),
      json.text('value'),
      json.text('screenId'),
      // The main button always goes on, so nobody gets stuck.
      on == 'cta' && then == 'none' ? 'next' : then,
      steps,
      total,
      InteractionSound.of(json['sound']),
    );
  }

  /// Which way a finger went, or null when it was too short or too slanted to be a swipe.
  static String? swipeDirection(double dx, double dy) {
    final far = max(dx.abs(), dy.abs());
    if (far < 48 || far < min(dx.abs(), dy.abs()) * 1.5) return null;
    if (far == dx.abs()) return dx > 0 ? 'right' : 'left';
    return dy > 0 ? 'down' : 'up';
  }

  /// The interaction that a changed answer starts. With a [value], only when that option was just picked.
  static Interaction? forAnswer(List<Interaction> all, Object? screen, Map<String, Object?> before, Map<String, Object?> after) =>
      all.where((each) {
        if (each.on != 'answer') return false;
        final block = screen.list('blocks').where((block) => block.text('id') == each.tapId).firstOrNull;
        final key = block.text('answerKey');
        // Typed text and numbers change with every key, so they start nothing.
        if (key == null || block.text('type') == 'text_input' || after[key] == null) return false;
        final value = each.value;
        if (value == null) return !sameJson(after[key], before[key]);
        return _picks(after[key], value) && !_picks(before[key], value);
      }).firstOrNull;

  static bool _picks(Object? answer, String value) => answer is List ? answer.contains(value) : answer != null && '$answer' == value;

  /// Cut off here, so nobody waits longer for the next screen.
  static const longestMs = 20000.0;

  /// How long it takes with animations switched off.
  static const reducedMs = 220.0;

  final String id;
  final String on;
  final String? tapId;
  final String? label;
  final String? direction;
  final String? value;
  final String? screenId;

  /// What happens after the last step.
  final String end;
  final List<InteractionStep> steps;
  final double totalMs;
  final InteractionSound? sound;

  Set<String> get targets => {for (final step in steps) step.target};

  /// With animations switched off, things don't travel: they fade to how they end.
  Interaction reduced(Map<String, Pose> from) {
    final short = min(reducedMs, totalMs);
    final ends = {for (final target in targets) target: pose(target, double.infinity, from[target] ?? const Pose())};
    return Interaction._(
      id,
      on,
      tapId,
      label,
      direction,
      value,
      screenId,
      end,
      [
        for (final MapEntry(key: target, value: end) in ends.entries) ...[
          InteractionStep(target, x: end.x, y: end.y, scale: end.scale, rotate: end.rotate),
          InteractionStep(target, opacity: end.opacity, endMs: short),
        ],
      ],
      short,
      sound,
    );
  }

  /// Where a target is at a moment. [from] is where it was when the interaction started.
  Pose pose(String target, double ms, [Pose from = const Pose()]) {
    final own = [
      for (final (index, step) in steps.indexed)
        if (step.target == target && step.startMs <= ms) (index, step),
    ]..sort((a, b) => a.$2.startMs == b.$2.startMs ? a.$1 - b.$1 : a.$2.startMs.compareTo(b.$2.startMs));
    double place(double start, double? Function(InteractionStep step) key) {
      final moves = [
        for (final (_, step) in own)
          if (key(step) != null) step,
      ];
      var value = start;
      for (final (index, step) in moves.indexed) {
        // A later step takes over from wherever this one got to.
        final until = index + 1 < moves.length ? min(ms, moves[index + 1].startMs) : ms;
        final part = step.endMs > step.startMs ? (until - step.startMs) / (step.endMs - step.startMs) : 1.0;
        value += (key(step)! - value) * progress(step.easing, part);
      }
      return value;
    }

    return Pose(
      x: place(from.x, (step) => step.x),
      y: place(from.y, (step) => step.y),
      scale: max(0, place(from.scale, (step) => step.scale)),
      rotate: place(from.rotate, (step) => step.rotate),
      // A spring may go past its end, but nothing is less than invisible.
      opacity: place(from.opacity, (step) => step.opacity).clamp(0, 100),
    );
  }

  /// How far a step has moved when this part of its time is over.
  static double progress(String easing, double part) {
    if (part <= 0) return 0;
    if (part >= 1 || easing == 'linear') return min(1, part);
    final (x1, y1, x2, y2) = switch (easing) {
      'ease_out' => (0.16, 1.0, 0.3, 1.0),
      'spring' => (0.34, 1.56, 0.64, 1.0),
      _ => (0.45, 0.0, 0.55, 1.0),
    };
    double at(double a, double b, double t) => 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t;
    var low = 0.0;
    var high = 1.0;
    for (var i = 0; i < 24; i++) {
      final middle = (low + high) / 2;
      at(x1, x2, middle) < part ? low = middle : high = middle;
    }
    return at(y1, y2, (low + high) / 2);
  }
}
