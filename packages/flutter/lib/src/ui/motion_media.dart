import 'dart:io';

import 'package:flutter/widgets.dart';

import '../json.dart';
import '../options.dart';
import 'media.dart';
import 'motion.dart';

/// The video of a picture, over it. It starts to load once the picture is there, so it never takes
/// bandwidth from what people see first. Without it, or when nothing should move, the picture stays.
class VideoLayer extends StatefulWidget {
  const VideoLayer(this.video, this.options, {super.key, required this.picture, this.fills = true});

  final Object? video;
  final KopeesOptions options;
  final String picture;
  final bool fills;

  @override
  State<VideoLayer> createState() => _VideoLayerState();
}

class _VideoLayerState extends State<VideoLayer> {
  bool _started = false;
  bool _settled = false;
  bool _ready = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    precacheImage(SavedImage(widget.picture), context, onError: (_, _) {}).then((_) {
      if (mounted) setState(() => _settled = true);
    });
  }

  @override
  Widget build(BuildContext context) {
    final url = widget.video.text('url');
    final player = widget.options.video;
    if (url == null || player == null || !_settled || reducesMotion(context)) return const SizedBox.shrink();
    return ExcludeSemantics(
      child: IgnorePointer(
        child: Opacity(
          opacity: _ready ? 1 : 0,
          child: player(
            context,
            KopeesVideo(
              url: url,
              loop: widget.video.flag('loop'),
              fills: widget.fills,
              onReady: () {
                if (mounted && !_ready) setState(() => _ready = true);
              },
            ),
          ),
        ),
      ),
    );
  }
}

/// An animation, with its still picture until the file can be loaded, and in its place when nothing should move.
class AnimationMedia extends StatefulWidget {
  const AnimationMedia(this.media, this.options, {super.key});

  final Object? media;
  final KopeesOptions options;

  @override
  State<AnimationMedia> createState() => _AnimationMediaState();
}

class _AnimationMediaState extends State<AnimationMedia> {
  bool _asked = false;
  bool _loaded = false;

  /// Players don't say when a file fails, so ask for it first.
  Future<void> _ask(String url) async {
    const patience = Duration(seconds: 15);
    final client = HttpClient()..connectionTimeout = patience;
    try {
      final answer = await (await client.getUrl(Uri.parse(url)).timeout(patience)).close().timeout(patience);
      await answer.timeout(patience).drain<void>();
      if (answer.statusCode == 200 && mounted) setState(() => _loaded = true);
    } catch (_) {
      // The still picture stays.
    } finally {
      client.close(force: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final media = widget.media;
    final url = media.text('url');
    final still = media.text('stillUrl');
    final player = widget.options.lottie;
    final height = media.number('height') ?? 0;
    final calm = reducesMotion(context);
    final waits = still != null && url != null && player != null && !calm;
    if (waits && !_asked) {
      _asked = true;
      _ask(url);
    }
    if (still != null && (calm || player == null || (waits && !_loaded))) {
      return RemoteImage(still, width: double.infinity, height: height, fills: false);
    }
    return player?.call(
          context,
          KopeesLottie(
            url: url,
            asset: media.text('assetKey'),
            loop: media.flag('loop') && !calm,
            speed: media.number('speed') ?? 1,
            height: height,
          ),
        ) ??
        const SizedBox.shrink();
  }
}
