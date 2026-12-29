import 'dart:math';

import 'json.dart';

/// Light or dark.
enum KopeesColorMode {
  /// Dark text on a light screen.
  light,

  /// Light text on a dark screen.
  dark,
}

/// What a flow looks like in light and dark mode. The same as `packages/core/src/colorMode.ts`.
abstract final class ColorModes {
  static const _layout = <String, Object?>{
    'horizontalAlign': 'center',
    'verticalAlign': 'flow',
    'offsetX': 0,
    'offsetY': 0,
    'widthMode': 'fill',
    'paddingX': 0,
    'paddingY': 0,
    'opacity': 100,
    'effect': 'none',
  };
  static const _cta = <String, Object?>{
    'horizontalAlign': 'center',
    'offsetX': 0,
    'offsetY': 0,
    'widthMode': 'fill',
    'heightPx': 52,
    'opacity': 100,
    'effect': 'drop_shadow',
  };

  /// Fields of [changes] replace those of [base]. A null removes one.
  static Map<String, Object?> _merge(Map<String, Object?> base, Map<String, Object?> changes) =>
      {...base, ...changes}..removeWhere((key, value) => value == null && changes.containsKey(key));

  static Map<String, Object?> _resolve(Object? json, KopeesColorMode mode, String nested, Map<String, Object?> defaults) {
    final changes = json['modes'][mode.name];
    if (changes is! Map<String, Object?>) return json.fields;
    final own = changes[nested];
    return _merge(json.fields, {
      ...changes,
      if (own is Map<String, Object?>) nested: _merge({...defaults, ...json[nested].fields}, own),
    });
  }

  static Map<String, Object?> screen(Object? screen, KopeesColorMode mode) => {
    ..._resolve(screen, mode, 'ctaStyle', _cta),
    'blocks': [for (final block in screen.list('blocks')) _resolve(block, mode, 'layout', _layout)],
  };

  static Object? theme(Object? flow, KopeesColorMode mode) {
    final own = flow['themes'][mode.name];
    if (own != null) return own;
    final base = flow['theme'];
    return natural(base) == mode ? base : _counterpart(base, mode);
  }

  /// Whether a theme is a light or a dark one.
  static KopeesColorMode natural(Object? theme) {
    final fill = theme['backgroundFill'];
    final sample = fill.text('kind') == 'solid' ? fill.text('color') : fill.list('stops').firstOrNull.text('color');
    return Rgba.of(sample ?? theme.text('background')!).luminance >= 0.42 ? KopeesColorMode.light : KopeesColorMode.dark;
  }

  /// A readable theme for the other mode, with the same brand colors.
  static Map<String, Object?> _counterpart(Object? base, KopeesColorMode mode) {
    final light = mode == KopeesColorMode.light;
    final primary = base.text('primary')!;
    final accent = base.text('accent')!;
    final shine = Rgba.of(primary).luminance;
    final accentShine = Rgba.of(accent).luminance;
    final swap = light ? shine > 0.72 : shine < 0.08;
    final newAccent = light && accentShine > 0.56
        ? _mix(accent, '#0F172A', 0.34)
        : !light && accentShine < 0.2
        ? _mix(accent, '#FFFFFF', 0.36)
        : accent;
    final background = light ? '#F6F7F6' : '#111312';
    final effect = light && base.text('cardEffect') == 'glass' ? 'drop_shadow' : base['cardEffect'];
    return {
      'background': background,
      'backgroundFill': {'kind': 'solid', 'color': background},
      'surface': light ? '#FFFFFF' : '#1C1F1E',
      'surfaceActive': light ? _mix('#FFFFFF', newAccent, 0.11) : _mix('#1B1F1E', newAccent, 0.22),
      'border': light ? '#E1E5E3' : '#2E3331',
      'primary': !swap ? primary : (light ? '#111315' : '#FFFFFF'),
      'primaryText': !swap ? base['primaryText'] : (light ? '#FFFFFF' : '#090909'),
      'textPrimary': light ? '#111513' : '#F5F7F6',
      'textSecondary': light ? '#5B645F' : '#9CA6A0',
      'accent': newAccent,
      'radius': ?base['radius'],
      'cardEffect': ?effect,
      for (final key in const ['font', 'headingFont', 'bodyFont', 'backStyle']) key: ?base[key],
    };
  }

  static String _mix(String a, String b, double weight) {
    final from = Rgba.of(a);
    final to = Rgba.of(b);
    String channel(double x, double y) => jsRound((x + (y - x) * weight) * 255).toInt().toRadixString(16).padLeft(2, '0').toUpperCase();
    return '#${channel(from.red, to.red)}${channel(from.green, to.green)}${channel(from.blue, to.blue)}';
  }
}

/// A color's channels, each from 0 to 1.
class Rgba {
  const Rgba(this.red, this.green, this.blue, [this.alpha = 1]);

  /// `#RGB`, `#RRGGBB` or `#RRGGBBAA`.
  factory Rgba.of(String hex) {
    var digits = hex.startsWith('#') ? hex.substring(1) : hex;
    if (digits.length == 3) digits = digits.split('').map((digit) => digit * 2).join();
    double? channel(int at) {
      final value = at + 2 <= digits.length ? int.tryParse(digits.substring(at, at + 2), radix: 16) : null;
      return value == null ? null : value / 255;
    }

    return Rgba(channel(0) ?? 0, channel(2) ?? 0, channel(4) ?? 0, channel(6) ?? 1);
  }

  static const clear = Rgba(0, 0, 0, 0);
  static const white = Rgba(1, 1, 1);

  final double red;
  final double green;
  final double blue;
  final double alpha;

  /// WCAG relative luminance, from 0 to 1.
  double get luminance {
    double linear(double c) => c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4).toDouble();
    return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
  }

  /// Dark or light text, whichever is easier to read on this color.
  String get readableText => (luminance + 0.05) / 0.0587 >= 1.05 / (luminance + 0.05) ? '#17181A' : '#FFFFFF';

  Rgba opacity(double share) => Rgba(red, green, blue, alpha * share);

  /// Colors with their own see-through part stay as they are.
  Rgba get softer => alpha < 1 ? this : opacity(214 / 255);
  Rgba get faint => alpha < 1 ? this : opacity(51 / 255);

  /// The dark end of a drawing's blend.
  Rgba get darker {
    double channel(double c) => jsRound(c * 255 * 0.62) / 255;
    return Rgba(channel(red), channel(green), channel(blue));
  }
}
