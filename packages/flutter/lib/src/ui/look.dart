import 'dart:io';
import 'dart:math';
import 'dart:ui' as ui;

import 'package:flutter/widgets.dart';

import '../color_modes.dart';
import '../flow_engine.dart';
import '../flow_run.dart';
import '../fonts.dart';
import '../json.dart';
import '../options.dart';
import 'layout.dart';

extension RgbaColor on Rgba {
  Color get color => Color.from(alpha: alpha, red: red, green: green, blue: blue);
}

/// A flow's colors, corners and letters for light or dark mode.
class FlowTheme {
  FlowTheme(Object? json)
    : background = _color(json, 'background'),
      surface = _color(json, 'surface'),
      surfaceActive = _color(json, 'surfaceActive'),
      border = _color(json, 'border'),
      primary = _color(json, 'primary'),
      primaryText = _color(json, 'primaryText'),
      textPrimary = _color(json, 'textPrimary'),
      textSecondary = _color(json, 'textSecondary'),
      accent = _color(json, 'accent'),
      fill = json['backgroundFill'],
      radius = json.number('radius') ?? 14,
      buttonFont = json.text('headingFont'),
      font = json.text('headingFont') ?? json.text('font'),
      bodyFont = json.text('bodyFont'),
      backStyle = json.text('backStyle');

  static Rgba _color(Object? json, String key) => Rgba.of(json.text(key) ?? '#000000');

  final Rgba background;
  final Rgba surface;
  final Rgba surfaceActive;
  final Rgba border;
  final Rgba primary;
  final Rgba primaryText;
  final Rgba textPrimary;
  final Rgba textSecondary;
  final Rgba accent;
  final Object? fill;
  final double radius;

  /// The font of headings, the main button and big numbers.
  final String? font;

  /// Buttons inside the content never followed `font`, so flows from before `headingFont` look the same.
  final String? buttonFont;
  final String? bodyFont;
  final String? backStyle;

  /// The color of a drawing: one of the theme's, or its own.
  Rgba drawn(String name) => switch (name) {
    'primary' => primary,
    'accent' || 'blend' => accent,
    'surface' => surface,
    _ => Rgba.of(name),
  };
}

/// What a tap in a screen can do.
class FlowActions {
  const FlowActions({
    required this.answer,
    required this.next,
    required this.back,
    required this.complete,
    required this.show,
    required this.ask,
    required this.setMode,
    required this.open,
  });

  final void Function(String key, Object? value, [FlowInput input]) answer;
  final void Function({bool skipping}) next;
  final void Function() back;
  final void Function() complete;

  /// Opens a screen by its id.
  final void Function(String screenId) show;
  final void Function(String permission) ask;
  final void Function(KopeesColorMode mode) setMode;
  final void Function(String url) open;
}

/// What every part of a screen needs to draw itself.
class FlowContext {
  const FlowContext({
    required this.theme,
    required this.mode,
    required this.ink,
    required this.copy,
    required this.options,
    required this.width,
    required this.actions,
  });

  /// Space at the sides of a screen's content.
  static const side = 22.0;

  final FlowTheme theme;
  final KopeesColorMode mode;

  /// The screen's color for text that isn't on a card.
  final Rgba? ink;
  final FlowCopy copy;
  final KopeesOptions options;

  /// The width of the screen, for cards that reach its edges.
  final double width;
  final FlowActions actions;

  static Rgba? color(Object? json, String key) {
    final hex = json.text(key);
    return hex == null ? null : Rgba.of(hex);
  }
}

// Text

/// The space Apple puts between the letters of its own fonts, by their size. Flutter leaves it out.
/// Measured in UIKit against Flutter, in points.
const _spacing = {
  // San Francisco for small text, and the one for big text.
  'text': {
    ...{10: 0.117, 11: 0.064, 12: 0.0, 13: -0.076, 14: -0.15, 15: -0.234, 16: -0.313, 17: -0.432, 18: -0.481, 19: -0.534, 20: -0.691},
  },
  'display': {
    ...{20: 0.374, 22: 0.304, 24: 0.306, 28: 0.383, 32: 0.406, 36: 0.369, 40: 0.371, 44: 0.365, 52: 0.33, 60: 0.264, 72: 0.105, 88: 0.0},
  },
  'rounded': {
    ...{10: 0.117, 11: 0.064, 12: 0.0, 13: -0.076, 14: -0.15, 15: -0.234, 16: -0.313, 17: -0.39, 18: -0.439, 19: -0.492, 20: -0.537},
    ...{22: -0.645, 24: -0.727, 28: -0.902, 32: -1.063, 36: -1.23, 40: -1.426, 44: -1.611, 52: -2.031, 60: -2.461, 72: -3.129},
    ...{88: -3.953, 104: -4.672},
  },
  'serif': {
    ...{10: 0.088, 11: 0.043, 12: -0.005, 13: -0.039, 14: -0.078, 15: -0.122, 16: -0.171, 17: -0.225, 18: -0.284, 19: -0.348, 20: -0.418},
    ...{22: -0.492, 24: -0.573, 28: -0.752, 32: -0.954, 36: -1.181, 40: -1.383, 44: -1.6, 52: -2.101, 60: -2.668, 72: -3.621},
    ...{88: -4.822, 104: -6.168},
  },
};

double _spacingOf(String letters, double size) {
  var before = (10, _spacing[letters]![10] ?? 0.37);
  for (final MapEntry(key: at, value: space) in _spacing[letters]!.entries) {
    if (at >= size) return at == before.$1 ? space : before.$2 + (space - before.$2) * (size - before.$1).clamp(0, 99) / (at - before.$1);
    before = (at, space);
  }
  return before.$2;
}

/// The phone's own letters for a style, so there's no font to load.
({String? family, double tracking}) _letters(String? style, double size) {
  if (!Platform.isIOS) {
    return (
      family: switch (style) {
        'serif' => 'serif',
        'mono' => 'monospace',
        'condensed' => 'sans-serif-condensed',
        _ => null,
      },
      tracking: 0,
    );
  }
  final (family, letters) = switch (style) {
    'rounded' => ('.AppleSystemUIFontRounded', 'rounded'),
    'serif' => ('.AppleSystemUIFontSerif', 'serif'),
    'mono' => ('.AppleSystemUIFontMonospaced', null),
    'condensed' => ('Avenir Next Condensed', null),
    _ when size < 20 => ('CupertinoSystemText', 'text'),
    _ => ('CupertinoSystemDisplay', 'display'),
  };
  return (family: family, tracking: letters == null ? 0 : _spacingOf(letters, size));
}

/// The fonts text can be drawn with.
class FlowFonts extends InheritedWidget {
  const FlowFonts({super.key, required this.loaded, required this.body, required super.child});

  final List<FontFile> loaded;

  /// The font of ordinary text.
  final String? body;

  /// The name of a text's font, and its file when there is one.
  static ({String? family, FontFile? file}) find(BuildContext context, String? family, String weight, {bool italic = false}) {
    final fonts = context.dependOnInheritedWidgetOfExactType<FlowFonts>();
    final wanted = family ?? fonts?.body;
    if (fonts == null || wanted == null) return (family: wanted, file: null);
    return (family: wanted, file: Fonts.pick(fonts.loaded, wanted, double.tryParse(weight) ?? 400, italic: italic));
  }

  @override
  bool updateShouldNotify(FlowFonts old) => old.loaded != loaded || old.body != body;
}

/// The height of a line of 1 point, when a flow doesn't say. On Android with the room apps there usually leave around letters.
double _ownLine(String? font) => Platform.isIOS ? (font == 'condensed' ? 1.366 : 1.1934) : (font == 'serif' ? 1.362 : 1.327);

/// [grow] is how much bigger the phone's settings make text. Flutter leaves the space between letters as it is.
TextStyle flowStyle(
  BuildContext context,
  double size,
  Rgba color, {
  String weight = '400',
  double? line,
  String? font,
  double spacing = 0,
  bool evenNumbers = false,
  double grow = 1,
  bool italic = false,
  String? decoration,
}) {
  final (family: wanted, :file) = FlowFonts.find(context, font, weight, italic: italic);
  final (:family, :tracking) = file == null ? _letters(wanted, size * grow) : (family: file.name, tracking: 0.0);
  final weightValue = (int.tryParse(weight) ?? 400).clamp(100, 900);
  return TextStyle(
    // Nothing from the app's own text style.
    inherit: false,
    color: color.color,
    fontSize: size,
    // Android has no rounded letters of its own, so that style is at least medium.
    // Each file is one weight, which the phone shouldn't thicken once more.
    fontWeight: file != null
        ? FontWeight.w400
        : FontWeight.values[(max(weightValue, Platform.isAndroid && wanted == 'rounded' ? 500 : 100) / 100).round() - 1],
    fontStyle: italic && !(file?.italic ?? false) ? FontStyle.italic : FontStyle.normal,
    fontFamily: family,
    letterSpacing: tracking + spacing * grow,
    // Always set, so a symbol from another font doesn't make a line higher.
    height: line != null
        ? line / size
        : file == null
        ? _ownLine(wanted)
        : null,
    leadingDistribution: TextLeadingDistribution.even,
    textBaseline: TextBaseline.alphabetic,
    decoration: switch (decoration) {
      'underline' => TextDecoration.underline,
      'line_through' => TextDecoration.lineThrough,
      _ => TextDecoration.none,
    },
    fontFeatures: evenNumbers ? const [ui.FontFeature.tabularFigures()] : null,
  );
}

/// How much bigger text of a size is on this phone.
double growthOf(BuildContext context, double size) => MediaQuery.textScalerOf(context).scale(size) / size;

/// Text that breaks and lines up as in Studio.
class FlowText extends StatelessWidget {
  const FlowText(
    this.text,
    this.size,
    this.color, {
    super.key,
    this.weight = '400',
    this.align,
    this.line,
    this.font,
    this.spacing = 0,
    this.lines,
    this.mark,
    this.evenNumbers = false,
    this.grows = true,
    this.isHeading = false,
    this.style,
  });

  final String text;
  final double size;
  final Rgba color;
  final String weight;
  final String? align;

  /// The height of a line.
  final double? line;
  final String? font;
  final double spacing;
  final int? lines;

  /// Words with a color behind them.
  final ({String text, Rgba color})? mark;

  /// Numbers of the same width, so a changing number doesn't shake.
  final bool evenNumbers;

  /// Grows with the phone's text size.
  final bool grows;

  /// Screen readers say it's a heading, and can jump to it.
  final bool isHeading;

  /// What the flow changes about this one text.
  final Object? style;

  @override
  Widget build(BuildContext context) {
    final look = this.style;
    final letters = look.text('case');
    final text = Fonts.inCase(this.text, letters);
    final font = look.text('family') ?? this.font;
    final weight = look.number('weight')?.toInt().toString() ?? this.weight;
    final share = look.number('letterSpacing');
    final style = flowStyle(
      context,
      size,
      color,
      weight: weight,
      line: line,
      font: font,
      spacing: share == null ? spacing : size * share / 100,
      evenNumbers: evenNumbers,
      grow: grows ? growthOf(context, size) : 1,
      italic: look.flag('italic'),
      decoration: look.text('decoration'),
    );
    final mark = this.mark == null ? null : (text: Fonts.inCase(this.mark!.text, letters), color: this.mark!.color);
    final from = mark == null || mark.text.isEmpty ? -1 : text.indexOf(mark.text);
    final view = Text.rich(
      from < 0
          ? TextSpan(text: text)
          : TextSpan(
              children: [
                TextSpan(text: text.substring(0, from)),
                TextSpan(
                  text: mark!.text,
                  style: TextStyle(color: Rgba.of(mark.color.readableText).color, backgroundColor: mark.color.color),
                ),
                TextSpan(text: text.substring(from + mark.text.length)),
              ],
            ),
      style: style,
      textAlign: switch (align) {
        'center' => TextAlign.center,
        'right' => TextAlign.right,
        'left' => TextAlign.left,
        _ => TextAlign.start,
      },
      textScaler: grows ? null : TextScaler.noScaling,
      maxLines: lines,
      overflow: lines == null ? TextOverflow.clip : TextOverflow.ellipsis,
    );
    // iOS takes the room a low line saves from the top of the letters, not from both sides.
    final (family: shown, :file) = FlowFonts.find(context, font, weight, italic: look.flag('italic'));
    final saved = file != null ? 0 : size * _ownLine(shown) - (line ?? double.infinity);
    final placed = Platform.isIOS && saved > 0 ? Lifted(by: saved / 2 * (grows ? growthOf(context, size) : 1), child: view) : view;
    return isHeading ? Semantics(header: true, child: placed) : placed;
  }
}

/// An emoji or a symbol of a set size, whatever text size the phone is set to.
class Glyph extends StatelessWidget {
  const Glyph(this.text, this.size, {super.key});

  final String text;
  final double size;

  @override
  Widget build(BuildContext context) => Text(
    text,
    style: TextStyle(inherit: false, fontSize: size, textBaseline: TextBaseline.alphabetic, color: const Color(0xFF17181A)),
    textScaler: TextScaler.noScaling,
    softWrap: false,
    overflow: TextOverflow.visible,
    maxLines: 1,
  );
}

/// A filled box with a line inside its edge.
BoxDecoration box(Rgba fill, double radius, [Rgba? line, double width = 0]) => BoxDecoration(
  color: fill.color,
  borderRadius: BorderRadius.circular(max(0, radius)),
  border: line == null || width <= 0 ? null : Border.all(color: line.color, width: width),
);

// Backgrounds

/// A solid color or a gradient, drawn as CSS does.
class FillView extends StatelessWidget {
  const FillView(this.fill, this.base, {super.key});

  final Object? fill;
  final Rgba base;

  @override
  Widget build(BuildContext context) => CustomPaint(painter: _FillPainter(fill, base), size: Size.infinite);
}

class _FillPainter extends CustomPainter {
  _FillPainter(this.fill, this.base);

  final Object? fill;
  final Rgba base;

  @override
  void paint(Canvas canvas, Size size) {
    final box = Offset.zero & size;
    final kind = fill.text('kind');
    final stops = kind == 'solid' ? <Object?>[] : [...fill.list('stops')];
    stops.sort((a, b) => (a.number('position') ?? 0).compareTo(b.number('position') ?? 0));
    Color colorOf(Object? stop) => Rgba.of(stop.text('color') ?? '#000000').opacity((stop.number('opacity') ?? 100) / 100).color;
    if (stops.length < 2) {
      final only = stops.isNotEmpty ? colorOf(stops.single) : FlowContext.color(fill, 'color')?.color ?? base.color;
      return canvas.drawRect(box, Paint()..color = only);
    }
    canvas.drawRect(box, Paint()..color = base.color);
    final colors = [for (final stop in stops) colorOf(stop)];
    final places = [for (final stop in stops) ((stop.number('position') ?? 0) / 100).clamp(0.0, 1.0)];
    final ui.Shader shader;
    if (kind == 'radial') {
      // To the farthest corner from a point in the middle, a quarter of the way down.
      final radius = max(1.0, Offset(size.width / 2, size.height * 0.75).distance);
      shader = ui.Gradient.radial(Offset(size.width / 2, size.height * 0.25), radius, colors, places);
    } else {
      final (start, end) = cssGradientEnds(fill.number('angle') ?? 180, box);
      shader = ui.Gradient.linear(start, end, colors, places);
    }
    canvas.drawRect(box, Paint()..shader = shader);
  }

  @override
  bool shouldRepaint(_FillPainter old) => !identical(old.fill, fill) || old.base.color != base.color;
}

/// Where a CSS `linear-gradient` starts and ends: 0 degrees points up, and the corners get the first and last color.
(Offset, Offset) cssGradientEnds(double degrees, Rect box) {
  final angle = degrees * pi / 180;
  final half = ((box.width * sin(angle)).abs() + (box.height * cos(angle)).abs()) / 2;
  final away = Offset(sin(angle) * half, -cos(angle) * half);
  return (box.center - away, box.center + away);
}
