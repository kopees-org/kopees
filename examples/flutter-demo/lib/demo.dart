import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:kopees/kopees.dart';

enum Server {
  cloud('Hosted', 'https://api.kopees.com'),

  /// The computer the simulator or emulator runs on.
  computer('Simulator', null),
  custom('Custom', null);

  const Server(this.title, this._address);

  final String title;
  final String? _address;

  String? get address => this == computer ? 'http://${Platform.isAndroid ? '10.0.2.2' : 'localhost'}:8787' : _address;
}

enum Appearance {
  phone('Phone', null),
  light('Light', KopeesColorMode.light),
  dark('Dark', KopeesColorMode.dark);

  const Appearance(this.title, this.mode);

  final String title;
  final KopeesColorMode? mode;
}

typedef Template = ({String key, String name, KopeesFlow flow});
typedef Showing = ({String placement, String apiUrl, Duration timeout, KopeesFlow fallback});

/// Everything the demo remembers.
class Demo extends ChangeNotifier {
  Demo._(this.templates, Map<String, Object?> saved, this._folder)
    : server = Server.values.asNameMap()[saved['server']] ?? Server.cloud,
      address = saved['address'] as String? ?? 'http://192.168.1.10:8787',
      placement = saved['placement'] as String? ?? 'main_onboarding',
      userId = saved['userId'] as String? ?? _newId();

  static Future<Demo> load() async {
    // Phones clear this folder now and then, which is fine for a demo.
    final folder = KopeesFileStorage(Directory('${Directory.systemTemp.path}/kopees-demo'));
    final saved = await folder.read('settings');
    final demo = Demo._(await _readFlows(), saved == null ? {} : jsonDecode(saved) as Map<String, Object?>, folder);
    demo._save();
    await demo._openFrom(WidgetsBinding.instance.platformDispatcher.defaultRouteName);
    return demo;
  }

  /// `flows.json` has the templates of Studio, written by `npm run native-data`.
  final List<Template> templates;
  final KopeesFileStorage _folder;

  Server server;
  String address;
  String placement;
  String userId;
  Appearance appearance = Appearance.phone;
  Showing? showing;
  Map<String, Object?> answers = const {};

  /// Newest first.
  final entries = <String>[];

  /// Opened by a script, for screenshots: no close button.
  bool isPlain = false;

  String get _apiUrl => server.address ?? address;

  static String _newId() => 'flutter-${Random().nextInt(1 << 32).toRadixString(16)}';

  void _save() {
    unawaited(_folder.write('settings', jsonEncode({'server': server.name, 'address': address, 'placement': placement, 'userId': userId})));
  }

  void change(void Function() edit) {
    edit();
    _save();
    notifyListeners();
  }

  void newPerson() {
    change(() => userId = _newId());
    log('New user ID: $userId');
  }

  void log(String text) {
    final now = DateTime.now().toIso8601String().substring(11, 19);
    entries.insert(0, '$now  $text');
    if (entries.length > 50) entries.removeLast();
    notifyListeners();
  }

  void launch() {
    showing = (
      placement: placement,
      apiUrl: _apiUrl,
      timeout: const Duration(milliseconds: 1500),
      fallback: templates.firstWhere((each) => each.key == 'demo').flow,
    );
    log('Open $placement from $_apiUrl');
  }

  /// A template runs as the flow in the app, with nothing to load, so it never shows up in analytics.
  void open(Template template) {
    showing = (
      placement: 'template_${template.key}',
      apiUrl: 'http://localhost:1',
      timeout: const Duration(milliseconds: 1),
      fallback: template.flow,
    );
    log('Try ${template.name}');
  }

  void finished(KopeesResult result) {
    answers = result.answers;
    close('Finished ${result.flowId} with ${result.answers.length} answer(s)');
  }

  void close(String why) {
    showing = null;
    log(why);
  }

  Future<void> check() async {
    final report = await KopeesClient(
      userId: userId,
      configuration: KopeesConfiguration(apiUrl: _apiUrl),
    ).verify(placement);
    log('${report.ok ? '✓' : '✗'} ${report.message}');
  }

  /// All templates, or one that starts at another screen.
  static Future<List<Template>> _readFlows([String? key, String? screen]) async {
    final list = (jsonDecode(await rootBundle.loadString('assets/flows.json')) as List<Object?>).cast<Map<String, Object?>>();
    return [
      for (final entry in list)
        if (key == null || entry['key'] == key)
          (
            key: entry['key']! as String,
            name: entry['name']! as String,
            flow: KopeesFlow.fromJson(jsonEncode({...entry['flow']! as Map<String, Object?>, 'entryScreenId': ?screen})),
          ),
    ];
  }

  /// For checks from a script, with a route such as `/nutrition/height/dark`. See the README.
  Future<void> _openFrom(String route) async {
    final [key, screen, mode, ...] = [...route.split('/').skip(1), '', '', ''];
    if (key.isEmpty) return;
    isPlain = true;
    if (mode.isNotEmpty) appearance = Appearance.values.byName(mode);
    (await _readFlows(key, screen.isEmpty ? null : screen)).forEach(open);
  }
}
