import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';

import 'flow.dart';
import 'flow_format.dart';
import 'json.dart';
import 'storage.dart';
import 'transport.dart';

/// How to reach Kopees.
class KopeesConfiguration {
  /// All of it is optional: without any of it, flows come from Kopees Cloud.
  const KopeesConfiguration({
    this.apiUrl = 'https://api.kopees.com',
    this.publishableKey,
    this.timeout = const Duration(milliseconds: 700),
    this.appVersion,
    this.storage,
    this.debug = false,
  });

  /// Your server's address. Kopees Cloud unless you host it yourself.
  final String apiUrl;

  /// Publishable key (`kp_pub_…`) from Studio → Connect app. Safe to ship: it can only read flows
  /// and send analytics. Leave it out for a self-hosted server with one workspace.
  final String? publishableKey;

  /// The longest a person waits for the network.
  final Duration timeout;

  /// Your app's version, shown in Studio and used to compare results. Flutter can't read it by itself:
  /// pass the one from `package_info_plus`, for example.
  final String? appVersion;

  /// The app's cache folder when left out.
  final KopeesStorage? storage;

  /// Print every request and decision, starting with `[Kopees]`.
  final bool debug;
}

/// Where a flow came from.
enum KopeesFlowSource {
  /// Just loaded from the server.
  network,

  /// The one saved on the phone.
  cache,

  /// The one in your app.
  fallback,
}

/// A flow, and where it came from.
class KopeesLoadedFlow {
  /// Internal.
  const KopeesLoadedFlow(this.flow, this.source, {this.status, required this.latency, this.problem});

  /// The flow to show.
  final KopeesFlow flow;

  /// Where it came from.
  final KopeesFlowSource source;

  /// The HTTP status, or null when there was no answer.
  final int? status;

  /// How long it took.
  final Duration latency;

  /// Why the newest flow wasn't used, when it wasn't.
  final String? problem;
}

/// The answer of [KopeesClient.verify].
class KopeesSetupReport {
  /// Internal.
  const KopeesSetupReport({required this.ok, this.status, required this.latency, required this.message});

  /// Whether your app gets its flow.
  final bool ok;

  /// The HTTP status, or null when there was no answer.
  final int? status;

  /// How long it took.
  final Duration latency;

  /// What's wrong, or what was loaded, in one sentence.
  final String message;
}

/// [campaign] is null when the server is older than campaigns. Its value is null for no campaign.
typedef _SavedFlow = ({KopeesFlow flow, String? etag, ({String? id})? campaign});
typedef _Loaded = ({_SavedFlow? saved, KopeesFlowSource source, int? status, String? problem});

/// Loads flows and sends analytics. Never throws and never waits longer than the time limit:
/// without the network it uses the saved flow, and then the one in your app.
class KopeesClient {
  /// [userId] is the same for a person every time, so they keep the same flow in an A/B test.
  KopeesClient({required String userId, KopeesConfiguration configuration = const KopeesConfiguration()})
    : this.using(sendRequest, userId: userId, configuration: configuration);

  /// With another way to reach the server. For tests.
  @visibleForTesting
  KopeesClient.using(this._send, {required this.userId, this.configuration = const KopeesConfiguration()});

  /// The version of this package.
  static const sdkVersion = '0.3.1';
  static const _batchSize = 50;
  static const _maxUnsent = 200;

  /// The person who sees the flow.
  final String userId;

  /// How to reach Kopees.
  final KopeesConfiguration configuration;

  final Transport _send;
  late final String _baseUrl = configuration.apiUrl.replaceFirst(RegExp(r'/+$'), '');
  late final KopeesStorage? _storage = configuration.storage ?? _quietly(() => KopeesFileStorage(cacheFolder('kopees')));

  // No personal data: the versions of the SDK, the system and the app.
  late final Map<String, String> _headers = {
    'X-Kopees-SDK': 'flutter/$sdkVersion',
    'X-Kopees-Platform': _platform,
    if (configuration.appVersion case final version?) 'X-Kopees-App-Version': _plain(version),
    if (configuration.publishableKey case final key?) 'X-API-Key': _plain(key),
  };

  /// iOS says its version. Android only gives the name of a build, which says little.
  static String get _platform {
    final version = Platform.isIOS ? RegExp(r'\d+(\.\d+)*').stringMatch(Platform.operatingSystemVersion) : null;
    return version == null ? Platform.operatingSystem : '${Platform.operatingSystem} $version';
  }

  /// Headers take plain characters only; others would make the request fail.
  static String _plain(String text) => text.replaceAll(RegExp('[^ -~]'), '');

  static T? _quietly<T>(T Function() work) {
    try {
      return work();
    } catch (_) {
      return null;
    }
  }

  /// Loads in progress, so asking twice at once sends one request.
  final Map<String, Future<_Loaded>> _loading = {};

  /// Which campaign each placement's flow came from, so events can say it. Missing when the server didn't say.
  final Map<String, ({String variant, String? campaign})> _campaigns = {};
  final List<Object?> _queue = [];
  bool _isSending = false;

  /// Someone asked to send while a batch was on its way.
  bool _sendAgain = false;

  // Loading

  /// The flow of a placement, or [fallback].
  Future<KopeesLoadedFlow> loadFlow(String placement, {required KopeesFlow fallback}) async {
    final watch = Stopwatch()..start();
    final loaded = await (_loading[placement] ??= _fetchOrRead(placement).whenComplete(() {
      // Not returned: the load would wait for itself.
      _loading.remove(placement)?.ignore();
    }));
    final result = KopeesLoadedFlow(
      loaded.saved?.flow ?? fallback,
      loaded.source,
      status: loaded.status,
      latency: watch.elapsed,
      problem: loaded.problem,
    );
    // No campaign chose the flow in the app.
    final campaign = loaded.saved == null ? (id: null) : loaded.saved!.campaign;
    if (campaign == null) {
      _campaigns.remove(placement);
    } else {
      _campaigns[placement] = (variant: result.flow.variantId, campaign: campaign.id);
    }
    final took = '${result.latency.inMilliseconds} ms';
    final version = 'v${result.flow.version}';
    if (loaded.source == KopeesFlowSource.network) {
      _log('Loaded "$placement" $version (variant ${result.flow.variantId}) from $_baseUrl in $took.');
    } else if (loaded.source == KopeesFlowSource.fallback) {
      _warn('${loaded.problem} Showing the flow in the app.');
    } else if (loaded.problem == null) {
      _log('"$placement" is up to date ($took): showing saved $version.');
    } else {
      _warn('${loaded.problem} Showing the saved flow.');
    }
    return result;
  }

  Future<_Loaded> _fetchOrRead(String placement) async {
    final watch = Stopwatch()..start();
    final timeout = configuration.timeout;
    Duration left(Duration of) => _longer(const Duration(milliseconds: 5), of - watch.elapsed);
    final reading = _readSaved(placement);
    // Slow storage gets half the time. The request then goes out without it, and a copy that
    // arrives later can still replace a failed request.
    final early = await _before(reading, left(timeout ~/ 2));
    final _Loaded loaded =
        await _before(_fetch(placement, early, left(timeout)), left(timeout)) ??
        (
          saved: null,
          source: KopeesFlowSource.fallback,
          status: null,
          problem:
              'No answer from $_baseUrl within ${timeout.inMilliseconds} ms. '
              'On a phone, apiUrl must be reachable from the device (not localhost).',
        );
    if (loaded.saved != null) return loaded;
    final saved = await _before(reading, left(timeout));
    if (saved == null) return loaded;
    return (saved: saved, source: KopeesFlowSource.cache, status: loaded.status, problem: loaded.problem);
  }

  static Duration _longer(Duration a, Duration b) => a > b ? a : b;

  /// Null when the time is up first. The work itself goes on.
  static Future<T?> _before<T>(Future<T?> work, Duration time) => work.then<T?>((value) => value).timeout(time, onTimeout: () => null);

  Future<_Loaded> _fetch(String placement, _SavedFlow? saved, Duration timeout) async {
    _Loaded failed(int? status, String problem) => (saved: null, source: KopeesFlowSource.fallback, status: status, problem: problem);
    final FlowAnswer answer;
    try {
      answer = await _send(_flowRequest(placement, timeout, etag: saved?.etag));
    } on TimeoutException {
      return failed(null, 'No answer from $_baseUrl in time. On a phone, apiUrl must be reachable from the device (not localhost).');
    } catch (problem) {
      return failed(null, "Couldn't reach $_baseUrl: $problem");
    }
    if (answer.status == 304 && saved != null) return (saved: saved, source: KopeesFlowSource.cache, status: 304, problem: null);
    if (!_isOk(answer.status)) return failed(answer.status, _explain(answer.status, placement));
    final fresh = _read(answer.body, answer.etag);
    if (fresh == null) return failed(answer.status, "The server sent a flow that isn't valid.");
    // Not awaited: the person shouldn't wait for the phone to save it.
    unawaited(_save(fresh, placement));
    return (saved: fresh, source: KopeesFlowSource.network, status: answer.status, problem: null);
  }

  static bool _isOk(int status) => status >= 200 && status < 300;

  /// Null when it isn't a valid flow.
  static _SavedFlow? _read(String? json, String? etag) => _quietly(() {
    final body = jsonDecode(json!) as Object?;
    final campaign = body['campaignId'];
    final says = body.fields.containsKey('campaignId') && campaign is String?;
    return (flow: KopeesFlow.checked(body['flow']), etag: etag ?? body.text('etag'), campaign: says ? (id: campaign) : null);
  });

  FlowRequest _flowRequest(String placement, Duration timeout, {String? etag}) => FlowRequest(
    '$_baseUrl/v1/flows/${Uri.encodeComponent(placement)}'
    '?userId=${Uri.encodeComponent(userId)}&schemaVersion=${FlowFormat.shared.version}',
    {..._headers, 'If-None-Match': ?etag},
    timeout: timeout,
  );

  /// Explains an HTTP error in one sentence.
  String _explain(int status, String placement) => switch (status) {
    401 => 'The publishable key was refused (401). Copy it again from Studio → Connect app.',
    403 => 'This key may not read flows (403). Use a publishable key (kp_pub_…).',
    404 => 'Placement "$placement" isn\'t published at $_baseUrl. Publish it in Studio, or check the placement\'s name.',
    426 => 'The published flow needs a newer SDK (426). Update the kopees package.',
    _ => 'The flow request failed with HTTP $status.',
  };

  // Saved copy. Storage can be the app's own, so whatever it throws stays here.

  /// The server and the key are part of the name, so an app that changes them doesn't show the old one's flow.
  String _storageKey(String placement) => 'flow-$placement-${fingerprint('$_baseUrl|${configuration.publishableKey ?? ''}')}';

  Future<_SavedFlow?> _readSaved(String placement) async {
    try {
      return _read(await _storage?.read(_storageKey(placement)), null);
    } catch (_) {
      return null;
    }
  }

  Future<void> _save(_SavedFlow saved, String placement) async {
    try {
      final entry = {'flow': saved.flow.json, 'etag': ?saved.etag, if (saved.campaign case final campaign?) 'campaignId': campaign.id};
      await _storage?.write(_storageKey(placement), jsonEncode(entry));
    } catch (problem) {
      _log("Couldn't save the flow: $problem");
    }
  }

  // Analytics

  /// Internal: the SDK sends its own events.
  void track(String event, KopeesFlow flow, {String? screenId, Map<String, Object?> properties = const {}}) {
    final from = _campaigns[flow.placement];
    _queue.add({
      'event': event,
      'flowId': flow.id,
      'variantId': flow.variantId,
      'flowVersion': flow.version,
      'placement': flow.placement,
      'userId': userId,
      'timestamp': DateTime.now().millisecondsSinceEpoch,
      'screenId': ?screenId,
      if (properties.isNotEmpty) 'properties': properties,
      if (from != null && from.variant == flow.variantId) 'campaignId': from.campaign,
    });
    if (_queue.length > _maxUnsent) _queue.removeRange(0, _queue.length - _maxUnsent);
    // A start goes out at once: people who leave early may close the app before anything else is sent.
    if (_queue.length >= 5 || event == 'flow_started' || event == 'flow_completed') unawaited(flush());
  }

  /// Sends the events that are waiting. This happens by itself: when a flow starts and ends, and after a few events in between.
  Future<void> flush() async {
    // One at a time, so events that have to wait stay in order.
    if (_isSending) {
      _sendAgain = true;
      return;
    }
    _isSending = true;
    try {
      while (_queue.isNotEmpty) {
        final batch = _queue.sublist(0, math.min(_batchSize, _queue.length));
        _queue.removeRange(0, batch.length);
        if (await _sendBatch(batch)) {
          // Offline, or the server has a problem: keep the newest ones, for the next time.
          _queue.insertAll(0, batch.skip(math.max(0, batch.length + _queue.length - _maxUnsent)));
          break;
        }
        if (batch.length < _batchSize && !_sendAgain) break;
        _sendAgain = false;
      }
    } finally {
      _isSending = false;
      _sendAgain = false;
    }
  }

  /// Whether the events should be sent again later.
  Future<bool> _sendBatch(List<Object?> batch) async {
    final int status;
    try {
      final body = jsonEncode({'events': batch});
      const timeout = Duration(seconds: 15);
      final headers = {..._headers, 'Content-Type': 'application/json'};
      status = (await _send(FlowRequest('$_baseUrl/v1/events', headers, body: body, timeout: timeout))).status;
    } catch (_) {
      _log("Couldn't send ${batch.length} analytics event(s); trying again later.");
      return true;
    }
    if (status == 429 || status >= 500) {
      _log("Couldn't send ${batch.length} analytics event(s) (HTTP $status); trying again later.");
      return true;
    }
    if (_isOk(status)) {
      _log('Sent ${batch.length} analytics event(s).');
    } else {
      _warn('Analytics were refused with HTTP $status.');
    }
    return false;
  }

  // Checking the setup

  /// Asks the server for a placement and prints one line about it. Studio → Connect app shows it too.
  Future<KopeesSetupReport> verify(String placement) async {
    final watch = Stopwatch()..start();
    KopeesSetupReport report(bool ok, int? status, String message) {
      debugPrint('[Kopees] ${ok ? '✓' : '✗'} $message');
      return KopeesSetupReport(ok: ok, status: status, latency: watch.elapsed, message: message);
    }

    final FlowAnswer answer;
    try {
      answer = await _send(_flowRequest(placement, _longer(configuration.timeout, const Duration(seconds: 5))));
    } catch (problem) {
      return report(false, null, "Couldn't reach $_baseUrl: $problem");
    }
    if (!_isOk(answer.status)) return report(false, answer.status, _explain(answer.status, placement));
    final flow = _read(answer.body, null)?.flow;
    if (flow == null) return report(false, answer.status, "The server sent a flow that isn't valid.");
    final from = '"$placement" v${flow.version} (variant ${flow.variantId}) from $_baseUrl in ${watch.elapsedMilliseconds} ms';
    return report(true, answer.status, 'Kopees is set up: $from.');
  }

  void _log(String message) {
    if (configuration.debug) debugPrint('[Kopees] $message');
  }

  /// Problems with the setup: also shown while you develop the app.
  void _warn(String message) {
    if (configuration.debug || kDebugMode) debugPrint('[Kopees] ⚠️ $message');
  }
}
