import 'dart:math';

import 'package:flutter/physics.dart';
import 'package:flutter/widgets.dart';

import '../json.dart';

/// True when the person switched animations off in the phone's settings.
bool reducesMotion(BuildContext context) {
  // Android's setting and iOS's. The second isn't in MediaQuery.
  if (MediaQuery.disableAnimationsOf(context)) return true;
  return View.maybeOf(context)?.platformDispatcher.accessibilityFeatures.reduceMotion ?? false;
}

SpringDescription springOf(double stiffness, double damping) => SpringDescription(mass: 1, stiffness: stiffness, damping: damping);

/// Goes from 0 to 1 the way a flow asks for. The same curves as Studio's preview.
void _start(AnimationController controller, String easing, double millis) {
  if (easing == 'spring') {
    controller.animateWith(SpringSimulation(springOf(180, 18), 0, 1, 0));
    return;
  }
  final curve = switch (easing) {
    'ease_in_out' => const Cubic(0.45, 0, 0.55, 1),
    'linear' => Curves.linear,
    _ => const Cubic(0.16, 1, 0.3, 1),
  };
  controller.animateTo(
    1,
    duration: Duration(milliseconds: millis.round()),
    curve: curve,
  );
}

typedef _Way = ({double x, double y, double scale, String fade, double fadeMillis, String move, double moveMillis, double delay});

/// Brings something in: it fades, and moves or grows into place.
class _Entrance extends StatefulWidget {
  const _Entrance({required this.way, required this.child});

  final _Way way;
  final Widget child;

  @override
  State<_Entrance> createState() => _EntranceState();
}

class _EntranceState extends State<_Entrance> with TickerProviderStateMixin {
  // Without bounds: a spring goes a little too far first.
  late final _fade = AnimationController.unbounded(vsync: this);
  late final _move = AnimationController.unbounded(vsync: this);
  late final _both = Listenable.merge([_fade, _move]);

  @override
  void initState() {
    super.initState();
    final way = widget.way;
    if (way.delay <= 0) {
      _begin();
    } else {
      Future<void>.delayed(Duration(milliseconds: way.delay.round()), _begin);
    }
  }

  void _begin() {
    if (!mounted) return;
    _start(_fade, widget.way.fade, widget.way.fadeMillis);
    _start(_move, widget.way.move, widget.way.moveMillis);
  }

  @override
  void dispose() {
    _fade.dispose();
    _move.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final still = reducesMotion(context);
    return AnimatedBuilder(
      animation: _both,
      child: widget.child,
      builder: (context, child) {
        final way = widget.way;
        final away = still ? 0.0 : 1 - _move.value;
        return Opacity(
          opacity: _fade.value.clamp(0, 1),
          child: Transform.translate(
            offset: Offset(way.x, way.y) * away,
            child: Transform.scale(scale: 1 + (way.scale - 1) * away, child: child),
          ),
        );
      },
    );
  }
}

/// The way a whole screen comes in. Subtle: a few points and a fade.
class ScreenEntrance extends StatelessWidget {
  const ScreenEntrance(this.animation, {super.key, required this.child});

  final Object? animation;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final transition = animation.text('transition') ?? 'slide_left';
    if (transition == 'none') return child;
    final millis = animation.number('durationMs') ?? 260;
    final easing = animation.text('easing') ?? 'ease_out';
    return _Entrance(
      way: (
        x: transition == 'slide_left' ? 14 : 0,
        y: transition == 'slide_up' ? 12 : 0,
        scale: transition == 'scale' ? 0.97 : 1,
        fade: easing == 'spring' ? 'ease_out' : easing,
        fadeMillis: millis,
        move: easing,
        moveMillis: millis,
        delay: 0,
      ),
      child: child,
    );
  }
}

/// An element's own way in, and what it keeps doing after.
class ElementMotion extends StatelessWidget {
  const ElementMotion(this.animation, {super.key, required this.child});

  final Object? animation;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final entrance = animation.text('entrance') ?? 'none';
    final loop = animation.text('loop') ?? 'none';
    final moving = loop == 'none' || reducesMotion(context) ? child : _Loop(loop, child: child);
    if (entrance == 'none') return moving;
    final millis = animation.number('durationMs') ?? 380;
    final easing = animation.text('easing') ?? 'ease_out';
    return _Entrance(
      way: (
        x: switch (entrance) {
          'slide_left' => 28,
          'slide_right' => -28,
          _ => 0,
        },
        y: switch (entrance) {
          'slide_up' => 22,
          'slide_down' => -22,
          _ => 0,
        },
        scale: switch (entrance) {
          'pop' => 0.72,
          'scale_in' || 'blur_in' => 0.9,
          _ => 1,
        },
        fade: easing == 'spring' ? 'ease_out' : easing,
        fadeMillis: min(millis, 360),
        move: entrance == 'pop' ? 'spring' : easing,
        moveMillis: millis,
        delay: animation.number('delayMs') ?? 0,
      ),
      child: moving,
    );
  }
}

class _Loop extends StatefulWidget {
  const _Loop(this.loop, {required this.child});

  final String loop;
  final Widget child;

  @override
  State<_Loop> createState() => _LoopState();
}

class _LoopState extends State<_Loop> with SingleTickerProviderStateMixin {
  static const _millis = {'float': 1600, 'pulse': 1100, 'wiggle': 450, 'shimmer': 700};
  late final _far = AnimationController(
    vsync: this,
    duration: Duration(milliseconds: _millis[widget.loop] ?? 1400),
  )..repeat(reverse: true);

  @override
  void dispose() {
    _far.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: _far,
    child: RepaintBoundary(child: widget.child),
    builder: (context, child) {
      final far = Curves.easeInOut.transform(_far.value);
      return switch (widget.loop) {
        'pulse' => Transform.scale(scale: 1 + 0.04 * far, child: child),
        'wiggle' => Transform.rotate(angle: (-3 + 6 * far) * pi / 180, child: child),
        'float' => Transform.translate(offset: Offset(0, -7 * far), child: child),
        'shimmer' => Opacity(opacity: 1 - 0.35 * far, child: child),
        _ => child!,
      };
    },
  );
}

/// Something to tap. It fades a little, and can shrink, while it's held.
class Pressable extends StatefulWidget {
  const Pressable({
    super.key,
    required this.label,
    this.scale = 1,
    this.enabled = true,
    this.picked,
    required this.onTap,
    required this.child,
  });

  /// What a screen reader says.
  final String label;

  /// Its size while it's held.
  final double scale;
  final bool enabled;
  final bool? picked;
  final void Function() onTap;
  final Widget child;

  @override
  State<Pressable> createState() => _PressableState();
}

class _PressableState extends State<Pressable> with SingleTickerProviderStateMixin {
  late final _down = AnimationController.unbounded(vsync: this);

  void _hold(bool held) => _down.animateWith(SpringSimulation(springOf(260, 18), _down.value, held ? 1 : 0, _down.velocity));

  @override
  void dispose() {
    _down.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final smallest = reducesMotion(context) ? 1.0 : widget.scale;
    final onTap = widget.enabled ? widget.onTap : null;
    return Semantics(
      button: true,
      enabled: widget.enabled,
      selected: widget.picked,
      label: widget.label,
      onTap: onTap,
      excludeSemantics: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        excludeFromSemantics: true,
        onTapDown: widget.enabled ? (_) => _hold(true) : null,
        onTapUp: widget.enabled ? (_) => _hold(false) : null,
        onTapCancel: widget.enabled ? () => _hold(false) : null,
        onTap: onTap,
        child: AnimatedBuilder(
          animation: _down,
          child: widget.child,
          builder: (context, child) => Opacity(
            opacity: 1 - 0.12 * _down.value.clamp(0, 1),
            child: Transform.scale(scale: 1 + (smallest - 1) * _down.value, child: child),
          ),
        ),
      ),
    );
  }
}
