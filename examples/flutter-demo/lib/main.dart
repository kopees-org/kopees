import 'package:flutter/services.dart';
import 'package:kopees/kopees.dart';
import 'package:material_ui/material_ui.dart';

import 'demo.dart';
import 'panel.dart';
import 'players.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  runApp(DemoApp(await Demo.load()));
}

class DemoApp extends StatelessWidget {
  const DemoApp(this.demo, {super.key});

  final Demo demo;

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Kopees Flutter',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF2F6BFF))),
    darkTheme: ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF2F6BFF), brightness: Brightness.dark),
    ),
    // The route is only for scripts: see Demo. Without this, each part of it would open a page of its own.
    onGenerateInitialRoutes: (_) => [_page],
    onGenerateRoute: (_) => _page,
  );

  Route<void> get _page => MaterialPageRoute(
    builder: (_) => ListenableBuilder(
      listenable: demo,
      builder: (_, _) => switch (demo.showing) {
        null => _ClearBars(child: Panel(demo)),
        final showing => Scaffold(resizeToAvoidBottomInset: false, body: OnboardingScreen(key: ValueKey(showing), demo, showing)),
      },
    ),
  );
}

/// The panel reaches behind Android's system bars. A flow does this itself.
class _ClearBars extends StatelessWidget {
  const _ClearBars({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final bars = isDark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark;
    return AnnotatedRegion(
      value: bars.copyWith(
        statusBarColor: const Color(0x00000000),
        systemNavigationBarColor: const Color(0x00000000),
        systemNavigationBarIconBrightness: isDark ? Brightness.light : Brightness.dark,
      ),
      child: child,
    );
  }
}

/// The part to copy into your own app.
class OnboardingScreen extends StatelessWidget {
  const OnboardingScreen(this.demo, this.showing, {super.key});

  final Demo demo;
  final Showing showing;

  @override
  Widget build(BuildContext context) => Stack(
    children: [
      KopeesOnboarding(
        placement: showing.placement,
        userId: demo.userId,
        fallback: showing.fallback,
        onComplete: demo.finished,
        configuration: KopeesConfiguration(apiUrl: showing.apiUrl, timeout: showing.timeout, debug: true),
        options: KopeesOptions(
          colorMode: demo.appearance.mode,
          attributes: const {'platform': 'flutter'},
          requestPermission: (permission) => _ask(context, permission),
          openUrl: (url) async => demo.log('Open $url'),
          video: (_, video) => FlowVideo(video),
          playSound: playSound,
          accelerometer: accelerometer,
          customScreens: {'NativePromo': (_, screen) => NativePromo(screen)},
          onColorModeChange: (mode) => demo.log('Color mode: ${mode.name}'),
          onScreenTiming: (timing) => demo.log(
            'Screen ${timing.screenId} ready in ${timing.ready.inMilliseconds} ms${timing.first ? ' (${timing.source.name})' : ''}',
          ),
        ),
      ),
      // Half-way down the edge, so it never covers the flow's own buttons.
      if (!demo.isPlain)
        Align(
          alignment: Alignment.centerLeft,
          child: Semantics(
            button: true,
            label: 'Close the demo flow',
            excludeSemantics: true,
            child: GestureDetector(
              onTap: () => demo.close('Closed the flow'),
              child: Container(
                width: 26,
                height: 44,
                alignment: Alignment.center,
                decoration: const BoxDecoration(
                  color: Color(0x59000000),
                  borderRadius: BorderRadius.horizontal(right: Radius.circular(12)),
                ),
                child: const Text('✕', style: TextStyle(color: Colors.white)),
              ),
            ),
          ),
        ),
    ],
  );

  /// Your app shows the system's question here, with `permission_handler` for example. The demo has its own.
  Future<bool> _ask(BuildContext context, KopeesPermission permission) async {
    final granted = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Allow ${permission.name}?'),
        content: const Text("Your app shows the system's question here."),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text("Don't allow")),
          TextButton(onPressed: () => Navigator.pop(context, true), child: const Text('Allow')),
        ],
      ),
    );
    demo.log('Permission ${permission.name}: ${granted ?? false ? 'yes' : 'no'}');
    return granted ?? false;
  }
}

/// A screen of the app's own, inside a flow. Add a Custom element named "NativePromo" in Studio to see it.
class NativePromo extends StatelessWidget {
  const NativePromo(this.screen, {super.key});

  final KopeesCustomScreen screen;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 10,
          children: [
            Text('YOUR OWN WIDGET', style: theme.textTheme.labelMedium?.copyWith(color: theme.colorScheme.primary)),
            Text('${screen.props['title'] ?? 'Drawn by the app'}', style: theme.textTheme.titleLarge),
            const Text('The flow only knows this widget by its name.'),
            FilledButton(
              onPressed: () {
                screen.setAnswer('native_promo_seen', true);
                screen.next();
              },
              child: const Text('Continue'),
            ),
          ],
        ),
      ),
    );
  }
}
