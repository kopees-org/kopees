import 'dart:math';

import 'package:flutter/physics.dart';
import 'package:flutter/widgets.dart';

import '../color_modes.dart';
import '../json.dart';
import '../number_picker.dart';
import 'drawing.dart';
import 'interactions.dart';
import 'layout.dart';
import 'look.dart';
import 'motion.dart';

typedef PickerColors = ({Rgba text, Rgba muted, Rgba accent, Rgba track});

/// A ruler or slider for a height, a weight or another number.
class NumberPickerView extends StatefulWidget {
  const NumberPickerView({
    super.key,
    required this.picker,
    required this.answer,
    required this.theme,
    required this.label,
    required this.colors,
    required this.room,
    required this.onMove,
    required this.onSettle,
  });

  final NumberPicker picker;
  final Object? answer;
  final FlowTheme theme;
  final String label;
  final PickerColors colors;

  /// How wide it is.
  final double room;

  /// While it moves.
  final void Function(double value) onMove;

  /// Once it stops.
  final void Function(double value) onSettle;

  @override
  State<NumberPickerView> createState() => _NumberPickerViewState();
}

class _NumberPickerViewState extends State<NumberPickerView> {
  bool _alt = false;

  @override
  Widget build(BuildContext context) {
    final NumberPickerView(:picker, :theme, :colors, :room, :onMove, :onSettle) = widget;
    final value = picker.valueFor(widget.answer);
    final step = picker.stepOf(value);
    final shown = picker.textOf(value, alt: _alt);
    String say(int step) {
      final text = picker.textOf(picker.valueAt(step.toDouble()), alt: _alt);
      return '${text.number} ${text.unit}'.trim();
    }

    Widget adjustable(Widget child) => Semantics(
      slider: true,
      label: widget.label,
      value: say(step),
      increasedValue: say(min(picker.steps, step + 1)),
      decreasedValue: say(max(0, step - 1)),
      onIncrease: step < picker.steps ? () => onSettle(picker.valueAt(step + 1)) : null,
      onDecrease: step > 0 ? () => onSettle(picker.valueAt(step - 1)) : null,
      excludeSemantics: true,
      child: child,
    );

    final altLabel = picker.altLabel;
    final sticker = picker.stickerAt(value);
    return Column(
      mainAxisSize: MainAxisSize.min,
      spacing: 18,
      children: [
        if (altLabel != null) _Units(picker.unit, altLabel, alt: _alt, colors: colors, pick: (alt) => setState(() => _alt = alt)),
        if (picker.style == 'tall_ruler')
          adjustable(
            SizedBox(
              height: 350,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Expanded(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.end,
                      spacing: 6,
                      children: [
                        _Readout(shown, theme: theme, colors: colors, size: 52, height: 60, room: room - 128),
                        if (picker.stickers.isNotEmpty)
                          StickerView(picker.stickers.first, 150 + picker.shareOf(value) * 110, theme, outline: true),
                      ],
                    ),
                  ),
                  SizedBox(
                    width: 128,
                    child: _Ruler(picker: picker, value: value, tall: true, colors: colors, onMove: onMove, onSettle: onSettle),
                  ),
                ],
              ),
            ),
          )
        else
          adjustable(
            Column(
              mainAxisSize: MainAxisSize.min,
              spacing: 22,
              children: [
                if (sticker != null) StickerView(sticker, 132, theme, outline: true),
                _Readout(shown, theme: theme, colors: colors, size: 72, height: 82, room: room),
                if (picker.style == 'slider')
                  _Slider(
                    share: picker.shareOf(value),
                    colors: colors,
                    onMove: (share) => onMove(picker.valueAt(share * picker.steps)),
                    onEnd: () => onSettle(picker.valueFor(widget.answer)),
                  )
                else
                  Bleed(
                    by: FlowContext.side,
                    child: SizedBox(
                      height: 82,
                      child: _Ruler(picker: picker, value: value, tall: false, colors: colors, onMove: onMove, onSettle: onSettle),
                    ),
                  ),
              ],
            ),
          ),
        if (picker.minLabel != null || picker.maxLabel != null)
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              for (final label in [picker.minLabel, picker.maxLabel])
                Flexible(child: FlowText(label ?? '', 13, colors.muted, weight: '600')),
            ],
          ),
      ],
    );
  }
}

/// The number, smaller when it doesn't fit.
class _Readout extends StatelessWidget {
  const _Readout(this.shown, {required this.theme, required this.colors, required this.size, required this.height, required this.room});

  final ({String number, String unit}) shown;
  final FlowTheme theme;
  final PickerColors colors;
  final double size;
  final double height;
  final double room;

  static double _width(String text, TextStyle style, TextScaler scaler) {
    final painter = TextPainter(
      text: TextSpan(text: text, style: style),
      textDirection: TextDirection.ltr,
      textScaler: scaler,
      maxLines: 1,
    )..layout();
    final width = painter.width;
    painter.dispose();
    return width;
  }

  @override
  Widget build(BuildContext context) {
    final (:number, :unit) = shown;
    final unitStyle = flowStyle(context, 22, colors.muted, weight: '700', grow: growthOf(context, 22));
    final taken = unit.isEmpty ? 0 : _width(unit, unitStyle, MediaQuery.textScalerOf(context)) + 6;
    final own = _width(
      number,
      flowStyle(context, size, colors.text, weight: '800', font: theme.font, evenNumbers: true),
      TextScaler.noScaling,
    );
    final share = own == 0 ? 1.0 : ((room - taken - 1) / own).clamp(0.5, 1.0);
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      crossAxisAlignment: CrossAxisAlignment.baseline,
      textBaseline: TextBaseline.alphabetic,
      spacing: 6,
      children: [
        Flexible(
          child: FlowText(
            number,
            size * share,
            colors.text,
            weight: '800',
            line: height,
            font: theme.font,
            lines: 1,
            evenNumbers: true,
            grows: false,
          ),
        ),
        if (unit.isNotEmpty) Flexible(child: FlowText(unit, 22, colors.muted, weight: '700', lines: 1)),
      ],
    );
  }
}

class _Units extends StatelessWidget {
  const _Units(this.first, this.second, {required this.alt, required this.colors, required this.pick});

  final String first;
  final String second;
  final bool alt;
  final PickerColors colors;
  final void Function(bool alt) pick;

  @override
  Widget build(BuildContext context) => Container(
    decoration: box(colors.track, 999),
    padding: const EdgeInsets.all(4),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (final (isSecond, label) in [(false, first), (true, second)])
          Semantics(
            inMutuallyExclusiveGroup: true,
            checked: alt == isSecond,
            label: label,
            onTap: () => pick(isSecond),
            excludeSemantics: true,
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => pick(isSecond),
              child: Container(
                decoration: box(alt == isSecond ? colors.accent : Rgba.clear, 999),
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minWidth: 30),
                  child: FlowText(
                    label,
                    14,
                    alt == isSecond ? Rgba.of(colors.accent.readableText) : colors.text,
                    weight: '700',
                    align: 'center',
                  ),
                ),
              ),
            ),
          ),
      ],
    ),
  );
}

class _Slider extends StatelessWidget {
  const _Slider({required this.share, required this.colors, required this.onMove, required this.onEnd});

  static const _knob = 38.0;
  final double share;
  final PickerColors colors;
  final void Function(double share) onMove;
  final void Function() onEnd;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, room) {
      void move(Offset at) => onMove(((at.dx - _knob / 2) / max(1, room.maxWidth - _knob)).clamp(0, 1));
      return Grabbed(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapUp: (tap) {
            move(tap.localPosition);
            onEnd();
          },
          onHorizontalDragStart: (drag) => move(drag.localPosition),
          onHorizontalDragUpdate: (drag) => move(drag.localPosition),
          onHorizontalDragEnd: (_) => onEnd(),
          child: CustomPaint(painter: _SliderPainter(share, colors), size: Size(room.maxWidth, 48)),
        ),
      );
    },
  );
}

class _SliderPainter extends CustomPainter {
  const _SliderPainter(this.share, this.colors);

  final double share;
  final PickerColors colors;

  @override
  void paint(Canvas canvas, Size size) {
    const knob = _Slider._knob;
    const height = 14.0;
    final at = Offset(knob / 2 + share * max(1, size.width - knob), size.height / 2);
    void track(double width, Rgba color) => canvas.drawRRect(
      RRect.fromRectAndRadius(Rect.fromLTWH(0, at.dy - height / 2, width, height), const Radius.circular(height / 2)),
      Paint()..color = color.color,
    );
    track(size.width, colors.track);
    track(at.dx, colors.accent);
    canvas
      ..drawCircle(at, knob / 2, Paint()..color = const Color(0xFFFFFFFF))
      ..drawCircle(
        at,
        knob / 2 - 3,
        Paint()
          ..color = colors.accent.color
          ..style = PaintingStyle.stroke
          ..strokeWidth = 6,
      );
  }

  @override
  bool shouldRepaint(_SliderPainter old) => old.share != share || old.colors != colors;
}

/// Marks that slide past a needle. Draws only the ones that can be seen, whatever the length of the ruler.
class _Ruler extends StatefulWidget {
  const _Ruler({
    required this.picker,
    required this.value,
    required this.tall,
    required this.colors,
    required this.onMove,
    required this.onSettle,
  });

  final NumberPicker picker;
  final double value;
  final bool tall;
  final PickerColors colors;
  final void Function(double value) onMove;
  final void Function(double value) onSettle;

  @override
  State<_Ruler> createState() => _RulerState();
}

class _RulerState extends State<_Ruler> with SingleTickerProviderStateMixin {
  static const _tick = 10.0;

  /// How far the ruler is moved from its low end, in marks.
  late final _at = AnimationController.unbounded(vsync: this, value: widget.picker.stepOf(widget.value).toDouble())..addListener(_moved);
  late double _last = widget.value;
  bool _isHeld = false;

  void _moved() {
    final next = widget.picker.valueAt(_at.value);
    if (next == _last) return;
    _last = next;
    widget.onMove(next);
  }

  @override
  void didUpdateWidget(_Ruler old) {
    super.didUpdateWidget(old);
    // A value set from outside, such as by a screen reader.
    if (widget.value == _last || _isHeld || _at.isAnimating) return;
    _last = widget.value;
    _at.value = widget.picker.stepOf(widget.value).toDouble();
  }

  @override
  void dispose() {
    _at.dispose();
    super.dispose();
  }

  double get _end => widget.picker.steps.toDouble();

  void _hold() {
    _isHeld = true;
    _at.stop();
  }

  void _drag(double by) => _at.value = (_at.value + (widget.tall ? by : -by) / _tick).clamp(0, _end);

  /// Runs out, and stops at a mark. [speed] is in points per second.
  Future<void> _release([double speed = 0]) async {
    if (!_isHeld) return;
    _isHeld = false;
    final velocity = (widget.tall ? speed : -speed) / _tick;
    final target = (_at.value + velocity * 0.1).roundToDouble().clamp(0.0, _end);
    if (reducesMotion(context)) {
      _at.value = target;
    } else if (target != _at.value) {
      try {
        // Slows down without going past the mark.
        await _at.animateWith(SpringSimulation(springOf(90, 2 * sqrt(90)), _at.value, target, velocity, snapToEnd: true)).orCancel;
      } on TickerCanceled {
        return;
      }
    }
    if (mounted) widget.onSettle(_last);
  }

  @override
  Widget build(BuildContext context) {
    final tall = widget.tall;
    void hold(DragDownDetails _) => _hold();
    void drag(DragUpdateDetails drag) => _drag(drag.primaryDelta!);
    void end(DragEndDetails drag) => _release(drag.primaryVelocity!);
    return Grabbed(
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onVerticalDragDown: tall ? hold : null,
        onVerticalDragUpdate: tall ? drag : null,
        onVerticalDragEnd: tall ? end : null,
        onVerticalDragCancel: tall ? _release : null,
        onHorizontalDragDown: tall ? null : hold,
        onHorizontalDragUpdate: tall ? null : drag,
        onHorizontalDragEnd: tall ? null : end,
        onHorizontalDragCancel: tall ? null : _release,
        child: CustomPaint(
          painter: _RulerPainter(_at, widget.picker, widget.colors, flowStyle(context, 12, widget.colors.text, weight: '700'), tall: tall),
          size: Size.infinite,
        ),
      ),
    );
  }
}

class _RulerPainter extends CustomPainter {
  _RulerPainter(this.at, this.picker, this.colors, this.letters, {required this.tall}) : super(repaint: at);

  final Animation<double> at;
  final NumberPicker picker;
  final PickerColors colors;
  final TextStyle letters;
  final bool tall;

  @override
  void paint(Canvas canvas, Size size) {
    const tick = _RulerState._tick;
    void bar(Rect box, Rgba color, double corner) =>
        canvas.drawRRect(RRect.fromRectAndRadius(box, Radius.circular(corner)), Paint()..color = color.color);
    final middle = (tall ? size.height : size.width) / 2;
    final reach = middle / tick + 3;
    // Marks that slide out are cut off at the sides, but not above and below.
    canvas.save();
    canvas.clipRect(tall ? Offset.zero & size : Rect.fromLTRB(0, -20, size.width, size.height + 20));
    for (var index = max(0, (at.value - reach).floor()); index <= min(picker.steps, (at.value + reach).ceil()); index++) {
      final major = index % 10 == 0;
      final length = major
          ? 46.0
          : index % 5 == 0
          ? 32.0
          : 20.0;
      final place = middle + (index - at.value) * tick * (tall ? -1 : 1);
      final mark = tall ? Rect.fromLTWH(size.width - length, place - 1, length, 2) : Rect.fromLTWH(place - 1, 0, 2, length);
      bar(mark, colors.text.opacity(major ? 0.9 : 0.35), 1);
      if (!major) continue;
      final text = TextPainter(
        text: TextSpan(text: jsText(picker.valueAt(index.toDouble())), style: letters),
        textDirection: TextDirection.ltr,
      )..layout();
      text.paint(canvas, tall ? Offset(size.width - 78 - text.width / 2, place - text.height / 2) : Offset(place - text.width / 2, 54));
      text.dispose();
    }
    canvas.restore();
    bar(tall ? Rect.fromLTWH(size.width - 74, middle - 2, 74, 4) : Rect.fromLTWH(middle - 2, -8, 4, 62), colors.accent, 2);
  }

  @override
  bool shouldRepaint(_RulerPainter old) => old.picker != picker || old.colors != colors || old.letters != letters;
}
