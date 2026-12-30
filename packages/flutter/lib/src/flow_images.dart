import 'color_modes.dart';
import 'flow.dart';
import 'flow_engine.dart';
import 'json.dart';

abstract final class FlowImages {
  /// Background images are asked for at this width, whatever the phone.
  static const backgroundWidth = 1080.0;

  /// The address to load, through your own Next.js image service when a flow asks for that.
  static String address(Object? media, double width, String? base) {
    final url = media.text('url') ?? '';
    if (!media.flag('cacheWithNextImage') || base == null || base.isEmpty) return url;
    return '${base.replaceFirst(RegExp(r'/+$'), '')}/_next/image?url=${Uri.encodeComponent(url)}&w=${jsText(width)}&q=80';
  }

  /// The images on the screens that can come right after this one, so they are there when the screen is.
  static Set<String> upcoming(KopeesFlow flow, String screenId, KopeesColorMode mode, String? base) {
    final found = <String>{};
    void collect(Object? value, {required bool background}) {
      if (value is List<Object?>) {
        for (final item in value) {
          collect(item, background: background);
        }
      }
      if (value.text('kind') == 'image_url') {
        found.add(address(value, background ? backgroundWidth : (value.number('width') ?? 0) * 2, base));
        return;
      }
      // A background in parts is drawn from its parts.
      final layers = background ? value.list('layers') : const <Object?>[];
      if (layers.isNotEmpty) {
        found.addAll([for (final layer in layers) ?layer.text('url')]);
        return;
      }
      for (final own in ['photo', 'stillUrl', 'iconUrl']) {
        final picture = value.text(own);
        if (picture != null) found.add(picture);
      }
      for (final MapEntry(:key, value: child) in value.fields.entries) {
        if (key != 'modes') collect(child, background: background || key == 'backgroundMedia');
      }
    }

    for (final target in FlowEngine.targets(flow, flow.screen(screenId))) {
      final screen = flow.screen(target);
      if (screen != null) collect(ColorModes.screen(screen, mode), background: false);
    }
    return found;
  }
}
