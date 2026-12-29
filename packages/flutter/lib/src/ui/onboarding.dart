import 'dart:async';
import 'dart:math';

import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';

import '../calculations.dart';
import '../client.dart';
import '../color_modes.dart';
import '../flow.dart';
import '../flow_engine.dart';
import '../flow_images.dart';
import '../flow_run.dart';
import '../json.dart';
import '../options.dart';
import 'blocks.dart';
import 'decor.dart';
import 'interactions.dart';
import 'layout.dart';
import 'look.dart';
import 'media.dart';
import 'motion.dart';

/// Shows the onboarding flow of a placement.
///
/// ```dart
/// KopeesOnboarding(
///   placement: 'onboarding',
///   userId: user.id,
///   fallback: offlineFlow,
///   onComplete: (result) => save(result.answers),
/// )
/// ```
class KopeesOnboarding extends StatefulWidget {
  /// Give it the whole screen. To start over with another placement or person, give it another [key].
  const KopeesOnboarding({
    super.key,
    required this.placement,
    required this.userId,
    required this.fallback,
    required this.onComplete,
    this.configuration = const KopeesConfiguration(),
    this.options = const KopeesOptions(),
  });

  /// Where in your app this is, as named in Studio.
  final String placement;

  /// The same for a person every time, so they keep the same flow in an A/B test.
  final String userId;

  /// The flow in your app, for when the phone is offline and has no saved one.
  final KopeesFlow fallback;

  /// Called once, when the person reaches the end.
  final void Function(KopeesResult result) onComplete;

  /// How to reach Kopees.
  final KopeesConfiguration configuration;

  /// Everything about onboarding that isn't in the flow.
  final KopeesOptions options;

  @override
  State<KopeesOnboarding> createState() => _KopeesOnboardingState();
}

class _KopeesOnboardingState extends State<KopeesOnboarding> {
  late final _run = FlowRun(KopeesClient(userId: widget.userId, configuration: widget.configuration));
  late final AppLifecycleListener _lifecycle;
  KopeesColorMode? _chosenMode;
  bool _isAsking = false;

  /// The visit that was drawn, and got its pictures for the next screens.
  int? _seen;

  KopeesOptions get _options => widget.options;

  @override
  void initState() {
    super.initState();
    _run
      ..onComplete = ((result) => widget.onComplete(result))
      ..onTiming = ((timing) => _options.onScreenTiming?.call(timing))
      ..addListener(() => setState(() {}));
    _lifecycle = AppLifecycleListener(onHide: _run.client.flush);
    unawaited(
      _run.load(widget.placement, widget.fallback, {for (final MapEntry(:key, :value) in _options.attributes.entries) key: toJson(value)}),
    );
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    unawaited(_run.client.flush());
    _run.dispose();
    super.dispose();
  }

  void _vibrate([Future<void> Function() kind = HapticFeedback.selectionClick]) {
    if (_options.haptics) unawaited(kind());
  }

  FlowActions _actionsOn(String screenId) => FlowActions(
    answer: (key, value, [input = FlowInput.choice]) {
      if (input != FlowInput.typed) _vibrate();
      _run.answer(key, value, input);
    },
    next: ({skipping = false}) {
      _vibrate(HapticFeedback.lightImpact);
      _run.next(screenId, skipping: skipping);
    },
    back: () {
      _vibrate();
      _run.back(screenId);
    },
    complete: _run.completeNow,
    show: (target) => _run.show(target, screenId),
    ask: (type) => _ask(type, screenId),
    setMode: (mode) {
      _vibrate();
      setState(() => _chosenMode = mode);
      _options.onColorModeChange?.call(mode);
    },
    open: _open,
  );

  Future<void> _ask(String type, String screenId) async {
    // A second tap while the system's question is up must not skip a screen.
    if (_isAsking) return;
    _isAsking = true;
    var granted = false;
    try {
      final permission = KopeesPermission.values.where((each) => each.key == type).firstOrNull;
      if (permission != null) granted = await _options.requestPermission?.call(permission) ?? false;
    } catch (problem) {
      debugPrint("[Kopees] requestPermission failed: $problem");
    } finally {
      _isAsking = false;
    }
    _run.permissionAnswered(type, granted: granted, from: screenId);
  }

  Future<void> _open(String address) async {
    final url = Uri.tryParse(address);
    if (_options.openUrl == null) {
      debugPrint('[Kopees] ⚠️ To open links, pass openUrl in KopeesOptions, such as launchUrl from url_launcher.');
    }
    try {
      if (url != null) await _options.openUrl?.call(url);
    } catch (problem) {
      debugPrint("[Kopees] Couldn't open $address: $problem");
    }
  }

  /// Loads the pictures of the screens that can come next, and reports the screen once it's drawn.
  void _prepare(FlowShown now, KopeesColorMode mode) {
    if (_seen == now.visit) return;
    _seen = now.visit;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _run.screenAppeared();
      for (final address in FlowImages.upcoming(now.flow, now.session.screenId, mode, _options.nextImageBaseUrl)) {
        unawaited(precacheImage(SavedImage(address), context, onError: (_, _) {}));
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final now = _run.shown;
    final screen = now?.flow.screen(now.session.screenId);
    if (now == null || screen == null) return SizedBox.expand(child: _options.loading?.call(context));
    final phoneIsDark = MediaQuery.platformBrightnessOf(context) == Brightness.dark;
    final mode = _chosenMode ?? _options.colorMode ?? (phoneIsDark ? KopeesColorMode.dark : KopeesColorMode.light);
    _prepare(now, mode);
    final actions = _actionsOn(now.session.screenId);
    final onDismiss = _options.onDismiss;
    final theme = FlowTheme(ColorModes.theme(now.flow.json, mode));
    return PopScope(
      canPop: now.session.history.length < 2 || now.session.completed,
      onPopInvokedWithResult: (popped, _) {
        if (!popped) actions.back();
      },
      child: FlowFonts(
        loaded: _run.fonts,
        body: theme.bodyFont,
        child: _Screen(
          screen: ColorModes.screen(screen, mode),
          now: now,
          theme: theme,
          mode: mode,
          options: _options,
          actions: actions,
          touched: _vibrate,
          dismiss: onDismiss == null
              ? null
              : () {
                  _run.dismissed();
                  onDismiss();
                },
        ),
      ),
    );
  }
}

/// One screen.
class _Screen extends StatelessWidget {
  const _Screen({
    required this.screen,
    required this.now,
    required this.theme,
    required this.mode,
    required this.options,
    required this.actions,
    required this.touched,
    required this.dismiss,
  });

  final Object? screen;
  final FlowShown now;
  final FlowTheme theme;
  final KopeesColorMode mode;
  final KopeesOptions options;
  final FlowActions actions;
  final void Function() touched;
  final void Function()? dismiss;

  /// Keeps the clock and battery readable while the flow is behind them.
  SystemUiOverlayStyle get _bars {
    final light = (FlowContext.color(screen, 'inkColor') ?? theme.textPrimary).luminance > 0.5;
    final icons = light ? Brightness.light : Brightness.dark;
    return SystemUiOverlayStyle(
      statusBarColor: const Color(0x00000000),
      statusBarIconBrightness: icons,
      statusBarBrightness: light ? Brightness.dark : Brightness.light,
      systemNavigationBarColor: const Color(0x00000000),
      systemNavigationBarIconBrightness: icons,
    );
  }

  @override
  Widget build(BuildContext context) {
    final decor = screen['decor'];
    final session = now.session;
    final visit = ValueKey(now.visit);
    final padding = MediaQuery.paddingOf(context);
    final keyboard = MediaQuery.viewInsetsOf(context).bottom;
    final hasPattern = decor != null && (decor.text('pattern') ?? 'none') != 'none';
    Widget stickers() => StickersView(key: visit, decor, theme, touched: touched);
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: _bars,
      child: InteractionHost(
        screen: screen,
        visit: now.visit,
        answers: session.answers,
        ready: FlowEngine.isValid(screen, session.answers),
        actions: actions,
        touched: touched,
        playSound: options.playSound,
        accelerometer: options.accelerometer,
        child: Stack(
          fit: StackFit.expand,
          children: [
            FillView(screen['backgroundFill'] ?? theme.fill, theme.background),
            if (screen['backgroundMedia'] case final background?) BackgroundMedia(key: visit, background, options),
            if (hasPattern) PatternView(decor, theme),
            if (decor != null && !decor.flag('playful')) stickers(),
            // Clear of the status bar, the navigation bar and the keyboard.
            OpenPadding(
              padding: padding.copyWith(bottom: max(padding.bottom, keyboard)),
              child: LayoutBuilder(
                builder: (context, room) {
                  final flow = FlowContext(
                    theme: theme,
                    mode: mode,
                    ink: FlowContext.color(screen, 'inkColor'),
                    copy: FlowCopy(
                      answers: Calculations.withResults(now.flow, session.answers, now.flow.screen(session.screenId)),
                      attributes: session.attributes,
                      labels: now.labels,
                    ),
                    options: options,
                    width: room.maxWidth,
                    actions: actions,
                  );
                  List<Object?> inSlot(String slot) => [
                    for (final block in screen.list('blocks'))
                      if ((block.text('slot') ?? 'body') == slot) block,
                  ];
                  final footer = inSlot('footer');
                  final hasButton = !screen.flag('hideCta');
                  return OpenFlex(
                    direction: Axis.vertical,
                    children: [
                      _TopBar(
                        screen: screen,
                        header: inSlot('header'),
                        hasBefore: session.history.length > 1,
                        progress: FlowEngine.progress(now.flow, session),
                        flow: flow,
                        dismiss: dismiss,
                      ),
                      Expanded(child: _Content(key: visit, screen, inSlot('body'), flow)),
                      if (hasButton || footer.isNotEmpty)
                        OpenPadding(
                          padding: const EdgeInsets.fromLTRB(FlowContext.side, 10, FlowContext.side, 18),
                          child: OpenFlex(
                            direction: Axis.vertical,
                            mainAxisSize: MainAxisSize.min,
                            spacing: 10,
                            children: [
                              if (hasButton) _MainButton(key: visit, screen, ready: FlowEngine.isValid(screen, session.answers), flow),
                              ..._blocks(footer, BlockSlot.footer, flow),
                            ],
                          ),
                        ),
                    ],
                  );
                },
              ),
            ),
            // These can be touched, so they lie in front.
            if (decor.flag('playful')) stickers(),
            if (decor != null && screen.list('interactions').isNotEmpty) StickerTaps(decor),
          ],
        ),
      ),
    );
  }
}

List<Widget> _blocks(List<Object?> blocks, BlockSlot slot, FlowContext flow) => [
  for (final block in blocks) BlockView(key: ValueKey(block.text('id')), block, slot, flow),
];

class _TopBar extends StatelessWidget {
  const _TopBar({
    required this.screen,
    required this.header,
    required this.hasBefore,
    required this.progress,
    required this.flow,
    required this.dismiss,
  });

  final Object? screen;
  final List<Object?> header;
  final bool hasBefore;
  final double progress;
  final FlowContext flow;
  final void Function()? dismiss;

  @override
  Widget build(BuildContext context) {
    final theme = flow.theme;
    final ink = flow.ink;
    final quiet = ink?.softer ?? theme.textSecondary;
    List<Widget> on(String side) => _blocks(
      [
        for (final block in header)
          if ((block.text('align') ?? block['layout'].text('horizontalAlign') ?? 'center') == side) block,
      ],
      BlockSlot.header,
      flow,
    );
    Widget row(List<Widget> children) => OpenFlex(
      direction: Axis.horizontal,
      mainAxisSize: MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      spacing: 8,
      children: children,
    );
    Widget button(String text, String label, void Function() onTap) => Pressable(
      label: label,
      onTap: onTap,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minWidth: 52),
        child: Align(
          alignment: Alignment.centerRight,
          widthFactor: 1,
          heightFactor: 1,
          child: FlowText(text, 15, quiet, weight: '500'),
        ),
      ),
    );
    final left = on('left');
    final right = on('right');
    return OpenPadding(
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
      child: OpenFlex(
        direction: Axis.horizontal,
        spacing: 10,
        children: [
          row([
            if (screen.flag('showBack') && hasBefore)
              Pressable(
                label: 'Back',
                onTap: flow.actions.back,
                child: SizedBox(
                  width: 52,
                  height: 34,
                  child: Align(alignment: Alignment.centerLeft, child: _BackMark(theme, ink, quiet)),
                ),
              )
            else if (left.isEmpty)
              const SizedBox(width: 52),
            ...left,
          ]),
          Expanded(
            child: row([
              if (screen.flag('showProgress'))
                Expanded(
                  child: Semantics(
                    label: 'Progress',
                    value: '${(progress * 100).round()}%',
                    child: Container(
                      height: 6,
                      decoration: box(ink?.faint ?? theme.surface, 3),
                      alignment: Alignment.centerLeft,
                      child: FractionallySizedBox(
                        widthFactor: progress.clamp(0, 1),
                        heightFactor: 1,
                        child: DecoratedBox(decoration: box(ink ?? theme.primary, 3)),
                      ),
                    ),
                  ),
                ),
              ...on('center'),
            ]),
          ),
          row([
            ...right,
            if (screen.flag('skipAllowed'))
              button('Skip', 'Skip', () => flow.actions.next(skipping: true))
            else if (dismiss case final dismiss?)
              button('✕', 'Close', dismiss)
            else if (right.isEmpty)
              const SizedBox(width: 52),
          ]),
        ],
      ),
    );
  }
}

class _BackMark extends StatelessWidget {
  const _BackMark(this.theme, this.ink, this.quiet);

  final FlowTheme theme;
  final Rgba? ink;
  final Rgba quiet;

  @override
  Widget build(BuildContext context) {
    final round = theme.backStyle == 'round';
    if (!round && theme.backStyle != 'chevron') return FlowText('Back', 15, quiet, weight: '500');
    return Container(
      width: round ? 34 : 24,
      height: 34,
      decoration: round ? box(ink?.faint ?? theme.surface, 17) : null,
      alignment: round ? Alignment.center : Alignment.centerLeft,
      padding: round ? const EdgeInsets.only(right: 3) : const EdgeInsets.only(left: 3),
      child: CustomPaint(size: const Size(7.8, 15.6), painter: _ChevronPainter((ink ?? theme.textPrimary).color)),
    );
  }
}

class _ChevronPainter extends CustomPainter {
  const _ChevronPainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) => canvas.drawPath(
    Path()..addPolygon([Offset(size.width, 0), Offset(0, size.height / 2), Offset(size.width, size.height)], false),
    Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.4
      ..strokeCap = StrokeCap.square,
  );

  @override
  bool shouldRepaint(_ChevronPainter old) => old.color != color;
}

class _Content extends StatelessWidget {
  const _Content(this.screen, this.body, this.flow, {super.key});

  final Object? screen;
  final List<Object?> body;
  final FlowContext flow;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    // Always clipped, as on other platforms: an element moved out of here can't be tapped either.
    builder: (context, room) => ClipRect(
      child: SingleChildScrollView(
        child: ScreenEntrance(
          screen['animation'],
          child: ContentLayout(
            room: room.maxHeight,
            align: screen.text('contentAlign'),
            gap: screen.number('contentGap') ?? 12,
            padding: const EdgeInsets.symmetric(horizontal: FlowContext.side, vertical: 20),
            children: [
              for (final block in body)
                ContentItem(
                  key: ValueKey(block.text('id')),
                  place: ContentPlace.values.asNameMap()[block['layout'].text('verticalAlign')] ?? ContentPlace.flow,
                  child: BlockView(block, BlockSlot.body, flow),
                ),
            ],
          ),
        ),
      ),
    ),
  );
}

class _MainButton extends StatelessWidget {
  const _MainButton(this.screen, this.flow, {super.key, required this.ready});

  final Object? screen;
  final FlowContext flow;
  final bool ready;

  @override
  Widget build(BuildContext context) {
    final theme = flow.theme;
    final style = screen['ctaStyle'];
    final height = style.number('heightPx') ?? 52;
    final mode = style.text('widthMode');
    final hug = mode == 'hug';
    final label = flow.copy.fill(screen.text('ctaLabel') ?? 'Continue');
    final text = FlowText(
      label,
      16,
      FlowContext.color(style, 'textColor') ?? theme.primaryText,
      weight: '700',
      align: 'center',
      font: theme.font,
      style: style['textStyle'],
    );
    return Transform.translate(
      offset: Offset(style.number('offsetX') ?? 0, style.number('offsetY') ?? 0),
      child: Moved(
        'cta',
        child: Align(
          alignment: placeOf(style.text('horizontalAlign')),
          heightFactor: 1,
          child: ElementMotion(
            style['animation'],
            // As one picture, so the label isn't dimmed twice.
            child: Opacity(
              opacity: ((style.number('opacity') ?? 100) / 100 * (ready ? 1 : 0.45)).clamp(0, 1),
              child: Pressable(
                label: label,
                scale: switch (style['animation'].text('tapEffect')) {
                  'bounce' => 0.93,
                  'scale' => 0.96,
                  _ => 1,
                },
                enabled: ready,
                onTap: InteractionHost.of(context)?.tapMainButton ?? flow.actions.next,
                child: Container(
                  width: mode == 'fixed'
                      ? style.number('widthPx')
                      : hug
                      ? null
                      : double.infinity,
                  height: height,
                  decoration: box(
                    FlowContext.color(style, 'backgroundColor') ?? theme.primary,
                    min(height / 2, style.number('cornerRadius') ?? theme.radius),
                  ),
                  padding: EdgeInsets.symmetric(horizontal: hug ? 28 : 16),
                  child: Center(widthFactor: hug ? 1 : null, child: text),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
