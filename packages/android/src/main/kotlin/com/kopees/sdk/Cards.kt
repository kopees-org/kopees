package com.kopees.sdk

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.snapping.SnapLayoutInfoProvider
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.round

/** What cards look like in a block. */
internal class CardLook(val context: FlowContext, val surface: Rgba, val border: Rgba, val text: Rgba, val radius: Double) {
    fun t(text: String?): String = context.copy.fill(text.orEmpty())
}

internal val cardStyles = setOf("grid", "carousel", "marquee", "columns")
private const val GAP = 12.0

/**
 * Lays out cards in one of the ways that isn't a plain list.
 * @param card its width is null when a card has its own.
 */
@Composable
internal fun CardSet(items: List<KopeesValue>, style: String, width: Double, dots: Rgba, card: @Composable (item: KopeesValue, index: Int, width: Double?, style: String) -> Unit) {
    val inner = max(0.0, width - FlowContext.SIDE * 2)
    val half = (inner - GAP) / 2

    @Composable
    fun lane(lane: Int, vertical: Boolean, width: Double?, modifier: Modifier) {
        val order = remember(items, lane) { Drawings.driftOrder(items.withIndex().toList(), lane, 4) }
        Drift(vertical, lane == 1, modifier) { for ((index, item) in order) card(item, index, width, style) }
    }
    // Nothing moves by itself when animations are off, so people swipe or see a grid instead.
    when (if (!LocalReduceMotion.current) style else if (style == "marquee") "carousel" else if (style == "columns") "grid" else style) {
        "carousel" -> Carousel(items, min(340.0, inner * 0.86), dots) { item, index, own -> card(item, index, own, "carousel") }
        // An odd one out comes first, over the full width.
        "grid" -> Rows(RowStyle.Pairs(wideFirst = true, sameHeight = true), GAP) {
            items.forEachIndexed { index, item -> card(item, index, if (items.size % 2 == 1 && index == 0) inner else half, "grid") }
        }
        "marquee" -> Column(Modifier.bleed(FlowContext.SIDE.dp), Arrangement.spacedBy(GAP.dp)) {
            for (row in 0 until if (items.size > 3) 2 else 1) lane(row, false, null, Modifier.fillMaxWidth())
        }
        "columns" -> Row(Modifier.height(380.dp).clipToBounds(), Arrangement.spacedBy(GAP.dp)) {
            for (column in 0 until 2) lane(column, true, half, Modifier.width(half.dp).fillMaxHeight())
        }
    }
}

/** One endless row or column. The second copy follows the first, then it starts over unseen. */
@Composable
private fun Drift(vertical: Boolean, back: Boolean, modifier: Modifier, cards: @Composable () -> Unit) {
    var length by remember { mutableIntStateOf(0) }
    // Points per second: slow enough to read.
    val pace = with(LocalDensity.current) { 13.dp.toPx() }
    val round = key(length) { rounds(length.toDouble() / pace, length == 0) }
    val moving = Modifier.graphicsLayer {
        val travel = (if (back) round.value - 1 else -round.value) * length
        if (vertical) translationY = travel else translationX = travel
    }
    val lane = @Composable { hidden: Boolean ->
        val own = if (hidden) moving.clearAndSetSemantics { } else moving
        if (vertical) Column(own.padding(bottom = GAP.dp), Arrangement.spacedBy(GAP.dp)) { cards() }
        else Row(own.height(IntrinsicSize.Max).padding(end = GAP.dp), Arrangement.spacedBy(GAP.dp)) { cards() }
    }
    Layout({
        lane(false)
        lane(true)
    }, modifier.clipToBounds()) { views, given ->
        val free = if (vertical) Constraints(given.minWidth, given.maxWidth) else Constraints()
        val (first, second) = views.map { it.measure(free) }
        length = if (vertical) first.height else first.width
        layout(if (given.hasBoundedWidth) given.maxWidth else first.width, if (vertical && given.hasBoundedHeight) given.maxHeight else first.height) {
            first.place(0, 0)
            if (vertical) second.place(0, length) else second.place(length, 0)
        }
    }
}

@Composable
private fun Carousel(items: List<KopeesValue>, width: Double, dots: Rgba, card: @Composable (KopeesValue, Int, Double) -> Unit) {
    val scroll = rememberScrollState()
    val pixels = with(LocalDensity.current) { (width + GAP).dp.toPx() }
    val stops = remember(scroll, pixels) {
        object : SnapLayoutInfoProvider {
            // To the next card, however hard the swipe is.
            override fun calculateApproachOffset(velocity: Float, decayOffset: Float) = 0f
            override fun calculateSnapOffset(velocity: Float): Float {
                val at = scroll.value / pixels
                val page = if (velocity > 200) ceil(at) else if (velocity < -200) floor(at) else round(at)
                return (page * pixels).coerceIn(0f, scroll.maxValue.toFloat()) - scroll.value
            }
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Row(
            Modifier.bleed(FlowContext.SIDE.dp).horizontalScroll(scroll, flingBehavior = rememberSnapFlingBehavior(stops))
                .padding(horizontal = FlowContext.SIDE.dp).height(IntrinsicSize.Max),
            Arrangement.spacedBy(GAP.dp),
        ) { items.forEachIndexed { index, item -> card(item, index, width) } }
        Row(Modifier.fillMaxWidth().clearAndSetSemantics { }, Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally)) {
            val page = round(scroll.value / pixels).toInt()
            for (index in items.indices) {
                val wide by animateDpAsState(if (index == page) 20.dp else 7.dp, label = "dot")
                val color by animateColorAsState(dots.opacity(if (index == page) 1.0 else 0.3).color, label = "dot")
                Box(Modifier.size(wide, 7.dp).background(color, CircleShape))
            }
        }
    }
}

// The cards

private fun Modifier.cardWidth(width: Dp?) = if (width == null) this else width(width)

/** @param wide the odd one out in a grid: a row over the full width. */
@Composable
internal fun FeatureCard(item: KopeesValue, width: Double?, style: String, wide: Boolean, look: CardLook) {
    val theme = look.context.theme
    val own = item.text("color")?.let(Rgba::of)
    val color = own?.let { Rgba.of(it.readableText) } ?: look.text
    val big = style == "carousel"
    val row = style == "marquee"
    val padding = if (big) 24 else 16
    val shape = RoundedCornerShape((look.radius + 6).dp)
    val photo = item.text("photo")
    val outer = Modifier.cardWidth(if (row) 172.dp else width?.dp).heightIn(min = if (big) 330.dp else 0.dp).fillMaxHeight()
        .clip(shape).background((own ?: look.surface).color).then(if (own == null) Modifier.border(1.dp, look.border.color, shape) else Modifier)
        .semantics(mergeDescendants = true) { }

    @Composable
    fun words(modifier: Modifier) = Column(modifier, Arrangement.spacedBy(4.dp)) {
        FlowText(
            look.t(item.text("title")), if (big) 26.0 else if (wide) 19.0 else 16.0, color,
            weight = "800", line = if (big) 31.0 else if (wide) 24.0 else 20.0, font = theme.font,
        )
        item.text("description")?.takeIf { it.isNotEmpty() }?.let {
            FlowText(look.t(it), if (big) 16.0 else 13.0, if (own == null) theme.textSecondary else color, line = if (big) 22.0 else 18.0)
        }
    }

    @Composable
    fun sticker(size: Double, modifier: Modifier = Modifier) =
        StickerView(item.text("sticker") ?: item.text("icon").orEmpty(), size, theme, modifier, outline = own != null)

    if (wide) {
        Row(outer.padding(padding.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
            if (photo != null) RemoteImage(photo, Modifier.size(92.dp).clip(RoundedCornerShape(14.dp))) else sticker(92.0)
            words(Modifier.weight(1f))
        }
        return
    }
    Column(outer) {
        when {
            photo != null -> RemoteImage(photo, Modifier.fillMaxWidth().height(if (big) 236.dp else 116.dp).background(look.border.color))
            big -> sticker(190.0, Modifier.padding(top = (padding + 8).dp).align(Alignment.CenterHorizontally))
            else -> sticker(if (row) 72.0 else 78.0, Modifier.padding(start = padding.dp, top = padding.dp))
        }
        // The words sit at the bottom of a big card.
        if (big) Spacer(Modifier.weight(1f))
        words(Modifier.padding(start = padding.dp, top = 12.dp, end = padding.dp, bottom = padding.dp))
    }
}

private val avatars = listOf("#FFD66B", "#FF9DBB", "#9BE3C0", "#A9C5FF")

@Composable
internal fun ReviewCard(item: KopeesValue, index: Int, width: Double?, style: String, look: CardLook, stars: Rgba) {
    val theme = look.context.theme
    val own = item.text("color")?.let(Rgba::of)
    val color = own?.let { Rgba.of(it.readableText) } ?: look.text
    val big = style == "carousel"
    val avatar = if (big) 48.0 else 34.0
    val author = item.text("author").orEmpty()
    Column(
        Modifier.cardWidth(if (style == "marquee") 264.dp else width?.dp).fillMaxHeight()
            .box(own ?: look.surface, look.radius + 6, if (own == null) look.border else null, 1.0)
            .padding(if (big) 24.dp else 16.dp).semantics(mergeDescendants = true) { },
        Arrangement.spacedBy(if (big) 16.dp else 10.dp),
    ) {
        FlowText("★★★★★", if (big) 18.0 else 13.0, if (own == null) stars else color, Modifier.clearAndSetSemantics { contentDescription = "5 stars" }, spacing = 2.0)
        FlowText(
            "“${look.t(item.text("quote"))}”", if (big) 21.0 else 14.0, color, weight = if (big) "700" else "500",
            line = if (big) 29.0 else 20.0, font = if (big) theme.font else null,
        )
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
            Box(Modifier.size(avatar.dp).background(Rgba.of(if (own == null) avatars[index % avatars.size] else "#FFFFFF").color, CircleShape).clearAndSetSemantics { }, Alignment.Center) {
                val sticker = item.text("sticker")
                if (sticker != null) StickerView(sticker, avatar * 0.72, theme)
                else FlowText(author.take(1), 16.0, Rgba.of("#17181A"), weight = "800", grows = false)
            }
            Column(Modifier.weight(1f)) {
                FlowText(author, if (big) 15.0 else 13.0, color, weight = "700", lines = 1)
                item.text("role")?.takeIf { it.isNotEmpty() }?.let {
                    FlowText(it, if (big) 13.0 else 11.0, if (own == null) theme.textSecondary else color, lines = 1)
                }
            }
        }
    }
}
