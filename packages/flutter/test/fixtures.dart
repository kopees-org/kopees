import 'dart:convert';
import 'dart:io';

import 'package:kopees/src/json.dart';

/// Reads a file of `packages/ios/Tests/KopeesTests/Fixtures`, which all native SDKs are tested with.
/// `npm run native-data` writes them.
Object? fixture(String name) => jsonDecode(File('../ios/Tests/KopeesTests/Fixtures/$name.json').readAsStringSync());

Map<String, Object?> fixtureFlows() => {for (final each in fixture('flows')! as List<Object?>) each.text('key')!: each['flow']};
