import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';

import '../color_modes.dart';
import 'look.dart';

/// One line to type in. Drawn without Flutter's Material and Cupertino libraries, so the SDK works in any app.
class FlowTextField extends StatefulWidget {
  const FlowTextField({
    super.key,
    required this.text,
    required this.label,
    required this.placeholder,
    required this.color,
    required this.muted,
    required this.cursor,
    required this.decoration,
    required this.onChanged,
  });

  final String text;
  final String label;
  final String placeholder;
  final Rgba color;
  final Rgba muted;
  final Rgba cursor;
  final BoxDecoration decoration;
  final void Function(String text) onChanged;

  @override
  State<FlowTextField> createState() => _FlowTextFieldState();
}

class _FlowTextFieldState extends State<FlowTextField> implements TextSelectionGestureDetectorBuilderDelegate {
  // Kept here too: the keyboard needs each letter back at once.
  late final _controller = TextEditingController(text: widget.text);
  final _focus = FocusNode();
  late final _gestures = TextSelectionGestureDetectorBuilder(delegate: this);

  @override
  final editableTextKey = GlobalKey<EditableTextState>();
  @override
  bool get forcePressEnabled => false;
  @override
  bool get selectionEnabled => true;

  @override
  void dispose() {
    _controller.dispose();
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final dark = widget.color.luminance > 0.5;
    return MergeSemantics(
      child: Semantics(
        label: widget.label,
        child: TextFieldTapRegion(
          child: _gestures.buildGestureDetector(
            behavior: HitTestBehavior.opaque,
            child: Container(
              decoration: widget.decoration,
              // The line around it is 1.5 wide.
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
              child: Stack(
                alignment: AlignmentDirectional.centerStart,
                children: [
                  ExcludeSemantics(
                    child: ValueListenableBuilder(
                      valueListenable: _controller,
                      builder: (context, value, child) => Visibility.maintain(visible: value.text.isEmpty, child: child!),
                      child: FlowText(widget.placeholder, 16, widget.muted, lines: 1),
                    ),
                  ),
                  EditableText(
                    key: editableTextKey,
                    controller: _controller,
                    focusNode: _focus,
                    style: flowStyle(context, 16, widget.color, grow: growthOf(context, 16)),
                    cursorColor: widget.cursor.color,
                    backgroundCursorColor: widget.muted.color,
                    selectionColor: widget.cursor.opacity(0.3).color,
                    keyboardAppearance: dark ? Brightness.dark : Brightness.light,
                    textInputAction: TextInputAction.done,
                    textCapitalization: TextCapitalization.sentences,
                    rendererIgnoresPointer: true,
                    contextMenuBuilder: _menu,
                    onChanged: widget.onChanged,
                    onTapOutside: (_) => _focus.unfocus(),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  /// Copy and paste: the phone's own menu on iOS, and a small one here on Android.
  Widget _menu(BuildContext context, EditableTextState field) {
    if (SystemContextMenu.isSupported(context)) return SystemContextMenu.editableText(editableTextState: field);
    final words = WidgetsLocalizations.of(context);
    final buttons = [
      for (final item in field.contextMenuButtonItems)
        if (switch (item.type) {
              ContextMenuButtonType.cut => words.cutButtonLabel,
              ContextMenuButtonType.copy => words.copyButtonLabel,
              ContextMenuButtonType.paste => words.pasteButtonLabel,
              ContextMenuButtonType.selectAll => words.selectAllButtonLabel,
              _ => null,
            }
            case final label?)
          (label: label, press: item.onPressed),
    ];
    if (buttons.isEmpty) return const SizedBox.shrink();
    final anchors = field.contextMenuAnchors;
    final ink = Rgba.of('#17181A');
    return CustomSingleChildLayout(
      delegate: _MenuPlace(anchors.primaryAnchor, anchors.secondaryAnchor ?? anchors.primaryAnchor, MediaQuery.paddingOf(context).top),
      child: TextFieldTapRegion(
        child: Container(
          decoration: box(Rgba.white, 12).copyWith(
            boxShadow: const [BoxShadow(color: Color(0x40000000), blurRadius: 16, offset: Offset(0, 4))],
          ),
          padding: const EdgeInsets.symmetric(horizontal: 6),
          child: Wrap(
            children: [
              for (final button in buttons)
                Semantics(
                  button: true,
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTap: button.press,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
                      child: FlowText(button.label, 15, ink, weight: '500'),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Above the text, or below it when there is no room.
class _MenuPlace extends SingleChildLayoutDelegate {
  const _MenuPlace(this.above, this.below, this.top);

  final Offset above;
  final Offset below;
  final double top;

  @override
  BoxConstraints getConstraintsForChild(BoxConstraints constraints) => constraints.loosen().deflate(const EdgeInsets.all(8));

  @override
  Offset getPositionForChild(Size size, Size child) {
    final right = size.width - child.width - 8;
    final x = (above.dx - child.width / 2).clamp(8.0, right < 8 ? 8.0 : right);
    final y = above.dy - child.height - 10;
    return Offset(x, y < top + 8 ? below.dy + 10 : y);
  }

  @override
  bool shouldRelayout(_MenuPlace old) => old.above != above || old.below != below;
}
