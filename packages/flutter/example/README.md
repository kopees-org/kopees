# Example

Onboarding on the first screen, then your app:

```dart
import 'package:flutter/material.dart';
import 'package:kopees/kopees.dart';

late final KopeesFlow offlineFlow;

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Shown if there is no network and no saved flow.
  offlineFlow = await KopeesFlow.fromAsset('assets/onboarding.json');
  runApp(const MaterialApp(home: Start()));
}

class Start extends StatefulWidget {
  const Start({super.key});

  @override
  State<Start> createState() => _StartState();
}

class _StartState extends State<Start> {
  Map<String, Object?>? answers;

  @override
  Widget build(BuildContext context) => Scaffold(
    // The flow makes room for the keyboard itself.
    resizeToAvoidBottomInset: false,
    body: answers == null
        ? KopeesOnboarding(
            placement: 'onboarding',
            userId: 'user-1',
            fallback: offlineFlow,
            configuration: const KopeesConfiguration(publishableKey: 'kp_pub_…'),
            onComplete: (result) => setState(() => answers = result.answers),
          )
        : Center(child: Text('Welcome! $answers')),
  );
}
```

A complete app with every template: [`examples/flutter-demo`](https://github.com/kopees-org/kopees/tree/main/examples/flutter-demo).
