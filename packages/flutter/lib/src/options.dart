import 'package:flutter/widgets.dart';

import 'color_modes.dart';
import 'flow_run.dart';

/// A permission a flow can ask for. Your app shows the system's question.
enum KopeesPermission {
  /// Notifications.
  push('push'),

  /// iOS's question about tracking. Android has none, so the answer is usually no.
  tracking('att'),

  /// Where the phone is.
  location('location');

  const KopeesPermission(this.key);

  /// Its name in a flow. Internal.
  final String key;
}

/// An animation for your Lottie player to show.
class KopeesLottie {
  /// Internal.
  const KopeesLottie({this.url, this.asset, required this.loop, required this.speed, required this.height});

  /// Where to load it from, or null when it's in the app.
  final String? url;

  /// Its name in the app.
  final String? asset;

  /// Whether it starts over.
  final bool loop;

  /// 1 is its own speed.
  final double speed;

  /// How high it is.
  final double height;
}

/// What a screen of your own gets from the flow it's in.
class KopeesCustomScreen {
  /// Internal.
  const KopeesCustomScreen({required this.answers, required this.props, required this.next, required this.setAnswer});

  /// The person's answers so far.
  final Map<String, Object?> answers;

  /// What was filled in for it in Studio.
  final Map<String, Object?> props;

  /// Goes to the next screen.
  final void Function() next;

  /// Saves an answer: text, a number, true or false, or a list. It's also sent to analytics, so don't pass anything private.
  final void Function(String key, Object? value) setAnswer;
}

/// Everything about onboarding that isn't in the flow. All of it is optional.
class KopeesOptions {
  /// Leave out what you don't need.
  const KopeesOptions({
    this.colorMode,
    this.attributes = const {},
    this.haptics = true,
    this.requestPermission,
    this.openUrl,
    this.image = _asset,
    this.lottie,
    this.customScreens = const {},
    this.loading,
    this.nextImageBaseUrl,
    this.onDismiss,
    this.onColorModeChange,
    this.onScreenTiming,
  });

  /// Always light or dark. Null follows the phone.
  final KopeesColorMode? colorMode;

  /// What you know about the person, for copy like `{{attr.plan}}` and for rules. Stays on the phone.
  final Map<String, Object?> attributes;

  /// Small vibrations when something is picked.
  final bool haptics;

  /// Shows the system's question and returns whether the person said yes. Without it, the answer is no.
  final Future<bool> Function(KopeesPermission permission)? requestPermission;

  /// Opens a link of a flow. Flutter can't by itself: pass `launchUrl` from `url_launcher`, for example.
  final Future<void> Function(Uri url)? openUrl;

  /// A picture in the app, by the name used in the flow. By default the name is an asset's, such as `assets/hero.png`.
  final ImageProvider? Function(String name) image;

  /// Draws Lottie animations with the player your app uses. Without it, they are left out.
  final Widget Function(BuildContext context, KopeesLottie animation)? lottie;

  /// Screens of your own, by the name used in the flow.
  final Map<String, Widget Function(BuildContext context, KopeesCustomScreen screen)> customScreens;

  /// Shown while the flow loads, for the time limit at most. Nothing by default.
  final WidgetBuilder? loading;

  /// Your Next.js site, to resize pictures that ask for it.
  final String? nextImageBaseUrl;

  /// Adds a close button, and is called when it's tapped.
  final void Function()? onDismiss;

  /// Called when the person switches to light or dark in a flow.
  final void Function(KopeesColorMode mode)? onColorModeChange;

  /// Called for each screen shown, for your own performance monitoring.
  final void Function(KopeesScreenTiming timing)? onScreenTiming;

  static ImageProvider? _asset(String name) => name.isEmpty ? null : AssetImage(name);
}
