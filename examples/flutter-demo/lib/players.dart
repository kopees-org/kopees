import 'dart:async';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/widgets.dart';
import 'package:kopees/kopees.dart';
import 'package:sensors_plus/sensors_plus.dart';
import 'package:video_player/video_player.dart';

/// Connects the SDK to the players and the sensor. Flows with sounds, videos, shaking or tilting need them.

/// Plays a flow's sound, not at all when the phone is on silent, and leaves other apps' music alone.
void Function() playSound(KopeesSound sound) {
  final player = AudioPlayer();
  // The SDK only stops sounds between screens. This is for people who leave the app.
  final app = AppLifecycleListener(onHide: () => unawaited(player.pause()), onShow: () => unawaited(player.resume()));
  var stopped = false;
  void stop() {
    if (stopped) return;
    stopped = true;
    app.dispose();
    unawaited(player.dispose());
  }

  if (!sound.loop) player.onPlayerComplete.listen((_) => stop());
  unawaited(_play(player, sound));
  return stop;
}

Future<void> _play(AudioPlayer player, KopeesSound sound) async {
  try {
    await player.setAudioContext(AudioContextConfig(respectSilence: true, focus: AudioContextConfigFocus.mixWithOthers).build());
    await player.setReleaseMode(sound.loop ? ReleaseMode.loop : ReleaseMode.stop);
    await player.play(UrlSource(sound.url), volume: sound.volume);
  } catch (problem) {
    // No network, or stopped before it began: the flow goes on without the sound.
    debugPrint('No sound: $problem');
  }
}

/// How the phone is pulled, for shaking and tilting.
Stream<(double, double, double)> accelerometer() =>
    accelerometerEventStream(samplingPeriod: SensorInterval.gameInterval).map((e) => (e.x, e.y, e.z));

/// Shows a flow's video, without sound.
class FlowVideo extends StatefulWidget {
  const FlowVideo(this.video, {super.key});

  final KopeesVideo video;

  @override
  State<FlowVideo> createState() => _FlowVideoState();
}

class _FlowVideoState extends State<FlowVideo> {
  late final VideoPlayerController _player = VideoPlayerController.networkUrl(
    Uri.parse(widget.video.url),
    videoPlayerOptions: VideoPlayerOptions(mixWithOthers: true),
  );

  @override
  void initState() {
    super.initState();
    unawaited(_start());
  }

  Future<void> _start() async {
    try {
      await _player.initialize();
      await _player.setVolume(0);
      await _player.setLooping(widget.video.loop);
      await _player.play();
      if (!mounted) return;
      setState(() {});
      widget.video.onReady();
    } catch (_) {
      // The flow keeps showing the still picture.
    }
  }

  @override
  void dispose() {
    unawaited(_player.dispose());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!_player.value.isInitialized) return const SizedBox.shrink();
    return FittedBox(
      fit: widget.video.fills ? BoxFit.cover : BoxFit.contain,
      clipBehavior: Clip.hardEdge,
      child: SizedBox.fromSize(size: _player.value.size, child: VideoPlayer(_player)),
    );
  }
}
