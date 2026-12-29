import 'dart:math';

import 'package:flutter/physics.dart';
import 'package:flutter/widgets.dart';

import '../drawings.dart';
import '../json.dart';
import 'drawing.dart';
import 'interactions.dart';
import 'look.dart';
import 'motion.dart';

/// A screen's pattern.
class PatternView extends StatelessWidget {
  const PatternView(this.decor, this.theme, {super.key});

  final Object? decor;
  final FlowTheme theme;

  @override
  Widget build(BuildContext context) => RepaintBoundary(
    child: ClipRect(
      child: Opacity(
        opacity: ((decor.number('patternOpacity') ?? 100) / 100).clamp(0, 1),
        child: LayoutBuilder(
          builder: (context, room) {
            final color = decor.text('patternColor') ?? 'surface';
            final shapes = Drawings.pattern(decor.text('pattern') ?? 'none', room.maxWidth, room.maxHeight, color);
            return DrawingView(shapes, scale: 1, theme: theme);
          },
        ),
      ),
    ),
  );
}

/// A screen's moving stickers. Not read out by screen readers.
class StickersView extends StatelessWidget {
  const StickersView(this.decor, this.theme, {super.key, required this.touched});

  final Object? decor;
  final FlowTheme theme;
  final void Function() touched;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: ClipRect(
      child: LayoutBuilder(
        builder: (context, room) {
          final Size(:width, :height) = room.biggest;
          final area = height * (decor.number('area') ?? 100) / 100;
          final passing = <Widget>[];
          final others = <Widget>[];
          for (final (index, item) in decor.list('items').indexed) {
            final motion = item.text('motion') ?? decor.text('motion') ?? 'still';
            final passes = motion == 'fall' || motion == 'rise';
            (passes ? passing : others).add(
              _MovingSticker(
                // Starts over when the phone is turned.
                key: ValueKey((index, width, height)),
                item: item,
                index: index,
                decor: decor,
                motion: motion,
                room: Size(width, passes ? area : height),
                theme: theme,
                touched: touched,
              ),
            );
          }
          return Stack(
            children: [
              if (passing.isNotEmpty)
                Positioned(
                  left: 0,
                  top: 0,
                  width: width,
                  height: area,
                  child: ClipRect(child: Stack(children: passing)),
                ),
              ...others,
            ],
          );
        },
      ),
    ),
  );
}

class _MovingSticker extends StatefulWidget {
  const _MovingSticker({
    super.key,
    required this.item,
    required this.index,
    required this.decor,
    required this.motion,
    required this.room,
    required this.theme,
    required this.touched,
  });

  final Object? item;
  final int index;
  final Object? decor;
  final String motion;
  final Size room;
  final FlowTheme theme;
  final void Function() touched;

  @override
  State<_MovingSticker> createState() => _MovingStickerState();
}

class _MovingStickerState extends State<_MovingSticker> with TickerProviderStateMixin {
  late final String _name = widget.item.text('sticker') ?? '';
  late final double _size = widget.item.number('size') ?? 60;
  late final _path = StickerPath.of(
    y: widget.item.number('y') ?? 0,
    size: _size,
    index: widget.index,
    motion: widget.motion == 'still' ? 'float' : widget.motion,
    speed: widget.decor.number('speed') ?? 1,
  );

  /// From 0 to 1 in each round.
  late final _round = AnimationController(
    vsync: this,
    duration: Duration(milliseconds: (max(0.1, _path.duration) * 1000).round()),
  );
  late final _shown = AnimationController.unbounded(vsync: this);

  /// How much of [_pulled] is left.
  late final _back = AnimationController.unbounded(vsync: this);
  late final _all = Listenable.merge([_round, _shown, _back]);
  Offset _pulled = Offset.zero;
  bool? _still;

  bool get _passes => widget.motion == 'fall' || widget.motion == 'rise';

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final reduced = reducesMotion(context);
    final first = _still == null;
    final still = reduced || widget.motion == 'still';
    if (_still != still) {
      _still = still;
      still ? _round.stop() : _round.repeat();
    }
    if (!first) return;
    if (reduced || _passes) {
      _shown.value = 1;
      return;
    }
    Future<void>.delayed(Duration(milliseconds: 90 + widget.index * 55), () {
      if (mounted) _shown.animateWith(SpringSimulation(springOf(170, 11), 0, 1, 0));
    });
  }

  @override
  void dispose() {
    _round.dispose();
    _shown.dispose();
    _back.dispose();
    super.dispose();
  }

  void _down() {
    widget.touched();
    _pulled = Offset.zero;
    _back.value = 1;
  }

  /// It springs back. A tap makes it jump.
  void _up() {
    if (_pulled.distance < 6) _pulled = const Offset(0, -16);
    _back.animateWith(SpringSimulation(springOf(339, 10.6), 1, 0, 0));
  }

  @override
  Widget build(BuildContext context) {
    final still = _still!;
    final item = widget.item;
    final outline = widget.decor.flag('outline');
    // Big enough for the white edge, which a see-through sticker would lose otherwise.
    final whole = _size + edgeRoom(_name, _size, outline: outline) * 2;
    final passing = !still && _passes;
    final left = (item.number('x') ?? 0) / 100 * widget.room.width - whole / 2;
    final top = passing ? (_size - whole) / 2 : (item.number('y') ?? 0) / 100 * widget.room.height - whole / 2;
    final rotate = item.number('rotate') ?? 0;
    final sticker = Opacity(
      opacity: ((item.number('opacity') ?? 100) / 100).clamp(0, 1),
      child: RepaintBoundary(
        child: SizedBox.square(
          dimension: whole,
          child: Center(child: StickerView(_name, _size, widget.theme, outline: outline)),
        ),
      ),
    );
    return Positioned(
      left: left,
      top: top,
      child: Moved(
        'sticker:${item.text('id') ?? ''}',
        child: Tilted(
          item.number('tilt'),
          child: AnimatedBuilder(
            animation: _all,
            child: widget.decor.flag('playful')
                ? Listener(
                    behavior: HitTestBehavior.opaque,
                    onPointerDown: (_) {
                      InteractionHost.of(context)?.ownDrag();
                      _down();
                    },
                    onPointerMove: (event) => setState(() => _pulled += event.delta),
                    onPointerUp: (_) => _up(),
                    onPointerCancel: (_) => _up(),
                    child: sticker,
                  )
                : IgnorePointer(child: sticker),
            builder: (context, child) {
              double wave(double amount, int waves) => sin((_round.value * waves + _path.phase) * 2 * pi) * amount;
              var place = _pulled * _back.value;
              var turn = rotate;
              if (!still) {
                turn += sin((_round.value + _path.phase + 0.2) * 2 * pi) * _path.turn.abs();
                // From its own place to the edge, then from the other edge back to that place.
                final along = (_path.phase + _round.value) % 1;
                final share = widget.motion == 'fall' ? along : 1 - along;
                place += Offset(
                  wave(_path.sway, passing ? 2 : 1),
                  passing ? share * (widget.room.height + _size * 2) - _size * 1.5 : wave(7, 1),
                );
              }
              return Transform.translate(
                offset: place,
                child: Transform.rotate(
                  angle: turn * pi / 180,
                  child: Transform.scale(scale: max(0, _shown.value), child: child),
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}
