import 'dart:convert';
import 'dart:math';

import 'generated_data.dart';
import 'json.dart';

typedef Corners = ({double topLeft, double topRight, double bottomRight, double bottomLeft});

/// One shape of a drawing, in the drawing's own coordinates.
sealed class DrawnShape {
  const DrawnShape({this.fill, this.opacity = 1, this.rotate = 0, this.stroke, this.strokeWidth = 0, this.inner = false});

  /// `primary`, `accent`, `blend` or a hex color. A line has only a stroke.
  final String? fill;
  final double opacity;

  /// In degrees.
  final double rotate;
  final String? stroke;
  final double strokeWidth;

  /// Lies inside the others, so it doesn't widen the white edge around a sticker.
  final bool inner;

  /// Wider on all sides, for the white edge around a sticker.
  DrawnShape grown(double by, String color);

  /// Null for a kind this version doesn't know.
  static DrawnShape? of(Object? json) {
    double n(String key) => json.number(key) ?? 0;
    final fill = json.text('fill');
    final opacity = json.number('opacity') ?? 1;
    final stroke = json.text('stroke') ?? json.text('color');
    final inner = json.flag('inner');
    switch (json.text('kind')) {
      case 'oval':
        return DrawnOval(
          n('cx'),
          n('cy'),
          n('rx'),
          n('ry'),
          fill: fill,
          opacity: opacity,
          rotate: n('rotate'),
          stroke: stroke,
          strokeWidth: n('strokeWidth'),
          inner: inner,
        );
      case 'rect':
        final own = json.list('radius').whereType<num>().map((each) => each.toDouble()).toList();
        final [a, b, c, d] = own.length == 4 ? own : List.filled(4, n('radius'));
        return DrawnRect(
          n('x'),
          n('y'),
          n('width'),
          n('height'),
          corners: (topLeft: a, topRight: b, bottomRight: c, bottomLeft: d),
          fill: fill,
          opacity: opacity,
          rotate: n('rotate'),
          stroke: stroke,
          strokeWidth: n('strokeWidth'),
          inner: inner,
        );
      case 'triangle':
        return DrawnTriangle(n('x'), n('y'), n('length'), n('base'), fill: fill, opacity: opacity, rotate: n('rotate'), inner: inner);
      case 'line':
        final points = [
          for (final point in json.list('points'))
            if (point case [final num x, final num y]) Point(x.toDouble(), y.toDouble()),
        ];
        return DrawnLine(points, n('width'), opacity: opacity, stroke: stroke, inner: inner);
      default:
        return null;
    }
  }
}

class DrawnOval extends DrawnShape {
  const DrawnOval(
    this.cx,
    this.cy,
    this.rx,
    this.ry, {
    super.fill,
    super.opacity,
    super.rotate,
    super.stroke,
    super.strokeWidth,
    super.inner,
  });
  final double cx;
  final double cy;
  final double rx;
  final double ry;

  @override
  DrawnShape grown(double by, String color) {
    // A ring grows through its line, not its size.
    final ring = stroke != null;
    final grow = ring ? 0 : by;
    return DrawnOval(
      cx,
      cy,
      rx + grow,
      ry + grow,
      fill: fill == null ? null : color,
      rotate: rotate,
      stroke: ring ? color : null,
      strokeWidth: ring ? strokeWidth + by * 2 : 0,
      inner: inner,
    );
  }
}

class DrawnRect extends DrawnShape {
  const DrawnRect(
    this.x,
    this.y,
    this.width,
    this.height, {
    this.corners = (topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0),
    super.fill,
    super.opacity,
    super.rotate,
    super.stroke,
    super.strokeWidth,
    super.inner,
  });
  final double x;
  final double y;
  final double width;
  final double height;
  final Corners corners;

  @override
  DrawnShape grown(double by, String color) {
    final ring = stroke != null;
    final grow = ring ? 0.0 : by;
    return DrawnRect(
      x - grow,
      y - grow,
      width + grow * 2,
      height + grow * 2,
      corners: (
        topLeft: corners.topLeft + grow,
        topRight: corners.topRight + grow,
        bottomRight: corners.bottomRight + grow,
        bottomLeft: corners.bottomLeft + grow,
      ),
      fill: fill == null ? null : color,
      rotate: rotate,
      stroke: ring ? color : null,
      strokeWidth: ring ? strokeWidth + by * 2 : 0,
      inner: inner,
    );
  }
}

/// Its tip is at [x], [y]. It points up, before it's turned around its tip.
class DrawnTriangle extends DrawnShape {
  const DrawnTriangle(this.x, this.y, this.length, this.base, {super.fill, super.opacity, super.rotate, super.inner});
  final double x;
  final double y;
  final double length;
  final double base;

  @override
  DrawnShape grown(double by, String color) {
    final half = atan(base / 2 / length);
    // A thin tip would grow into a long needle.
    final ahead = min(by * 2.4, by / sin(half));
    final turn = rotate * pi / 180;
    return DrawnTriangle(
      x + sin(turn) * ahead,
      y - cos(turn) * ahead,
      length + ahead + by,
      2 * (ahead * tan(half) + (length + by) * tan(half) + by),
      fill: fill == null ? null : color,
      rotate: rotate,
      inner: inner,
    );
  }
}

class DrawnLine extends DrawnShape {
  const DrawnLine(this.points, this.width, {super.opacity, super.stroke, super.inner});
  final List<Point<double>> points;
  final double width;

  @override
  DrawnShape grown(double by, String color) => DrawnLine(points, width + by * 2, stroke: stroke == null ? null : color, inner: inner);
}

/// [unknown] is a built-in name this version doesn't know.
enum StickerKind { drawn, image, emoji, unknown }

/// The built-in drawings, from `packages/core/src/stickers.ts` and `visuals.ts`.
abstract final class Drawings {
  static const stickerBox = 100.0;
  static const illustrationWidth = 280.0;
  static const illustrationHeight = 160.0;

  static final Object? _all = jsonDecode(drawingsData);
  static Map<String, List<DrawnShape>> _shapes(String group) =>
      _all[group].fields.map((name, shapes) => MapEntry(name, [for (final shape in shapes! as List<Object?>) ?DrawnShape.of(shape)]));

  static final stickers = _shapes('stickers');
  static final illustrations = _shapes('illustrations');

  /// `from`, `to` and `edge` for each 3D icon.
  static final icons3d = _all['icons3d'].fields;

  static final _name = RegExp('[a-zA-Z_:/]');

  static StickerKind kindOf(String sticker) {
    if (stickers.containsKey(sticker)) return StickerKind.drawn;
    if (sticker.toLowerCase().startsWith('https://')) return StickerKind.image;
    return sticker.length > 16 || _name.hasMatch(sticker) ? StickerKind.unknown : StickerKind.emoji;
  }

  static final _cutout = RegExp(r'^https://[^?#]+\.png([?#]|$)', caseSensitive: false);

  /// A PNG by its address, so probably a cut-out with nothing behind it. Answer tiles leave out the
  /// white edge that other pictures get.
  static bool isCutout(String sticker) => _cutout.hasMatch(sticker);

  /// The shapes of a pattern behind a screen of this size, back to front.
  static List<DrawnShape> pattern(String name, double width, double height, String color) {
    if (width <= 0 || height <= 0) return const [];
    DrawnShape oval(double cx, double cy, double rx, double ry, double opacity) => DrawnOval(cx, cy, rx, ry, fill: color, opacity: opacity);
    DrawnShape rect(double x, double y, double w, double h) => DrawnRect(x, y, w, h, fill: color);
    int rows(double gap) => (height / gap).ceil();
    switch (name) {
      case 'sunburst':
        final length = sqrt(width * width + height * height);
        final base = 2 * length * tan(pi / 14 / 2);
        return [for (var i = 0; i < 14; i++) DrawnTriangle(width / 2, height * 0.36, length, base, fill: color, rotate: i * 360 / 14)];
      case 'dots':
        final gap = width / 9;
        return [
          for (var row = 0; row < rows(gap); row++)
            for (var i = 0; i < 9; i++) oval((i + 0.5) * gap, (row + 0.5) * gap, 2, 2, 1),
        ];
      case 'grid':
        final gap = width / 8;
        return [
          for (var i = 1; i < 8; i++) rect(i * gap - 0.5, 0, 1, height),
          for (var row = 0; row < rows(gap); row++) rect(0, (row + 0.5) * gap - 0.5, width, 1),
        ];
      case 'checker':
        final size = width / 6;
        return [
          for (var row = 0; row < rows(size); row++)
            for (var i = 0; i < 3; i++) rect((i * 2 + row % 2) * size, row * size, size, size),
        ];
      case 'blobs':
        return [
          oval(width * 0.98, height * 0.06, width * 0.42, width * 0.42, 1),
          oval(width * 0.02, height * 0.44, width * 0.26, width * 0.26, 0.7),
          oval(width * 0.86, height * 0.97, width * 0.5, width * 0.5, 0.85),
        ];
      case 'rings':
        return [
          for (final share in const [0.95, 0.72, 0.5, 0.3]) oval(width / 2, height * 0.36, width * share, width * share, 0.28),
        ];
      case 'hills':
        return [
          oval(width * 0.12, height * 1.02, width * 0.75, height * 0.26, 0.45),
          oval(width * 0.92, height * 1.06, width * 0.8, height * 0.26, 0.7),
          oval(width * 0.4, height * 1.16, width, height * 0.26, 1),
        ];
      case 'arch':
        return [oval(width / 2, height * 0.46 + width * 1.1, width * 1.1, width * 1.1, 1)];
      case 'stripes':
        return [for (var i = 0; i < 3; i++) rect(i * 2 * width / 5, 0, width / 5, height)];
      default:
        return const [];
    }
  }

  /// Cards for a drifting row or column: enough copies in a row that its end is never seen.
  static List<T> driftOrder<T>(List<T> items, int lane, int least) {
    if (items.isEmpty) return const [];
    final from = (items.length * lane ~/ 2) % items.length;
    final turned = [...items.skip(from), ...items.take(from)];
    return [for (var i = 0; i < (least / items.length).ceil(); i++) ...turned];
  }
}

/// One sticker's own way of moving, so a group doesn't move as one.
class StickerPath {
  const StickerPath(this.duration, this.phase, this.sway, this.turn);

  factory StickerPath.of({required double y, required double size, required int index, required String motion, required double speed}) {
    final odd = index.isEven ? 1 : -1;
    // Steps of the golden ratio spread any number of stickers evenly.
    final spread = (index * 0.618034) % 1;
    if (motion == 'float') return StickerPath((2.6 + spread * 1.8) / speed, spread, 5.0 * odd, 4.0 * odd);
    // Big ones are nearer, so they pass faster.
    final near = min(1, size / 110);
    return StickerPath(
      (11.5 - near * 4.5 + spread * 1.5) / speed,
      (y / 100).clamp(0, 1),
      (10 + spread * 16) * odd,
      (40 + spread * 70) * odd,
    );
  }

  /// Seconds for one round.
  final double duration;

  /// Where in the round it starts, 0 to 1.
  final double phase;

  /// How far it moves sideways, and turns in degrees, on the way.
  final double sway;
  final double turn;
}
