package com.kopees.sdk

import kotlin.math.abs
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/** Reads a file of `packages/ios/Tests/KopeesTests/Fixtures`, which both native SDKs are tested with. */
internal fun fixture(name: String): KopeesValue =
    KopeesValue.parse(checkNotNull(ParityTest::class.java.getResource("/$name.json")) { "No $name.json. Run `npm run native-data`." }.readText())

internal fun fixtureFlows(): Map<String, KopeesValue> = fixture("flows").list!!.associate { it.text("key")!! to it["flow"]!! }

/** Compares this SDK with the answers `@kopees/core` gave. `npm run native-data` writes them. */
class ParityTest {
    /** FNV-1a, like `print` in scripts/native-sdk-cases.mjs. */
    private fun fingerprint(value: KopeesValue) = value.json.fold(0x811c9dc5u) { hash, char -> (hash xor char.code.toUInt()) * 0x01000193u }.toString(16)
    private fun fingerprint(value: Map<String, KopeesValue>) = fingerprint(KopeesValue.Fields(value))

    private fun change(value: KopeesValue, path: List<KopeesValue>, new: KopeesValue?): KopeesValue {
        val key = path.firstOrNull() ?: return new ?: KopeesValue.Null
        val last = path.size == 1
        value.list?.let { items ->
            val index = key.number!!.toInt()
            return KopeesValue.Items(if (last && new == null) items.filterIndexed { at, _ -> at != index } else items.mapIndexed { at, item -> if (at == index) change(item, path.drop(1), new) else item })
        }
        val fields = value.map!!
        val name = key.string!!
        if (last) return KopeesValue.Fields(if (new == null) fields - name else fields + (name to new))
        return KopeesValue.Fields(fields + (name to change(fields.getValue(name), path.drop(1), new)))
    }

    @Test
    fun readsASavedAnswerOfTheApi() {
        val flow = fixtureFlows().getValue("demo")
        assertEquals(KopeesFlow.fromJson(flow.json), KopeesFlow.fromJson("""{"flow":${flow.json},"campaignId":null}"""))
        for (broken in listOf("""{"error":"Not found"}""", "", "<html>", "[1,]", "{\"a\":01}", "[".repeat(100_000))) {
            assertThrows(KopeesFlow.InvalidFlowException::class.java) { KopeesFlow.fromJson(broken) }
        }
    }

    @Test
    fun readsAndWritesJson() {
        assertEquals("\"\\\"\\\\/\\b\\f\\n\\r\\t\\u0001é😀\"", KopeesValue.parse(" \"\\\"\\\\\\/\\b\\f\\n\\r\\t\\u0001\\u00e9\\uD83D\\ude00\" ").json)
        assertEquals("[0,0,-1.5,1200,null,true,{}]", KopeesValue.parse("[0, -0, -1.5, 1.2E3, null, true, {}]").json)
        assertEquals(KopeesValue.parse("""{"a":[1,"b",false,null]}"""), KopeesValue.of(mapOf("a" to listOf(1, "b", false, null))))
    }

    /** Whole flows, and thousands of flows with one thing changed: valid or not, and with the same defaults. */
    @Test
    fun flowFormat() {
        val flows = fixtureFlows()
        var count = 0
        for (test in fixture("flow-cases").list!!) {
            val key = test.text("key")!!
            val source = test["flow"] ?: flows.getValue(key)
            val flow = KopeesFlow(source)
            assertEquals(key, test.text("result"), fingerprint(flow.json))
            for (mode in KopeesColorMode.entries) {
                val whole = flow.json.map!! + mapOf(
                    "theme" to ColorModes.theme(flow.json, mode), "screens" to KopeesValue.Items(flow.screens.map { ColorModes.resolve(it, mode) }),
                )
                assertEquals("$key $mode", test["modes"]?.text(mode.key), fingerprint(whole))
                val plain = KopeesValue.Fields(flow.json.map!! - "themes")
                assertEquals("$key $mode", test["derived"]?.text(mode.key), fingerprint(ColorModes.theme(plain, mode)))
            }
            for ((screen, images) in flow.screens.zip(test.list("images"))) {
                val found = FlowImages.upcoming(flow, screen.text("id")!!, KopeesColorMode.Dark, "https://app.example.com/")
                assertEquals(key, images.strings!!.toSet(), found)
            }
            for (broken in test.list("broken")) {
                val changed = change(source, broken["path"]!!.list!!, broken["value"])
                val result = runCatching { fingerprint(KopeesFlow(changed).json) }.getOrNull()
                assertEquals("$key ${broken["path"]} = ${broken["value"]}", broken.text("result"), result)
                count++
            }
        }
        assertTrue(count > 2000)
    }

    @Test
    fun sessions() {
        val flows = fixtureFlows()
        fixture("logic-cases").list("sessions").forEachIndexed { index, test ->
            val flow = KopeesFlow(flows.getValue(test.text("key")!!))
            var state = FlowSession(flow, mapOf("plan" to KopeesValue.Text("pro")))
            test.list("steps").forEachIndexed { number, step ->
                val place = "session $index, step $number"
                state = state.copy(answers = state.answers + step["answers"]!!.map!!)
                assertEquals(place, step.flag("valid"), FlowEngine.isValid(flow.screen(state.screenId)!!, state.answers))
                state = if (step.flag("back")) FlowEngine.back(state) else FlowEngine.advance(flow, state)
                assertEquals(place, step.text("at"), state.screenId)
                assertEquals(place, step.flag("completed"), state.completed)
                assertEquals(place, step.num("progress")!!, FlowEngine.progress(flow, state), 1e-9)
                assertEquals(place, step.text("all"), fingerprint(state.answers))
            }
        }
    }

    @Test
    fun calculations() {
        val cases = fixture("logic-cases")["calculated"]!!
        val json = cases["flow"]!!.map!!
        for (test in cases.list("formulas")) {
            val calculation = KopeesValue.Fields(mapOf("key" to KopeesValue.Text("x"), "formula" to test["formula"]!!, "decimals" to KopeesValue.Number(4.0)))
            val flow = KopeesFlow(KopeesValue.Fields(json + ("calculations" to KopeesValue.Items(listOf(calculation)))))
            assertEquals(test.text("formula"), test.num("value"), Calculations.withResults(flow, cases["given"]!!.map!!)["calc.x"]?.number)
        }
        val flow = KopeesFlow(cases["flow"]!!)
        for (test in cases.list("sets")) {
            val answers = test["answers"]!!.map!!
            assertEquals(test["shown"]!!.map, Calculations.withResults(flow, answers, flow.screens[0]))
            val state = FlowEngine.advance(flow, FlowSession(flow).copy(answers = answers))
            assertEquals(test.text("at"), state.screenId)
            assertEquals(test["all"]!!.map, state.answers)
        }
        for (test in cases.list("ranges")) {
            val value = test["value"]?.takeIf { it != KopeesValue.Null }
            assertEquals("$test", test.flag("result"), FlowEngine.matches(test["condition"]!!, if (value == null) emptyMap() else mapOf("age" to value), emptyMap()))
        }
    }

    @Test
    fun interactions() {
        val cases = fixture("logic-cases")
        cases.list("interactions").forEachIndexed { index, test ->
            val interaction = Interaction.of(test["interaction"]!!)
            assertEquals(test.text("end"), interaction.end)
            assertEquals(test.num("totalMs")!!, interaction.totalMs, 0.0)
            assertEquals(test["sound"]?.text("url")?.let { url -> Interaction.Sound(url, test["sound"]!!.num("volume")!!, test["sound"]!!.num("delayMs")!!, test["sound"]!!.flag("loop")) }, interaction.sound)
            assertEquals(test.list("times").map { Triple(it.text("target"), it.num("startMs"), it.num("endMs")) }, interaction.steps.map { Triple(it.target, it.startMs, it.endMs) })
            for (pose in test.list("poses")) for ((key, from) in listOf("rest" to Pose(), "from" to Pose(5.0, -5.0, 0.5, 45.0, 80.0))) {
                val found = interaction.pose(pose.text("target")!!, pose.num("ms")!!, from)
                val expected = pose[key]!!
                for ((part, value) in listOf("x" to found.x, "y" to found.y, "scale" to found.scale, "rotate" to found.rotate, "opacity" to found.opacity)) {
                    assertEquals("interaction $index, ${pose.text("target")} at ${pose.num("ms")}: $part", expected.num(part)!!, value, 1e-3)
                }
            }
            val short = interaction.reduced(emptyMap())
            assertTrue(short.totalMs <= Interaction.REDUCED_MS)
            for (target in interaction.targets) assertEquals(interaction.pose(target, 1e9), short.pose(target, 1e9))
        }
        for (test in cases.list("swipes")) assertEquals(test.text("direction"), Interaction.swipeDirection(test.num("dx")!!, test.num("dy")!!))
        val screen = cases["answered"]!!["screen"]!!
        cases["answered"]!!.list("changes").forEachIndexed { index, test ->
            val found = Interaction.forAnswer(screen.list("interactions").map(Interaction::of), screen, test["before"]!!.map!!, test["after"]!!.map!!)
            assertEquals("change $index", test.text("id"), found?.id)
        }
        val flows = fixtureFlows()
        for (test in cases.list("opened")) {
            val flow = KopeesFlow(flows.getValue(test.text("key")!!))
            val state = FlowEngine.open(flow, FlowSession(flow), test.text("screenId")!!)
            assertEquals(test.text("at"), state.screenId)
            assertEquals(test.flag("completed"), state.completed)
            assertEquals(test.list("history").map { it.string }, state.history)
        }
    }

    @Test
    fun motion() {
        fixture("logic-cases").list("motion").forEachIndexed { index, run ->
            val reader = MotionReader()
            for (step in run.list!!) {
                assertEquals("run $index at ${step.num("atMs")}", step.flag("shaken"), reader.read(step.num("x")!!, step.num("y")!!, step.num("z")!!, step.num("atMs")!!))
                assertEquals(step.num("tiltX")!!, reader.tilt.x, 1e-5)
                assertEquals(step.num("tiltY")!!, reader.tilt.y, 1e-5)
            }
        }
    }

    @Test
    fun copyAndConditions() {
        val cases = fixture("logic-cases")
        val given = cases["copy"]!!
        val answers = given["answers"]!!.map!!
        val attributes = given["attributes"]!!.map!!
        val labels = given["labels"]!!.map!!.mapValues { (_, words) -> words.map!!.mapValues { it.value.string!! } }
        val copy = FlowCopy(answers, attributes, labels)
        for (test in given.list("cases")) assertEquals(test.text("text"), test.text("result"), copy.fill(test.text("text")!!))
        for (test in cases.list("conditions")) assertEquals(test["condition"].toString(), test.flag("result"), FlowEngine.matches(test["condition"]!!, answers, attributes))
        for (test in cases.list("numbers")) assertEquals(test.text("result"), test.num("n")!!.jsText)
    }

    @Test
    fun numberPickers() {
        for (test in fixture("logic-cases").list("pickers")) {
            val picker = NumberPicker(test["picker"]!!)
            assertEquals(test.num("steps")!!.toInt(), picker.steps)
            for (value in test.list("values")) {
                val place = "${test["picker"]} $value"
                val number = picker.valueFor(value["answer"])
                assertEquals(place, value.num("value")!!, number, 1e-9)
                assertEquals(place, value.num("step")!!.toInt(), picker.stepOf(number))
                for ((alt, key) in listOf(false to "text", true to "alt")) {
                    val expected = NumberPicker.Shown(value[key]?.text("number")!!, value[key]?.text("unit")!!)
                    assertEquals(place, expected, picker.text(number, alt))
                }
                assertEquals(place, value.text("sticker"), picker.stickerAt(number))
            }
        }
    }

    @Test
    fun drawings() {
        val cases = fixture("logic-cases")
        for (test in cases.list("patterns")) {
            val shapes = Drawings.pattern(test.text("pattern")!!, 393.0, 852.0, "#ABCDEF")
            assertEquals(test.num("count")!!.toInt(), shapes.size)
            assertClose(test["first"]?.let(DrawnShape::of), shapes.firstOrNull())
            assertClose(test["last"]?.let(DrawnShape::of), shapes.lastOrNull())
        }
        for (test in cases.list("shapes")) {
            val shape = test["shape"]!!
            val expected = test.list("result")
            val pieces = Shapes.pieces(shape)
            assertEquals(expected.size, pieces.size)
            expected.forEachIndexed { i, piece -> assertClose(DrawnShape.of(piece), pieces[i]) }
            val gradient = KopeesValue.parse("""{"kind":"solid","color":"#FFFFFF"}""")
            assertEquals(test.flag("gradient"), Shapes.hasGradient(KopeesValue.Fields(shape.map!! + ("gradient" to gradient))))
        }
        for (test in cases.list("layers")) assertEquals(test.num("result")!!, Shapes.layerOf(test["block"]!!), 0.0)
        for (test in cases.list("paths")) {
            val item = test["item"]!!
            val path = StickerPath.of(item.num("y")!!, item.num("size")!!, test.num("index")!!.toInt(), test.text("motion")!!, test.num("speed")!!)
            val expected = test["result"]!!
            assertEquals(expected.num("duration")!!, path.duration * 1000, 1e-5)
            assertEquals(expected.num("phase")!!, path.phase, 1e-5)
            assertEquals(expected.num("sway")!!, path.sway, 1e-5)
            assertEquals(expected.num("turn")!!, path.turn, 1e-5)
        }
        val files = cases["fonts"]!!.list("files").map(::FontFile)
        for (test in cases["fonts"]!!.list("cases")) {
            assertEquals(test.text("result"), Fonts.pick(files, test.text("family")!!, test.num("weight")!!, test.flag("italic"))?.url)
        }
        for (test in cases.list("cased")) assertEquals(test.text("result"), Fonts.inCase(test.text("text")!!, test.text("case")))
        for (test in cases.list("readable")) assertEquals(test.text("result"), Rgba.of(test.text("color")!!).readableText)
        for (test in cases.list("kinds")) {
            assertEquals(test.text("sticker"), test.text("result"), Drawings.kindOf(test.text("sticker")!!).name.lowercase())
            assertEquals(test.text("sticker"), test.flag("cutout"), Drawings.isCutout(test.text("sticker")!!))
        }
        for (test in cases.list("drift")) {
            val order = Drawings.driftOrder(List(test.num("n")!!.toInt()) { it }, test.num("lane")!!.toInt(), 4)
            assertEquals(test.list("result").map { it.number!!.toInt() }, order)
        }
        // Some of the stickers, without their names.
        val edges = Drawings.stickers.values.map { shapes -> shapes.filter { !it.inner }.map { it.grown(4.5, "#FFFFFF") } }
        for (test in cases.list("grown")) {
            val expected = test.list!!.mapNotNull(DrawnShape::of)
            assertTrue(edges.any { edge -> edge.size == expected.size && edge.zip(expected).all { (a, b) -> near(a, b) } })
        }
    }

    private fun numbers(shape: DrawnShape): List<Double> = with(shape.kind) {
        when (this) {
            is DrawnShape.Kind.Oval -> listOf(1.0, cx, cy, rx, ry)
            is DrawnShape.Kind.Rect -> listOf(2.0, x, y, width, height) + corners
            is DrawnShape.Kind.Triangle -> listOf(3.0, x, y, length, base)
            is DrawnShape.Kind.Line -> listOf(4.0, width) + points.flatMap { listOf(it.x, it.y) }
        }
    } + listOf(shape.opacity, shape.rotate, shape.strokeWidth)

    private fun near(a: DrawnShape, b: DrawnShape): Boolean {
        val (x, y) = numbers(a) to numbers(b)
        return a.fill == b.fill && a.stroke == b.stroke && x.size == y.size && x.zip(y).all { (one, two) -> abs(one - two) < 1e-4 }
    }

    private fun assertClose(expected: DrawnShape?, actual: DrawnShape?) {
        assertTrue("$actual isn't $expected", if (expected == null || actual == null) expected == actual else near(actual, expected))
    }
}
