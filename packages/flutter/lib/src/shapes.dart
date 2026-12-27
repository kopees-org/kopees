import 'dart:math';

import 'drawings.dart';
import 'json.dart';

/// Shapes and layers. The same as `packages/core/src/shapes.ts`.
abstract final class Shapes {
  /// Without its see-through part: pieces of one shape overlap, and would show where they do.
  static String _solid(String hex) => hex.length == 9 ? hex.substring(0, 7) : hex;

  static String strokeColor(Object? shape) => _solid(shape.text('strokeColor') ?? shape.text('color') ?? 'accent');

  /// Pieces to draw in the shape's box, back to front, before it's turned. Empty for a kind this version doesn't know.
  static List<DrawnShape> pieces(Object? shape) {
    final w = shape.number('width') ?? 120, h = shape.number('height') ?? 120;
    final fill = shape['filled'] == false ? null : _solid(shape.text('color') ?? 'accent');
    final line = shape.number('strokeWidth') ?? 0;
    final stroke = line > 0 ? strokeColor(shape) : null;
    // The outline stays inside the box.
    final inset = min(line, min(w, h)) / 2;
    final cx = w / 2, cy = h / 2;
    final r = max(0.0, min(w, h) / 2 - inset);

    List<DrawnShape> outline(List<Point<double>> points) => [
      if (stroke != null) DrawnLine([...points, points.first], line, stroke: stroke),
    ];
    // Corners on a circle around the middle, the first one at the top.
    List<Point<double>> around(int count, double radius, [double from = 0]) => [
      for (var i = 0; i < count; i++)
        Point(cx + sin((from + i * 360 / count) * pi / 180) * radius, cy - cos((from + i * 360 / count) * pi / 180) * radius),
    ];

    switch (shape.text('kind')) {
      case 'rectangle':
        final corner = max(0.0, min(shape.number('radius') ?? 0, min(w, h) / 2) - inset);
        return [
          DrawnRect(
            inset,
            inset,
            w - inset * 2,
            h - inset * 2,
            corners: (topLeft: corner, topRight: corner, bottomRight: corner, bottomLeft: corner),
            fill: fill,
            stroke: stroke,
            strokeWidth: stroke == null ? 0 : line,
          ),
        ];
      case 'ellipse':
        return [DrawnOval(cx, cy, cx - inset, cy - inset, fill: fill, stroke: stroke, strokeWidth: stroke == null ? 0 : line)];
      case 'triangle':
        final base = w - inset * 2, length = h - inset * 2;
        return [
          if (fill != null) DrawnTriangle(cx, inset, length, base, fill: fill),
          ...outline([Point(cx, inset), Point(cx + base / 2, inset + length), Point(cx - base / 2, inset + length)]),
        ];
      case 'diamond':
        final side = r * sqrt2;
        return [
          if (fill != null) DrawnRect(cx - side / 2, cy - side / 2, side, side, fill: fill, rotate: 45),
          ...outline(around(4, r)),
        ];
      case 'hexagon':
        // Three bars across each other cover it without a seam.
        final tall = r * sqrt(3);
        return [
          if (fill != null)
            for (final turn in const [0.0, 60.0, 120.0]) DrawnRect(cx - r / 2, cy - tall / 2, r, tall, fill: fill, rotate: turn),
          ...outline(around(6, r, 30)),
        ];
      case 'star':
        // Five triangles, one from each tip to the two dents past the middle.
        final tips = around(5, r);
        const tenth = pi / 5;
        final inner = r * cos(2 * tenth) / cos(tenth);
        final dents = around(5, inner, 36);
        return [
          if (fill != null)
            for (final (i, tip) in tips.indexed)
              DrawnTriangle(tip.x, tip.y, r + inner * cos(2 * tenth), 2 * inner * sin(2 * tenth), fill: fill, rotate: i * 72),
          ...outline([
            for (final (i, tip) in tips.indexed) ...[tip, dents[i]],
          ]),
        ];
      case 'line' || 'arrow':
        final color = _solid(shape.text('color') ?? shape.text('strokeColor') ?? 'accent');
        final width = min(line == 0 ? 3.0 : line, h);
        final from = width / 2, to = w - width / 2;
        final head = max(0.0, min(h / 2 - from, w / 2));
        return [
          DrawnLine([Point(from, cy), Point(to, cy)], width, stroke: color),
          if (shape.text('kind') == 'arrow')
            DrawnLine([Point(to - head, cy - head), Point(to, cy), Point(to - head, cy + head)], width, stroke: color),
        ];
      default:
        return const [];
    }
  }

  /// Whether a shape is drawn with its gradient. Other kinds are made of several pieces, and use the color.
  static bool hasGradient(Object? shape) =>
      shape['gradient'] != null && shape['filled'] != false && const ['rectangle', 'ellipse'].contains(shape.text('kind'));

  /// How near an element is, among those in its part of the screen. The main button is at 0.
  static double layerOf(Object? block) {
    final layout = block['layout'];
    if (layout.number('layer') case final layer?) return layer;
    if ((block.text('slot') ?? 'body') == 'body' && (layout.text('verticalAlign') ?? 'flow') != 'flow') return 10;
    return (layout.number('offsetX') ?? 0) != 0 || (layout.number('offsetY') ?? 0) != 0 ? 2 : 0;
  }
}
