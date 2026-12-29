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

/// A video for your player to show, without sound.
class KopeesVideo {
  /// Internal.
  const KopeesVideo({required this.url, required this.loop, required this.fills, required this.onReady});

  /// Where to load it from: an MP4 file.
  final String url;

  /// Whether it starts over.
  final bool loop;

  /// Whether it's cut off to fill its frame, or shown whole.
  final bool fills;

  /// Call it when the first frame is there. Until then, people see the picture.
  final void Function() onReady;
}

/// A sound for your player to play.
class KopeesSound {
  /// Internal.
  const KopeesSound({required this.url, required this.volume, required this.loop});

  /// Where to load it from: an MP3 or M4A file.
  final String url;

  /// From 0 to 1.
  final double volume;

  /// Whether it goes on until people leave the screen.
  final bool loop;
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
    this.video,
    this.playSound,
    this.accelerometer,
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

  /// Draws Lottie animations with the player your app uses. Without it, people see their still picture, if there is one.
  final Widget Function(BuildContext context, KopeesLottie animation)? lottie;

  /// Draws videos with the player your app uses. Without it, people see the video's still picture.
  final Widget Function(BuildContext context, KopeesVideo video)? video;

  /// Plays a sound with the player your app uses, and returns how to stop it. Without it, flows are silent.
  final void Function()? Function(KopeesSound sound)? playSound;

  /// How the phone is pulled, in m/s² with x, y and z, such as from `sensors_plus`. For flows that react to shaking or
  /// tilting. It's only listened to on screens that do. Without it, they don't react.
  final Stream<(double, double, double)> Function()? accelerometer;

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
