import 'dart:math';
import 'dart:ui' as ui;

import 'package:flutter/widgets.dart';

import '../color_modes.dart';
import '../drawings.dart';
import '../json.dart';
import '../shapes.dart';
import 'look.dart';
import 'media.dart';

/// Draws a sticker, an illustration or a pattern.
class DrawingView extends StatelessWidget {
  const DrawingView(this.shapes, {super.key, required this.scale, required this.theme, this.outline = false, this.margin = 0});

  final List<DrawnShape> shapes;
  final double scale;
  final FlowTheme theme;

  /// A white edge and a soft shadow, like a sticker you can peel off.
  final bool outline;

  /// Room around the drawing for its edge.
  final double margin;

  @override
  Widget build(BuildContext context) => CustomPaint(painter: _DrawingPainter(this), size: Size.infinite);
}

class _DrawingPainter extends CustomPainter {
  const _DrawingPainter(this.look);

  static const _edge = 4.5;
  static const _everything = Rect.fromLTRB(-10000, -10000, 10000, 10000);
  final DrawingView look;

  @override
  void paint(Canvas canvas, Size size) {
    canvas
      ..save()
      ..translate(look.margin, look.margin)
      ..scale(look.scale);
    if (look.outline) {
      final edges = look.shapes.where((shape) => !shape.inner);
      canvas.save();
      canvas.translate(0, Drawings.stickerBox * 0.045);
      _layer(canvas, 0.14, () {
        for (final shape in edges) {
          _draw(canvas, shape.grown(_edge, '#000000'));
        }
      });
      canvas.restore();
      for (final shape in edges) {
        _draw(canvas, shape.grown(_edge, '#FFFFFF'));
      }
    }
    for (final shape in look.shapes) {
      _draw(canvas, shape);
    }
    canvas.restore();
  }

  /// Draws together, and then fades as one picture.
  void _layer(Canvas canvas, double opacity, void Function() draw) {
    canvas.saveLayer(_everything, Paint()..color = Color.from(alpha: opacity, red: 0, green: 0, blue: 0));
    draw();
    canvas.restore();
  }

  Color _color(String name, double opacity) => look.theme.drawn(name).opacity(opacity).color;

  void _draw(Canvas canvas, DrawnShape shape) {
    final path = Path();
    final Offset pivot;
    switch (shape) {
      case DrawnLine(:final points, :final width, :final stroke):
        if (stroke == null || points.isEmpty) return;
        path.addPolygon([for (final point in points) Offset(point.x, point.y)], false);
        final paint = Paint()
          ..color = _color(stroke, shape.opacity)
          ..style = PaintingStyle.stroke
          ..strokeWidth = width
          ..strokeCap = StrokeCap.round
          ..strokeJoin = StrokeJoin.round;
        return canvas.drawPath(path, paint);
      case DrawnTriangle(:final x, :final y, :final length, :final base):
        pivot = Offset(x, y);
        path.addPolygon([pivot, Offset(x + base / 2, y + length), Offset(x - base / 2, y + length)], true);
      case DrawnOval(:final cx, :final cy, :final rx, :final ry):
        pivot = Offset(cx, cy);
        path.addOval(Rect.fromCenter(center: pivot, width: rx * 2, height: ry * 2));
      case DrawnRect(:final x, :final y, :final width, :final height, :final corners):
        final box = Rect.fromLTWH(x, y, width, height);
        pivot = box.center;
        // Corners that don't fit are made smaller together, as in CSS.
        path.addRRect(
          RRect.fromRectAndCorners(
            box,
            topLeft: Radius.circular(corners.topLeft),
            topRight: Radius.circular(corners.topRight),
            bottomRight: Radius.circular(corners.bottomRight),
            bottomLeft: Radius.circular(corners.bottomLeft),
          ).scaleRadii(),
        );
    }
    canvas.save();
    if (shape.rotate != 0) {
      canvas
        ..translate(pivot.dx, pivot.dy)
        ..rotate(shape.rotate * pi / 180)
        ..translate(-pivot.dx, -pivot.dy);
    }
    void paint(double opacity) {
      if (shape.fill case final fill?) {
        final paint = Paint();
        if (fill == 'blend') {
          final (start, end) = cssGradientEnds(135, path.getBounds());
          final accent = look.theme.accent;
          paint.shader = ui.Gradient.linear(start, end, [accent.opacity(opacity).color, accent.darker.opacity(opacity).color]);
        } else {
          paint.color = _color(fill, opacity);
        }
        canvas.drawPath(path, paint);
      }
      if (shape.stroke != null && shape.strokeWidth > 0) {
        final paint = Paint()
          ..color = _color(shape.stroke!, opacity)
          ..style = PaintingStyle.stroke
          ..strokeWidth = shape.strokeWidth;
        canvas.drawPath(path, paint);
      }
    }

    // As one layer, so a line doesn't show the fill below it.
    if (shape.opacity < 1 && shape.fill != null && shape.stroke != null) {
      _layer(canvas, shape.opacity, () => paint(1));
    } else {
      paint(shape.opacity);
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_DrawingPainter old) =>
      !identical(old.look.shapes, look.shapes) ||
      !identical(old.look.theme, look.theme) ||
      old.look.scale != look.scale ||
      old.look.outline != look.outline;
}

/// A shape of the flow. It may be wider than the screen's content, and keeps its size.
class ShapeView extends StatelessWidget {
  const ShapeView(this.shape, this.side, this.theme, {super.key});

  final Object? shape;
  final AlignmentGeometry side;
  final FlowTheme theme;

  @override
  Widget build(BuildContext context) {
    final width = shape.number('width') ?? 120, height = shape.number('height') ?? 120;
    final Widget view;
    if (Shapes.hasGradient(shape)) {
      final line = shape.number('strokeWidth') ?? 0;
      final edge = line > 0 ? BorderSide(color: theme.drawn(Shapes.strokeColor(shape)).color, width: line) : BorderSide.none;
      final ShapeBorder border = shape.text('kind') == 'ellipse'
          ? OvalBorder(side: edge)
          : RoundedRectangleBorder(
              side: edge,
              borderRadius: BorderRadius.circular(min(shape.number('radius') ?? 0, min(width, height) / 2)),
            );
      view = DecoratedBox(
        position: DecorationPosition.foreground,
        decoration: ShapeDecoration(shape: border),
        child: ClipPath(
          clipper: ShapeBorderClipper(shape: border),
          child: FillView(shape['gradient'], Rgba.of('#00000000')),
        ),
      );
    } else {
      view = DrawingView(Shapes.pieces(shape), scale: 1, theme: theme);
    }
    return IgnorePointer(
      child: ExcludeSemantics(
        child: SizedBox(
          width: width,
          height: height,
          child: OverflowBox(
            alignment: side,
            minWidth: width,
            maxWidth: width,
            child: Transform.rotate(angle: (shape.number('rotate') ?? 0) * pi / 180, child: view),
          ),
        ),
      ),
    );
  }
}

class IllustrationView extends StatelessWidget {
  const IllustrationView(this.name, this.height, this.flow, {super.key});

  final String name;
  final double height;
  final FlowContext flow;

  @override
  Widget build(BuildContext context) {
    final scale = max(0.0, min(height / Drawings.illustrationHeight, (flow.width - FlowContext.side * 2) / Drawings.illustrationWidth));
    return ClipRRect(
      borderRadius: BorderRadius.circular(20 * scale),
      child: SizedBox(
        width: Drawings.illustrationWidth * scale,
        height: Drawings.illustrationHeight * scale,
        child: DrawingView(Drawings.illustrations[name] ?? const [], scale: scale, theme: flow.theme),
      ),
    );
  }
}

/// Room a sticker's white edge needs around it.
double edgeRoom(String sticker, double size, {required bool outline}) =>
    outline && Drawings.kindOf(sticker) == StickerKind.drawn ? size * 0.15 : 0;

/// A built-in sticker, an emoji or a picture. Nothing for a name this version doesn't know.
class StickerView extends StatelessWidget {
  const StickerView(this.sticker, this.size, this.theme, {super.key, this.outline = false});

  final String sticker;
  final double size;
  final FlowTheme theme;
  final bool outline;

  @override
  Widget build(BuildContext context) {
    final Widget view;
    switch (Drawings.kindOf(sticker)) {
      case StickerKind.unknown:
        return const SizedBox.shrink();
      case StickerKind.image:
        final corners = BorderRadius.circular(size * 0.18);
        view = Container(
          foregroundDecoration: outline
              ? BoxDecoration(
                  borderRadius: corners,
                  border: Border.all(color: const Color(0xFFFFFFFF), width: max(2, size * 0.045)),
                )
              : null,
          child: ClipRRect(
            borderRadius: corners,
            child: RemoteImage(sticker, width: size, height: size),
          ),
        );
      case StickerKind.drawn:
        final margin = edgeRoom(sticker, size, outline: outline);
        final whole = size + margin * 2;
        view = OverflowBox(
          minWidth: whole,
          maxWidth: whole,
          minHeight: whole,
          maxHeight: whole,
          child: DrawingView(
            Drawings.stickers[sticker]!,
            scale: size / Drawings.stickerBox,
            theme: theme,
            outline: outline,
            margin: margin,
          ),
        );
      case StickerKind.emoji:
        view = OverflowBox(maxWidth: double.infinity, maxHeight: double.infinity, child: Glyph(sticker, size * 0.78));
    }
    return ExcludeSemantics(
      child: SizedBox.square(dimension: size, child: view),
    );
  }
}
