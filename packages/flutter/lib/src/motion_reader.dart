import 'dart:math';

import 'json.dart';

/// Finds shakes and tilts in what the phone's sensor says. The same numbers as `packages/core/src/motion.ts`.
class MotionReader {
  var _jolts = <double>[];
  var _quietUntil = double.negativeInfinity;
  double? _last;
  final _now = [0.0, 0.0];
  final _middle = [0.0, 0.0];

  /// From -1 to 1: x is 1 when the right side is down, y is 1 when the top leans back.
  Point<double> tilt = const Point(0, 0);

  /// How the phone is pulled, in g. True when it was just shaken.
  bool read(double x, double y, double z, double atMs) {
    var shaken = false;
    if ((sqrt(x * x + y * y + z * z) - 1).abs() > 1.2 &&
        atMs >= _quietUntil &&
        atMs - (_jolts.lastOrNull ?? double.negativeInfinity) >= 80) {
      _jolts = [..._jolts.where((at) => atMs - at < 1000), atMs];
      if (_jolts.length >= 3) {
        shaken = true;
        _jolts = [];
        _quietUntil = atMs + 1000;
      }
    }
    final angles = [-asin(x.clamp(-1, 1)), atan2(z, max(0, y))];
    final last = _last;
    final passed = last == null ? double.infinity : max(0, atMs - last);
    _last = atMs;
    for (final axis in [0, 1]) {
      _now[axis] += (angles[axis] - _now[axis]) * (1 - exp(-passed / 100));
      _middle[axis] += (_now[axis] - _middle[axis]) * (1 - exp(-passed / 4000));
    }
    double part(int axis) => ((_now[axis] - _middle[axis]) / (20 * pi / 180)).clamp(-1, 1).toDouble();
    tilt = Point(part(0), part(1));
    return shaken;
  }

  /// Whether something on the screen moves when the phone is tilted.
  static bool followsTilt(Object? screen) =>
      [...screen['backgroundMedia'].list('layers'), ...screen['decor'].list('items')].any((part) => (part.number('tilt') ?? 0) != 0);
}
