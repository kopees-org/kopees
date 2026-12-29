import 'dart:async';
import 'dart:convert';

import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kopees/kopees.dart';
import 'package:kopees/src/json.dart';

import 'fixtures.dart';

class MemoryStorage implements KopeesStorage {
  final saved = <String, String>{};

  @override
  Future<String?> read(String key) async => saved[key];

  @override
  Future<void> write(String key, String value) async => saved[key] = value;
}

const screenDefaults = {'name': 'Screen', 'type': 'custom', 'showProgress': false, 'showBack': true};

/// A flow with the given screens.
KopeesFlow flowOf(List<Map<String, Object?>> screens) {
  final demo = fixtureFlows()['demo'].fields;
  return KopeesFlow.fromJson(
    jsonEncode({
      ...demo,
      'entryScreenId': screens.first['id'],
      'screens': [
        for (final screen in screens) {...screenDefaults, ...screen},
      ],
    }),
  );
}

Map<String, Object?> heading(String id, String text, [Map<String, Object?> layout = const {}]) => {
  'id': id,
  'type': 'heading',
  'text': text,
  'layout': layout,
};

void main() {
  KopeesResult? result;
  setUp(() => result = null);

  Future<void> open(
    WidgetTester tester,
    KopeesFlow flow, {
    KopeesOptions options = const KopeesOptions(),
    Size size = const Size(390, 844),
  }) async {
    tester.view
      ..physicalSize = size * 2
      ..devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      Localizations(
        locale: const Locale('en'),
        delegates: const [DefaultWidgetsLocalizations.delegate],
        child: MediaQuery.fromView(
          view: tester.view,
          child: DefaultTextEditingShortcuts(
            child: Overlay.wrap(
              // Nothing is served in a test, so the flow in the app is shown.
              child: KopeesOnboarding(
                key: UniqueKey(),
                placement: 'test',
                userId: 'someone',
                fallback: flow,
                configuration: KopeesConfiguration(storage: MemoryStorage()),
                options: options,
                onComplete: (each) => result = each,
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pump(const Duration(seconds: 1));
    await tester.pump(const Duration(seconds: 1));
  }

  Future<void> tap(WidgetTester tester, Finder what) async {
    await tester.tap(what);
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
  }

  /// Ends the timers of analytics and motion.
  Future<void> close(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(minutes: 1));
  }

  Finder text(String text) => find.text(text, findRichText: true);

  group('every template screen is drawn', () {
    for (final (name, size, scale, dark) in [
      ('on a phone', const Size(390, 844), 1.0, false),
      ('on a small phone with big text', const Size(320, 568), 2.0, true),
      ('on a phone on its side', const Size(844, 390), 1.3, false),
    ]) {
      testWidgets(name, (tester) async {
        tester.platformDispatcher
          ..textScaleFactorTestValue = scale
          ..platformBrightnessTestValue = dark ? Brightness.dark : Brightness.light;
        addTearDown(tester.platformDispatcher.clearAllTestValues);
        var seen = 0;
        for (final flow in fixtureFlows().values) {
          for (final screen in flow.list('screens')) {
            await open(tester, KopeesFlow.fromJson(jsonEncode({...flow.fields, 'entryScreenId': screen['id']})), size: size);
            expect(tester.takeException(), isNull, reason: '${flow['name']} ${screen['id']}');
            seen++;
          }
        }
        expect(seen, greaterThan(90));
        await close(tester);
      });
    }
  });

  testWidgets('a flow from start to end', (tester) async {
    final flow = flowOf([
      {
        'id': 'one',
        'blocks': [
          {
            'id': 'quiz',
            'type': 'quiz_single',
            'question': 'Which?',
            'answerKey': 'which',
            'autoAdvance': false,
            'options': [
              {'id': 'a', 'label': 'Apples'},
              {'id': 'b', 'label': 'Pears'},
            ],
          },
        ],
        'validation': {
          'requiredAnswerKeys': ['which'],
        },
      },
      {
        'id': 'two',
        'blocks': [
          heading('h', 'You picked {{answers.which.label}}'),
          {'id': 'name', 'type': 'text_input', 'label': 'Your name', 'placeholder': 'Name', 'answerKey': 'name'},
        ],
      },
    ]);
    await open(tester, flow);
    // Nothing is picked yet, so the button waits.
    await tap(tester, text('Continue'));
    expect(text('Which?'), findsOneWidget);
    await tap(tester, text('Pears'));
    await tap(tester, text('Continue'));
    expect(text('You picked Pears'), findsOneWidget);

    await tester.enterText(find.byType(EditableText), 'Sam');
    await tester.pump();
    await tap(tester, find.bySemanticsLabel('Back'));
    expect(text('Which?'), findsOneWidget);
    await tap(tester, text('Continue'));
    expect(tester.widget<EditableText>(find.byType(EditableText)).controller.text, 'Sam');
    await tap(tester, text('Continue'));
    expect(result?.answers, {'which': 'b', 'name': 'Sam'});
    await close(tester);
  });

  testWidgets("Android's back button goes to the screen before", (tester) async {
    await open(
      tester,
      flowOf([
        {
          'id': 'one',
          'blocks': [heading('h', 'First')],
        },
        {
          'id': 'two',
          'blocks': [heading('h', 'Second')],
        },
      ]),
    );
    PopScope<Object?> scope() => tester.widget(find.byWidgetPredicate((each) => each is PopScope));
    expect(scope().canPop, isTrue);
    await tap(tester, text('Continue'));
    expect(scope().canPop, isFalse);
    scope().onPopInvokedWithResult!(false, null);
    await tester.pump();
    expect(text('First'), findsOneWidget);
    await close(tester);
  });

  testWidgets('an element moved out of its place can still be tapped', (tester) async {
    Object? opened;
    await open(
      tester,
      flowOf([
        {
          'id': 'one',
          'contentAlign': 'top',
          'blocks': [
            {
              'id': 'link',
              'type': 'button',
              'label': 'Open',
              'action': 'open_url',
              'url': 'https://example.com/',
              'layout': {'offsetX': -150, 'offsetY': 300, 'widthMode': 'hug'},
            },
            {
              'id': 'mode',
              'type': 'button',
              'slot': 'footer',
              'label': 'Dark',
              'action': 'set_dark_mode',
              'layout': {'offsetY': -200},
            },
          ],
        },
      ]),
      options: KopeesOptions(openUrl: (url) async => opened = url, onColorModeChange: (mode) => opened = mode),
    );
    await tap(tester, text('Open'));
    expect(opened, Uri.parse('https://example.com/'));
    await tap(tester, text('Dark'));
    expect(opened, KopeesColorMode.dark);
    await close(tester);
  });

  testWidgets('a tap moves other things, then opens the next screen', (tester) async {
    final handle = tester.ensureSemantics();
    final screens = [
      {
        'id': 'one',
        'blocks': [heading('sky', 'Sunset'), heading('sun', 'Sun')],
        'interactions': [
          {
            'id': 'set',
            'tapId': 'sky',
            'steps': [
              {'kind': 'block', 'id': 'sun', 'y': 25, 'durationMs': 2000, 'easing': 'linear'},
              {'kind': 'cta', 'opacity': 0, 'withPrevious': true},
              {'kind': 'moon', 'id': 'from the future', 'y': 3},
            ],
            'then': 'screen',
            'screenId': 'three',
          },
        ],
      },
      {
        'id': 'two',
        'blocks': [heading('b', 'Second')],
      },
      {
        'id': 'three',
        'blocks': [heading('c', 'Night')],
      },
    ];
    await open(tester, flowOf(screens));
    final before = tester.getCenter(text('Sun'));
    // As in the test of labels below: `isSemantics` is too new for Flutter 3.35.
    // ignore: deprecated_member_use
    expect(tester.getSemantics(text('Sunset')), containsSemantics(isButton: true, hasTapAction: true));
    await tester.tap(text('Sunset'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(tester.getCenter(text('Sun')).dy - before.dy, closeTo(844 * 0.125, 2));
    // A second tap doesn't start it over.
    await tester.tap(text('Sunset'));
    await tester.pump(const Duration(milliseconds: 900));
    expect(tester.getCenter(text('Sun')).dy - before.dy, closeTo(844 * 0.2375, 2));
    await tester.pump(const Duration(milliseconds: 600));
    await tester.pump(const Duration(seconds: 1));
    expect(text('Night'), findsOneWidget);
    await close(tester);
    handle.dispose();
  });

  testWidgets('shaking starts an interaction, and tilting moves things', (tester) async {
    final phone = StreamController<(double, double, double)>.broadcast(sync: true);
    await open(
      tester,
      flowOf([
        {
          'id': 'one',
          'blocks': [heading('a', 'First')],
          'decor': {
            'motion': 'still',
            'items': [
              {'id': 'sun', 'sticker': '☀️', 'x': 50, 'y': 20, 'size': 40, 'tilt': 10},
            ],
          },
          'interactions': [
            {'id': 'shake', 'on': 'shake', 'then': 'next', 'steps': <Object>[]},
          ],
        },
        {
          'id': 'two',
          'blocks': [heading('b', 'Second')],
        },
      ]),
      options: KopeesOptions(accelerometer: () => phone.stream),
    );
    await tester.pump(const Duration(seconds: 1));
    final before = tester.getCenter(text('☀️'));
    phone.add((0, 9.8, 0));
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 150)));
    phone.add((-9.8, 0, 0));
    await tester.pump();
    expect(tester.getCenter(text('☀️')).dx - before.dx, closeTo(39, 1));
    for (var i = 0; i < 3; i++) {
      phone.add((30, 9.8, 0));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 100)));
    }
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(text('Second'), findsOneWidget);
    expect(phone.hasListener, isFalse);
    await close(tester);
    await phone.close();
  });

  testWidgets('sounds start with their interaction, and loops end with the screen', (tester) async {
    final heard = <String>[];
    await open(
      tester,
      flowOf([
        {
          'id': 'one',
          'blocks': [heading('a', 'First')],
          'interactions': [
            {
              'id': 'rain',
              'on': 'open',
              'steps': <Object>[],
              'sound': {'source': 'rain', 'volume': 30, 'loop': true},
            },
            {
              'id': 'pop',
              'tapId': 'a',
              'then': 'next',
              'steps': <Object>[],
              'sound': {'source': 'https://example.com/pop.mp3', 'delayMs': 200},
            },
          ],
        },
        {
          'id': 'two',
          'blocks': [heading('b', 'Second')],
        },
      ]),
      options: KopeesOptions(
        playSound: (sound) {
          final name = sound.url.split('/').last;
          heard.add('$name ${sound.volume} ${sound.loop}');
          return () => heard.add('$name stops');
        },
      ),
    );
    expect(heard, ['rain.m4a 0.3 true']);
    await tester.tap(text('First'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(heard.last, 'rain.m4a stops');
    await tester.pump(const Duration(milliseconds: 200));
    expect(heard.last, 'pop.mp3 1.0 false');
    await close(tester);
    expect(heard, hasLength(3));
  });

  testWidgets('a swipe, a long press and an answer start their interactions', (tester) async {
    await open(
      tester,
      flowOf([
        {
          'id': 'one',
          'blocks': [heading('a', 'First')],
          'interactions': [
            {'id': 'up', 'on': 'swipe', 'direction': 'up', 'then': 'next', 'steps': <Object>[]},
          ],
        },
        {
          'id': 'two',
          'blocks': [heading('b', 'Second')],
          'interactions': [
            {'id': 'hold', 'on': 'hold', 'tapId': 'b', 'then': 'next', 'steps': <Object>[]},
          ],
        },
        {
          'id': 'three',
          'blocks': [
            {
              'id': 'q',
              'type': 'quiz_single',
              'answerKey': 'q',
              'options': [
                {'id': 'x', 'label': 'Ex'},
                {'id': 'y', 'label': 'Why'},
              ],
            },
          ],
          'interactions': [
            {'id': 'why', 'on': 'answer', 'tapId': 'q', 'value': 'y', 'then': 'next', 'steps': <Object>[]},
          ],
        },
        {
          'id': 'four',
          'blocks': [heading('d', 'Fourth')],
        },
      ]),
    );
    Future<void> settle() async {
      for (var i = 0; i < 4; i++) {
        await tester.pump(const Duration(milliseconds: 400));
      }
    }

    await tester.drag(text('First'), const Offset(0, 90));
    await settle();
    expect(text('First'), findsOneWidget, reason: 'the other way does nothing');
    await tester.drag(text('First'), const Offset(0, -90));
    await settle();
    expect(text('Second'), findsOneWidget);
    await tester.tap(text('Second'));
    await settle();
    expect(text('Second'), findsOneWidget, reason: 'a tap is not a long press');
    await tester.longPress(text('Second'));
    await settle();
    await tester.tap(text('Ex'));
    await settle();
    expect(text('Why'), findsOneWidget, reason: 'another answer does nothing');
    await tester.tap(text('Why'));
    await settle();
    expect(text('Fourth'), findsOneWidget);
    await close(tester);
  });

  testWidgets('a tap reaches a title behind another element', (tester) async {
    await open(
      tester,
      flowOf([
        {
          'id': 'one',
          'blocks': [
            heading('title', 'Behind'),
            heading('front', 'In front', {'offsetY': -40}),
          ],
          'interactions': [
            {'id': 'go', 'tapId': 'title', 'then': 'next', 'steps': <Object>[]},
          ],
        },
        {
          'id': 'two',
          'blocks': [heading('b', 'Second')],
        },
      ]),
    );
    expect(tester.getRect(text('In front')).overlaps(tester.getRect(text('Behind'))), isTrue);
    await tester.tapAt(tester.getRect(text('In front')).intersect(tester.getRect(text('Behind'))).center);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(seconds: 1));
    expect(text('Second'), findsOneWidget);
    await close(tester);
  });

  testWidgets('the main button and a sticker play first, and an opening hides things from the first frame', (tester) async {
    await open(
      tester,
      flowOf([
        {
          'id': 'one',
          'blocks': [heading('a', 'First')],
          'decor': {
            'items': [
              {'id': 'star', 'sticker': 'star', 'x': 50, 'y': 20, 'size': 60},
            ],
          },
          'interactions': [
            {
              'id': 'go',
              'on': 'cta',
              'steps': [
                {'kind': 'sticker', 'id': 'star', 'rotate': 360, 'durationMs': 1000},
              ],
            },
          ],
        },
        {
          'id': 'two',
          'blocks': [heading('b', 'Second')],
          'decor': {
            'items': [
              {'id': 'star', 'sticker': 'star', 'x': 50, 'y': 20, 'size': 60},
            ],
          },
          'interactions': [
            {
              'id': 'in',
              'on': 'open',
              'steps': [
                {'kind': 'block', 'id': 'b', 'opacity': 0, 'durationMs': 0},
                {'kind': 'block', 'id': 'b', 'opacity': 100, 'delayMs': 500},
              ],
            },
            {'id': 'star', 'tapId': 'star', 'label': 'Wish', 'then': 'next', 'steps': <Object>[]},
          ],
        },
        {
          'id': 'three',
          'blocks': [heading('c', 'Third')],
        },
      ]),
    );
    await tester.tap(text('Continue'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(text('First'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 600));
    await tester.pump();
    expect(text('Second'), findsOneWidget);
    double seen() => tester
        .widgetList<Opacity>(find.ancestor(of: text('Second'), matching: find.byType(Opacity)))
        .fold(1, (all, each) => all * each.opacity);
    expect(seen(), 0);
    await tester.pump(const Duration(seconds: 2));
    expect(seen(), 1);
    await tester.tapAt(const Offset(195, 844 * 0.2));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(seconds: 1));
    expect(text('Third'), findsOneWidget);
    await close(tester);
  });

  testWidgets('asks for a permission once, and goes on', (tester) async {
    final asked = <KopeesPermission>[];
    final flow = flowOf([
      {
        'id': 'ask',
        'hideCta': true,
        'blocks': [
          {
            'id': 'p',
            'type': 'permission',
            'title': 'Stay close',
            'permissionType': 'push',
            'allowLabel': 'Yes please',
            'skipLabel': 'Later',
          },
        ],
      },
      {
        'id': 'end',
        'blocks': [heading('h', 'Thanks')],
      },
    ]);
    await open(
      tester,
      flow,
      options: KopeesOptions(
        requestPermission: (permission) async {
          asked.add(permission);
          await Future<void>.delayed(const Duration(milliseconds: 300));
          return true;
        },
      ),
    );
    await tester.tap(text('Yes please'));
    await tester.tap(text('Yes please'));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump();
    expect(asked, [KopeesPermission.push]);
    expect(text('Thanks'), findsOneWidget);
    await close(tester);
  });

  testWidgets("an app's own screen gets answers and goes on", (tester) async {
    final flow = flowOf([
      {
        'id': 'own',
        'hideCta': true,
        'blocks': [
          {
            'id': 'c',
            'type': 'custom',
            'componentName': 'Mine',
            'props': {'title': 'Hello'},
          },
          {'id': 'x', 'type': 'custom', 'componentName': 'Unknown', 'props': <String, Object?>{}},
        ],
      },
      {
        'id': 'end',
        'blocks': [heading('h', 'Got {{answers.own}}')],
      },
    ]);
    await open(
      tester,
      flow,
      options: KopeesOptions(
        customScreens: {
          'Mine': (_, screen) => GestureDetector(
            onTap: () {
              screen.setAnswer('own', 3);
              screen.next();
            },
            child: Text('${screen.props['title']}'),
          ),
        },
      ),
    );
    await tap(tester, text('Hello'));
    expect(text('Got 3'), findsOneWidget);
    await close(tester);
  });

  testWidgets('a number is picked by hand and by a screen reader', (tester) async {
    final handle = tester.ensureSemantics();
    final flow = flowOf([
      {
        'id': 'one',
        'blocks': [
          {
            'id': 'n',
            'type': 'text_input',
            'label': 'Weight',
            'answerKey': 'kg',
            'picker': {'style': 'ruler', 'min': 40, 'max': 160, 'step': 1, 'initial': 70, 'unit': 'kg'},
          },
        ],
      },
    ]);
    await open(tester, flow);
    expect(text('70'), findsOneWidget);
    final ruler = find.byWidgetPredicate((each) => each is GestureDetector && each.onHorizontalDragDown != null);
    await tester.timedDrag(ruler, const Offset(-100, 0), const Duration(seconds: 1));
    await tester.pumpAndSettle();
    final shown = [for (final each in tester.widgetList<RichText>(find.byType(RichText))) ?int.tryParse(each.text.toPlainText())].single;
    expect(shown, inInclusiveRange(78, 84));

    final node = tester.getSemantics(find.bySemanticsLabel('Weight').last);
    expect((node.value, node.increasedValue, node.decreasedValue), ('$shown kg', '${shown + 1} kg', '${shown - 1} kg'));
    tester.binding.performSemanticsAction(
      SemanticsActionEvent(type: SemanticsAction.increase, nodeId: node.id, viewId: tester.view.viewId),
    );
    await tester.pumpAndSettle();
    expect(text('${shown + 1}'), findsOneWidget);
    await tap(tester, text('Continue'));
    expect(result?.answers, {'kg': shown + 1});
    await close(tester);
    handle.dispose();
  });

  testWidgets('screen readers hear buttons, headings and picked options', (tester) async {
    final handle = tester.ensureSemantics();
    await open(
      tester,
      flowOf([
        {
          'id': 'one',
          'blocks': [
            heading('h', 'Hello'),
            {
              'id': 'q',
              'type': 'quiz_multi',
              'question': 'Which?',
              'answerKey': 'which',
              'options': [
                {'id': 'a', 'label': 'Apples', 'subtitle': 'Red'},
                {'id': 'b', 'label': 'Pears'},
              ],
            },
          ],
        },
      ]),
    );
    expect(tester.getSemantics(find.bySemanticsLabel('Hello')), matchesSemantics(label: 'Hello', isHeader: true));
    await tap(tester, text('Apples'));
    // Flutter 3.35, the oldest version this supports, doesn't have `isSemantics` yet.
    // ignore: deprecated_member_use
    const contains = containsSemantics;
    expect(
      tester.getSemantics(find.bySemanticsLabel('Apples, Red')),
      contains(isButton: true, isSelected: true, hasTapAction: true, label: 'Apples, Red'),
    );
    expect(tester.getSemantics(find.bySemanticsLabel('Pears')), contains(isButton: true, isSelected: false));
    await close(tester);
    handle.dispose();
  });

  testWidgets('nothing keeps moving when animations are off', (tester) async {
    tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(disableAnimations: true, reduceMotion: true);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    for (final flow in fixtureFlows().values) {
      await open(tester, KopeesFlow.fromJson(jsonEncode(flow)));
      await tester.pump(const Duration(seconds: 1));
      expect(tester.binding.hasScheduledFrame, isFalse, reason: flow.text('name'));
    }
    await close(tester);
  });

  group('motion', () {
    Map<String, Object?> screen(Map<String, Object?> media) => {
      'id': 'a',
      'blocks': [
        {'id': 'm', 'type': 'media', 'media': media},
      ],
    };
    final video = flowOf([
      screen({
        'kind': 'image_url',
        'url': 'https://example.com/still.webp',
        'video': {'url': 'https://example.com/clip.mp4'},
      }),
    ]);
    final wave = flowOf([
      screen({'kind': 'lottie_url', 'url': 'https://example.com/wave.json', 'stillUrl': 'https://example.com/wave.webp'}),
    ]);

    /// Loading a picture is real work, which a test only does when asked.
    Future<void> load(WidgetTester tester) async {
      for (var i = 0; i < 5; i++) {
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 40)));
        await tester.pump();
      }
    }

    testWidgets('a video shows once it plays', (tester) async {
      KopeesVideo? asked;
      Widget player(BuildContext context, KopeesVideo video) {
        asked = video;
        return const SizedBox.expand(key: Key('player'));
      }

      await open(tester, video, options: KopeesOptions(video: player));
      expect(asked, isNull, reason: 'the picture comes first');
      await load(tester);
      expect(asked?.url, 'https://example.com/clip.mp4');
      expect(asked?.loop, isTrue);
      double opacity() =>
          tester.widget<Opacity>(find.ancestor(of: find.byKey(const Key('player')), matching: find.byType(Opacity)).first).opacity;
      expect(opacity(), 0);
      asked!.onReady();
      await tester.pump();
      expect(opacity(), 1);
    });

    testWidgets('nothing plays when animations are off', (tester) async {
      tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(reduceMotion: true);
      addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
      var asked = 0;
      final options = KopeesOptions(
        video: (_, _) {
          asked++;
          return const SizedBox();
        },
        lottie: (_, _) {
          asked++;
          return const SizedBox();
        },
      );
      for (final flow in [video, wave]) {
        await open(tester, flow, options: options);
        await load(tester);
      }
      expect(asked, 0);
    });

    testWidgets('an animation that cannot be loaded leaves its still picture', (tester) async {
      var asked = 0;
      await open(
        tester,
        wave,
        options: KopeesOptions(
          lottie: (_, _) {
            asked++;
            return const SizedBox();
          },
        ),
      );
      await load(tester);
      expect(asked, 0);
      expect(find.byType(Image), findsOneWidget);
    });
  });

  testWidgets('pasting works in a text field', (tester) async {
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      SystemChannels.platform,
      (call) async => switch (call.method) {
        'Clipboard.getData' => {'text': 'Pasted'},
        'Clipboard.hasStrings' => {'value': true},
        _ => null,
      },
    );
    await open(
      tester,
      flowOf([
        {
          'id': 'one',
          'blocks': [
            {'id': 'name', 'type': 'text_input', 'label': 'Your name', 'placeholder': 'Name', 'answerKey': 'name'},
          ],
        },
      ]),
    );
    await tester.longPress(find.byType(EditableText));
    await tester.pump(const Duration(milliseconds: 500));
    await tap(tester, text('Paste'));
    await tap(tester, text('Continue'));
    expect(result?.answers, {'name': 'Pasted'});
    await close(tester);
  });
}
