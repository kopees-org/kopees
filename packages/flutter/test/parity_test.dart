import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:kopees/src/calculations.dart';
import 'package:kopees/src/color_modes.dart';
import 'package:kopees/src/drawings.dart';
import 'package:kopees/src/flow.dart';
import 'package:kopees/src/flow_engine.dart';
import 'package:kopees/src/flow_images.dart';
import 'package:kopees/src/fonts.dart';
import 'package:kopees/src/interaction.dart';
import 'package:kopees/src/json.dart';
import 'package:kopees/src/motion_reader.dart';
import 'package:kopees/src/number_picker.dart';
import 'package:kopees/src/shapes.dart';

import 'fixtures.dart';

/// JSON with its keys in order, so the same value always gives the same text.
String ordered(Object? value) => switch (value) {
  final num number => jsText(number),
  final List<Object?> items => '[${items.map(ordered).join(',')}]',
  final Map<String, Object?> fields =>
    '{${[for (final key in fields.keys.toList()..sort()) '${jsonEncode(key)}:${ordered(fields[key])}'].join(',')}}',
  _ => jsonEncode(value),
};

/// FNV-1a, like `print` in scripts/native-sdk-cases.mjs.
String print(Object? value) =>
    ordered(value).codeUnits.fold(0x811c9dc5, (hash, unit) => ((hash ^ unit) * 0x01000193) & 0xffffffff).toRadixString(16);

const _gone = Object();

Object? change(Object? value, List<Object?> path, Object? to) {
  if (path.isEmpty) return to;
  final [key, ...rest] = path;
  if (value is List<Object?>) {
    final index = (key! as num).toInt();
    final next = change(value[index], rest, to);
    return <Object?>[...value.take(index), if (!identical(next, _gone)) next, ...value.skip(index + 1)];
  }
  final fields = value! as Map<String, Object?>;
  final next = change(fields[key], rest, to);
  return {...fields, key! as String: next}..removeWhere((_, field) => identical(field, _gone));
}

/// Compares this SDK with the answers `@kopees/core` gave.
void main() {
  test('reads a saved answer of the API', () {
    final json = jsonEncode(fixtureFlows()['demo']);
    expect(KopeesFlow.fromJson('{"flow":$json,"campaignId":null}'), KopeesFlow.fromJson(json));
    for (final broken in ['{"error":"Not found"}', '', '<html>', '[1,]', '{"a":01}', '[' * 100000, 'null', '1e999']) {
      expect(() => KopeesFlow.fromJson(broken), throwsFormatException);
    }
  });

  test('checks flows like core: whole ones, and thousands with one thing changed', () {
    final flows = fixtureFlows();
    var count = 0;
    for (final each in fixture('flow-cases')! as List<Object?>) {
      final key = each.text('key')!;
      final source = each['flow'] ?? flows[key];
      final flow = KopeesFlow.checked(source);
      expect(print(flow.json), each['result'], reason: key);
      for (final mode in KopeesColorMode.values) {
        final whole = {
          ...flow.json,
          'theme': ColorModes.theme(flow.json, mode),
          'screens': [for (final screen in flow.screens) ColorModes.screen(screen, mode)],
        };
        expect(print(whole), each['modes'][mode.name], reason: '$key $mode');
        expect(print(ColorModes.theme({...flow.json}..remove('themes'), mode)), each['derived'][mode.name], reason: '$key $mode');
      }
      for (final (index, images) in each.list('images').indexed) {
        final id = flow.screens[index].text('id')!;
        expect(FlowImages.upcoming(flow, id, KopeesColorMode.dark, 'https://app.example.com/'), {...images! as List<Object?>}, reason: key);
      }
      for (final broken in each.list('broken')) {
        final changed = change(source, broken.list('path'), broken.fields.containsKey('value') ? broken['value'] : _gone);
        String? result;
        try {
          result = print(KopeesFlow.checked(changed).json);
        } on Exception {
          result = null;
        }
        expect(result, broken['result'], reason: '$key $broken');
        count++;
      }
    }
    expect(count, greaterThan(2000));
  });

  test('goes through flows like core', () {
    final flows = fixtureFlows();
    for (final (index, each) in fixture('logic-cases').list('sessions').indexed) {
      final flow = KopeesFlow.checked(flows[each.text('key')]);
      var state = FlowSession.start(flow, {'plan': 'pro'});
      for (final (number, step) in each.list('steps').indexed) {
        final reason = 'session $index, step $number';
        state = state.copy(answers: {...state.answers, ...step['answers'].fields});
        expect(FlowEngine.isValid(flow.screen(state.screenId), state.answers), step.flag('valid'), reason: reason);
        state = step.flag('back') ? FlowEngine.back(state) : FlowEngine.advance(flow, state);
        expect(state.screenId, step['at'], reason: reason);
        expect(state.completed, step.flag('completed'), reason: reason);
        expect(FlowEngine.progress(flow, state), closeTo(step.number('progress')!, 1e-9), reason: reason);
        expect(print(state.answers), step['all'], reason: reason);
      }
    }
  });

  test('works out results like core', () {
    final cases = fixture('logic-cases')['calculated'];
    for (final each in cases.list('formulas')) {
      final flow = KopeesFlow.checked({
        ...cases['flow'].fields,
        'calculations': [
          {'key': 'x', 'formula': each['formula'], 'decimals': 4},
        ],
      });
      expect(Calculations.withResults(flow, cases['given'].fields)['calc.x'], each['value'], reason: each.text('formula'));
    }
    final flow = KopeesFlow.checked(cases['flow']);
    for (final each in cases.list('sets')) {
      final answers = each['answers'].fields;
      expect(Calculations.withResults(flow, answers, flow.screens.first), each['shown']);
      final state = FlowEngine.advance(flow, FlowSession.start(flow).copy(answers: answers));
      expect(state.screenId, each['at']);
      expect(state.answers, each['all']);
    }
    for (final each in cases.list('ranges')) {
      final value = each['value'];
      expect(FlowEngine.matches(each['condition'], {'age': ?value}, const {}), each.flag('result'), reason: '$each');
    }
  });

  test('starts interactions like core', () {
    final cases = fixture('logic-cases');
    for (final each in cases.list('swipes')) {
      expect(Interaction.swipeDirection(each.number('dx')!, each.number('dy')!), each['direction']);
    }
    final screen = cases['answered']['screen'];
    final all = [for (final json in screen.list('interactions')) Interaction(json)];
    for (final each in cases['answered'].list('changes')) {
      expect(Interaction.forAnswer(all, screen, each['before'].fields, each['after'].fields)?.id, each['id'], reason: '$each');
    }
  });

  test('finds shakes and tilts like core', () {
    for (final (index, run) in fixture('logic-cases').list('motion').indexed) {
      final reader = MotionReader();
      for (final step in run! as List<Object?>) {
        final shaken = reader.read(step.number('x')!, step.number('y')!, step.number('z')!, step.number('atMs')!);
        expect(shaken, step['shaken'], reason: 'run $index at ${step['atMs']}');
        expect(reader.tilt.x, closeTo(step.number('tiltX')!, 1e-5));
        expect(reader.tilt.y, closeTo(step.number('tiltY')!, 1e-5));
      }
    }
  });

  test('plays interactions like core', () {
    final cases = fixture('logic-cases');
    for (final (index, each) in cases.list('interactions').indexed) {
      final interaction = Interaction(each['interaction']);
      expect(interaction.end, each['end']);
      expect(interaction.totalMs, each.number('totalMs'));
      final (sound, expected) = (interaction.sound, each['sound']);
      expect(sound?.url, expected.text('url'));
      expect(sound?.volume, expected.number('volume'));
      expect(sound?.delayMs, expected.number('delayMs'));
      expect(sound?.loops ?? false, expected.flag('loop'));
      expect(
        [for (final step in interaction.steps) (step.target, step.startMs, step.endMs)],
        [for (final step in each.list('times')) (step.text('target'), step.number('startMs'), step.number('endMs'))],
      );
      for (final pose in each.list('poses')) {
        for (final (key, from) in [('rest', const Pose()), ('from', const Pose(x: 5, y: -5, scale: 0.5, rotate: 45, opacity: 80))]) {
          final found = interaction.pose(pose.text('target')!, pose.number('ms')!, from).numbers;
          for (final (number, part) in ['x', 'y', 'scale', 'rotate', 'opacity'].indexed) {
            expect(
              found[number],
              closeTo(pose[key].number(part)!, 1e-3),
              reason: 'interaction $index, ${pose['target']} at ${pose['ms']}: $part',
            );
          }
        }
      }
      final short = interaction.reduced(const {});
      expect(short.totalMs, lessThanOrEqualTo(Interaction.reducedMs));
      for (final target in interaction.targets) {
        expect(short.pose(target, double.infinity).numbers, interaction.pose(target, double.infinity).numbers);
      }
    }
    final flows = fixtureFlows();
    for (final each in cases.list('opened')) {
      final flow = KopeesFlow.checked(flows[each.text('key')]);
      final state = FlowEngine.open(flow, FlowSession.start(flow), each.text('screenId')!);
      expect(state.screenId, each['at']);
      expect(state.completed, each.flag('completed'));
      expect(state.history, each['history']);
    }
  });

  test('fills in copy, conditions and numbers like core', () {
    final cases = fixture('logic-cases');
    final given = cases['copy'];
    final answers = given['answers'].fields;
    final attributes = given['attributes'].fields;
    final labels = given['labels'].fields.map((key, words) => MapEntry(key, words.fields.cast<String, String>()));
    final copy = FlowCopy(answers: answers, attributes: attributes, labels: labels);
    for (final each in given.list('cases')) {
      expect(copy.fill(each.text('text')!), each['result'], reason: each.text('text'));
    }
    for (final each in cases.list('conditions')) {
      expect(FlowEngine.matches(each['condition'], answers, attributes), each.flag('result'), reason: '${each['condition']}');
    }
    for (final each in cases.list('numbers')) {
      expect(jsText(each.number('n')!), each['result']);
    }
  });

  test('picks numbers like core', () {
    for (final each in fixture('logic-cases').list('pickers')) {
      final picker = NumberPicker(each['picker']);
      expect(picker.steps, each['steps']);
      for (final value in each.list('values')) {
        final reason = '${each['picker']} $value';
        final number = picker.valueFor(value['answer']);
        expect(number, closeTo(value.number('value')!, 1e-9), reason: reason);
        expect(picker.stepOf(number), value['step'], reason: reason);
        for (final (alt, key) in [(false, 'text'), (true, 'alt')]) {
          expect(picker.textOf(number, alt: alt), (number: value[key]['number'], unit: value[key]['unit']), reason: reason);
        }
        expect(picker.stickerAt(number), value['sticker'], reason: reason);
      }
    }
  });

  test('draws like core', () {
    final cases = fixture('logic-cases');
    for (final each in cases.list('patterns')) {
      final shapes = Drawings.pattern(each.text('pattern')!, 393, 852, '#ABCDEF');
      expect(shapes.length, each['count']);
      if (shapes.isEmpty) continue;
      expect(near(shapes.first, DrawnShape.of(each['first'])!), isTrue);
      expect(near(shapes.last, DrawnShape.of(each['last'])!), isTrue);
    }
    for (final each in cases.list('shapes')) {
      final pieces = Shapes.pieces(each['shape']);
      final expected = [for (final piece in each.list('result')) DrawnShape.of(piece)!];
      expect(pieces.length, expected.length);
      for (final (i, piece) in pieces.indexed) {
        expect(near(piece, expected[i]), isTrue, reason: '${each['shape']}');
      }
      final shape = {
        ...each['shape'].fields,
        'gradient': {'kind': 'solid', 'color': '#FFFFFF'},
      };
      expect(Shapes.hasGradient(shape), each['gradient']);
    }
    for (final each in cases.list('layers')) {
      expect(Shapes.layerOf(each['block']), each.number('result'));
    }
    for (final each in cases.list('paths')) {
      final item = each['item'];
      final path = StickerPath.of(
        y: item.number('y')!,
        size: item.number('size')!,
        index: each.number('index')!.toInt(),
        motion: each.text('motion')!,
        speed: each.number('speed')!,
      );
      final result = each['result'];
      expect(path.duration * 1000, closeTo(result.number('duration')!, 1e-5));
      expect(path.phase, closeTo(result.number('phase')!, 1e-5));
      expect(path.sway, closeTo(result.number('sway')!, 1e-5));
      expect(path.turn, closeTo(result.number('turn')!, 1e-5));
    }
    final files = [for (final each in cases['fonts'].list('files')) FontFile(each)];
    for (final each in cases['fonts'].list('cases')) {
      expect(Fonts.pick(files, each.text('family')!, each.number('weight')!, italic: each.flag('italic'))?.url, each['result']);
    }
    for (final each in cases.list('cased')) {
      expect(Fonts.inCase(each.text('text')!, each.text('case')), each['result']);
    }
    for (final each in cases.list('readable')) {
      expect(Rgba.of(each.text('color')!).readableText, each['result']);
    }
    for (final each in cases.list('kinds')) {
      final kind = Drawings.kindOf(each.text('sticker')!);
      expect(kind == StickerKind.unknown ? 'none' : kind.name, each['result'], reason: each.text('sticker'));
      expect(Drawings.isCutout(each.text('sticker')!), each['cutout'], reason: each.text('sticker'));
    }
    for (final each in cases.list('drift')) {
      final items = List.generate(each.number('n')!.toInt(), (index) => index);
      expect(Drawings.driftOrder(items, each.number('lane')!.toInt(), 4), each['result']);
    }
    // Some of the stickers, without their names.
    final edges = [
      for (final shapes in Drawings.stickers.values)
        [
          for (final shape in shapes)
            if (!shape.inner) shape.grown(4.5, '#FFFFFF'),
        ],
    ];
    for (final each in cases.list('grown')) {
      final expected = [for (final shape in each! as List<Object?>) DrawnShape.of(shape)!];
      bool same(List<DrawnShape> edge) => edge.length == expected.length && edge.indexed.every((pair) => near(pair.$2, expected[pair.$1]));
      expect(edges.any(same), isTrue);
    }
  });
}

bool near(DrawnShape a, DrawnShape b) {
  List<double> numbers(DrawnShape shape) => [
    ...switch (shape) {
      DrawnOval(:final cx, :final cy, :final rx, :final ry) => [1, cx, cy, rx, ry],
      DrawnRect(:final x, :final y, :final width, :final height, :final corners) => [
        2,
        x,
        y,
        width,
        height,
        corners.topLeft,
        corners.topRight,
        corners.bottomRight,
        corners.bottomLeft, //
      ],
      DrawnTriangle(:final x, :final y, :final length, :final base) => [3, x, y, length, base],
      DrawnLine(:final points, :final width) => [
        4,
        width,
        for (final point in points) ...[point.x, point.y],
      ],
    },
    shape.opacity,
    shape.rotate,
    shape.strokeWidth,
  ];
  final (x, y) = (numbers(a), numbers(b));
  return a.fill == b.fill && a.stroke == b.stroke && x.length == y.length && x.indexed.every((pair) => (pair.$2 - y[pair.$1]).abs() < 1e-4);
}
