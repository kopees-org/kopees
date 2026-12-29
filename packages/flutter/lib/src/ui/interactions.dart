import 'dart:async';
import 'dart:math';

import 'package:flutter/widgets.dart';

import '../interaction.dart';
import '../json.dart';
import '../motion_reader.dart';
import '../options.dart';
import 'look.dart';
import 'media.dart';
import 'motion.dart';

/// Plays the interactions of the screen that's shown.
class InteractionHost extends StatefulWidget {
  const InteractionHost({
    super.key,
    required this.screen,
    required this.visit,
    required this.answers,
    required this.ready,
    required this.actions,
    required this.touched,
    this.playSound,
    this.accelerometer,
    required this.child,
  });

  final Object? screen;
  final int visit;

  final Map<String, Object?> answers;

  /// Whether the questions on the screen have their answers.
  final bool ready;
  final FlowActions actions;
  final void Function() touched;
  final void Function()? Function(KopeesSound sound)? playSound;
  final Stream<(double, double, double)> Function()? accelerometer;
  final Widget child;

  static InteractionHostState? of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<_Scope>()?.host;

  @override
  State<InteractionHost> createState() => InteractionHostState();
}

class InteractionHostState extends State<InteractionHost> with SingleTickerProviderStateMixin {
  /// Milliseconds since the interaction started. It has its own way to follow "reduce motion".
  late final _time = AnimationController.unbounded(vsync: this, animationBehavior: AnimationBehavior.preserve);
  List<Interaction> _all = const [];
  Set<String> _targets = const {};
  Interaction? _shown;
  Map<String, Pose> _from = const {};
  String? _lastId;
  bool _isBusy = false;
  int? _visit;

  /// Of the whole screen.
  Size _size = Size.zero;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _open();
  }

  @override
  void didUpdateWidget(InteractionHost oldWidget) {
    super.didUpdateWidget(oldWidget);
    _open();
    if (oldWidget.visit != widget.visit) return;
    if (Interaction.forAnswer(_all, widget.screen, oldWidget.answers, widget.answers) case final reaction?) _play(reaction);
  }

  @override
  void dispose() {
    _time.dispose();
    unawaited(_motion?.cancel());
    _tilt.dispose();
    _endLoops();
    for (final timer in _waiting) {
      timer.cancel();
    }
    super.dispose();
  }

  /// Starts over for a new screen. What starts out of sight is so from the first frame.
  void _open() {
    if (_visit == widget.visit) return;
    _visit = widget.visit;
    _time.stop();
    _isBusy = false;
    _lastId = null;
    _endLoops();
    _shown = null;
    _from = const {};
    _all = [for (final json in widget.screen.list('interactions')) Interaction(json)];
    _targets = {for (final interaction in _all) ...interaction.targets};
    final opening = _all.where((each) => each.on == 'open').firstOrNull;
    if (opening != null) _play(opening);
    _listen();
  }

  final _tilt = ValueNotifier(const Point<double>(0, 0));
  StreamSubscription<(double, double, double)>? _motion;

  /// Listens to how the phone moves, only on screens that use it.
  void _listen() {
    unawaited(_motion?.cancel());
    _motion = null;
    final shake = _all.where((each) => each.on == 'shake').firstOrNull;
    final tilts = !reducesMotion(context) && MotionReader.followsTilt(widget.screen);
    // Not while the screen is built: something may be listening to it.
    if (_tilt.value != const Point<double>(0, 0)) scheduleMicrotask(() => mounted ? _tilt.value = const Point(0, 0) : null);
    if (shake == null && !tilts) return;
    final reader = MotionReader();
    final clock = Stopwatch()..start();
    try {
      _motion = widget.accelerometer?.call().listen((pull) {
        const earth = 9.80665;
        final (x, y, z) = pull;
        final shaken = reader.read(x / earth, y / earth, z / earth, clock.elapsedMicroseconds / 1000);
        if (tilts) _tilt.value = reader.tilt;
        if (shaken && shake != null) tap(shake);
      }, onError: (Object problem) => debugPrint('[Kopees] accelerometer failed: $problem'));
    } catch (problem) {
      debugPrint('[Kopees] accelerometer failed: $problem');
    }
  }

  /// The sounds that go on until people leave the screen, and how to stop them. Null while one waits.
  final _loops = <String, void Function()?>{};

  /// Sounds that start a little later.
  final _waiting = <Timer>{};

  void _sound(InteractionSound? sound) {
    if (sound == null || widget.playSound == null || (sound.loops && _loops.containsKey(sound.url))) return;
    if (sound.loops) _loops[sound.url] = null;
    final visit = _visit;
    void start() {
      if (sound.loops && visit != _visit) return;
      try {
        final stop = widget.playSound?.call(KopeesSound(url: sound.url, volume: sound.volume, loop: sound.loops));
        // The others play to their end, also when the next screen is there.
        if (sound.loops) _loops[sound.url] = stop;
      } catch (problem) {
        debugPrint('[Kopees] playSound failed: $problem');
      }
    }

    if (sound.delayMs <= 0) return start();
    late final Timer timer;
    timer = Timer(Duration(milliseconds: sound.delayMs.round()), () {
      _waiting.remove(timer);
      start();
    });
    _waiting.add(timer);
  }

  void _endLoops() {
    for (final stop in _loops.values) {
      try {
        stop?.call();
      } catch (problem) {
        debugPrint("[Kopees] A sound didn't stop: $problem");
      }
    }
    _loops.clear();
  }

  Interaction? forTap(String? id) => _all.where((each) => each.on == 'tap' && each.tapId == id).firstOrNull;

  Interaction? forHold(String? id) => _all.where((each) => each.on == 'hold' && each.tapId == id).firstOrNull;

  /// The finger that may be swiping, and where it came down.
  (int, Offset)? _finger;
  bool _isOwnDrag = false;

  /// Called by what people drag, such as a slider: this touch isn't a swipe.
  void ownDrag() => _isOwnDrag = true;

  void _down(PointerDownEvent event) {
    _finger = _finger == null && !_isOwnDrag ? (event.pointer, event.position) : null;
    _isOwnDrag = false;
  }

  void _up(PointerUpEvent event) {
    final finger = _finger;
    _finger = null;
    if (finger == null || finger.$1 != event.pointer) return;
    final by = event.position - finger.$2;
    final direction = Interaction.swipeDirection(by.dx, by.dy);
    if (direction == null) return;
    if (_all.where((each) => each.on == 'swipe' && each.direction == direction).firstOrNull case final interaction?) tap(interaction);
  }

  bool _scrolls(ScrollStartNotification _) {
    _finger = null;
    return false;
  }

  /// True when a tap on this element is meant for what lies behind it, such as a title behind a picture.
  bool letsTapsThrough(Object? block) =>
      const {'heading', 'subtext', 'badge', 'media', 'spacer'}.contains(block.text('type')) &&
      forTap(block.text('id')) == null &&
      forHold(block.text('id')) == null &&
      _all.any((each) => each.on == 'tap' || each.on == 'hold');

  bool _play(Interaction interaction) {
    final before = _shown;
    // A tap while the opening still plays: the opening is over at once.
    if (_isBusy && before?.on != 'open') return false;
    final from = {..._from};
    if (interaction.on != 'open') {
      for (final target in before?.targets ?? const <String>{}) {
        from[target] = before!.pose(target, double.infinity, from[target] ?? const Pose());
      }
    }
    // The second time, it starts over.
    if (_lastId == interaction.id) interaction.targets.forEach(from.remove);
    _lastId = interaction.id;
    _isBusy = true;
    _sound(interaction.sound);
    _from = from;
    final shown = _shown = reducesMotion(context) ? interaction.reduced(from) : interaction;
    _time.value = 0;
    final visit = _visit;
    // Not completed when another one takes over, or the screen is gone.
    final run = _time.animateTo(shown.totalMs, duration: Duration(microseconds: (shown.totalMs * 1000).round()));
    unawaited(
      run.orCancel.then((_) {
        if (!mounted || visit != _visit) return;
        _isBusy = false;
        _end(interaction);
      }, onError: (Object _) {}),
    );
    return true;
  }

  void _end(Interaction interaction) {
    final actions = widget.actions;
    switch (interaction.end) {
      case 'next':
        // Like the main button: a question on the screen still needs its answer.
        if (widget.ready) actions.next();
      case 'skip':
        actions.next(skipping: true);
      case 'back':
        actions.back();
      case 'complete':
        actions.complete();
      case 'screen':
        actions.show(interaction.screenId ?? '');
    }
  }

  void tap(Interaction interaction) {
    if (interaction.end == 'next' && !widget.ready) return;
    if (_play(interaction)) widget.touched();
  }

  void tapMainButton() {
    final interaction = _all.where((each) => each.on == 'cta').firstOrNull;
    // A second tap doesn't wait for the interaction to end.
    if (interaction == null || !_play(interaction)) widget.actions.next();
  }

  Pose _pose(String target) {
    final from = _from[target] ?? const Pose();
    return _shown?.pose(target, _time.value, from) ?? from;
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, room) {
      _size = room.biggest;
      return _Scope(host: this, visit: widget.visit, size: _size, child: _swipeable(widget.child));
    },
  );

  Widget _swipeable(Widget child) => Listener(
    onPointerDown: _down,
    onPointerUp: _up,
    onPointerCancel: (_) => _finger = null,
    child: NotificationListener<ScrollStartNotification>(onNotification: _scrolls, child: child),
  );
}

class _Scope extends InheritedWidget {
  const _Scope({required this.host, required this.visit, required this.size, required super.child});

  final InteractionHostState host;
  final int visit;
  final Size size;

  @override
  bool updateShouldNotify(_Scope old) => visit != old.visit || size != old.size;
}

/// Lets an interaction move its child. [target] is `block:title`, `sticker:sun`, `layer:sun` or `cta`.
class Moved extends StatelessWidget {
  const Moved(this.target, {super.key, required this.child});

  final String target;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final host = InteractionHost.of(context);
    if (host == null || !host._targets.contains(target)) return child;
    return AnimatedBuilder(
      animation: host._time,
      child: child,
      builder: (context, child) {
        final pose = host._pose(target);
        return Transform.translate(
          offset: Offset(pose.x / 100 * host._size.width, pose.y / 100 * host._size.height),
          child: Transform.scale(
            scale: pose.scale,
            child: Transform.rotate(
              angle: pose.rotate * pi / 180,
              child: Opacity(opacity: pose.opacity / 100, child: child),
            ),
          ),
        );
      },
    );
  }
}

/// Moves its child when the phone is tilted, by [amount] percent of the screen's width. With [covers], its edges stay out of sight.
class Tilted extends StatelessWidget {
  const Tilted(this.amount, {super.key, this.covers = false, required this.child});

  final double? amount;
  final bool covers;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final host = InteractionHost.of(context);
    final amount = this.amount ?? 0;
    if (host == null || amount == 0) return child;
    return ValueListenableBuilder(
      valueListenable: host._tilt,
      child: Transform.scale(scale: covers ? 1 + 2 * amount.abs() / 100 : 1, child: child),
      builder: (context, tilt, child) {
        final reach = amount / 100 * host._size.width;
        return Transform.translate(offset: Offset(tilt.x * reach, tilt.y * reach), child: child);
      },
    );
  }
}

/// Something people drag, such as a slider: moving it isn't a swipe on the screen.
class Grabbed extends StatelessWidget {
  const Grabbed({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => Listener(onPointerDown: (_) => InteractionHost.of(context)?.ownDrag(), child: child);
}

/// Makes an element that has an interaction a button.
class Tappable extends StatelessWidget {
  const Tappable(this.id, {super.key, this.label, this.hasOwnTap = false, required this.child});

  final String? id;
  final String? label;

  /// A button starts its interaction itself, instead of its own action.
  final bool hasOwnTap;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final host = InteractionHost.of(context);
    final tap = hasOwnTap ? null : host?.forTap(id);
    final hold = host?.forHold(id);
    if (host == null || (tap == null && hold == null)) return child;
    final onTap = tap == null ? null : () => host.tap(tap);
    final onHold = hold == null ? null : () => host.tap(hold);
    return Semantics(
      button: true,
      label: label,
      onTap: onTap,
      onLongPress: onHold,
      child: GestureDetector(behavior: HitTestBehavior.opaque, excludeFromSemantics: true, onTap: onTap, onLongPress: onHold, child: child),
    );
  }
}

/// Stickers lie behind the content, so a touch on one lands on an area of its size above everything.
class StickerTaps extends StatelessWidget {
  const StickerTaps(this.decor, {super.key});

  final Object? decor;

  @override
  Widget build(BuildContext context) {
    final host = InteractionHost.of(context);
    return LayoutBuilder(
      builder: (context, room) => Stack(
        children: [
          for (final item in decor.list('items'))
            if (host?.forTap(item.text('id')) ?? host?.forHold(item.text('id')) case final interaction?)
              Positioned.fromRect(
                rect: Rect.fromCenter(
                  center: Offset((item.number('x') ?? 0) / 100 * room.maxWidth, (item.number('y') ?? 0) / 100 * room.maxHeight),
                  width: max(48, item.number('size') ?? 60),
                  height: max(48, item.number('size') ?? 60),
                ),
                child: Tappable(
                  item.text('id'),
                  label: interaction.label ?? (interaction.end == 'none' ? 'Play' : 'Continue'),
                  child: const SizedBox.expand(),
                ),
              ),
        ],
      ),
    );
  }
}

/// A background in parts, from back to front. If one can't load, [whole] is shown instead.
class BackgroundLayers extends StatefulWidget {
  const BackgroundLayers(this.layers, {super.key, required this.whole});

  final List<Object?> layers;
  final Widget whole;

  @override
  State<BackgroundLayers> createState() => _BackgroundLayersState();
}

class _BackgroundLayersState extends State<BackgroundLayers> {
  bool _failed = false;

  @override
  void didUpdateWidget(BackgroundLayers oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!sameJson(oldWidget.layers, widget.layers)) _failed = false;
  }

  void _fail() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (mounted && !_failed) setState(() => _failed = true);
  });

  @override
  Widget build(BuildContext context) {
    if (_failed) return widget.whole;
    return Stack(
      fit: StackFit.expand,
      children: [
        for (final layer in widget.layers)
          Moved(
            'layer:${layer.text('id') ?? ''}',
            child: Tilted(
              layer.number('tilt'),
              covers: true,
              child: Image(
                image: SavedImage(layer.text('url') ?? ''),
                fit: BoxFit.cover,
                excludeFromSemantics: true,
                errorBuilder: (_, _, _) {
                  _fail();
                  return const SizedBox.shrink();
                },
              ),
            ),
          ),
      ],
    );
  }
}
