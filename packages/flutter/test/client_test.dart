import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:kopees/src/client.dart';
import 'package:kopees/src/flow.dart';
import 'package:kopees/src/flow_run.dart';
import 'package:kopees/src/json.dart';
import 'package:kopees/src/storage.dart';
import 'package:kopees/src/transport.dart';

import 'fixtures.dart';

/// Answers requests instead of a server.
class FakeServer {
  FutureOr<FlowAnswer> Function(FlowRequest request) _answer = (_) => const FlowAnswer(200);
  final List<FlowRequest> seen = [];

  void start(FutureOr<FlowAnswer> Function(FlowRequest request) answer) {
    _answer = answer;
    seen.clear();
  }

  Future<FlowAnswer> send(FlowRequest request) async {
    seen.add(request);
    return _answer(request);
  }

  static List<Object?> eventsOf(FlowRequest request) =>
      request.body == null ? const [] : (jsonDecode(request.body!) as Object?).list('events');
  List<Object?> get events => seen.expand(eventsOf).toList();
}

class MemoryStorage implements KopeesStorage {
  final Map<String, String> saved = {};
  Duration readDelay = Duration.zero;
  Duration writeDelay = Duration.zero;

  @override
  Future<String?> read(String key) => Future.delayed(readDelay, () => saved[key]);

  @override
  Future<void> write(String key, String value) => Future.delayed(writeDelay, () => saved[key] = value);
}

class BrokenStorage implements KopeesStorage {
  @override
  Future<String?> read(String key) => throw StateError('broken');

  @override
  Future<void> write(String key, String value) => throw StateError('broken');
}

FlowAnswer offline(FlowRequest _) => throw const SocketException('offline');

void main() {
  final server = FakeServer();
  final demo = fixtureFlows()['demo'].fields;
  KopeesFlow flow(int version, [String variant = 'a']) =>
      KopeesFlow.checked({...demo, 'version': version, 'variantId': variant, 'placement': 'main'});
  final fallback = flow(1, 'bundled');
  late KopeesStorage storage;
  setUp(() => storage = MemoryStorage());

  KopeesClient client({int timeout = 2000, String key = 'kp_pub_test', String address = 'https://kopees.test//', Transport? transport}) =>
      KopeesClient.using(
        transport ?? server.send,
        userId: 'user 1/ä',
        configuration: KopeesConfiguration(
          apiUrl: address,
          publishableKey: key,
          timeout: Duration(milliseconds: timeout),
          appVersion: '2.3.1ü',
          storage: storage,
        ),
      );

  FlowAnswer served(KopeesFlow flow, {Map<String, Object?> more = const {}, String etag = '"1"'}) =>
      FlowAnswer(200, body: jsonEncode({'flow': flow.json, ...more}), etag: etag);

  Future<void> waitFor(String what, bool Function() done) async {
    for (var i = 0; i < 300 && !done(); i++) {
      await Future<void>.delayed(const Duration(milliseconds: 10));
    }
    expect(done(), isTrue, reason: what);
  }

  bool isSaved() => (storage as MemoryStorage).saved.isNotEmpty;

  test('loads a flow and says who is asking', () async {
    server.start((_) => served(flow(7)));
    final loaded = await client().loadFlow('main page', fallback: fallback);
    expect(loaded.source, KopeesFlowSource.network);
    expect(loaded.flow.version, 7);
    expect(loaded.problem, isNull);
    final request = server.seen.single;
    expect(request.url, 'https://kopees.test/v1/flows/main%20page?userId=user%201%2F%C3%A4&schemaVersion=1');
    expect(request.headers['X-Kopees-SDK'], 'flutter/${KopeesClient.sdkVersion}');
    expect(request.headers['X-Kopees-App-Version'], '2.3.1');
    expect(request.headers['X-API-Key'], 'kp_pub_test');
    expect(request.headers['X-Kopees-Platform'], Platform.operatingSystem);
    expect(File('pubspec.yaml').readAsStringSync(), contains('\nversion: ${KopeesClient.sdkVersion}\n'));
  });

  test('uses the saved flow when nothing changed, or without a good answer', () async {
    server.start((_) => served(flow(7), etag: '"seven"'));
    await client().loadFlow('main', fallback: fallback);
    await waitFor('the flow to be saved', isSaved);

    server.start((_) => const FlowAnswer(304));
    final same = await client().loadFlow('main', fallback: fallback);
    expect(server.seen.single.headers['If-None-Match'], '"seven"');
    expect((same.source, same.flow.version, same.problem), (KopeesFlowSource.cache, 7, null));

    for (final broken in [
      offline,
      (_) => const FlowAnswer(500),
      (_) => const FlowAnswer(200, body: '{"flow":{}}'),
      (_) => const FlowAnswer(200, body: '<html>'),
      (_) => const FlowAnswer(200),
    ]) {
      server.start(broken);
      final saved = await client().loadFlow('main', fallback: fallback);
      expect((saved.source, saved.flow.version), (KopeesFlowSource.cache, 7));
      expect(saved.problem, isNotNull);
    }
    // Another workspace's key must not show this one's flow.
    server.start(offline);
    expect((await client(key: 'kp_pub_other').loadFlow('main', fallback: fallback)).source, KopeesFlowSource.fallback);
  });

  test('falls back and says why', () async {
    const reasons = {401: 'key was refused', 403: 'may not read', 404: "isn't published", 426: 'newer SDK', 500: 'HTTP 500'};
    for (final MapEntry(key: status, value: words) in reasons.entries) {
      server.start((_) => FlowAnswer(status));
      final loaded = await client().loadFlow('main', fallback: fallback);
      expect((loaded.source, loaded.flow, loaded.status), (KopeesFlowSource.fallback, fallback, status));
      expect(loaded.problem, contains(words));
    }
  });

  test('never waits longer than the time limit', () async {
    Future<FlowAnswer> slow(FlowRequest _) => Future.delayed(const Duration(seconds: 3), () => const FlowAnswer(200));
    server.start(slow);
    final watch = Stopwatch()..start();
    expect((await client(timeout: 300).loadFlow('main', fallback: fallback)).source, KopeesFlowSource.fallback);
    expect(watch.elapsedMilliseconds, lessThan(1000));

    // Storage that hangs: the request still goes out, and saving isn't waited for either.
    server.start((_) => served(flow(3)));
    storage = MemoryStorage()
      ..readDelay = const Duration(seconds: 3)
      ..writeDelay = const Duration(seconds: 3);
    watch.reset();
    expect((await client(timeout: 600).loadFlow('main', fallback: fallback)).source, KopeesFlowSource.network);
    expect(watch.elapsedMilliseconds, lessThan(1000));
  });

  test('uses a saved copy that arrives late', () async {
    server.start((_) => served(flow(9)));
    await client().loadFlow('main', fallback: fallback);
    await waitFor('the flow to be saved', isSaved);
    (storage as MemoryStorage).readDelay = const Duration(milliseconds: 800);
    server.start(offline);
    final loaded = await client(timeout: 1200).loadFlow('main', fallback: fallback);
    expect((loaded.source, loaded.flow.version), (KopeesFlowSource.cache, 9));
  });

  test('sends one request when asked twice at once', () async {
    server.start((_) => Future.delayed(const Duration(milliseconds: 100), () => served(flow(2))));
    final one = client();
    final both = await Future.wait([one.loadFlow('main', fallback: fallback), one.loadFlow('main', fallback: fallback)]);
    expect(both.map((loaded) => loaded.flow.version), [2, 2]);
    expect(server.seen, hasLength(1));
    await one.loadFlow('main', fallback: fallback);
    expect(server.seen, hasLength(2));
  });

  test('stays up with bad addresses and broken storage', () async {
    for (final address in [
      '',
      'not a url',
      'https://',
      'ht tp://x',
      'file:///etc/hosts',
      'http://localhost:1',
      'http://localhost:99999999',
    ]) {
      final loaded = await client(address: address, transport: sendRequest).loadFlow('main', fallback: fallback);
      expect(loaded.source, KopeesFlowSource.fallback, reason: address);
    }
    storage = BrokenStorage();
    server.start((_) => served(flow(5)));
    expect((await client().loadFlow('main', fallback: fallback)).flow.version, 5);
  });

  test('talks to a real server', () async {
    final real = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    addTearDown(() => real.close(force: true));
    final bodies = <String>[];
    real.listen((request) async {
      if (request.method == 'POST') bodies.add(await utf8.decodeStream(request));
      request.response.headers.set('ETag', '"real"');
      if (request.uri.path.endsWith('large')) {
        request.response.write(' ' * 6000000);
      } else if (!request.uri.path.endsWith('hangs')) {
        request.response.write(served(flow(8)).body);
      } else {
        await Future<void>.delayed(const Duration(seconds: 2));
      }
      await request.response.close();
    });
    final one = client(address: 'http://localhost:${real.port}', transport: sendRequest, timeout: 700);
    final loaded = await one.loadFlow('main', fallback: fallback);
    expect((loaded.source, loaded.flow.version, loaded.status), (KopeesFlowSource.network, 8, 200));
    await waitFor('the flow to be saved', isSaved);
    expect((storage as MemoryStorage).saved.values.single, contains(r'\"real\"'));
    expect((await one.loadFlow('large', fallback: fallback)).source, KopeesFlowSource.fallback);
    expect((await one.loadFlow('hangs', fallback: fallback)).problem, contains('No answer'));
    one.track('flow_completed', loaded.flow, properties: {'name': 'Zoë'});
    await waitFor('the event', () => bodies.isNotEmpty);
    expect(bodies.single, contains('Zoë'));
  });

  test('keeps a flow in a file', () async {
    final folder = Directory('${Directory.systemTemp.path}/kopees-test-$pid');
    addTearDown(() => folder.delete(recursive: true));
    final files = KopeesFileStorage(folder);
    expect(await files.read('flow-a/b'), isNull);
    await files.write('flow-a/b', 'one');
    await Future.wait([files.write('flow-a/b', 'zwei ä'), files.write('flow-c', 'three')]);
    expect(await files.read('flow-a/b'), 'zwei ä');
    expect(folder.listSync(), hasLength(2));
  });

  test('checks the setup', () async {
    server.start((_) => served(flow(4)));
    final good = await client().verify('main');
    expect(good.ok, isTrue);
    expect(good.message, contains('v4 (variant a)'));
    server.start((_) => const FlowAnswer(401));
    final bad = await client().verify('main');
    expect((bad.ok, bad.status), (false, 401));
  });

  group('analytics', () {
    test('say which campaign the flow came from', () async {
      for (final more in <Map<String, Object?>>[
        {'campaignId': 'camp_1'},
        {'campaignId': null},
        {},
      ]) {
        server.start((request) => request.body != null ? const FlowAnswer(200) : served(flow(1), more: more));
        final one = client();
        one.track('flow_started', (await one.loadFlow('main', fallback: fallback)).flow);
        await one.flush();
        final event = server.events.first.fields;
        expect({
          for (final MapEntry(:key, :value) in event.entries)
            if (key == 'campaignId') key: value,
        }, more);
      }
      storage = MemoryStorage();
      server.start((request) => request.body != null ? const FlowAnswer(200) : offline(request));
      final one = client();
      one.track('flow_started', (await one.loadFlow('main', fallback: fallback)).flow);
      await one.flush();
      expect(server.events.first.fields, containsPair('campaignId', null));
    });

    test('a start goes out at once, with the version of the flow', () async {
      server.start((_) => const FlowAnswer(200));
      client().track('flow_started', flow(7));
      await waitFor('the start', () => server.events.isNotEmpty);
      expect(server.events.single.fields, allOf(containsPair('event', 'flow_started'), containsPair('flowVersion', 7)));
    });

    test('a start that could not be sent goes out with the next events', () async {
      server.start(offline);
      final one = client()..track('flow_started', fallback);
      await waitFor('the first try', () => server.seen.isNotEmpty);
      server.start((_) => const FlowAnswer(200));
      one.track('screen_viewed', fallback);
      await one.flush();
      expect(server.events.map((event) => event['event']), ['flow_started', 'screen_viewed']);
    });

    test('keep the newest events while offline', () async {
      server.start(offline);
      final one = client();
      for (var i = 0; i < 230; i++) {
        one.track('screen_viewed', fallback, screenId: 's$i');
      }
      await Future<void>.delayed(const Duration(milliseconds: 100));
      server.start((_) => const FlowAnswer(200));
      await one.flush();
      expect(server.events.map((event) => event['screenId']), [for (var i = 30; i < 230; i++) 's$i']);
      expect(server.seen.every((request) => FakeServer.eventsOf(request).length <= 50), isTrue);
    });

    test('drop events the server refuses', () async {
      server.start((_) => const FlowAnswer(400));
      final one = client()..track('flow_started', fallback);
      await one.flush();
      server.start((_) => const FlowAnswer(200));
      await one.flush();
      expect(server.seen, isEmpty);
    });

    test('an event during sending is not left behind', () async {
      server.start((_) => Future.delayed(const Duration(milliseconds: 50), () => const FlowAnswer(200)));
      final one = client();
      for (var i = 0; i < 5; i++) {
        one.track('screen_viewed', fallback);
      }
      one.track('flow_completed', fallback);
      await waitFor('the last event', () => server.events.any((event) => event['event'] == 'flow_completed'));
    });
  });

  test('a slow font never holds up the flow', () async {
    server.start(offline);
    final files = [
      for (final name in ['good', 'slow', 'bad', 'broken']) {'family': name, 'weight': 700, 'url': 'https://example.com/$name.ttf'},
    ];
    final flow = KopeesFlow.checked({...fallback.json.fields, 'fonts': files});
    final run = FlowRun(
      client(timeout: 200),
      loadFont: (font) async {
        if (font.family == 'broken') throw StateError('no');
        if (font.family == 'slow') await Future<void>.delayed(const Duration(milliseconds: 600));
        return font.family != 'bad';
      },
    );
    final watch = Stopwatch()..start();
    await run.load('main', flow, const {});
    expect(watch.elapsedMilliseconds, lessThan(500));
    expect(run.shown, isNotNull);
    expect(run.fonts.map((font) => font.family), ['good']);
    await waitFor('the slow font', () => run.fonts.length == 2);
  });

  test('a run through a flow', () async {
    server.start((request) => request.body != null ? const FlowAnswer(200) : offline(request));
    final run = FlowRun(client());
    final results = <KopeesResult>[];
    run.onComplete = results.add;
    await run.load('main', fallback, {'plan': 'pro'});
    String at() => run.shown!.session.screenId;
    final first = at();
    run
      ..screenAppeared()
      ..screenAppeared()
      ..back(first)
      ..next(first)
      // The second tap of a double tap.
      ..next(first);
    expect(run.shown!.session.history, hasLength(2));
    final second = at();
    run
      ..screenAppeared()
      ..answer('age', 30, FlowInput.moving)
      ..answer('age', 31)
      ..answer('name', 'S', FlowInput.typed)
      ..answer('name', 'Sam', FlowInput.typed)
      ..back(second)
      ..screenAppeared()
      ..next(first, skipping: true);
    while (!run.shown!.session.completed) {
      run
        ..screenAppeared()
        ..next(at());
    }
    run.completeNow();
    expect(results, hasLength(1));
    expect(results.single.answers['age'], 31);
    expect(results.single.answers['name'], 'Sam');

    await waitFor('the last event', () => server.events.lastOrNull?['event'] == 'flow_completed');
    final events = server.events;
    List<Object?> of(String name) => [
      for (final event in events)
        if (event['event'] == name) event['properties'],
    ];
    expect(events.first['properties'], {'shown': 'bundled'});
    expect(of('flow_completed'), hasLength(1));
    expect(of('answer_selected'), [
      {'key': 'age', 'value': 31},
      {'key': 'name', 'typed': true},
    ]);
    final views = of('screen_viewed');
    expect([views[0]['first'], views[1]['first'], views[1]['via']], [true, false, null]);
    expect([views[2]['via'], views[2]['from'], views[3]['via']], ['back', second, 'skip']);
    expect(jsonEncode(events), isNot(contains('Sam')));
  });
}
