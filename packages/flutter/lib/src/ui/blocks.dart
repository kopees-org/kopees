import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'package:flutter/widgets.dart';

import '../color_modes.dart';
import '../drawings.dart';
import '../flow_run.dart';
import '../json.dart';
import '../number_picker.dart';
import '../options.dart';
import '../shapes.dart';
import 'cards.dart';
import 'drawing.dart';
import 'interactions.dart';
import 'layout.dart';
import 'look.dart';
import 'media.dart';
import 'motion.dart';
import 'number_picker_view.dart';
import 'text_field.dart';

enum BlockSlot { header, body, footer }

/// One element of a screen, in its place.
class BlockView extends StatelessWidget {
  const BlockView(this.block, this.slot, this.flow, {super.key});

  final Object? block;
  final BlockSlot slot;
  final FlowContext flow;

  @override
  Widget build(BuildContext context) {
    final layout = block['layout'];
    final header = slot == BlockSlot.header;
    final hug = header || layout.text('widthMode') == 'hug';
    final fixed = !header && layout.text('widthMode') == 'fixed' ? layout.number('widthPx') : null;
    final opacity = ((layout.number('opacity') ?? 100) / 100).clamp(0.0, 1.0);
    double space(String key) => max(0, layout.number(key) ?? 0);

    Widget view = ElementMotion(
      layout['animation'],
      child: FillsWidth(
        fills: !hug,
        child: Builder(builder: (context) => _Block(context, block, slot, flow).build()),
      ),
    );
    view = SizedBox(
      width: fixed,
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: space('paddingX'), vertical: space('paddingY')),
        child: view,
      ),
    );
    if (opacity < 1) view = Opacity(opacity: opacity, child: view);
    if (!header) view = Align(alignment: placeOf(layout.text('horizontalAlign')), heightFactor: 1, child: view);
    view = Tappable(block.text('id'), hasOwnTap: _hasOwnTap(block), child: view);
    if (InteractionHost.of(context)?.letsTapsThrough(block) ?? false) view = IgnorePointer(child: view);
    view = Moved('block:${block.text('id') ?? ''}', child: view);
    return Layered(
      layer: Shapes.layerOf(block),
      child: Transform.translate(offset: Offset(layout.number('offsetX') ?? 0, layout.number('offsetY') ?? 0), child: view),
    );
  }
}

bool _hasOwnTap(Object? block) => block.text('type') == 'button' || block.text('type') == 'icon';

Widget _column(List<Widget> children, {double gap = 12, CrossAxisAlignment align = CrossAxisAlignment.start}) =>
    Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: align, spacing: gap, children: children);

class _Block {
  _Block(this.context, this.block, this.slot, this.flow);

  final BuildContext context;
  final Object? block;
  final BlockSlot slot;
  final FlowContext flow;

  late final FlowTheme theme = flow.theme;
  late final Object? layout = block['layout'];
  late final Rgba? ink = flow.ink;
  late final Rgba surface = FlowContext.color(layout, 'backgroundColor') ?? theme.surface;
  late final Rgba border = FlowContext.color(layout, 'borderColor') ?? theme.border;

  /// Text on a card, and text on the screen itself.
  late final Rgba cardText = FlowContext.color(layout, 'textColor') ?? theme.textPrimary;
  late final Rgba openText = FlowContext.color(layout, 'textColor') ?? ink ?? theme.textPrimary;
  late final Rgba openMuted = ink?.softer ?? theme.textSecondary;
  late final Rgba accent = FlowContext.color(layout, 'accentColor') ?? theme.accent;

  /// The theme's accent may not show on a screen with its own color.
  late final Rgba mark = FlowContext.color(layout, 'accentColor') ?? ink ?? theme.accent;
  late final Rgba track = ink?.faint ?? surface;
  late final double radius = layout.number('cornerRadius') ?? theme.radius;
  late final CardLook look = CardLook(flow: flow, surface: surface, border: border, text: cardText, radius: radius);
  late final String key = block.text('answerKey') ?? block.text('id') ?? '';

  String t(String? text) => flow.copy.fill(text ?? '');
  Rgba? own(String key) => FlowContext.color(block, key);

  /// A text of the block, unless it's empty.
  String? filled(String key) {
    final text = t(block.text(key));
    return text.isEmpty ? null : text;
  }

  Widget build() {
    switch (block.text('type')) {
      case 'heading':
        final size = block.number('displaySize') ?? block.number('fontSize') ?? 28;
        final highlight = block.text('highlight');
        return Stretch(
          child: FlowText(
            t(block.text('text')),
            size,
            own('textColor') ?? openText,
            weight: block.text('fontWeight') ?? '700',
            align: block.text('align'),
            line: jsRound(size * (block.number('lineHeight') ?? 1.2)),
            font: theme.font,
            mark: highlight == null ? null : (text: highlight, color: own('highlightColor') ?? theme.accent),
            isHeading: true,
            style: block['textStyle'],
          ),
        );
      case 'subtext':
        final size = block.number('fontSize') ?? 15;
        return Stretch(
          child: FlowText(
            t(block.text('text')),
            size,
            own('textColor') ?? FlowContext.color(layout, 'textColor') ?? openMuted,
            weight: block.text('fontWeight') ?? '400',
            align: block.text('align'),
            line: jsRound(size * (block.number('lineHeight') ?? 1.48)),
            style: block['textStyle'],
          ),
        );
      case 'badge':
        return _placed(
          _badge(
            t(block.text('text')),
            own('textColor') ?? accent,
            own('bgColor') ?? surface,
            own('borderColor') ?? border,
            block['textStyle'],
          ),
          block.text('align'),
        );
      case 'media':
        return _media();
      case 'icon':
        return _icon();
      case 'switch':
        return _switch();
      case 'button':
        return _button();
      case 'spacer' when block['shape'] != null:
        return Stretch(child: ShapeView(block['shape'], placeOf(layout.text('horizontalAlign')), theme));
      case 'spacer':
        return Stretch(
          child: SizedBox(
            height: block.number('heightPx') ?? 16,
            child: block.flag('showDivider')
                ? Center(
                    child: Stretch(
                      child: SizedBox(height: 1, child: ColoredBox(color: (own('dividerColor') ?? border).color)),
                    ),
                  )
                : null,
          ),
        );
      case 'hero':
        final align = block.text('align') ?? 'center';
        return Stretch(
          child: _column(gap: 14, align: sideOf(align), [
            if (filled('badge') case final badge?) _badge(badge, accent, surface, border),
            ?_picture(),
            ?title(block.text('title'), align),
            ?_subtitle(block.text('subtitle'), align),
          ]),
        );
      case 'quiz_single' || 'quiz_multi':
        return _quiz();
      case 'text_input':
        return _input();
      case 'social_proof':
        return _reviews();
      case 'loader':
        return _Loader(this);
      case 'permission':
        return _permission();
      case 'feature_list':
        return _features();
      case 'media_showcase':
        return Stretch(
          child: _column(gap: 14, align: CrossAxisAlignment.center, [
            if (block['media'] != null) MediaView(block['media'], flow),
            if (filled('captionBadge') case final badge?) _badge(badge, accent, surface, border),
            ?title(block.text('title'), 'center'),
            ?_subtitle(block.text('description'), 'center'),
          ]),
        );
      case 'comparison':
        return _comparison();
      case 'paywall_handoff':
        return _timeline();
      case 'custom':
        final screen = flow.options.customScreens[block.text('componentName')];
        if (screen == null) return const SizedBox.shrink();
        return screen(
          context,
          KopeesCustomScreen(
            answers: flow.copy.answers,
            props: block['props'].fields,
            next: () => flow.actions.next(),
            setAnswer: (key, value) => flow.actions.answer(key, toJson(value)),
          ),
        );
      default:
        return const SizedBox.shrink();
    }
  }

  Widget? title(String? text, [String? align]) => text == null || text.isEmpty
      ? null
      : Stretch(
          child: FlowText(t(text), 28, openText, weight: '700', align: align, line: 34, font: theme.font, isHeading: true),
        );

  Widget? _subtitle(String? text, [String? align]) =>
      text == null || text.isEmpty ? null : Stretch(child: FlowText(t(text), 16, openMuted, align: align, line: 23));

  /// Something narrow in a block that can be wide.
  Widget _placed(Widget child, String? side) =>
      FillsWidth.of(context) ? Align(alignment: placeOf(side), heightFactor: 1, child: child) : child;

  /// The block's picture, or its emoji.
  Widget? _picture() {
    if (block['media'] case final media?) return MediaView(media, flow);
    final emoji = block.text('emoji') ?? '';
    return emoji.isEmpty ? null : ExcludeSemantics(child: FlowText(emoji, 48, openText));
  }

  Widget _media() {
    final sticker = block.text('sticker');
    final Widget picture = sticker != null && Drawings.kindOf(sticker) != StickerKind.unknown
        ? StickerView(sticker, block.number('stickerSize') ?? 200, theme)
        : block['media'] == null
        ? const SizedBox.shrink()
        : MediaView(block['media'], flow);
    final placed = _placed(block.text('frame') == 'phone' ? _phoneFrame(picture) : picture, block.text('align'));
    return block.flag('fullBleed') ? Bleed(by: FlowContext.side, child: placed) : placed;
  }

  // Buttons and switches

  void _act() {
    final host = InteractionHost.of(context);
    if (host?.forTap(block.text('id')) case final interaction?) return host!.tap(interaction);
    final actions = flow.actions;
    switch (block.text('action')) {
      case 'none':
        break;
      case 'back':
        actions.back();
      case 'complete':
        actions.complete();
      case 'permission':
        actions.ask(block.text('permissionType') ?? 'push');
      case 'toggle_theme':
        actions.setMode(flow.mode == KopeesColorMode.dark ? KopeesColorMode.light : KopeesColorMode.dark);
      case 'set_light_mode':
        actions.setMode(KopeesColorMode.light);
      case 'set_dark_mode':
        actions.setMode(KopeesColorMode.dark);
      case 'open_url':
        if (block.text('url') case final url?) actions.open(url);
      case 'skip':
        actions.next(skipping: true);
      default:
        actions.next();
    }
  }

  Widget _icon() {
    final variant = block.text('variant');
    final size = block.number('containerSize') ?? 44;
    final color = own('iconColor') ?? (variant == 'filled' ? theme.primaryText : cardText);
    final fill =
        own('bgColor') ??
        switch (variant) {
          'filled' => theme.primary,
          'tinted' => surface,
          _ => Rgba.clear,
        };
    final corners = switch (block.text('shape')) {
      'circle' => size / 2,
      'rounded' => jsRound(size * 0.28),
      _ => 4.0,
    };
    final label = block.flag('showLabel') ? filled('label') : null;
    final line = variant == 'outline' || variant == 'tinted' ? own('borderColor') ?? border : null;
    return _placed(
      Pressable(
        label: filled('label') ?? (block.text('icon') ?? '').replaceAll('_', ' '),
        onTap: _act,
        child: Container(
          height: size,
          constraints: BoxConstraints(minWidth: size),
          decoration: box(fill, corners, line, 1),
          padding: EdgeInsets.symmetric(horizontal: label == null ? 0 : 12),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            spacing: 6,
            children: [
              FlowIcon(block.text('iconUrl'), _glyph(block.text('icon'), flow.mode), block.number('size') ?? 20, color),
              if (label != null) Flexible(child: FlowText(label, 13, color, weight: '600')),
            ],
          ),
        ),
      ),
      slot == BlockSlot.header ? 'center' : block.text('align'),
    );
  }

  Widget _button() {
    final variant = block.text('variant') ?? 'primary';
    final small = block.text('size') == 'sm' || slot == BlockSlot.header;
    final height =
        layout.number('heightPx') ??
        (small
            ? 34
            : block.text('size') == 'lg'
            ? 54
            : 48);
    final fill =
        own('bgColor') ??
        switch (variant) {
          'primary' => theme.primary,
          'secondary' => surface,
          _ => Rgba.clear,
        };
    final color =
        own('textColor') ??
        switch (variant) {
          'primary' => theme.primaryText,
          'secondary' => cardText,
          _ => theme.textSecondary,
        };
    final corners = min(height / 2, layout.number('cornerRadius') ?? (small ? height / 2 : theme.radius));
    final size = small ? 13.0 : 16.0;
    return Pressable(
      label: t(block.text('label')),
      onTap: _act,
      child: Stretch(
        child: Container(
          height: height,
          decoration: box(fill, corners, variant == 'secondary' ? own('borderColor') ?? border : null, 1),
          padding: EdgeInsets.symmetric(horizontal: small ? 12 : 18),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            spacing: 6,
            children: [
              if (block.text('iconUrl') != null || block.text('icon') != null)
                FlowIcon(block.text('iconUrl'), block.text('icon') == null ? null : _glyph(block.text('icon'), flow.mode), size, color),
              Flexible(
                child: FlowText(
                  t(block.text('label')),
                  size,
                  color,
                  weight: '700',
                  align: 'center',
                  font: theme.buttonFont,
                  style: block['textStyle'],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _switch() {
    final action = block.text('action');
    final answer = flow.copy.answers[key];
    final on = action == 'toggle_theme' ? flow.mode == KopeesColorMode.dark : (answer is bool ? answer : block.flag('defaultChecked'));
    final color = own('textColor') ?? cardText;
    final label = t(block.text('label'));
    final control = _SwitchView(
      on: on,
      label: label,
      onColor: own('activeTrackColor') ?? theme.primary,
      offColor: own('inactiveTrackColor') ?? border,
      thumb: own('thumbColor') ?? Rgba.white,
      onChange: (next) {
        if (action == 'toggle_theme') return flow.actions.setMode(next ? KopeesColorMode.dark : KopeesColorMode.light);
        flow.actions.answer(key, next);
        if (action == 'permission' && next) flow.actions.ask(block.text('permissionType') ?? 'push');
      },
    );
    if (block.flag('compact') || slot == BlockSlot.header) {
      return Container(
        decoration: box(own('bgColor') ?? surface, 999, border, 1),
        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          spacing: 6,
          children: [
            Flexible(
              child: ExcludeSemantics(child: FlowText(label, 12, color, weight: '600')),
            ),
            control,
          ],
        ),
      );
    }
    return optionCard(own('bgColor') ?? surface, border, [
      Rest(
        child: _column(gap: 2, [
          ExcludeSemantics(child: FlowText(label, 16, color, weight: '600')),
          if (filled('subtitle') case final subtitle?) FlowText(subtitle, 13, theme.textSecondary),
        ]),
      ),
      control,
    ]);
  }

  // Questions

  Widget _quiz() {
    final several = block.text('type') == 'quiz_multi';
    final answer = flow.copy.answers[key];
    final picked = answer is List<Object?> ? answer : [answer];
    final display = block.text('display') ?? 'list';
    final options = [
      for (final option in block.list('options'))
        Pressable(
          key: ValueKey(option.text('id')),
          label: [t(option.text('label')), t(option.text('subtitle'))].where((text) => text.isNotEmpty).join(', '),
          scale: display == 'list' ? 1 : 0.95,
          picked: picked.contains(option['id']),
          onTap: () => _pick(option['id'], several, answer),
          child: switch (display) {
            'list' => _option(option, picked.contains(option['id']), several),
            'chips' => _chip(option, picked.contains(option['id'])),
            _ => _tile(option, picked.contains(option['id'])),
          },
        ),
    ];
    return _column(gap: 10, [
      ?title(block.text('question')),
      ?_subtitle(block.text('subtitle')),
      if (display == 'list')
        _column(gap: 10, options)
      else
        Rows(style: display == 'chips' ? RowStyle.fitting : RowStyle.pairs, gap: 10, children: options),
    ]);
  }

  void _pick(Object? id, bool several, Object? answer) {
    if (!several) {
      flow.actions.answer(key, id);
      if (block.flag('autoAdvance')) flow.actions.next();
      return;
    }
    // In the order they were picked, like the other SDKs.
    final before = answer is List<Object?> ? answer : const <Object?>[];
    flow.actions.answer(key, before.contains(id) ? [...before.where((each) => each != id)] : [...before, id]);
  }

  Widget _option(Object? option, bool picked, bool several) {
    final sticker = option.text('sticker');
    final emoji = option.text('emoji') ?? '';
    return optionCard(picked ? theme.surfaceActive : surface, picked ? theme.primary : border, [
      if (sticker != null) StickerView(sticker, 36, theme) else if (emoji.isNotEmpty) FlowText(emoji, 22, cardText),
      _words(option.text('label'), option.text('subtitle')),
      if (several) FlowText(picked ? '✓' : '○', 14, picked ? accent : theme.textSecondary),
    ]);
  }

  Widget _words(String? label, String? subtitle) => Rest(
    child: _column(gap: 2, [
      FlowText(t(label), 16, cardText, weight: '600'),
      if (subtitle != null && subtitle.isNotEmpty) FlowText(t(subtitle), 13, theme.textSecondary),
    ]),
  );

  /// A quiz option as a small pill.
  Widget _chip(Object? option, bool picked) => Container(
    decoration: box(picked ? theme.surfaceActive : surface, 999, picked ? theme.primary : border, 2),
    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      spacing: 8,
      children: [
        if (option.text('sticker') ?? option.text('emoji') case final sticker?) StickerView(sticker, 24, theme),
        Flexible(child: FlowText(t(option.text('label')), 16, cardText, weight: '600')),
      ],
    ),
  );

  /// A quiz option as a tile with a big picture.
  Widget _tile(Object? option, bool picked) {
    final subtitle = option.text('subtitle') ?? '';
    return Stack(
      children: [
        Container(
          width: double.infinity,
          constraints: const BoxConstraints(minHeight: 176),
          decoration: box(picked ? theme.surfaceActive : surface, radius + 4, picked ? theme.primary : border, 2),
          padding: const EdgeInsets.all(14),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            spacing: 12,
            children: [
              if (option.text('sticker') ?? option.text('emoji') case final sticker?)
                StickerView(sticker, 92, theme, outline: option.text('sticker') != null && !Drawings.isCutout(sticker)),
              _column(gap: 8, align: CrossAxisAlignment.center, [
                FlowText(t(option.text('label')), 16, cardText, weight: '600', align: 'center'),
                if (subtitle.isNotEmpty) FlowText(t(subtitle), 13, theme.textSecondary, align: 'center'),
              ]),
            ],
          ),
        ),
        if (picked)
          Positioned(
            top: 10,
            right: 10,
            child: Container(
              width: 24,
              height: 24,
              alignment: Alignment.center,
              decoration: box(theme.primary, 12),
              child: FlowText('✓', 13, theme.primaryText, weight: '800', grows: false),
            ),
          ),
      ],
    );
  }

  Widget _input() {
    final label = filled('label') ?? block.text('placeholder') ?? '';
    final answer = flow.copy.answers[key];
    final Widget field;
    if (block['picker'] case final picker?) {
      field = NumberPickerView(
        picker: NumberPicker(picker),
        answer: answer,
        theme: theme,
        label: label,
        colors: (text: openText, muted: openMuted, accent: mark, track: track),
        room: flow.width - 2 * (FlowContext.side + (layout.number('paddingX') ?? 0)),
        onMove: (value) => flow.actions.answer(key, value, FlowInput.moving),
        onSettle: (value) => flow.actions.answer(key, value),
      );
    } else {
      field = FlowTextField(
        text: answer is String ? answer : '',
        label: label,
        placeholder: block.text('placeholder') ?? '',
        color: cardText,
        muted: theme.textSecondary,
        cursor: mark,
        decoration: box(surface, radius, border, 1.5),
        onChanged: (text) => flow.actions.answer(key, text, FlowInput.typed),
      );
    }
    return _column(gap: 10, [?title(block.text('label')), ?_subtitle(block.text('subtitle')), field]);
  }

  // Lists

  Widget _reviews() {
    final rating = block.number('rating') ?? 5;
    final stars = '★' * jsRound(rating).toInt().clamp(0, 10);
    final number = rating.toStringAsFixed(1);
    final count = block.text('ratingCountLabel') ?? '';
    final items = block.list('testimonials');
    final style = block.text('display') ?? 'list';
    Widget spoken(Widget child) => Semantics(label: '$number of 5 stars, $count', excludeSemantics: true, child: child);
    if (cardStyles.contains(style)) {
      return _column(gap: 18, [
        spoken(
          SizedBox(
            width: double.infinity,
            child: Column(
              spacing: 2,
              children: [
                FlowText(number, 68, openText, weight: '800', line: 76, font: theme.font),
                FlowText(stars, 22, mark, spacing: 3),
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: FlowText(count, 14, openMuted, weight: '600', align: 'center'),
                ),
              ],
            ),
          ),
        ),
        ?title(block.text('headline'), 'center'),
        CardSet(
          items: items,
          style: style,
          width: flow.width,
          dots: openText,
          card: (item, index, width, shown) => ReviewCard(item, index: index, width: width, style: shown, look: look, stars: accent),
        ),
      ]);
    }
    return _column([
      spoken(FlowText('$stars $number · $count', 14, accent, weight: '700')),
      ?title(block.text('headline')),
      for (final item in items)
        _plainCard(8, [
          FlowText('“${t(item.text('quote'))}”', 15, cardText, line: 22),
          FlowText(
            '— ${[item.text('author') ?? '', item.text('role') ?? ''].where((text) => text.isNotEmpty).join(', ')}',
            13,
            theme.textSecondary,
            weight: '500',
          ),
        ]),
    ]);
  }

  Widget _features() {
    final items = block.list('items');
    final style = block.text('display') ?? 'list';
    return _column([
      ?title(block.text('headline')),
      ?_subtitle(block.text('subtitle')),
      if (cardStyles.contains(style))
        CardSet(
          items: items,
          style: style,
          width: flow.width,
          dots: openText,
          card: (item, index, width, shown) =>
              FeatureCard(item, width: width, style: shown, wide: shown == 'grid' && items.length.isOdd && index == 0, look: look),
        )
      else
        _column(gap: 10, [
          for (final item in items)
            MergeSemantics(
              child: optionCard(surface, border, [
                if (item.text('sticker') case final sticker?)
                  StickerView(sticker, 44, theme)
                else
                  ExcludeSemantics(child: FlowText(item.text('icon') ?? '', 20, accent)),
                _words(item.text('title'), item.text('description')),
              ]),
            ),
        ]),
    ]);
  }

  Widget _comparison() => _column([
    ?title(block.text('headline')),
    _column(gap: 8, [
      for (final row in block.list('rows'))
        _plainCard(12, [
          FlowText(t(row.text('metric')), 16, cardText, weight: '600'),
          Stretch(
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 8,
              children: [
                Flexible(child: FlowText('${block.text('beforeLabel') ?? ''}: ${row.text('before') ?? ''}', 13, theme.textSecondary)),
                Flexible(child: FlowText('${block.text('afterLabel') ?? ''}: ${row.text('after') ?? ''}', 13, accent, weight: '700')),
              ],
            ),
          ),
        ]),
    ]),
  ]);

  /// Only in older flows: Studio doesn't offer it any more.
  Widget _timeline() => _column([
    if (filled('badge') case final badge?) _badge(badge, accent, surface, border),
    ?title(block.text('headline')),
    _column(gap: 10, [
      for (final step in block.list('timeline'))
        MergeSemantics(
          child: optionCard(surface, border, [
            Container(
              decoration: box(theme.surfaceActive, 8),
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              child: FlowText(step.text('day') ?? '', 12, accent, weight: '700'),
            ),
            _words(step.text('title'), step.text('subtitle')),
          ]),
        ),
    ]),
  ]);

  Widget _permission() {
    final allow = t(block.text('allowLabel'));
    final skip = t(block.text('skipLabel'));
    return Stretch(
      child: _column(align: CrossAxisAlignment.center, [
        ?_picture(),
        ?title(block.text('title'), 'center'),
        ?_subtitle(block.text('description'), 'center'),
        Pressable(
          label: allow,
          onTap: () => flow.actions.ask(block.text('permissionType') ?? 'push'),
          child: Stretch(
            child: Container(
              height: 52,
              alignment: Alignment.center,
              decoration: box(FlowContext.color(layout, 'backgroundColor') ?? theme.primary, min(26, theme.radius)),
              child: FlowText(
                allow,
                16,
                FlowContext.color(layout, 'textColor') ?? theme.primaryText,
                weight: '700',
                align: 'center',
                font: theme.buttonFont,
              ),
            ),
          ),
        ),
        Pressable(
          label: skip,
          onTap: () => flow.actions.next(skipping: true),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: FlowText(skip, 15, openMuted, align: 'center'),
          ),
        ),
      ]),
    );
  }

  // Cards in a plain list

  Widget optionCard(Rgba fill, Rgba line, List<Widget> children, {double? corners}) => Stretch(
    child: Container(
      decoration: box(fill, corners ?? radius, line, 1.5),
      padding: const EdgeInsets.all(16),
      child: Row(mainAxisSize: FillsWidth.of(context) ? MainAxisSize.max : MainAxisSize.min, spacing: 12, children: children),
    ),
  );

  Widget _plainCard(double gap, List<Widget> children) => MergeSemantics(
    child: Stretch(
      child: Container(
        decoration: box(surface, radius, border, 1),
        padding: const EdgeInsets.all(16),
        child: _column(gap: gap, children),
      ),
    ),
  );
}

// Small parts

Widget _badge(String text, Rgba color, Rgba fill, Rgba line, [Object? style]) => Container(
  decoration: box(fill, 999, line, 1),
  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
  child: FlowText(text, 11, color, weight: '700', spacing: 0.8, style: style),
);

/// A drawn phone around a picture.
Widget _phoneFrame(Widget picture) {
  final dark = Rgba.of('#15161A');
  return Container(
    decoration: box(dark, 38, Rgba.of('#3A3C44'), 1.5),
    padding: const EdgeInsets.all(8),
    child: Stack(
      alignment: Alignment.topCenter,
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(30),
          child: ColoredBox(
            color: const Color(0xFFFFFFFF),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minWidth: 200, minHeight: 390),
              child: Align(widthFactor: 1, heightFactor: 1, child: picture),
            ),
          ),
        ),
        Positioned(top: 10, child: Container(width: 62, height: 18, decoration: box(dark, 9))),
      ],
    ),
  );
}

const _glyphs = {
  'sun': '☀',
  'moon': '☾',
  'arrow_right': '→',
  'arrow_left': '←',
  'chevron_right': '›',
  'chevron_left': '‹',
  'close': '✕',
  'check': '✓', //
  'skip_forward': '⏭',
  'bell': '🔔',
  'sparkles': '✦',
  'star': '★',
  'heart': '♥',
  'shield': '🛡',
  'lock': '🔒',
  'settings': '⚙',
  'info': 'ⓘ',
  'help': '?',
  'user': '👤',
  'home': '⌂',
  'bolt': '⚡',
  'flame': '🔥',
  'globe': '🌐',
  'eye': '◉',
  'share': '↗',
};

String _glyph(String? name, KopeesColorMode mode) =>
    name == 'theme_auto' ? (mode == KopeesColorMode.dark ? '☀' : '☾') : _glyphs[name] ?? '✦';

/// A switch that looks like the phone's own, with a flow's colors.
class _SwitchView extends StatelessWidget {
  const _SwitchView({
    required this.on,
    required this.label,
    required this.onColor,
    required this.offColor,
    required this.thumb,
    required this.onChange,
  });

  final bool on;
  final String label;
  final Rgba onColor;
  final Rgba offColor;
  final Rgba thumb;
  final void Function(bool on) onChange;

  @override
  Widget build(BuildContext context) {
    final wide = Platform.isIOS;
    void toggle() => onChange(!on);
    return Semantics(
      toggled: on,
      label: label,
      onTap: toggle,
      excludeSemantics: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: toggle,
        child: TweenAnimationBuilder(
          tween: Tween(end: on ? 1.0 : 0.0),
          duration: const Duration(milliseconds: 180),
          curve: Curves.easeOut,
          builder: (context, at, _) => CustomPaint(
            size: wide ? const Size(51, 31) : const Size(47, 27),
            painter: _SwitchPainter(at, Color.lerp(offColor.color, onColor.color, at)!, thumb.color, wide: wide),
          ),
        ),
      ),
    );
  }
}

class _SwitchPainter extends CustomPainter {
  const _SwitchPainter(this.at, this.track, this.thumb, {required this.wide});

  final double at;
  final Color track;
  final Color thumb;
  final bool wide;

  @override
  void paint(Canvas canvas, Size size) {
    final box = wide ? Offset.zero & size : Rect.fromCenter(center: size.center(Offset.zero), width: 34, height: 14);
    canvas.drawRRect(RRect.fromRectAndRadius(box, Radius.circular(box.height / 2)), Paint()..color = track);
    final radius = wide ? 13.5 : 10.0;
    final first = wide ? 15.5 : box.left + radius - 1;
    final place = Offset(first + at * (size.width - first * 2), size.height / 2);
    canvas
      ..drawCircle(place + Offset(0, wide ? 2 : 1), radius + 0.5, Paint()..color = const Color(0x1F000000))
      ..drawCircle(place, radius, Paint()..color = thumb);
  }

  @override
  bool shouldRepaint(_SwitchPainter old) => old.at != at || old.track != track || old.thumb != thumb;
}

/// Steps that are ticked off one by one, or a number that counts to 100.
class _Loader extends StatefulWidget {
  const _Loader(this.look);

  final _Block look;

  @override
  State<_Loader> createState() => _LoaderState();
}

class _LoaderState extends State<_Loader> {
  late final List<String> _steps = widget.look.block.list('steps').whereType<String>().toList();
  late final double _total = widget.look.block.number('durationMs') ?? 3200;
  final _watch = Stopwatch()..start();
  late final Timer _timer;
  int _done = 0;
  int _percent = 0;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(milliseconds: 50), (_) => _count());
  }

  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }

  void _count() {
    final passed = _watch.elapsedMilliseconds;
    final done = min(_steps.length, passed ~/ max(400, _total / max(1, _steps.length)));
    // Slows down near the end, like something that's really being worked out.
    final percent = jsRound((1 - pow(1 - min(1, passed / (_total * 0.94)), 1.7)) * 100).toInt();
    if (done != _done || percent != _percent) {
      setState(() {
        _done = done;
        _percent = percent;
      });
    }
    if (passed < _total) return;
    _timer.cancel();
    if (widget.look.block.flag('autoAdvance')) widget.look.flow.actions.next();
  }

  @override
  Widget build(BuildContext context) {
    final look = widget.look;
    final theme = look.theme;
    final title = look.title(look.block.text('title'), 'center');
    if (look.block.text('display') == 'percent') {
      final step = _steps.isEmpty ? '' : _steps[min(_done, _steps.length - 1)];
      return _column(gap: 18, align: CrossAxisAlignment.center, [
        FlowText('$_percent%', 104, look.openText, weight: '800', line: 116, font: theme.font, lines: 1, evenNumbers: true, grows: false),
        Container(
          height: 14,
          width: double.infinity,
          decoration: box(look.track, 7),
          clipBehavior: Clip.antiAlias,
          alignment: Alignment.centerLeft,
          child: FractionallySizedBox(
            widthFactor: _percent / 100,
            heightFactor: 1,
            child: DecoratedBox(decoration: box(look.mark, 7)),
          ),
        ),
        ?title,
        Stretch(child: FlowText(look.t(step), 16, look.openMuted, align: 'center', line: 23)),
      ]);
    }
    return _column(gap: 14, [
      ?title,
      _column(gap: 10, [
        for (final (index, step) in _steps.indexed)
          look.optionCard(look.surface, index < _done ? theme.primary : look.border, corners: theme.radius, [
            ExcludeSemantics(child: FlowText(index < _done ? '✓' : '•', 14, index < _done ? look.accent : theme.textSecondary)),
            Rest(child: FlowText(look.t(step), 16, look.cardText, weight: '600')),
          ]),
      ]),
    ]);
  }
}
