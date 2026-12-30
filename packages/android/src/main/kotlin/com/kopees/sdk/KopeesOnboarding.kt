package com.kopees.sdk

import android.app.Activity
import android.content.ContextWrapper
import android.view.HapticFeedbackConstants
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.absoluteOffset
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.viewmodel.compose.LocalViewModelStoreOwner
import androidx.lifecycle.viewmodel.compose.viewModel
import java.util.UUID
import kotlin.math.min
import kotlin.math.max
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** A permission a flow can ask for. Your app shows the system's question. */
public enum class KopeesPermission(internal val key: String) {
    Push("push"),

    /** iOS's question about tracking. Android has none, so the answer is usually no. */
    Tracking("att"),
    Location("location"),
}

/** An animation for your Lottie player to show. */
public class KopeesLottie internal constructor(
    /** Where to load it from, or null when it's in the app. */
    public val url: String?,
    /** Its name in the app. */
    public val asset: String?,
    public val loop: Boolean,
    public val speed: Double,
    /** In dp. */
    public val height: Double,
)

/** What a screen of your own gets from the flow it's in. */
public class KopeesCustomScreen internal constructor(
    public val answers: Map<String, KopeesValue>,
    /** What was filled in for it in Studio. */
    public val props: Map<String, KopeesValue>,
    /** Goes to the next screen. */
    public val next: () -> Unit,
    /** Saves an answer: text, a number, a boolean or a list. It's also sent to analytics, so don't pass anything private. */
    public val setAnswer: (key: String, value: Any?) -> Unit,
)

/** Everything about onboarding that isn't in the flow. All of it is optional. */
public class KopeesOptions(
    /** Always light or dark. Null follows the phone. */
    public val colorMode: KopeesColorMode? = null,
    /** What you know about the person, for copy like `{{attr.plan}}` and for rules. Stays on the phone. */
    public val attributes: Map<String, Any?> = emptyMap(),
    /** Small vibrations when something is picked. */
    public val haptics: Boolean = true,
    /** Sounds that a flow plays. A phone on silent stays silent. */
    public val sounds: Boolean = true,
    /** Shows the system's question and returns whether the person said yes. Without it, the answer is no. */
    public val requestPermission: (suspend (KopeesPermission) -> Boolean)? = null,
    /** A picture in the app, by the name used in the flow. Your drawables by default. */
    public val image: @Composable (name: String) -> Painter? = { drawable(it) },
    /** Draws Lottie animations with the player your app uses. Without it, people see their still picture, if there is one. */
    public val lottie: (@Composable (KopeesLottie) -> Unit)? = null,
    /** Screens of your own, by the name used in the flow. */
    public val customScreens: Map<String, @Composable (KopeesCustomScreen) -> Unit> = emptyMap(),
    /** Shown while the flow loads, for the time limit at most. Nothing by default. */
    public val loading: (@Composable () -> Unit)? = null,
    /** Your Next.js site, to resize pictures that ask for it. */
    public val nextImageBaseUrl: String? = null,
    /** Adds a close button, and is called when it's tapped. */
    public val onDismiss: (() -> Unit)? = null,
    public val onColorModeChange: ((KopeesColorMode) -> Unit)? = null,
    /** Called for each screen shown, for your own performance monitoring. */
    public val onScreenTiming: ((KopeesScreenTiming) -> Unit)? = null,
)

@Composable
private fun drawable(name: String): Painter? {
    val context = LocalContext.current
    val id = remember(name) { if (name.isEmpty()) 0 else context.resources.getIdentifier(name, "drawable", context.packageName) }
    return if (id == 0) null else painterResource(id)
}

/** Keeps the person's place when the phone is turned. */
private class RunHolder(val run: FlowRun) : ViewModel()

/**
 * Shows the onboarding flow of a placement.
 *
 * ```kotlin
 * KopeesOnboarding("onboarding", userId = user.id, fallback = offlineFlow, onComplete = { result -> save(result.answers) })
 * ```
 *
 * @param userId the same for a person every time, so they keep the same flow in an A/B test.
 * @param fallback the flow in your app, for when the phone is offline and has no saved one.
 * @param onComplete called once, when the person reaches the end.
 */
@Composable
public fun KopeesOnboarding(
    placement: String,
    userId: String,
    fallback: KopeesFlow,
    onComplete: (KopeesResult) -> Unit,
    modifier: Modifier = Modifier,
    configuration: KopeesConfiguration = KopeesConfiguration(),
    options: KopeesOptions = KopeesOptions(),
) {
    val app = LocalContext.current.applicationContext
    val create = { FlowRun(KopeesClient(app, userId, configuration)) { Fonts.load(app, it) } }
    val id = rememberSaveable { UUID.randomUUID().toString() }
    val owner = LocalViewModelStoreOwner.current
    val run = if (owner == null) remember { create() } else viewModel(owner, "kopees-$id") { RunHolder(create()) }.run

    val completed by rememberUpdatedState(onComplete)
    val current by rememberUpdatedState(options)
    SideEffect {
        run.onComplete = { completed(it) }
        run.onTiming = { current.onScreenTiming?.invoke(it) }
    }
    LaunchedEffect(run) {
        val attributes = options.attributes.mapValues { (_, value) -> runCatching { KopeesValue.of(value) }.getOrDefault(KopeesValue.Null) }
        run.load(placement, fallback, attributes)
    }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { run.client.flush() }
    DisposableEffect(run) { onDispose { run.client.flush() } }

    val shown by run.shown.collectAsState()
    var chosenMode by rememberSaveable { mutableStateOf<KopeesColorMode?>(null) }
    val mode = chosenMode ?: options.colorMode ?: if (isSystemInDarkTheme()) KopeesColorMode.Dark else KopeesColorMode.Light
    val now = shown
    val screen = now?.flow?.screen(now.session.screenId)
    Box(modifier.fillMaxSize()) {
        if (now == null || screen == null) {
            options.loading?.invoke()
            return@Box
        }
        val session = now.session
        val actions = rememberActions(run, session.screenId, options) { chosenMode = it }
        if (LocalOnBackPressedDispatcherOwner.current != null) BackHandler(session.history.size > 1 && !session.completed, actions.back)
        val context = LocalContext.current
        LaunchedEffect(now.visit, mode) {
            for (address in FlowImages.upcoming(now.flow, session.screenId, mode, options.nextImageBaseUrl)) launch { ImageStore.load(context, address) }
        }
        LaunchedEffect(now.visit) {
            // Once it's drawn.
            withFrameNanos { }
            run.screenAppeared()
        }
        val theme = remember(now.flow, mode) { FlowTheme(ColorModes.theme(now.flow.json, mode)) }
        val dismiss = options.onDismiss?.let { close ->
            {
                run.dismissed()
                close()
            }
        }
        val loaded by run.fonts.collectAsState()
        val fonts = remember(loaded, theme) { FlowFonts(loaded, theme.bodyFont) }
        CompositionLocalProvider(LocalReduceMotion provides phoneReducesMotion(), LocalFlowFonts provides fonts, LocalSounds provides rememberSounds()) {
            Screen(remember(screen, mode) { ColorModes.resolve(screen, mode) }, now, FlowEngine.progress(now.flow, session), theme, mode, options, actions, dismiss)
        }
    }
}

@Composable
private fun rememberActions(run: FlowRun, screenId: String, options: KopeesOptions, setMode: (KopeesColorMode) -> Unit): FlowActions {
    val view = LocalView.current
    val links = LocalUriHandler.current
    val scope = rememberCoroutineScope()
    var isAsking by remember { mutableStateOf(false) }
    fun vibrate(kind: Int = HapticFeedbackConstants.CLOCK_TICK) {
        if (options.haptics) view.performHapticFeedback(kind)
    }
    return FlowActions(
        answer = { key, value, input ->
            if (input != FlowRun.Input.Typed) vibrate()
            run.answer(key, value, input)
        },
        next = { skipping ->
            vibrate(HapticFeedbackConstants.VIRTUAL_KEY)
            run.next(screenId, skipping)
        },
        back = {
            vibrate()
            run.back(screenId)
        },
        complete = { run.completeNow() },
        show = { target -> run.show(target, screenId) },
        ask = { type ->
            // A second tap while the system's question is up must not skip a screen.
            if (!isAsking) {
                isAsking = true
                scope.launch {
                    val permission = KopeesPermission.entries.firstOrNull { it.key == type }
                    val granted = try {
                        permission != null && options.requestPermission?.invoke(permission) == true
                    } catch (stopped: CancellationException) {
                        throw stopped
                    } catch (_: Exception) {
                        false
                    } finally {
                        isAsking = false
                    }
                    run.permissionAnswered(type, granted, screenId)
                }
            }
        },
        setMode = { mode ->
            vibrate()
            setMode(mode)
            options.onColorModeChange?.invoke(mode)
        },
        open = { address -> runCatching { links.openUri(address) } },
    )
}

// One screen

/** Keeps the clock and battery readable while the flow is behind them, then puts them back. */
@Composable
private fun StatusBarIcons(light: Boolean) {
    val view = LocalView.current
    val window = generateSequence(view.context) { (it as? ContextWrapper)?.baseContext }.firstNotNullOfOrNull { it as? Activity }?.window
    // In a dialog, or in an app that keeps clear of the status bar, there is nothing to change.
    val isBehind = WindowInsets.statusBars.getTop(LocalDensity.current) > 0 && window != null && view.rootView === window.decorView
    if (!isBehind) return
    val bars = remember(window, view) { WindowCompat.getInsetsController(window!!, view) }
    DisposableEffect(bars) {
        val before = bars.isAppearanceLightStatusBars
        onDispose { bars.isAppearanceLightStatusBars = before }
    }
    SideEffect { bars.isAppearanceLightStatusBars = !light }
}

@Composable
private fun Screen(
    screen: KopeesValue, now: FlowRun.Shown, progress: Double, theme: FlowTheme, mode: KopeesColorMode, options: KopeesOptions, actions: FlowActions, dismiss: (() -> Unit)?,
) {
    val view = LocalView.current
    val scope = rememberCoroutineScope()
    val reduceMotion = LocalReduceMotion.current
    val player = remember(now.visit) { InteractionPlayer(screen) }
    val ready = FlowEngine.isValid(screen, now.session.answers)
    SideEffect {
        player.onEnd = { interaction ->
            when (interaction.end) {
                // Like the main button: a question on the screen still needs its answer.
                "next" -> if (ready) actions.next(false)
                "skip" -> actions.next(true)
                "back" -> actions.back()
                "complete" -> actions.complete()
                "screen" -> actions.show(interaction.screenId.orEmpty())
            }
        }
    }
    val sounds = LocalSounds.current.takeIf { options.sounds }
    DisposableEffect(player, sounds) {
        player.onSound = { sounds?.play(it) }
        sounds?.load(player.sounds)
        onDispose { sounds?.leaveScreen() }
    }
    LaunchedEffect(player) { player.open(this, reduceMotion) }
    val answers = now.session.answers
    val before = remember(now.visit) { arrayOf(answers) }
    LaunchedEffect(player, answers) {
        val reaction = player.forAnswer(before[0], answers)
        before[0] = answers
        // In the screen's own scope: the next answer doesn't stop it.
        if (reaction != null) player.play(reaction, scope, reduceMotion)
    }
    val tapped = { interaction: Interaction ->
        if ((interaction.end != "next" || ready) && player.play(interaction, scope, reduceMotion) && options.haptics) view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
    }
    val tilt = rememberTilt(tilts = !reduceMotion && MotionReader.followsTilt(screen), shake = player.forShake?.let { { tapped(it) } })
    CompositionLocalProvider(LocalInteractions provides player, LocalTapped provides tapped, LocalTilt provides tilt) {
        val swiped = rememberUpdatedState { x: Double, y: Double -> player.forSwipe(Interaction.swipeDirection(x, y))?.let(tapped) ?: Unit }
        val swipes = if (player.listensToSwipes) Modifier.swipes(remember { { x, y -> swiped.value(x, y) } }) else Modifier
        ScreenParts(screen, now, progress, theme, mode, options, actions, dismiss, player, ready, swipes) { interaction -> player.play(interaction, scope, reduceMotion) }
    }
}

@Composable
private fun ScreenParts(
    screen: KopeesValue, now: FlowRun.Shown, progress: Double, theme: FlowTheme, mode: KopeesColorMode, options: KopeesOptions, actions: FlowActions, dismiss: (() -> Unit)?,
    player: InteractionPlayer, ready: Boolean, swipes: Modifier, play: (Interaction) -> Boolean,
) = Box(Modifier.fillMaxSize().then(swipes).onSizeChanged { player.size = it }) {
    val view = LocalView.current
    StatusBarIcons(light = (screen.text("inkColor")?.let(Rgba::of) ?: theme.textPrimary).color.luminance() > 0.5f)
    val decor = screen["decor"]
    val stickers = @Composable {
        if (decor != null) key(now.visit) { StickersView(decor, theme) { if (options.haptics) view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) } }
    }
    FillView(screen["backgroundFill"] ?: theme.fill, theme.background, Modifier.fillMaxSize())
    screen["backgroundMedia"]?.let { key(now.visit) { BackgroundMedia(it, options) } }
    if (decor != null && (decor.text("pattern") ?: "none") != "none") PatternView(decor, theme)
    if (decor?.flag("playful") == false) stickers()

    // Clear of the status bar, the navigation bar and the keyboard.
    BoxWithConstraints(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing)) {
        val session = now.session
        val answers = remember(now) { Calculations.withResults(now.flow, session.answers, now.flow.screen(session.screenId)) }
        val context = FlowContext(
            theme, mode, screen.text("inkColor")?.let(Rgba::of), FlowCopy(answers, session.attributes, now.labels), options, maxWidth.value.toDouble(), actions,
        )
        val blocks = screen.list("blocks").groupBy { it.text("slot") ?: "body" }
        val footer = blocks["footer"].orEmpty()
        Column(Modifier.fillMaxSize()) {
            TopBar(screen, blocks["header"].orEmpty(), session.history.size > 1, progress, context, dismiss)
            Content(screen, blocks["body"].orEmpty(), now.visit, context)
            if (!screen.flag("hideCta") || footer.isNotEmpty()) {
                Column(Modifier.padding(start = FlowContext.SIDE.dp, top = 10.dp, end = FlowContext.SIDE.dp, bottom = 18.dp), Arrangement.spacedBy(10.dp)) {
                    if (!screen.flag("hideCta")) key(now.visit) { MainButton(screen, ready, context) {
                        // A second tap doesn't wait for the interaction to end.
                        if (player.forMainButton?.let(play) != true) actions.next(false)
                    } }
                    Blocks(footer, BlockSlot.Footer, context)
                }
            }
        }
    }
    // These can be touched, so they lie in front.
    if (decor?.flag("playful") == true) stickers()
    StickerTaps(decor, player)
}

@Composable
private fun Blocks(blocks: List<KopeesValue>, slot: BlockSlot, context: FlowContext) {
    for (block in blocks) key(block.text("id")) { BlockView(block, slot, context) }
}

@Composable
private fun TopBar(screen: KopeesValue, header: List<KopeesValue>, hasBefore: Boolean, progress: Double, context: FlowContext, dismiss: (() -> Unit)?) {
    val theme = context.theme
    val ink = context.ink
    val quiet = ink?.softer ?: theme.textSecondary
    val bySide = header.groupBy { it.text("align") ?: it["layout"]?.text("horizontalAlign") ?: "center" }
    val apart = Arrangement.spacedBy(8.dp)

    @Composable
    fun button(text: String, label: String, onClick: () -> Unit) = Box(Modifier.pressable(label, onClick = onClick).widthIn(min = 52.dp), Alignment.CenterEnd) {
        FlowText(text, 15.0, quiet, weight = "500")
    }
    Row(Modifier.fillMaxWidth().padding(18.dp, 12.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
        Row(horizontalArrangement = apart, verticalAlignment = Alignment.CenterVertically) {
            val left = bySide["left"].orEmpty()
            if (screen.flag("showBack") && hasBefore) {
                Box(Modifier.pressable("Back", onClick = context.actions.back).width(52.dp), Alignment.CenterStart) { BackMark(theme, ink, quiet) }
            } else if (left.isEmpty()) Spacer(Modifier.width(52.dp))
            Blocks(left, BlockSlot.Header, context)
        }
        Row(Modifier.weight(1f), Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), Alignment.CenterVertically) {
            if (screen.flag("showProgress")) {
                Box(
                    Modifier.weight(1f).height(6.dp).background((ink?.faint ?: theme.surface).color, CircleShape).semantics {
                        contentDescription = "Progress"
                        progressBarRangeInfo = ProgressBarRangeInfo(progress.toFloat(), 0f..1f)
                    },
                ) { Box(Modifier.fillMaxWidth(progress.toFloat().coerceIn(0f, 1f)).height(6.dp).background((ink ?: theme.primary).color, CircleShape)) }
            }
            Blocks(bySide["center"].orEmpty(), BlockSlot.Header, context)
        }
        Row(horizontalArrangement = apart, verticalAlignment = Alignment.CenterVertically) {
            val right = bySide["right"].orEmpty()
            Blocks(right, BlockSlot.Header, context)
            if (screen.flag("skipAllowed")) button("Skip", "Skip") { context.actions.next(true) }
            else if (dismiss != null) button("✕", "Close", dismiss)
            else if (right.isEmpty()) Spacer(Modifier.width(52.dp))
        }
    }
}

@Composable
private fun BackMark(theme: FlowTheme, ink: Rgba?, quiet: Rgba) {
    val round = theme.backStyle == "round"
    if (!round && theme.backStyle != "chevron") return FlowText("Back", 15.0, quiet, weight = "500")
    Box(
        Modifier.size(if (round) 34.dp else 24.dp, 34.dp).then(if (round) Modifier.background((ink?.faint ?: theme.surface).color, CircleShape) else Modifier),
        if (round) Alignment.Center else Alignment.CenterStart,
    ) {
        Canvas(Modifier.padding(start = if (round) 0.dp else 3.dp, end = if (round) 3.dp else 0.dp).size(7.8.dp, 15.6.dp)) {
            val path = Path().apply {
                moveTo(size.width, 0f)
                lineTo(0f, center.y)
                lineTo(size.width, size.height)
            }
            drawPath(path, (ink ?: theme.textPrimary).color, style = Stroke(2.4.dp.toPx(), cap = StrokeCap.Square))
        }
    }
}

@Composable
private fun ColumnScope.Content(screen: KopeesValue, body: List<KopeesValue>, visit: Int, context: FlowContext) = BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
    val room = maxHeight
    val gap = (screen.num("contentGap") ?: 12.0).dp
    val align = screen.text("contentAlign")
    // A new one for each screen, so every screen starts at the top.
    key(visit) {
        val scroll = rememberScrollState()
        val swipesUpOrDown = LocalInteractions.current?.swipesUpOrDown == true
        // One layout for all, so an element's layer counts for pinned ones too.
        Layout(
            { Blocks(body, BlockSlot.Body, context) },
            Modifier.fillMaxSize().verticalScroll(scroll, enabled = !swipesUpOrDown || scroll.maxValue > 0).screenEntrance(screen["animation"])
                .heightIn(min = room).padding(FlowContext.SIDE.dp, 20.dp).fillMaxWidth(),
        ) { elements, given ->
            val placed = elements.map { it.measure(given.copy(minWidth = 0, minHeight = 0)) }
            val places = body.map { it["layout"]?.text("verticalAlign") ?: "flow" }
            val flow = placed.filterIndexed { i, _ -> places[i] == "flow" }
            val between = gap.roundToPx()
            val needed = flow.sumOf { it.height } + max(0, flow.size - 1) * between
            val height = max(needed, given.minHeight)
            layout(given.maxWidth, height) {
                var y = if (align == "top") 0 else if (align == "bottom") height - needed else (height - needed) / 2
                placed.forEachIndexed { i, element ->
                    // Pinned elements lie on top, and don't push the others away.
                    val top = when (places[i]) {
                        "top" -> 0
                        "center" -> (height * 0.45f).toInt()
                        "bottom" -> height - element.height
                        else -> y.also { y += element.height + between }
                    }
                    element.place((given.maxWidth - element.width) / 2, top)
                }
            }
        }
    }
}

@Composable
private fun MainButton(screen: KopeesValue, ready: Boolean, context: FlowContext, onClick: () -> Unit) {
    val theme = context.theme
    val style = screen["ctaStyle"]
    val height = style?.num("heightPx") ?: 52.0
    val mode = style?.text("widthMode")
    val fixed = if (mode == "fixed") style.num("widthPx") else null
    val hug = mode == "hug"
    val label = context.copy.fill(screen.text("ctaLabel") ?: "Continue")
    val scale = when (style?.get("animation")?.text("tapEffect")) {
        "bounce" -> 0.93f
        "scale" -> 0.96f
        else -> 1f
    }
    Box(Modifier.fillMaxWidth(), placeOf(style?.text("horizontalAlign"))) {
        Box(
            Modifier.absoluteOffset((style?.num("offsetX") ?: 0.0).dp, (style?.num("offsetY") ?: 0.0).dp).moved("cta").elementMotion(style?.get("animation"))
                // As one picture, so the label isn't dimmed twice.
                .alpha(((style?.num("opacity") ?: 100.0) / 100 * if (ready) 1.0 else 0.45).toFloat().coerceIn(0f, 1f))
                .pressable(label, scale, ready, onClick = onClick)
                .then(if (fixed != null) Modifier.width(fixed.dp) else if (hug) Modifier else Modifier.fillMaxWidth()).height(height.dp)
                .box(context.color(style, "backgroundColor") ?: theme.primary, min(height / 2, style?.num("cornerRadius") ?: theme.radius))
                .padding(horizontal = if (hug) 28.dp else 16.dp),
            Alignment.Center,
        ) { FlowText(label, 16.0, context.color(style, "textColor") ?: theme.primaryText, weight = "700", align = "center", font = theme.font, style = style?.get("textStyle")) }
    }
}
