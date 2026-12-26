import 'dart:async';
import 'dart:math';

import 'package:flutter/rendering.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/widgets.dart';

import '../color_modes.dart';
import '../drawings.dart';
import '../json.dart';
import 'drawing.dart';
import 'layout.dart';
import 'look.dart';
import 'media.dart';
import 'motion.dart';

/// What cards look like in a block.
class CardLook {
  const CardLook({required this.flow, required this.surface, required this.border, required this.text, required this.radius});

  final FlowContext flow;
  final Rgba surface;
  final Rgba border;
  final Rgba text;
  final double radius;

  String t(String? text) => flow.copy.fill(text ?? '');
}

const cardStyles = {'grid', 'carousel', 'marquee', 'columns'};
const _gap = 12.0;

/// [width] is null when a card has its own.
typedef CardBuilder = Widget Function(Object? item, int index, double? width, String style);

/// Lays out cards in one of the ways that isn't a plain list.
class CardSet extends StatelessWidget {
  const CardSet({super.key, required this.items, required this.style, required this.width, required this.dots, required this.card});

  final List<Object?> items;
  final String style;
  final double width;
  final Rgba dots;
  final CardBuilder card;

  @override
  Widget build(BuildContext context) {
    final inner = max(0.0, width - FlowContext.side * 2);
    final half = (inner - _gap) / 2;
    List<Widget> lane(int lane, double? width) => [
      for (final (index, item) in Drawings.driftOrder(items.indexed.toList(), lane, 4)) card(item, index, width, style),
    ];
    // Nothing moves by itself when animations are off, so people swipe or see a grid instead.
    final shown = switch (style) {
      'marquee' when reducesMotion(context) => 'carousel',
      'columns' when reducesMotion(context) => 'grid',
      _ => style,
    };
    switch (shown) {
      case 'carousel':
        final own = min(340.0, inner * 0.86);
        return _Carousel(width: own, dots: dots, cards: [for (final (index, item) in items.indexed) card(item, index, own, 'carousel')]);
      case 'grid':
        // An odd one out comes first, over the full width.
        return Rows(
          style: RowStyle.pairsWideFirst,
          gap: _gap,
          children: [for (final (index, item) in items.indexed) card(item, index, items.length.isOdd && index == 0 ? inner : half, 'grid')],
        );
      case 'marquee':
        return Bleed(
          by: FlowContext.side,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            spacing: _gap,
            children: [
              for (var row = 0; row < (items.length > 3 ? 2 : 1); row++)
                _Drift(axis: Axis.horizontal, back: row == 1, cards: lane(row, null)),
            ],
          ),
        );
      default:
        return SizedBox(
          height: 380,
          child: Row(
            spacing: _gap,
            children: [
              for (var column = 0; column < 2; column++)
                SizedBox(
                  width: half,
                  height: 380,
                  child: _Drift(axis: Axis.vertical, back: column == 1, cards: lane(column, half)),
                ),
            ],
          ),
        );
    }
  }
}

/// One endless row or column. The second copy follows the first, then it starts over unseen.
class _Drift extends StatefulWidget {
  const _Drift({required this.axis, required this.back, required this.cards});

  final Axis axis;
  final bool back;
  final List<Widget> cards;

  @override
  State<_Drift> createState() => _DriftState();
}

class _DriftState extends State<_Drift> with SingleTickerProviderStateMixin {
  final _seconds = ValueNotifier(0.0);
  late final Ticker _ticker;

  @override
  void initState() {
    super.initState();
    _ticker = createTicker((elapsed) => _seconds.value = elapsed.inMicroseconds / 1e6);
    unawaited(_ticker.start());
  }

  @override
  void dispose() {
    _ticker.dispose();
    _seconds.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isRow = widget.axis == Axis.horizontal;
    final Widget lane = isRow
        ? Padding(
            padding: const EdgeInsets.only(right: _gap),
            child: IntrinsicHeight(
              child: Row(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: _gap,
                children: widget.cards,
              ),
            ),
          )
        : Padding(
            padding: const EdgeInsets.only(bottom: _gap),
            child: Column(mainAxisSize: MainAxisSize.min, spacing: _gap, children: widget.cards),
          );
    return _DriftLayout(
      axis: widget.axis,
      back: widget.back,
      seconds: _seconds,
      children: [
        RepaintBoundary(child: lane),
        RepaintBoundary(child: ExcludeSemantics(child: lane)),
      ],
    );
  }
}

class _DriftLayout extends MultiChildRenderObjectWidget {
  const _DriftLayout({required this.axis, required this.back, required this.seconds, super.children});

  final Axis axis;
  final bool back;
  final ValueNotifier<double> seconds;

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderDrift(axis, back, seconds);
}

class _DriftData extends ContainerBoxParentData<RenderBox> {}

class _RenderDrift extends RenderBox
    with ContainerRenderObjectMixin<RenderBox, _DriftData>, RenderBoxContainerDefaultsMixin<RenderBox, _DriftData> {
  _RenderDrift(this.axis, this.back, this.seconds);

  /// Points per second: slow enough to read.
  static const _pace = 13;

  final Axis axis;
  final bool back;
  final ValueNotifier<double> seconds;
  final _clip = LayerHandle<ClipRectLayer>();
  double _length = 0;

  @override
  void setupParentData(RenderBox child) {
    if (child.parentData is! _DriftData) child.parentData = _DriftData();
  }

  @override
  void attach(PipelineOwner owner) {
    super.attach(owner);
    seconds.addListener(markNeedsPaint);
  }

  @override
  void detach() {
    seconds.removeListener(markNeedsPaint);
    super.detach();
  }

  @override
  void dispose() {
    _clip.layer = null;
    super.dispose();
  }

  @override
  bool get isRepaintBoundary => true;

  @override
  void performLayout() {
    final isRow = axis == Axis.horizontal;
    final free = isRow ? const BoxConstraints() : BoxConstraints(minWidth: constraints.minWidth, maxWidth: constraints.maxWidth);
    for (final child in getChildrenAsList()) {
      child.layout(free, parentUsesSize: true);
    }
    final lane = firstChild!.size;
    _length = isRow ? lane.width : lane.height;
    size = constraints.constrain(
      isRow
          ? Size(constraints.hasBoundedWidth ? constraints.maxWidth : lane.width, lane.height)
          : Size(lane.width, constraints.hasBoundedHeight ? constraints.maxHeight : lane.height),
    );
  }

  Offset _placeOf(int copy) {
    final travelled = _length == 0 ? 0.0 : seconds.value * _pace % _length;
    final at = (back ? travelled - _length : -travelled) + copy * _length;
    return axis == Axis.horizontal ? Offset(at, 0) : Offset(0, at);
  }

  @override
  void applyPaintTransform(RenderBox child, Matrix4 transform) {
    final place = _placeOf(identical(child, firstChild) ? 0 : 1);
    transform.translateByDouble(place.dx, place.dy, 0, 1);
  }

  @override
  void paint(PaintingContext context, Offset offset) {
    _clip.layer = context.pushClipRect(needsCompositing, offset, Offset.zero & size, (context, offset) {
      for (final (copy, child) in getChildrenAsList().indexed) {
        context.paintChild(child, _placeOf(copy) + offset);
      }
    }, oldLayer: _clip.layer);
  }
}

/// Stops at a card. A swipe goes to the next one, however hard it is.
class _CardPhysics extends ScrollPhysics {
  const _CardPhysics(this.page, {super.parent});

  final double page;

  @override
  _CardPhysics applyTo(ScrollPhysics? ancestor) => _CardPhysics(page, parent: buildParent(ancestor));

  @override
  Simulation? createBallisticSimulation(ScrollMetrics position, double velocity) {
    if (position.outOfRange) return super.createBallisticSimulation(position, velocity);
    final at = position.pixels / page;
    final card = velocity > 80
        ? at.ceil()
        : velocity < -80
        ? at.floor()
        : at.round();
    final target = (card * page).clamp(position.minScrollExtent, position.maxScrollExtent);
    if ((target - position.pixels).abs() < 0.5) return null;
    return ScrollSpringSimulation(spring, position.pixels, target, velocity, tolerance: toleranceFor(position));
  }

  @override
  bool get allowImplicitScrolling => false;
}

class _Carousel extends StatefulWidget {
  const _Carousel({required this.width, required this.dots, required this.cards});

  final double width;
  final Rgba dots;
  final List<Widget> cards;

  @override
  State<_Carousel> createState() => _CarouselState();
}

class _CarouselState extends State<_Carousel> {
  int _page = 0;

  @override
  Widget build(BuildContext context) {
    final page = widget.width + _gap;
    return Column(
      mainAxisSize: MainAxisSize.min,
      spacing: 14,
      children: [
        Bleed(
          by: FlowContext.side,
          child: NotificationListener<ScrollUpdateNotification>(
            onNotification: (scroll) {
              final now = (scroll.metrics.pixels / page).round().clamp(0, widget.cards.length - 1);
              if (now != _page) setState(() => _page = now);
              return false;
            },
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              physics: _CardPhysics(page),
              padding: const EdgeInsets.symmetric(horizontal: FlowContext.side),
              child: IntrinsicHeight(
                child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: _gap, children: widget.cards),
              ),
            ),
          ),
        ),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          spacing: 6,
          children: [
            for (var index = 0; index < widget.cards.length; index++)
              AnimatedContainer(
                duration: const Duration(milliseconds: 220),
                curve: Curves.easeOut,
                width: index == _page ? 20 : 7,
                height: 7,
                decoration: box(widget.dots.opacity(index == _page ? 1 : 0.3), 4),
              ),
          ],
        ),
      ],
    );
  }
}

// The cards

/// [wide] is the odd one out in a grid: a row over the full width.
class FeatureCard extends StatelessWidget {
  const FeatureCard(this.item, {super.key, required this.width, required this.style, required this.wide, required this.look});

  final Object? item;
  final double? width;
  final String style;
  final bool wide;
  final CardLook look;

  @override
  Widget build(BuildContext context) {
    final theme = look.flow.theme;
    final own = FlowContext.color(item, 'color');
    final color = own == null ? look.text : Rgba.of(own.readableText);
    final big = style == 'carousel';
    final row = style == 'marquee';
    final padding = big ? 24.0 : 16.0;
    final corners = BorderRadius.circular(look.radius + 6);
    final photo = item.text('photo');
    final description = item.text('description') ?? '';

    final words = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 4,
      children: [
        FlowText(
          look.t(item.text('title')),
          big
              ? 26
              : wide
              ? 19
              : 16,
          color,
          weight: '800',
          line: big
              ? 31
              : wide
              ? 24
              : 20,
          font: theme.font,
        ),
        if (description.isNotEmpty)
          FlowText(look.t(description), big ? 16 : 13, own == null ? theme.textSecondary : color, line: big ? 22 : 18),
      ],
    );
    Widget sticker(double size) => StickerView(item.text('sticker') ?? item.text('icon') ?? '', size, theme, outline: own != null);

    final Widget content;
    if (wide) {
      content = Padding(
        padding: EdgeInsets.all(padding),
        child: Row(
          spacing: 12,
          children: [
            if (photo != null)
              ClipRRect(borderRadius: BorderRadius.circular(14), child: RemoteImage(photo, width: 92, height: 92))
            else
              sticker(92),
            Expanded(child: words),
          ],
        ),
      );
    } else {
      content = Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (photo != null)
            ColoredBox(
              color: look.border.color,
              child: RemoteImage(photo, width: double.infinity, height: big ? 236 : 116),
            )
          else if (big)
            Padding(
              padding: EdgeInsets.only(top: padding + 8),
              child: Center(heightFactor: 1, child: sticker(190)),
            )
          else
            Padding(
              padding: EdgeInsets.only(left: padding, top: padding),
              child: sticker(row ? 72 : 78),
            ),
          // The words sit at the bottom of a big card.
          if (big) const Spacer(),
          Padding(padding: EdgeInsets.fromLTRB(padding, 12, padding, padding), child: words),
        ],
      );
    }
    return MergeSemantics(
      child: Container(
        width: row ? 172 : width,
        constraints: BoxConstraints(minHeight: big ? 330 : 0),
        decoration: BoxDecoration(color: (own ?? look.surface).color, borderRadius: corners),
        foregroundDecoration: own == null
            ? BoxDecoration(
                borderRadius: corners,
                border: Border.all(color: look.border.color),
              )
            : null,
        clipBehavior: Clip.antiAlias,
        child: content,
      ),
    );
  }
}

const _avatars = ['#FFD66B', '#FF9DBB', '#9BE3C0', '#A9C5FF'];

class ReviewCard extends StatelessWidget {
  const ReviewCard(
    this.item, {
    super.key,
    required this.index,
    required this.width,
    required this.style,
    required this.look,
    required this.stars,
  });

  final Object? item;
  final int index;
  final double? width;
  final String style;
  final CardLook look;
  final Rgba stars;

  @override
  Widget build(BuildContext context) {
    final theme = look.flow.theme;
    final own = FlowContext.color(item, 'color');
    final color = own == null ? look.text : Rgba.of(own.readableText);
    final big = style == 'carousel';
    final avatar = big ? 48.0 : 34.0;
    final author = item.text('author') ?? '';
    final role = item.text('role') ?? '';
    final sticker = item.text('sticker');
    return MergeSemantics(
      child: Container(
        width: style == 'marquee' ? 264 : width,
        decoration: box(own ?? look.surface, look.radius + 6, own == null ? look.border : null, 1),
        padding: EdgeInsets.all(big ? 24 : 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: big ? 16 : 10,
          children: [
            Semantics(
              label: '5 stars',
              excludeSemantics: true,
              child: FlowText('★★★★★', big ? 18 : 13, own == null ? stars : color, spacing: 2),
            ),
            FlowText(
              '“${look.t(item.text('quote'))}”',
              big ? 21 : 14,
              color,
              weight: big ? '700' : '500',
              line: big ? 29 : 20,
              font: big ? theme.font : null,
            ),
            Row(
              spacing: 10,
              children: [
                ExcludeSemantics(
                  child: Container(
                    width: avatar,
                    height: avatar,
                    alignment: Alignment.center,
                    decoration: box(Rgba.of(own == null ? _avatars[index % _avatars.length] : '#FFFFFF'), avatar / 2),
                    child: sticker != null
                        ? StickerView(sticker, avatar * 0.72, theme)
                        : FlowText(author.characters.take(1).toString(), 16, Rgba.of('#17181A'), weight: '800', grows: false),
                  ),
                ),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      FlowText(author, big ? 15 : 13, color, weight: '700', lines: 1),
                      if (role.isNotEmpty) FlowText(role, big ? 13 : 11, own == null ? theme.textSecondary : color, lines: 1),
                    ],
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
