import 'dart:math';

import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';

/// Whether parts of a block take its whole width. False in a block that is only as wide as its content.
class FillsWidth extends InheritedWidget {
  const FillsWidth({super.key, required this.fills, required super.child});

  final bool fills;

  static bool of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<FillsWidth>()?.fills ?? true;

  @override
  bool updateShouldNotify(FillsWidth oldWidget) => fills != oldWidget.fills;
}

/// As wide as its block, unless the block is as wide as its content.
class Stretch extends StatelessWidget {
  const Stretch({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => FillsWidth.of(context) ? SizedBox(width: double.infinity, child: child) : child;
}

/// The rest of a row, unless the block is as wide as its content.
class Rest extends StatelessWidget {
  const Rest({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => Flexible(fit: FillsWidth.of(context) ? FlexFit.tight : FlexFit.loose, child: child);
}

AlignmentGeometry placeOf(String? side) => switch (side) {
  'left' => Alignment.centerLeft,
  'right' => Alignment.centerRight,
  _ => Alignment.center,
};

CrossAxisAlignment sideOf(String? side) => switch (side) {
  'left' => CrossAxisAlignment.start,
  'right' => CrossAxisAlignment.end,
  _ => CrossAxisAlignment.center,
};

// An element can be moved outside of what it's in. Flutter doesn't pass on taps there, so these do.

mixin _OpenHits on RenderBox {
  @override
  bool hitTest(BoxHitTestResult result, {required Offset position}) {
    if (!hitTestChildren(result, position: position)) return false;
    result.add(BoxHitTestEntry(this, position));
    return true;
  }
}

/// How near an element is to the person, among those next to it. See [OpenFlex] and [ContentLayout].
class Layered extends SingleChildRenderObjectWidget {
  const Layered({super.key, required this.layer, super.child});

  final double layer;

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderLayered(layer);

  @override
  void updateRenderObject(BuildContext context, covariant RenderObject renderObject) => (renderObject as _RenderLayered).near = layer;
}

class _RenderLayered extends RenderProxyBox with _OpenHits {
  _RenderLayered(this._near);

  double _near;
  set near(double value) {
    if (value == _near) return;
    _near = value;
    parent?.markNeedsPaint();
  }
}

/// Back to front. Equal ones stay in their order.
List<RenderBox> _byLayer(List<RenderBox> children) {
  double layer(RenderBox child) => child is _RenderLayered ? child._near : 0;
  final order = [for (final (i, child) in children.indexed) (i, child)];
  order.sort((a, b) {
    final apart = layer(a.$2).compareTo(layer(b.$2));
    return apart != 0 ? apart : a.$1 - b.$1;
  });
  return [for (final (_, child) in order) child];
}

class _RenderOpenFlex extends RenderFlex with _OpenHits {
  _RenderOpenFlex({
    super.direction,
    super.mainAxisAlignment,
    super.mainAxisSize,
    super.crossAxisAlignment,
    super.textDirection,
    super.spacing,
  });

  @override
  void paint(PaintingContext context, Offset offset) {
    for (final child in _byLayer(getChildrenAsList())) {
      context.paintChild(child, (child.parentData! as FlexParentData).offset + offset);
    }
  }

  @override
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) => _byLayer(getChildrenAsList()).reversed.any(
    (child) => result.addWithPaintOffset(
      offset: (child.parentData! as FlexParentData).offset,
      position: position,
      hitTest: (result, position) => child.hitTest(result, position: position),
    ),
  );
}

/// A row or column whose elements can be tapped outside of it.
class OpenFlex extends Flex {
  const OpenFlex({
    super.key,
    required super.direction,
    super.mainAxisAlignment,
    super.mainAxisSize,
    super.crossAxisAlignment,
    super.spacing,
    super.children,
  });

  @override
  RenderFlex createRenderObject(BuildContext context) => _RenderOpenFlex(
    direction: direction,
    mainAxisAlignment: mainAxisAlignment,
    mainAxisSize: mainAxisSize,
    crossAxisAlignment: crossAxisAlignment,
    textDirection: getEffectiveTextDirection(context),
    spacing: spacing,
  );
}

class _RenderOpenPadding extends RenderPadding with _OpenHits {
  _RenderOpenPadding({required super.padding, super.textDirection});
}

class OpenPadding extends Padding {
  const OpenPadding({super.key, required super.padding, super.child});

  @override
  RenderPadding createRenderObject(BuildContext context) =>
      _RenderOpenPadding(padding: padding, textDirection: Directionality.maybeOf(context));
}

/// Reaches over the space at both sides, without making its parent wider.
class Bleed extends SingleChildRenderObjectWidget {
  const Bleed({super.key, required this.by, super.child});

  final double by;

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderBleed(by);

  @override
  void updateRenderObject(BuildContext context, covariant RenderObject renderObject) => (renderObject as _RenderBleed).by = by;
}

class _RenderBleed extends RenderShiftedBox with _OpenHits {
  _RenderBleed(this._by) : super(null);

  double _by;
  set by(double value) {
    if (value == _by) return;
    _by = value;
    markNeedsLayout();
  }

  @override
  double computeMinIntrinsicHeight(double width) => super.computeMinIntrinsicHeight(width + _by * 2);
  @override
  double computeMaxIntrinsicHeight(double width) => super.computeMaxIntrinsicHeight(width + _by * 2);

  @override
  void performLayout() {
    final child = this.child;
    if (child == null) {
      size = constraints.smallest;
      return;
    }
    final bounded = constraints.hasBoundedWidth;
    final wide = constraints.maxWidth + _by * 2;
    child.layout(bounded ? constraints.copyWith(minWidth: wide, maxWidth: wide) : constraints, parentUsesSize: true);
    (child.parentData! as BoxParentData).offset = Offset(bounded ? -_by : 0, 0);
    size = constraints.constrain(bounded ? Size(constraints.maxWidth, child.size.height) : child.size);
  }
}

/// Draws its child a little higher, and moves its baseline along.
class Lifted extends SingleChildRenderObjectWidget {
  const Lifted({super.key, required this.by, super.child});

  final double by;

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderLifted(by);

  @override
  void updateRenderObject(BuildContext context, covariant RenderObject renderObject) => (renderObject as _RenderLifted).by = by;
}

class _RenderLifted extends RenderShiftedBox {
  _RenderLifted(this._by) : super(null);

  double _by;
  set by(double value) {
    if (value == _by) return;
    _by = value;
    markNeedsLayout();
  }

  @override
  Size computeDryLayout(BoxConstraints constraints) => child?.getDryLayout(constraints) ?? constraints.smallest;

  @override
  double? computeDryBaseline(BoxConstraints constraints, TextBaseline baseline) {
    final own = child?.getDryBaseline(constraints, baseline);
    return own == null ? null : own - _by;
  }

  @override
  void performLayout() {
    final child = this.child!..layout(constraints, parentUsesSize: true);
    (child.parentData! as BoxParentData).offset = Offset(0, -_by);
    size = child.size;
  }
}

enum RowStyle {
  /// Each as wide as it is, as many as fit.
  fitting,

  /// Two in each row. An odd one out takes the last row.
  pairs,

  /// Two in each row, of the same height. An odd one out takes the first row.
  pairsWideFirst,
}

/// Puts widgets in rows.
class Rows extends MultiChildRenderObjectWidget {
  const Rows({super.key, required this.style, required this.gap, super.children});

  final RowStyle style;
  final double gap;

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderRows(style, gap);

  @override
  void updateRenderObject(BuildContext context, covariant RenderObject renderObject) => (renderObject as _RenderRows)
    ..style = style
    ..gap = gap;
}

class _RowData extends ContainerBoxParentData<RenderBox> {}

class _RenderRows extends RenderBox
    with ContainerRenderObjectMixin<RenderBox, _RowData>, RenderBoxContainerDefaultsMixin<RenderBox, _RowData> {
  _RenderRows(this._style, this._gap);

  RowStyle _style;
  set style(RowStyle value) {
    if (value == _style) return;
    _style = value;
    markNeedsLayout();
  }

  double _gap;
  set gap(double value) {
    if (value == _gap) return;
    _gap = value;
    markNeedsLayout();
  }

  @override
  void setupParentData(RenderBox child) {
    if (child.parentData is! _RowData) child.parentData = _RowData();
  }

  @override
  void performLayout() {
    final width = constraints.hasBoundedWidth ? constraints.maxWidth : 340.0;
    final children = getChildrenAsList();
    final rows = <List<RenderBox>>[];
    if (_style == RowStyle.fitting) {
      var used = 0.0;
      for (final child in children) {
        child.layout(BoxConstraints(maxWidth: width), parentUsesSize: true);
        if (rows.isEmpty || used + child.size.width > width) {
          rows.add([]);
          used = 0;
        }
        rows.last.add(child);
        used += child.size.width + _gap;
      }
    } else {
      final wideFirst = _style == RowStyle.pairsWideFirst;
      final alone = children.length.isEven
          ? null
          : wideFirst
          ? 0
          : children.length - 1;
      for (var index = 0; index < children.length; index += rows.last.length) {
        final row = [children[index], if (index != alone) children[index + 1]];
        final own = row.length == 1 ? width : (width - _gap) / 2;
        final height = wideFirst ? row.map((child) => child.getMaxIntrinsicHeight(own)).reduce(max) : 0.0;
        for (final child in row) {
          child.layout(BoxConstraints(minWidth: own, maxWidth: own, minHeight: height), parentUsesSize: true);
        }
        rows.add(row);
      }
    }
    var y = 0.0;
    for (final row in rows) {
      var x = 0.0;
      for (final child in row) {
        (child.parentData! as _RowData).offset = Offset(x, y);
        x += child.size.width + _gap;
      }
      y += row.map((child) => child.size.height).reduce(max) + _gap;
    }
    size = constraints.constrain(Size(width, max(0, y - _gap)));
  }

  @override
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) => defaultHitTestChildren(result, position: position);
  @override
  void paint(PaintingContext context, Offset offset) => defaultPaint(context, offset);
}

/// Where an element of a screen's content is.
enum ContentPlace {
  /// Below the one before it.
  flow,

  /// Pinned elements lie on top, and don't push the others away.
  top,
  center,
  bottom,
}

/// Puts an element in its place in a [ContentLayout].
class ContentItem extends ParentDataWidget<_ContentData> {
  const ContentItem({super.key, required this.place, required super.child});

  final ContentPlace place;

  @override
  void applyParentData(RenderObject renderObject) {
    final data = renderObject.parentData! as _ContentData;
    if (data.place == place) return;
    data.place = place;
    renderObject.parent?.markNeedsLayout();
  }

  @override
  Type get debugTypicalAncestorWidgetClass => ContentLayout;
}

/// The elements between the top bar and the button. At least [room] high, and as high as they need.
class ContentLayout extends MultiChildRenderObjectWidget {
  const ContentLayout({super.key, required this.room, required this.align, required this.gap, required this.padding, super.children});

  final double room;

  /// `top`, `center` or `bottom`.
  final String? align;
  final double gap;
  final EdgeInsets padding;

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderContent(this);

  @override
  void updateRenderObject(BuildContext context, covariant RenderObject renderObject) => (renderObject as _RenderContent).look = this;
}

class _ContentData extends ContainerBoxParentData<RenderBox> {
  ContentPlace place = ContentPlace.flow;
}

class _RenderContent extends RenderBox
    with ContainerRenderObjectMixin<RenderBox, _ContentData>, RenderBoxContainerDefaultsMixin<RenderBox, _ContentData>, _OpenHits {
  _RenderContent(this._look);

  ContentLayout _look;
  set look(ContentLayout value) {
    final before = _look;
    _look = value;
    if (before.room != value.room || before.align != value.align || before.gap != value.gap || before.padding != value.padding) {
      markNeedsLayout();
    }
  }

  @override
  void setupParentData(RenderBox child) {
    if (child.parentData is! _ContentData) child.parentData = _ContentData();
  }

  static _ContentData _of(RenderBox child) => child.parentData! as _ContentData;

  @override
  void performLayout() {
    final padding = _look.padding;
    final children = getChildrenAsList();
    final free = BoxConstraints(maxWidth: max(0, constraints.maxWidth - padding.horizontal));
    for (final child in children) {
      child.layout(free, parentUsesSize: true);
    }
    final flow = children.where((child) => _of(child).place == ContentPlace.flow);
    final needed = flow.isEmpty ? 0.0 : flow.fold(-_look.gap, (sum, child) => sum + child.size.height + _look.gap);
    final height = max(needed, _look.room - padding.vertical);
    size = constraints.constrain(Size(constraints.maxWidth, height + padding.vertical));
    var y = switch (_look.align) {
      'top' => 0.0,
      'bottom' => height - needed,
      _ => (height - needed) / 2,
    };
    for (final child in children) {
      final data = _of(child);
      final top = switch (data.place) {
        ContentPlace.flow => y,
        ContentPlace.top => 0.0,
        ContentPlace.center => height * 0.45,
        ContentPlace.bottom => height - child.size.height,
      };
      if (data.place == ContentPlace.flow) y += child.size.height + _look.gap;
      data.offset = Offset(padding.left, padding.top + top);
    }
  }

  List<RenderBox> get _layers => _byLayer(getChildrenAsList());

  @override
  void paint(PaintingContext context, Offset offset) {
    for (final child in _layers) {
      context.paintChild(child, _of(child).offset + offset);
    }
  }

  @override
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) => _layers.reversed.any(
    (child) => result.addWithPaintOffset(
      offset: _of(child).offset,
      position: position,
      hitTest: (result, position) => child.hitTest(result, position: position),
    ),
  );
}
