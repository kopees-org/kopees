import 'dart:async';
import 'dart:io';
import 'dart:math';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

import '../color_modes.dart';
import '../drawings.dart';
import '../flow_images.dart';
import '../json.dart';
import '../options.dart';
import '../storage.dart';
import '../transport.dart';
import 'drawing.dart';
import 'interactions.dart';
import 'look.dart';
import 'motion_media.dart';

/// A picture from the web, kept on the phone for the next time.
@immutable
class SavedImage extends ImageProvider<SavedImage> {
  const SavedImage(this.address);

  static const _maxFile = 20000000;
  static const _maxFolder = 80000000;
  static const _fresh = Duration(days: 7);

  /// No picture is bigger than a phone can show.
  static const _maxSide = 2600;

  final String address;

  @override
  Future<SavedImage> obtainKey(ImageConfiguration configuration) => SynchronousFuture(this);

  @override
  ImageStreamCompleter loadImage(SavedImage key, ImageDecoderCallback decode) =>
      MultiFrameImageStreamCompleter(codec: _load(decode), scale: 1, debugLabel: address);

  Future<ui.Codec> _load(ImageDecoderCallback decode) async {
    Future<ui.Codec> open(Uint8List bytes) async {
      final buffer = await ui.ImmutableBuffer.fromUint8List(bytes);
      return decode(
        buffer,
        getTargetSize: (width, height) {
          final share = max(1, max(width, height) / _maxSide);
          return ui.TargetImageSize(width: width ~/ share, height: height ~/ share);
        },
      );
    }

    try {
      final file = File('${cacheFolder('kopees-images').path}/${fingerprint(address)}');
      final saved = await _saved(file);
      if (saved != null && saved.isFresh) {
        try {
          return await open(saved.bytes);
        } catch (_) {
          // Not a whole picture: load it again.
        }
      }
      try {
        final bytes = await _fetch();
        final picture = await open(bytes);
        unawaited(_save(file, bytes));
        return picture;
      } catch (_) {
        if (saved == null) rethrow;
        return await open(saved.bytes);
      }
    } catch (_) {
      // So the next screen with it tries again.
      scheduleMicrotask(() => PaintingBinding.instance.imageCache.evict(this));
      rethrow;
    }
  }

  static Future<({Uint8List bytes, bool isFresh})?> _saved(File file) async {
    try {
      final age = DateTime.now().difference(await file.lastModified());
      return (bytes: await file.readAsBytes(), isFresh: !age.isNegative && age < _fresh);
    } catch (_) {
      return null;
    }
  }

  Future<Uint8List> _fetch() async {
    const patience = Duration(seconds: 15);
    final client = HttpClient()..connectionTimeout = patience;
    try {
      final request = await client.getUrl(Uri.parse(address)).timeout(patience);
      final answer = await request.close().timeout(patience);
      final bytes = answer.statusCode == 200 ? await readBytes(answer.timeout(patience), _maxFile) : null;
      return bytes ?? (throw HttpException('No picture (HTTP ${answer.statusCode})'));
    } finally {
      client.close(force: true);
    }
  }

  static Future<void> _save(File file, Uint8List bytes) async {
    try {
      await writeWhole(file, (part) => part.writeAsBytes(bytes));
      // The oldest go when there are too many.
      final files = [
        await for (final each in file.parent.list())
          if (each is File) (file: each, stat: await each.stat()),
      ]..sort((a, b) => b.stat.modified.compareTo(a.stat.modified));
      var size = 0;
      for (final each in files) {
        size += each.stat.size;
        if (size > _maxFolder) await each.file.delete();
      }
    } catch (_) {
      // The picture is there; it's only loaded again next time.
    }
  }

  @override
  bool operator ==(Object other) => other is SavedImage && other.address == address;

  @override
  int get hashCode => address.hashCode;
}

Widget _nothing(BuildContext context, Object error, StackTrace? trace) => const SizedBox.expand();

/// A picture from the web. Empty until it's there, and when it can't be loaded.
class RemoteImage extends StatelessWidget {
  const RemoteImage(this.url, {super.key, this.width, this.height, this.fills = true});

  final String url;
  final double? width;
  final double? height;
  final bool fills;

  @override
  Widget build(BuildContext context) => SizedBox(
    width: width,
    height: height,
    child: Image(image: SavedImage(url), fit: fills ? BoxFit.cover : BoxFit.contain, excludeFromSemantics: true, errorBuilder: _nothing),
  );
}

/// An icon from a flow's `iconUrl`, in one color. [glyph] stands in for a picture that is late or can't be loaded.
class FlowIcon extends StatefulWidget {
  /// Another address is another icon, so nothing stays from the one before.
  FlowIcon(this.url, this.glyph, this.size, this.color) : super(key: ValueKey(url));

  final String? url;
  final String? glyph;
  final double size;
  final Rgba color;

  @override
  State<FlowIcon> createState() => _FlowIconState();
}

class _FlowIconState extends State<FlowIcon> {
  /// Before that people see nothing, so the built-in icon doesn't flash.
  Timer? _wait;
  var _late = false;

  @override
  void initState() {
    super.initState();
    if (widget.url != null) _wait = Timer(const Duration(milliseconds: 600), () => setState(() => _late = true));
  }

  @override
  void dispose() {
    _wait?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final FlowIcon(:url, :glyph, :size, :color) = widget;
    final text = glyph == null ? const SizedBox.shrink() : FlowText(glyph, size, color);
    if (url == null) return text;
    final standIn = OverflowBox(maxWidth: double.infinity, maxHeight: double.infinity, child: text);
    return SizedBox.square(
      dimension: size,
      child: Image(
        image: SavedImage(url),
        color: color.color,
        fit: BoxFit.contain,
        excludeFromSemantics: true,
        frameBuilder: (_, picture, frame, _) => frame != null ? picture : (_late ? standIn : const SizedBox.shrink()),
        errorBuilder: (_, _, _) => standIn,
      ),
    );
  }
}

/// A picture, drawing, emoji, icon or animation in a flow.
class MediaView extends StatelessWidget {
  const MediaView(this.media, this.flow, {super.key});

  final Object? media;
  final FlowContext flow;

  @override
  Widget build(BuildContext context) {
    final width = media.number('width') ?? 0;
    final height = media.number('height') ?? 0;
    Widget framed(Widget picture) {
      final alt = media.text('alt') ?? '';
      final shown = ClipRRect(
        borderRadius: BorderRadius.circular(flow.theme.radius),
        child: SizedBox(width: width, height: height, child: picture),
      );
      return alt.isEmpty ? ExcludeSemantics(child: shown) : Semantics(image: true, label: alt, excludeSemantics: true, child: shown);
    }

    switch (media.text('kind')) {
      case 'emoji':
        return FlowText(media.text('value') ?? '', 48, flow.theme.textPrimary);
      case 'icon3d':
        return _Icon3D(media.text('name') ?? '', media.number('size') ?? 88);
      case 'illustration':
        return IllustrationView(media.text('name') ?? '', media.number('height') ?? 160, flow);
      case 'image_url':
        final address = FlowImages.address(media, width * 2, flow.options.nextImageBaseUrl);
        final fills = media.text('fit') != 'contain';
        final picture = RemoteImage(address, fills: fills);
        final video = media['video'];
        if (video == null) return framed(picture);
        return framed(
          Stack(
            fit: StackFit.expand,
            children: [
              picture,
              VideoLayer(key: ValueKey(video.text('url')), video, flow.options, picture: address, fills: fills),
            ],
          ),
        );
      case 'device_asset':
        final image = flow.options.image(media.text('assetKey') ?? '');
        if (image == null) return const SizedBox.shrink();
        return framed(Image(image: image, fit: BoxFit.contain, excludeFromSemantics: true, errorBuilder: _nothing));
      case 'lottie_url' || 'lottie_asset':
        return AnimationMedia(key: ValueKey(media.text('url')), media, flow.options);
      default:
        return const SizedBox.shrink();
    }
  }
}

const _iconEmoji = {
  'rocket': '🚀',
  'shield': '🛡️',
  'sparkle': '✨',
  'trophy': '🏆',
  'bell': '🔔',
  'brain': '🧠', //
  'flame': '🔥',
  'heart': '🤍',
  'compass': '🧭',
  'crown': '👑',
  'chart': '📈',
  'lock': '🔒',
};

class _Icon3D extends StatelessWidget {
  const _Icon3D(this.name, this.size);

  final String name;
  final double size;

  @override
  Widget build(BuildContext context) {
    final colors = Drawings.icons3d[name];
    Color color(String key, [double opacity = 1]) => Rgba.of(colors.text(key) ?? '#888888').opacity(opacity).color;
    return ExcludeSemantics(
      child: Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular((size * 0.28).roundToDouble()),
          border: Border.all(color: color('edge', 0.45), width: 1.5),
          gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [color('from'), color('to')]),
        ),
        child: Glyph(_iconEmoji[name] ?? '✨', jsRound(size * 0.5)),
      ),
    );
  }
}

/// A full-screen picture behind a screen, with a shade so text on it can be read.
class BackgroundMedia extends StatelessWidget {
  const BackgroundMedia(this.background, this.options, {super.key});

  final Object? background;
  final KopeesOptions options;

  @override
  Widget build(BuildContext context) {
    final media = background['media'];
    final blur = background.number('blurPx') ?? 0;
    final shade = (background.number('overlayOpacity') ?? 0) / 100;
    final ImageProvider? image = switch (media.text('kind')) {
      'image_url' => SavedImage(FlowImages.address(media, FlowImages.backgroundWidth, options.nextImageBaseUrl)),
      'device_asset' => options.image(media.text('assetKey') ?? ''),
      _ => null,
    };
    Widget? picture;
    if (image != null) {
      picture = Image(image: image, fit: BoxFit.cover, excludeFromSemantics: true, errorBuilder: _nothing);
    }
    final layers = background.list('layers');
    Widget blurred(Widget picture) {
      if (blur <= 0) return picture;
      final sigma = blur * 0.57735 + 0.5;
      return ImageFiltered(
        imageFilter: ui.ImageFilter.blur(sigmaX: sigma, sigmaY: sigma, tileMode: TileMode.clamp),
        child: picture,
      );
    }

    final whole = [
      if (picture != null) layers.isEmpty ? blurred(picture) : picture,
      // Like the other SDKs, a blurred background keeps still.
      if (media['video'] case final video? when blur <= 0)
        VideoLayer(
          key: ValueKey(video.text('url')),
          video,
          options,
          picture: FlowImages.address(media, FlowImages.backgroundWidth, options.nextImageBaseUrl),
        ),
    ];
    return ExcludeSemantics(
      child: ClipRect(
        child: Stack(
          fit: StackFit.expand,
          children: [
            if (layers.isEmpty)
              ...whole
            else
              blurred(
                BackgroundLayers(
                  layers,
                  whole: Stack(fit: StackFit.expand, children: whole),
                ),
              ),
            if (shade > 0)
              // Light at the top, so the picture shows, and full strength at the bottom, behind the text.
              DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [
                      for (final alpha in [max(0.12, shade * 0.55), shade]) Color.from(alpha: alpha, red: 0, green: 0, blue: 0),
                    ],
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
