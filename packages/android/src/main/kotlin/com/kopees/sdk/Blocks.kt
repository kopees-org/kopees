package com.kopees.sdk

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.absoluteOffset
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import java.util.Locale
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlinx.coroutines.delay

internal enum class BlockSlot { Header, Body, Footer }

/** One element of a screen, in its place. */
@Composable
internal fun BlockView(block: KopeesValue, slot: BlockSlot, context: FlowContext) {
    val layout = block["layout"]
    val header = slot == BlockSlot.Header
    val hug = header || layout?.text("widthMode") == "hug"
    val fixed = if (!header && layout?.text("widthMode") == "fixed") layout.num("widthPx") else null
    val x = layout?.num("offsetX") ?: 0.0
    val y = layout?.num("offsetY") ?: 0.0
    val opacity = (layout?.num("opacity") ?: 100.0) / 100
    Box((if (header) Modifier else Modifier.fillMaxWidth()).zIndex(Shapes.layerOf(block).toFloat()), placeOf(layout?.text("horizontalAlign"))) {
        // A button starts its interaction itself, instead of its own action.
        val hasOwnTap = block.text("type") == "button" || block.text("type") == "icon"
        Box(
            Modifier.absoluteOffset(x.dp, y.dp).moved("block:${block.text("id").orEmpty()}").holdable(block.text("id")).then(if (hasOwnTap) Modifier else Modifier.tappable(block.text("id")))
                // Fades as one picture, so what lies on a card isn't faded twice.
                .then(if (opacity < 1) Modifier.alpha(max(0.0, opacity).toFloat()) else Modifier)
                .then(if (fixed != null) Modifier.width(fixed.dp) else Modifier)
                .padding(max(0.0, layout?.num("paddingX") ?: 0.0).dp, max(0.0, layout?.num("paddingY") ?: 0.0).dp)
                .elementMotion(layout?.get("animation")),
        ) { 
            val interaction = if (hasOwnTap) LocalInteractions.current?.forTap(block.text("id")) else null
            val tapped = LocalTapped.current
            CompositionLocalProvider(LocalFillsWidth provides !hug) { Block(block, slot, context, interaction?.let { { tapped(it) } }).Content() }
         }
    }
}

private class Block(val block: KopeesValue, val slot: BlockSlot, val context: FlowContext, val tap: (() -> Unit)?) {
    val theme = context.theme
    val layout = block["layout"]
    val ink = context.ink
    val surface = context.color(layout, "backgroundColor") ?: theme.surface
    val border = context.color(layout, "borderColor") ?: theme.border

    /** Text on a card, and text on the screen itself. */
    val cardText = context.color(layout, "textColor") ?: theme.textPrimary
    val openText = context.color(layout, "textColor") ?: ink ?: theme.textPrimary
    val openMuted = ink?.softer ?: theme.textSecondary
    val accent = context.color(layout, "accentColor") ?: theme.accent

    /** The theme's accent may not show on a screen with its own color. */
    val mark = context.color(layout, "accentColor") ?: ink ?: theme.accent
    val track = ink?.faint ?: surface
    val radius = layout?.num("cornerRadius") ?: theme.radius
    val look = CardLook(context, surface, border, cardText, radius)
    val key = block.text("answerKey") ?: block.text("id").orEmpty()

    fun t(text: String?): String = context.copy.fill(text.orEmpty())
    fun own(key: String): Rgba? = context.color(block, key)

    /** A text of the block, unless it's empty. */
    fun filled(key: String): String? = t(block.text(key)).takeIf { it.isNotEmpty() }

    @Composable
    fun Content() {
        when (block.text("type")) {
            "heading" -> {
                val size = block.num("displaySize") ?: block.num("fontSize") ?: 28.0
                FlowText(
                    t(block.text("text")), size, own("textColor") ?: openText, Modifier.stretch(), block.text("fontWeight") ?: "700", block.text("align"),
                    (size * (block.num("lineHeight") ?: 1.2)).jsRounded, theme.font, mark = block.text("highlight")?.let { it to (own("highlightColor") ?: theme.accent) },
                    isHeading = true, style = block["textStyle"],
                )
            }
            "subtext" -> {
                val size = block.num("fontSize") ?: 15.0
                FlowText(
                    t(block.text("text")), size, own("textColor") ?: context.color(layout, "textColor") ?: openMuted, Modifier.stretch(),
                    block.text("fontWeight") ?: "400", block.text("align"), (size * (block.num("lineHeight") ?: 1.48)).jsRounded, style = block["textStyle"],
                )
            }
            "badge" -> Box(Modifier.stretch(), placeOf(block.text("align"))) {
                Badge(t(block.text("text")), own("textColor") ?: accent, own("bgColor") ?: surface, own("borderColor") ?: border, block["textStyle"])
            }
            "media" -> Media()
            "icon" -> Icon()
            "switch" -> Toggle()
            "button" -> Button()
            "spacer" -> if (block["shape"] != null) {
                val side = placeOf(layout?.text("horizontalAlign"))
                Box(Modifier.stretch(), side) { ShapeView(block["shape"]!!, side, theme) }
            } else Box(Modifier.stretch().height((block.num("heightPx") ?: 16.0).dp), Alignment.Center) {
                if (block.flag("showDivider")) Box(Modifier.stretch().height(1.dp).background((own("dividerColor") ?: border).color))
            }
            "hero" -> {
                val align = block.text("align") ?: "center"
                Column(Modifier.stretch(), Arrangement.spacedBy(14.dp), sideOf(align)) {
                    filled("badge")?.let { Badge(it, accent, surface, border) }
                    Picture()
                    Title(block.text("title"), align)
                    Subtitle(block.text("subtitle"), align)
                }
            }
            "quiz_single", "quiz_multi" -> Quiz()
            "text_input" -> Input()
            "social_proof" -> Reviews()
            "loader" -> Loader(this)
            "permission" -> Permission()
            "feature_list" -> Features()
            "media_showcase" -> Column(Modifier.stretch(), Arrangement.spacedBy(14.dp), Alignment.CenterHorizontally) {
                block["media"]?.let { MediaView(it, context) }
                filled("captionBadge")?.let { Badge(it, accent, surface, border) }
                Title(block.text("title"), "center")
                Subtitle(block.text("description"), "center")
            }
            "comparison" -> Comparison()
            "paywall_handoff" -> Timeline()
            "custom" -> context.options.customScreens[block.text("componentName").orEmpty()]?.let { screen ->
                val actions = context.actions
                screen(
                    KopeesCustomScreen(context.copy.answers, block["props"]?.map.orEmpty(), { actions.next(false) }) { key, value ->
                        actions.answer(key, KopeesValue.of(value), FlowRun.Input.Choice)
                    },
                )
            }
        }
    }

    @Composable
    fun Title(text: String?, align: String? = null) {
        if (!text.isNullOrEmpty()) FlowText(t(text), 28.0, openText, Modifier.stretch(), "700", align, 34.0, theme.font, isHeading = true)
    }

    @Composable
    fun Subtitle(text: String?, align: String? = null) {
        if (!text.isNullOrEmpty()) FlowText(t(text), 16.0, openMuted, Modifier.stretch(), align = align, line = 23.0)
    }

    /** The block's picture, or its emoji. */
    @Composable
    private fun Picture() {
        val media = block["media"]
        if (media != null) MediaView(media, context)
        else block.text("emoji")?.takeIf { it.isNotEmpty() }?.let { FlowText(it, 48.0, openText, Modifier.clearAndSetSemantics { }) }
    }

    @Composable
    private fun Media() {
        val sticker = block.text("sticker")?.takeIf { Drawings.kindOf(it) != Drawings.StickerKind.None }
        Box((if (block.flag("fullBleed")) Modifier.bleed(FlowContext.SIDE.dp) else Modifier).stretch(), placeOf(block.text("align"))) {
            PhoneFrame(block.text("frame") == "phone") {
                if (sticker != null) StickerView(sticker, block.num("stickerSize") ?: 200.0, theme) else block["media"]?.let { MediaView(it, context) }
            }
        }
    }

    // Buttons and switches

    private fun act() {
        if (tap != null) return tap()
        val actions = context.actions
        when (block.text("action")) {
            "none" -> {}
            "back" -> actions.back()
            "complete" -> actions.complete()
            "permission" -> actions.ask(block.text("permissionType") ?: "push")
            "toggle_theme" -> actions.setMode(if (context.mode == KopeesColorMode.Dark) KopeesColorMode.Light else KopeesColorMode.Dark)
            "set_light_mode" -> actions.setMode(KopeesColorMode.Light)
            "set_dark_mode" -> actions.setMode(KopeesColorMode.Dark)
            "open_url" -> block.text("url")?.let(actions.open)
            "skip" -> actions.next(true)
            else -> actions.next(false)
        }
    }

    @Composable
    private fun Icon() {
        val variant = block.text("variant")
        val size = block.num("containerSize") ?: 44.0
        val color = own("iconColor") ?: if (variant == "filled") theme.primaryText else cardText
        val fill = own("bgColor") ?: if (variant == "filled") theme.primary else if (variant == "tinted") surface else clear
        val corners = if (block.text("shape") == "circle") size / 2 else if (block.text("shape") == "rounded") (size * 0.28).jsRounded else 4.0
        val label = if (block.flag("showLabel")) filled("label") else null
        val line = if (variant == "outline" || variant == "tinted") own("borderColor") ?: border else null
        Box(Modifier.stretch(), if (slot == BlockSlot.Header) Alignment.Center else placeOf(block.text("align"))) {
            Row(
                Modifier.pressable(filled("label") ?: block.text("icon").orEmpty().replace('_', ' '), onClick = ::act)
                    .box(fill, corners, line, 1.0).height(size.dp).widthIn(min = size.dp).padding(horizontal = if (label == null) 0.dp else 12.dp),
                Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally), Alignment.CenterVertically,
            ) {
                FlowIcon(block.text("iconUrl"), glyph(block.text("icon"), context.mode), block.num("size") ?: 20.0, color)
                if (label != null) FlowText(label, 13.0, color, weight = "600")
            }
        }
    }

    @Composable
    private fun Button() {
        val variant = block.text("variant") ?: "primary"
        val small = block.text("size") == "sm" || slot == BlockSlot.Header
        val height = layout?.num("heightPx") ?: if (small) 34.0 else if (block.text("size") == "lg") 54.0 else 48.0
        val fill = own("bgColor") ?: if (variant == "primary") theme.primary else if (variant == "secondary") surface else clear
        val color = own("textColor") ?: if (variant == "primary") theme.primaryText else if (variant == "secondary") cardText else theme.textSecondary
        val corners = min(height / 2, layout?.num("cornerRadius") ?: if (small) height / 2 else theme.radius)
        Row(
            Modifier.pressable(t(block.text("label")), onClick = ::act).stretch().height(height.dp)
                .box(fill, corners, if (variant == "secondary") own("borderColor") ?: border else null, 1.0).padding(horizontal = if (small) 12.dp else 18.dp),
            Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally), Alignment.CenterVertically,
        ) {
            val size = if (small) 13.0 else 16.0
            FlowIcon(block.text("iconUrl"), block.text("icon")?.let { glyph(it, context.mode) }, size, color)
            FlowText(t(block.text("label")), size, color, weight = "700", font = theme.buttonFont, style = block["textStyle"])
        }
    }

    @Composable
    private fun Toggle() {
        val action = block.text("action")
        val on = if (action == "toggle_theme") context.mode == KopeesColorMode.Dark else context.copy.answers[key]?.boolean ?: block.flag("defaultChecked")
        val color = own("textColor") ?: cardText
        val label = t(block.text("label"))
        val control = @Composable {
            SwitchView(on, label, own("activeTrackColor") ?: theme.primary, own("inactiveTrackColor") ?: border, own("thumbColor") ?: Rgba.of("#FFFFFF")) { next ->
                if (action == "toggle_theme") {
                    context.actions.setMode(if (next) KopeesColorMode.Dark else KopeesColorMode.Light)
                } else {
                    context.actions.answer(key, KopeesValue.Bool(next), FlowRun.Input.Choice)
                    if (action == "permission" && next) context.actions.ask(block.text("permissionType") ?: "push")
                }
            }
        }
        if (block.flag("compact") || slot == BlockSlot.Header) {
            Row(
                Modifier.box(own("bgColor") ?: surface, 999.0, border, 1.0).padding(horizontal = 10.dp, vertical = 4.dp),
                Arrangement.spacedBy(6.dp), Alignment.CenterVertically,
            ) {
                FlowText(label, 12.0, color, Modifier.clearAndSetSemantics { }, "600")
                control()
            }
        } else {
            OptionCard(own("bgColor") ?: surface, border) {
                Column(Modifier.fill(this), Arrangement.spacedBy(2.dp)) {
                    FlowText(label, 16.0, color, Modifier.clearAndSetSemantics { }, "600")
                    filled("subtitle")?.let { FlowText(it, 13.0, theme.textSecondary) }
                }
                control()
            }
        }
    }

    // Questions

    @Composable
    private fun Quiz() {
        val several = block.text("type") == "quiz_multi"
        val answer = context.copy.answers[key]
        val picked = if (several) answer?.strings.orEmpty().toSet() else setOfNotNull(answer?.string)
        val display = block.text("display") ?: "list"
        val options = @Composable {
            for (option in block.list("options")) {
                val id = option.text("id").orEmpty()
                val label = listOf(t(option.text("label")), t(option.text("subtitle"))).filter { it.isNotEmpty() }.joinToString(", ")
                val tap = Modifier.pressable(label, if (display == "list") 1f else 0.95f, picked = id in picked) { pick(id, several, answer) }
                when (display) {
                    "list" -> Option(option, id in picked, several, tap)
                    "chips" -> Chip(option, id in picked, tap)
                    else -> Tile(option, id in picked, tap)
                }
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Title(block.text("question"))
            Subtitle(block.text("subtitle"))
            if (display == "list") Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { options() }
            else Rows(if (display == "chips") RowStyle.Fitting else RowStyle.Pairs(wideFirst = false, sameHeight = false), 10.0, options)
        }
    }

    private fun pick(id: String, several: Boolean, answer: KopeesValue?) {
        val value = KopeesValue.Text(id)
        if (!several) {
            context.actions.answer(key, value, FlowRun.Input.Choice)
            if (block.flag("autoAdvance")) context.actions.next(false)
            return
        }
        // In the order they were picked, like the other SDKs.
        val before = answer?.list.orEmpty()
        context.actions.answer(key, KopeesValue.Items(if (value in before) before - value else before + value), FlowRun.Input.Choice)
    }

    @Composable
    private fun Option(option: KopeesValue, picked: Boolean, several: Boolean, tap: Modifier) =
        OptionCard(if (picked) theme.surfaceActive else surface, if (picked) theme.primary else border, tap) {
            val sticker = option.text("sticker")
            if (sticker != null) StickerView(sticker, 36.0, theme)
            else option.text("emoji")?.takeIf { it.isNotEmpty() }?.let { FlowText(it, 22.0, cardText) }
            Words(option.text("label"), option.text("subtitle"))
            if (several) FlowText(if (picked) "✓" else "○", 14.0, if (picked) accent else theme.textSecondary)
        }

    @Composable
    private fun RowScope.Words(label: String?, subtitle: String?) = Column(Modifier.fill(this), Arrangement.spacedBy(2.dp)) {
        FlowText(t(label), 16.0, cardText, weight = "600")
        if (!subtitle.isNullOrEmpty()) FlowText(t(subtitle), 13.0, theme.textSecondary)
    }

    /** A quiz option as a small pill. */
    @Composable
    private fun Chip(option: KopeesValue, picked: Boolean, tap: Modifier) = Row(
        tap.box(if (picked) theme.surfaceActive else surface, 999.0, if (picked) theme.primary else border, 2.0).padding(horizontal = 18.dp, vertical = 14.dp),
        Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
    ) {
        (option.text("sticker") ?: option.text("emoji"))?.let { StickerView(it, 24.0, theme) }
        FlowText(t(option.text("label")), 16.0, cardText, weight = "600")
    }

    /** A quiz option as a tile with a big picture. */
    @Composable
    private fun Tile(option: KopeesValue, picked: Boolean, tap: Modifier) = Box(tap) {
        Column(
            Modifier.fillMaxWidth().box(if (picked) theme.surfaceActive else surface, radius + 4, if (picked) theme.primary else border, 2.0)
                .heightIn(min = 176.dp).padding(16.dp),
            Arrangement.spacedBy(12.dp, Alignment.CenterVertically), Alignment.CenterHorizontally,
        ) {
            (option.text("sticker") ?: option.text("emoji"))?.let { StickerView(it, 92.0, theme, outline = option.text("sticker") != null && !Drawings.isCutout(it)) }
            Column(verticalArrangement = Arrangement.spacedBy(8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                FlowText(t(option.text("label")), 16.0, cardText, weight = "600", align = "center")
                option.text("subtitle")?.takeIf { it.isNotEmpty() }?.let { FlowText(t(it), 13.0, theme.textSecondary, align = "center") }
            }
        }
        if (picked) {
            Box(Modifier.align(Alignment.TopEnd).padding(10.dp).size(24.dp).background(theme.primary.color, CircleShape), Alignment.Center) {
                FlowText("✓", 13.0, theme.primaryText, weight = "800", grows = false)
            }
        }
    }

    @Composable
    private fun Input() {
        val label = filled("label") ?: block.text("placeholder").orEmpty()
        val answer = context.copy.answers[key]
        val actions = context.actions
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Title(block.text("label"))
            Subtitle(block.text("subtitle"))
            val json = block["picker"]
            if (json != null) {
                val sides = 2 * (FlowContext.SIDE + (layout?.num("paddingX") ?: 0.0))
                NumberPickerView(
                    remember(json) { NumberPicker(json) }, answer, theme, label, PickerColors(openText, openMuted, mark, track), context.width - sides,
                    { actions.answer(key, KopeesValue.Number(it), FlowRun.Input.Moving) }, { actions.answer(key, KopeesValue.Number(it), FlowRun.Input.Choice) },
                )
                return@Column
            }
            // Kept here too: the keyboard needs each letter back at once.
            var text by remember { mutableStateOf(answer?.string.orEmpty()) }
            val focus = LocalFocusManager.current
            BasicTextField(
                text,
                {
                    if (it != text) {
                        text = it
                        actions.answer(key, KopeesValue.Text(it), FlowRun.Input.Typed)
                    }
                },
                Modifier.stretch().semantics { contentDescription = label },
                textStyle = flowStyle(16.0, "400", cardText), cursorBrush = SolidColor(mark.color), singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done), keyboardActions = KeyboardActions { focus.clearFocus() },
            ) { field ->
                Box(Modifier.box(surface, radius, border, 1.5).padding(horizontal = 17.5.dp, vertical = 15.5.dp)) {
                    if (text.isEmpty()) FlowText(block.text("placeholder").orEmpty(), 16.0, theme.textSecondary, Modifier.clearAndSetSemantics { }, lines = 1)
                    field()
                }
            }
        }
    }

    // Lists

    @Composable
    private fun Reviews() {
        val rating = block.num("rating") ?: 5.0
        val stars = "★".repeat(rating.jsRounded.toInt().coerceIn(0, 10))
        val number = String.format(Locale.US, "%.1f", rating)
        val count = block.text("ratingCountLabel").orEmpty()
        val items = block.list("testimonials")
        val style = block.text("display") ?: "list"
        val spoken = Modifier.clearAndSetSemantics { contentDescription = "$number of 5 stars, $count" }
        if (style in cardStyles) {
            Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
                Column(spoken.fillMaxWidth(), Arrangement.spacedBy(2.dp), Alignment.CenterHorizontally) {
                    FlowText(number, 68.0, openText, weight = "800", line = 76.0, font = theme.font)
                    FlowText(stars, 22.0, mark, spacing = 3.0)
                    FlowText(count, 14.0, openMuted, Modifier.padding(top = 4.dp), "600", "center")
                }
                Title(block.text("headline"), "center")
                CardSet(items, style, context.width, openText) { item, index, width, shown -> ReviewCard(item, index, width, shown, look, accent) }
            }
            return
        }
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            FlowText("$stars $number · $count", 14.0, accent, spoken, "700")
            Title(block.text("headline"))
            for (item in items) PlainCard(8.0) {
                FlowText("“${t(item.text("quote"))}”", 15.0, cardText, line = 22.0)
                val by = listOfNotNull(item.text("author"), item.text("role")).filter { it.isNotEmpty() }.joinToString(", ")
                FlowText("— $by", 13.0, theme.textSecondary, weight = "500")
            }
        }
    }

    @Composable
    private fun Features() {
        val items = block.list("items")
        val style = block.text("display") ?: "list"
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Title(block.text("headline"))
            Subtitle(block.text("subtitle"))
            if (style in cardStyles) {
                CardSet(items, style, context.width, openText) { item, index, width, shown ->
                    FeatureCard(item, width, shown, shown == "grid" && items.size % 2 == 1 && index == 0, look)
                }
                return@Column
            }
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                for (item in items) OptionCard(surface, border, Modifier.semantics(mergeDescendants = true) { }) {
                    val sticker = item.text("sticker")
                    if (sticker != null) StickerView(sticker, 44.0, theme) else FlowText(item.text("icon").orEmpty(), 20.0, accent, Modifier.clearAndSetSemantics { })
                    Words(item.text("title"), item.text("description"))
                }
            }
        }
    }

    @Composable
    private fun Comparison() = Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Title(block.text("headline"))
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (row in block.list("rows")) PlainCard(12.0) {
                FlowText(t(row.text("metric")), 16.0, cardText, weight = "600")
                Row(Modifier.stretch(), Arrangement.SpaceBetween) {
                    FlowText("${block.text("beforeLabel").orEmpty()}: ${row.text("before").orEmpty()}", 13.0, theme.textSecondary, Modifier.weight(1f, false).padding(end = 8.dp))
                    FlowText("${block.text("afterLabel").orEmpty()}: ${row.text("after").orEmpty()}", 13.0, accent, Modifier.weight(1f, false), "700")
                }
            }
        }
    }

    /** Only in older flows: Studio doesn't offer it any more. */
    @Composable
    private fun Timeline() = Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        filled("badge")?.let { Badge(it, accent, surface, border) }
        Title(block.text("headline"))
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            for (step in block.list("timeline")) OptionCard(surface, border, Modifier.semantics(mergeDescendants = true) { }) {
                FlowText(step.text("day").orEmpty(), 12.0, accent, Modifier.box(theme.surfaceActive, 8.0).padding(horizontal = 10.dp, vertical = 6.dp), "700")
                Words(step.text("title"), step.text("subtitle"))
            }
        }
    }

    @Composable
    private fun Permission() = Column(Modifier.stretch(), Arrangement.spacedBy(12.dp), Alignment.CenterHorizontally) {
        Picture()
        Title(block.text("title"), "center")
        Subtitle(block.text("description"), "center")
        Box(
            Modifier.pressable(t(block.text("allowLabel"))) { context.actions.ask(block.text("permissionType") ?: "push") }.stretch().height(52.dp)
                .box(context.color(layout, "backgroundColor") ?: theme.primary, min(26.0, theme.radius)),
            Alignment.Center,
        ) { FlowText(t(block.text("allowLabel")), 16.0, context.color(layout, "textColor") ?: theme.primaryText, weight = "700", font = theme.buttonFont) }
        FlowText(t(block.text("skipLabel")), 15.0, openMuted, Modifier.pressable(t(block.text("skipLabel"))) { context.actions.next(true) }.padding(vertical = 8.dp))
    }

    // Cards in a plain list

    @Composable
    fun OptionCard(fill: Rgba, line: Rgba, modifier: Modifier = Modifier, corners: Double = radius, content: @Composable RowScope.() -> Unit) =
        Row(modifier.stretch().box(fill, corners, line, 1.5).padding(17.5.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically, content)

    @Composable
    private fun PlainCard(gap: Double, content: @Composable ColumnScope.() -> Unit) =
        Column(Modifier.stretch().box(surface, radius, border, 1.0).padding(17.dp).semantics(mergeDescendants = true) { }, Arrangement.spacedBy(gap.dp), content = content)
}

/** The rest of a row, unless the block is as wide as its content. */
@Composable
private fun Modifier.fill(row: RowScope): Modifier = with(row) { weight(1f, LocalFillsWidth.current) }

// Small parts

/** Something to tap. It fades a little, and can shrink, while it's held. */
@Composable
internal fun Modifier.pressable(label: String, scale: Float = 1f, enabled: Boolean = true, picked: Boolean? = null, onClick: () -> Unit): Modifier {
    val touch = remember { MutableInteractionSource() }
    val held by touch.collectIsPressedAsState()
    val down by animateFloatAsState(if (held) 1f else 0f, Motion.spring(260.0, 18.0), label = "press")
    val smallest = if (LocalReduceMotion.current) 1f else scale
    return graphicsLayer {
        scaleX = 1 + (smallest - 1) * down
        scaleY = scaleX
        alpha = 1 - 0.12f * down.coerceIn(0f, 1f)
    }.clickable(touch, null, enabled, role = Role.Button, onClick = onClick).clearAndSetSemantics {
        contentDescription = label
        if (picked != null) selected = picked
    }
}

@Composable
private fun Badge(text: String, color: Rgba, fill: Rgba, line: Rgba, style: KopeesValue? = null) =
    FlowText(text, 11.0, color, Modifier.box(fill, 999.0, line, 1.0).padding(horizontal = 13.dp, vertical = 7.dp), "700", spacing = 0.8, style = style)

/** A drawn phone around a picture. */
@Composable
private fun PhoneFrame(on: Boolean, content: @Composable () -> Unit) {
    if (!on) return content()
    val dark = Rgba.of("#15161A")
    Box(Modifier.box(dark, 38.0, Rgba.of("#3A3C44"), 1.5).padding(9.5.dp), Alignment.TopCenter) {
        Box(Modifier.clip(RoundedCornerShape(30.dp)).background(Color.White).defaultMinSize(200.dp, 390.dp), Alignment.Center) { content() }
        Box(Modifier.padding(top = 10.dp).size(62.dp, 18.dp).background(dark.color, CircleShape))
    }
}

private val glyphs = mapOf(
    "sun" to "☀", "moon" to "☾", "arrow_right" to "→", "arrow_left" to "←", "chevron_right" to "›", "chevron_left" to "‹", "close" to "✕", "check" to "✓",
    "skip_forward" to "⏭", "bell" to "🔔", "sparkles" to "✦", "star" to "★", "heart" to "♥", "shield" to "🛡", "lock" to "🔒", "settings" to "⚙", "info" to "ⓘ",
    "help" to "?", "user" to "👤", "home" to "⌂", "bolt" to "⚡", "flame" to "🔥", "globe" to "🌐", "eye" to "◉", "share" to "↗",
)

private fun glyph(name: String?, mode: KopeesColorMode) =
    if (name == "theme_auto") (if (mode == KopeesColorMode.Dark) "☀" else "☾") else glyphs[name] ?: "✦"

/** A switch that looks like Android's own, with a flow's colors. */
@Composable
private fun SwitchView(on: Boolean, label: String, onColor: Rgba, offColor: Rgba, thumb: Rgba, onChange: (Boolean) -> Unit) {
    val at by animateFloatAsState(if (on) 1f else 0f, label = "switch")
    Canvas(
        Modifier.toggleable(on, null, null, role = Role.Switch, onValueChange = onChange).semantics { contentDescription = label }.size(47.dp, 27.dp),
    ) {
        val track = Size(34.dp.toPx(), 14.dp.toPx())
        val corner = Offset((size.width - track.width) / 2, (size.height - track.height) / 2)
        drawRoundRect((if (on) onColor else offColor).color, corner, track, CornerRadius(track.height / 2))
        val radius = 10.dp.toPx()
        val place = Offset(corner.x + radius - 1.dp.toPx() + at * (track.width - radius * 2 + 2.dp.toPx()), center.y)
        drawCircle(Color.Black.copy(alpha = 0.12f), radius + 0.5.dp.toPx(), place + Offset(0f, 1.dp.toPx()))
        drawCircle(thumb.color, radius, place)
    }
}

/** Steps that are ticked off one by one, or a number that counts to 100. */
@Composable
private fun Loader(look: Block) {
    val (block, context) = look.block to look.context
    val theme = context.theme
    val steps = remember(block) { block.list("steps").mapNotNull { it.string } }
    var done by remember { mutableIntStateOf(0) }
    var percent by remember { mutableIntStateOf(0) }
    val actions = rememberUpdatedState(context.actions)
    LaunchedEffect(block.text("id")) {
        val total = block.num("durationMs") ?: 3200.0
        val step = max(400.0, total / max(1, steps.size))
        val started = System.nanoTime()
        while (true) {
            val passed = (System.nanoTime() - started) / 1e6
            done = min(steps.size, (passed / step).toInt())
            // Slows down near the end, like something that's really being worked out.
            percent = ((1 - (1 - min(1.0, passed / (total * 0.94))).pow(1.7)) * 100).jsRounded.toInt()
            if (passed >= total) break
            delay(min(50.0, max(1.0, total - passed)).toLong())
        }
        if (block.flag("autoAdvance")) actions.value.next(false)
    }
    if (block.text("display") == "percent") {
        Column(verticalArrangement = Arrangement.spacedBy(18.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            FlowText("$percent%", 104.0, look.openText, weight = "800", line = 116.0, font = theme.font, lines = 1, evenNumbers = true, grows = false)
            Box(Modifier.fillMaxWidth().height(14.dp).clip(CircleShape).background(look.track.color).clearAndSetSemantics { }) {
                Box(Modifier.fillMaxWidth(percent / 100f).fillMaxHeight().background(look.mark.color, CircleShape))
            }
            look.Title(block.text("title"), "center")
            FlowText(look.t(steps.getOrNull(min(done, steps.size - 1))), 16.0, look.openMuted, Modifier.stretch(), align = "center", line = 23.0)
        }
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        look.Title(block.text("title"), "center")
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            steps.forEachIndexed { index, step ->
                val ticked = index < done
                look.OptionCard(look.surface, if (ticked) theme.primary else look.border, corners = theme.radius) {
                    FlowText(if (ticked) "✓" else "•", 14.0, if (ticked) look.accent else theme.textSecondary, Modifier.clearAndSetSemantics { })
                    FlowText(look.t(step), 16.0, look.cardText, Modifier.fill(this), "600")
                }
            }
        }
    }
}
