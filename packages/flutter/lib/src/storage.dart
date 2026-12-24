import 'dart:io';

/// Where the last flow is kept, for the next time the phone is offline.
abstract interface class KopeesStorage {
  /// What was saved under a key, or null.
  Future<String?> read(String key);

  /// Saves a text under a key, in place of the one before.
  Future<void> write(String key, String value);
}

/// Keeps flows in a folder, by default one in the app's cache. The system may clear it when the phone is full.
class KopeesFileStorage implements KopeesStorage {
  /// Keeps flows in [folder], which doesn't have to exist yet.
  const KopeesFileStorage(this.folder);

  /// Where the files are.
  final Directory folder;

  File _file(String key) => File('${folder.path}/${Uri.encodeComponent(key)}.json');

  @override
  Future<String?> read(String key) async {
    final file = _file(key);
    return await file.exists() ? file.readAsString() : null;
  }

  @override
  Future<void> write(String key, String value) => writeWhole(_file(key), (part) => part.writeAsString(value));
}

var _parts = 0;

/// Moves a file into place when it's complete, so a crash never leaves half of one.
Future<void> writeWhole(File file, Future<File> Function(File part) write) async {
  await file.parent.create(recursive: true);
  final part = File('${file.path}.${_parts++}.part');
  try {
    await write(part);
    await part.rename(file.path);
  } catch (_) {
    if (await part.exists()) await part.delete();
    rethrow;
  }
}

/// The app's cache folder. Both systems keep it next to the folder for temporary files.
Directory cacheFolder(String name) {
  final temporary = Directory.systemTemp.absolute.path.replaceFirst(RegExp(r'/+$'), '');
  final app = temporary.substring(0, temporary.lastIndexOf('/'));
  if (Platform.isIOS) return Directory('$app/Library/Caches/$name');
  return Directory('${Platform.isAndroid && temporary.endsWith('/code_cache') ? '$app/cache' : temporary}/$name');
}

/// FNV-1a, for short file names.
String fingerprint(String text) {
  var hash = 0xcbf29ce484222325;
  for (final unit in text.codeUnits) {
    hash = (hash ^ unit) * 0x100000001b3;
  }
  return '${(hash >>> 32).toRadixString(16)}${(hash & 0xffffffff).toRadixString(16)}';
}
