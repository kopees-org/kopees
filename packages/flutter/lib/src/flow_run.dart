import 'dart:async';
import 'dart:math';

import 'package:flutter/foundation.dart';

import 'calculations.dart';
import 'client.dart';
import 'flow.dart';
import 'flow_engine.dart';
import 'fonts.dart';
import 'json.dart';

/// What a person's onboarding ended with.
class KopeesResult {
  /// Internal.
  const KopeesResult({required this.answers, required this.flowId, required this.variantId});

  /// Each answer by its key: a text, a number, true or false, or a list of texts.
  final Map<String, Object?> answers;

  /// The flow's id in Studio.
  final String flowId;

  /// Which of a placement's flows it was.
  final String variantId;
}

/// How long a screen took to be ready.
class KopeesScreenTiming {
  /// Internal.
  const KopeesScreenTiming({required this.screenId, required this.first, required this.ready, required this.source});

  /// The screen's id in Studio.
  final String screenId;

  /// True for the first screen: counted from when onboarding opened. Others count from the tap.
  final bool first;

  /// The time it took.
  final Duration ready;

  /// Where the flow came from.
  final KopeesFlowSource source;
}

enum FlowInput {
  choice,

  /// Still being dragged, so a final value follows.
  moving,

  /// Text from a text field. It can be private, so analytics only learns that it was filled in.
  typed,
}

/// `visit` goes up with every screen shown, so the same screen can come back.
typedef FlowShown = ({KopeesFlow flow, FlowSession session, int visit, Map<String, Map<String, String>> labels});

/// One person going through a flow: what's on screen, their answers, and what analytics hears.
class FlowRun extends ChangeNotifier {
  FlowRun(this.client, {this.loadFont = Fonts.load});

  final KopeesClient client;
  final Future<bool> Function(FontFile font) loadFont;

  /// The flow's fonts that are there. Later ones join when they arrive.
  List<FontFile> fonts = const [];
  FlowShown? _shown;
  FlowShown? get shown => _shown;

  KopeesFlowSource _source = KopeesFlowSource.fallback;
  final Stopwatch _sinceStart = Stopwatch();
  final Set<String> _typedKeys = {};
  Stopwatch? _waiting;
  bool _isFirst = true;
  int? _viewed;
  Map<String, Object?> _leftBy = const {};
  bool _isDisposed = false;

  void Function(KopeesResult result) onComplete = (_) {};
  void Function(KopeesScreenTiming timing) onTiming = (_) {};

  void _show(FlowShown shown) {
    _shown = shown;
    notifyListeners();
  }

  Future<void> load(String placement, KopeesFlow fallback, Map<String, Object?> attributes) async {
    final sinceOpened = Stopwatch()..start();
    _waiting = sinceOpened;
    final loaded = await client.loadFlow(placement, fallback: fallback);
    if (_isDisposed) return;
    // Fonts get what's left of the time.
    await _loadFonts(loaded.flow, client.configuration.timeout - sinceOpened.elapsed);
    if (_isDisposed) return;
    _source = loaded.source;
    _sinceStart.start();
    final flow = loaded.flow;
    // A saved flow is the latest when the server said nothing changed.
    final which = loaded.source == KopeesFlowSource.fallback
        ? 'bundled'
        : loaded.problem != null
        ? 'saved'
        : 'latest';
    client.track('flow_started', flow, properties: {'shown': which});
    _show((flow: flow, session: FlowSession.start(flow, attributes), visit: 0, labels: FlowCopy.labelsOf(flow)));
  }

  Future<void> _loadFonts(KopeesFlow flow, Duration wait) async {
    final files = [for (final each in flow.json.list('fonts')) FontFile(each)];
    if (files.isEmpty) return;
    final all = Future.wait([
      for (final file in files)
        loadFont(file).then((loaded) {
          if (!loaded || _isDisposed) return;
          fonts = [...fonts, file];
          notifyListeners();
        }, onError: (_) {}),
    ]);
    // Even when the time is up, fonts on the phone get a moment.
    const moment = Duration(milliseconds: 50);
    await all.timeout(wait < moment ? moment : wait, onTimeout: () => const []);
  }

  FlowShown? get _open => _shown?.session.completed ?? true ? null : _shown;

  /// Call when a screen is on the phone. Going back to one counts as a new view.
  void screenAppeared() {
    final now = _open;
    if (now == null || _viewed == now.visit) return;
    _viewed = now.visit;
    final ready = _waiting?.elapsed;
    final timing = ready == null
        ? null
        : KopeesScreenTiming(screenId: now.session.screenId, first: _isFirst, ready: ready, source: _source);
    client.track(
      'screen_viewed',
      now.flow,
      screenId: now.session.screenId,
      properties: {
        if (timing != null) ...{'first': timing.first, 'readyMs': timing.ready.inMilliseconds, 'source': _source.name},
        ..._leftBy,
      },
    );
    _waiting = null;
    _isFirst = false;
    _leftBy = const {};
    if (timing != null) onTiming(timing);
  }

  void answer(String key, Object? value, [FlowInput input = FlowInput.choice]) {
    final now = _open;
    if (now == null) return;
    final session = now.session.copy(answers: {...now.session.answers, key: value});
    _show((flow: now.flow, session: session, visit: now.visit, labels: now.labels));
    if (input == FlowInput.moving) return;
    if (input == FlowInput.typed && (value == '' || !_typedKeys.add(key))) return;
    client.track(
      'answer_selected',
      now.flow,
      screenId: now.session.screenId,
      properties: {'key': key, if (input == FlowInput.typed) 'typed': true else 'value': value},
    );
  }

  /// [from] is the screen the tap was on: a second tap before the next one is drawn must not skip it.
  void next(String from, {bool skipping = false}) {
    final now = _open;
    if (now == null || now.session.screenId != from) return;
    _waiting = Stopwatch()..start();
    _leftBy = skipping ? {'from': from, 'via': 'skip'} : const {};
    final session = FlowEngine.advance(now.flow, now.session);
    _show((flow: now.flow, session: session, visit: now.visit + 1, labels: now.labels));
    if (session.completed) _finish(now.flow, session);
  }

  /// Opens a screen by its id, as an interaction can.
  void show(String target, String from) {
    final now = _open;
    if (now == null || now.session.screenId != from) return;
    final session = FlowEngine.open(now.flow, now.session, target);
    if (identical(session, now.session)) return;
    _waiting = Stopwatch()..start();
    _leftBy = const {};
    _show((flow: now.flow, session: session, visit: now.visit + 1, labels: now.labels));
    if (session.completed) _finish(now.flow, session);
  }

  /// Does nothing on the first screen, where there is nothing to go back to.
  void back(String from) {
    final now = _open;
    if (now == null || now.session.screenId != from || now.session.history.length < 2) return;
    _waiting = Stopwatch()..start();
    _leftBy = {'from': from, 'via': 'back'};
    _show((flow: now.flow, session: FlowEngine.back(now.session), visit: now.visit + 1, labels: now.labels));
  }

  /// Ends the flow here, whatever screens are left.
  void completeNow() {
    final now = _open;
    if (now == null) return;
    final session = now.session.copy(completed: true);
    _show((flow: now.flow, session: session, visit: now.visit, labels: now.labels));
    _finish(now.flow, session);
  }

  void _finish(KopeesFlow flow, FlowSession session) {
    client.track('flow_completed', flow, properties: {'durationMs': max(0, _sinceStart.elapsedMilliseconds), ..._leftBy});
    onComplete(
      KopeesResult(
        answers: Map.unmodifiable(Calculations.withResults(flow, session.answers, flow.screen(session.screenId))),
        flowId: flow.id,
        variantId: flow.variantId,
      ),
    );
  }

  void permissionAnswered(String type, {required bool granted, required String from}) {
    final now = _shown;
    if (now == null || _isDisposed) return;
    client.track('permission_responded', now.flow, screenId: from, properties: {'type': type, 'result': granted ? 'granted' : 'denied'});
    next(from);
  }

  void dismissed() {
    final now = _shown;
    if (now == null) return;
    client.track('flow_dismissed', now.flow, screenId: now.session.screenId);
    unawaited(client.flush());
  }

  @override
  void dispose() {
    _isDisposed = true;
    super.dispose();
  }
}
