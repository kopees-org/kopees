import 'dart:convert';

import 'package:flutter/services.dart';

import 'flow_format.dart';
import 'json.dart';

/// An onboarding flow that was checked, so it can be shown safely.
class KopeesFlow {
  /// Checks a flow that was already decoded. Internal.
  KopeesFlow.checked(Object? value) : json = FlowFormat.shared.check(value);

  /// Reads a flow, or an answer of the API with a flow in it. Throws a [FormatException] when it isn't a valid one.
  factory KopeesFlow.fromJson(String json) {
    final value = jsonDecode(json) as Object?;
    try {
      return KopeesFlow.checked(value['screens'] == null ? value['flow'] ?? value : value);
    } on FlowProblem catch (problem) {
      throw FormatException(problem.toString());
    }
  }

  /// Reads a flow from your app's assets: the one to show while the phone is offline.
  static Future<KopeesFlow> fromAsset(String name, {AssetBundle? bundle}) async =>
      KopeesFlow.fromJson(await (bundle ?? rootBundle).loadString(name));

  /// The flow with its defaults filled in. Internal.
  final Map<String, Object?> json;

  /// The flow's id in Studio.
  String get id => json.text('id')!;

  /// The flow's name in Studio.
  String get name => json.text('name')!;

  /// Where in your app the flow is for.
  String get placement => json.text('placement')!;

  /// Goes up each time the flow is published.
  int get version => json.number('version')!.toInt();

  /// Which of a placement's flows this is.
  String get variantId => json.text('variantId')!;

  /// Internal.
  late final List<Object?> screens = json.list('screens');

  /// Internal.
  String get entryScreenId => json.text('entryScreenId')!;

  /// Internal.
  Object? screen(String id) => screens.where((screen) => screen.text('id') == id).firstOrNull;

  @override
  bool operator ==(Object other) => other is KopeesFlow && sameJson(other.json, json);

  @override
  int get hashCode => Object.hash(id, version, variantId);

  @override
  String toString() => 'KopeesFlow($id, v$version, $variantId)';
}
