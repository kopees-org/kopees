import 'dart:async';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'json.dart';
import 'storage.dart';
import 'transport.dart';

/// A font file of a flow: one weight of one font.
class FontFile {
  FontFile(Object? json)
    : family = json.text('family') ?? '',
      weight = json.number('weight') ?? 400,
      italic = json.flag('italic'),
      url = json.text('url') ?? '';

  final String family;
  final double weight;
  final bool italic;
  final String url;

  /// What Flutter knows it as. Made from its address, so it never gets in the way of the app's own fonts.
  late final String name = 'kopees_${fingerprint(url)}';
}

/// Which letters a text gets. The same as `packages/core/src/fonts.ts`.
abstract final class Fonts {
  /// Fonts that come with the phone.
  static const phone = {'system', 'rounded', 'serif', 'condensed', 'mono'};

  static const _maxFile = 10000000;

  /// The file that comes closest, or null when there is none of this font.
  static FontFile? pick(List<FontFile> files, String family, double weight, {bool italic = false}) {
    if (phone.contains(family)) return null;
    FontFile? best;
    var bestScore = double.infinity;
    for (final file in files) {
      if (file.family != family) continue;
      final side = (file.weight > weight) == (weight >= 500) ? 0 : 1;
      final score = (file.italic == italic ? 0 : 10000) + (file.weight - weight).abs() * 2 + side;
      if (score < bestScore) (best, bestScore) = (file, score);
    }
    return best;
  }

  /// Dart leaves this one letter small.
  static String _upper(String text) => text.toUpperCase().replaceAll('ß', 'SS');

  static String inCase(String text, String? letters) => switch (letters) {
    'upper' => _upper(text),
    'lower' => text.toLowerCase(),
    'title' => text.replaceAllMapped(RegExp(r'(^|\s)(\S)', unicode: true), (found) => found[1]! + _upper(found[2]!)),
    _ => text,
  };

  /// Fonts stay loaded until the app closes.
  static final _loading = <String, Future<bool>>{};

  /// Downloads a file once and keeps it on the phone. False when it can't be loaded or isn't a font.
  static Future<bool> load(FontFile font) async {
    final loaded = await (_loading[font.url] ??= _load(font));
    // Another try the next time a flow needs it.
    if (!loaded) unawaited(_loading.remove(font.url));
    return loaded;
  }

  static Future<bool> _load(FontFile font) async {
    try {
      final file = File('${cacheFolder('kopees-fonts').path}/${fingerprint(font.url)}');
      var bytes = await file.exists() ? await file.readAsBytes() : null;
      if (bytes == null || !_isFont(bytes)) {
        bytes = await _fetch(font.url);
        if (!_isFont(bytes)) return false;
        final fresh = bytes;
        try {
          await writeWhole(file, (part) => part.writeAsBytes(fresh));
        } catch (_) {
          // The font is there; it's only loaded again next time.
        }
      }
      await ui.loadFontFromList(bytes, fontFamily: font.name);
      return true;
    } catch (_) {
      return false;
    }
  }

  /// Flutter shows its usual letters for a file it can't read, without saying so.
  static bool _isFont(Uint8List bytes) {
    if (bytes.length < 4) return false;
    final start = String.fromCharCodes(bytes, 0, 4);
    return start == '\x00\x01\x00\x00' || start == 'OTTO' || start == 'true';
  }

  static Future<Uint8List> _fetch(String address) async {
    const patience = Duration(seconds: 15);
    final client = HttpClient()..connectionTimeout = patience;
    try {
      final request = await client.getUrl(Uri.parse(address)).timeout(patience);
      final answer = await request.close().timeout(patience);
      final bytes = answer.statusCode == 200 ? await readBytes(answer.timeout(patience), _maxFile) : null;
      return bytes ?? (throw HttpException('No font (HTTP ${answer.statusCode})'));
    } finally {
      client.close(force: true);
    }
  }
}
