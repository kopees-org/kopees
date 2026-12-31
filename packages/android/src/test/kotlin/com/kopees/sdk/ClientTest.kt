package com.kopees.sdk

import androidx.compose.ui.text.font.FontFamily
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class Answer(val status: Int = 200, val body: String? = "", val etag: String? = null, val delay: Long = 0, val offline: Boolean = false)

/** Answers requests instead of a server. */
private class FakeServer : Transport {
    @Volatile private var answer: (HttpRequest) -> Answer = { Answer() }
    val seen = CopyOnWriteArrayList<HttpRequest>()

    fun start(answer: (HttpRequest) -> Answer) {
        this.answer = answer
        seen.clear()
    }

    fun eventsOf(request: HttpRequest) = request.body?.let(KopeesValue::parse)?.list("events").orEmpty()
    val events get() = seen.flatMap(::eventsOf)

    override suspend fun send(request: HttpRequest): HttpAnswer {
        seen.add(request)
        val answer = answer(request)
        if (answer.offline) throw IOException("offline")
        delay(answer.delay)
        return HttpAnswer(answer.status, answer.body, answer.etag)
    }
}

private class MemoryStorage : KopeesStorage {
    private val saved = ConcurrentHashMap<String, String>()
    @Volatile var readDelay = 0L
    @Volatile var writeDelay = 0L

    override fun read(key: String): String? {
        Thread.sleep(readDelay)
        return saved[key]
    }

    override fun write(key: String, value: String) {
        Thread.sleep(writeDelay)
        saved[key] = value
    }

    val isEmpty get() = saved.isEmpty()
}

class ClientTest {
    private val server = FakeServer()
    private var storage: KopeesStorage = MemoryStorage()
    private val memory get() = storage as MemoryStorage
    private val fallback = flow(1, "bundled")

    private fun flow(version: Int, variant: String = "a") = KopeesFlow(
        KopeesValue.Fields(
            fixtureFlows().getValue("demo").map!! +
                mapOf("version" to KopeesValue.of(version), "variantId" to KopeesValue.of(variant), "placement" to KopeesValue.of("main")),
        ),
    )

    private fun client(timeout: Long = 2000, key: String = "kp_pub_test", address: String = "https://kopees.test//", transport: Transport = server) =
        KopeesClient("user 1/ä", KopeesConfiguration(address, key, timeout), KopeesClient.Phone("android 36", "2.3.1", storage, false), transport)

    private fun served(flow: KopeesFlow, campaign: KopeesValue? = null, etag: String = "\"1\"", delay: Long = 0): Answer {
        val body = mapOf("flow" to flow.json) + (campaign?.let { mapOf("campaignId" to it) }.orEmpty())
        return Answer(body = KopeesValue.Fields(body).json, etag = etag, delay = delay)
    }

    private suspend fun waitFor(what: String, done: () -> Boolean) {
        repeat(300) { if (!done()) delay(10) }
        assertTrue(what, done())
    }

    private inline fun millis(work: () -> Unit): Long {
        val started = System.nanoTime()
        work()
        return (System.nanoTime() - started) / 1_000_000
    }

    @Test
    fun loadsAndIdentifiesItself() = runBlocking {
        val answer = served(flow(7))
        server.start { answer }
        val loaded = client().loadFlow("main page", fallback)
        assertEquals(KopeesLoadedFlow.Source.Network, loaded.source)
        assertEquals(7, loaded.flow.version)
        assertNull(loaded.problem)
        val request = server.seen.first()
        assertEquals("https://kopees.test/v1/flows/main%20page?userId=user%201%2F%C3%A4&schemaVersion=1", request.url)
        assertEquals("android/${KopeesClient.SDK_VERSION}", request.headers["X-Kopees-SDK"])
        assertEquals("2.3.1", request.headers["X-Kopees-App-Version"])
        assertEquals("kp_pub_test", request.headers["X-API-Key"])
        assertEquals("android 36", request.headers["X-Kopees-Platform"])
    }

    @Test
    fun usesTheSavedFlowWhenNothingChangedOrOffline() = runBlocking {
        val answer = served(flow(7), etag = "\"seven\"")
        server.start { answer }
        client().loadFlow("main", fallback)
        waitFor("the flow to be saved") { !memory.isEmpty }

        server.start { Answer(304) }
        val same = client().loadFlow("main", fallback)
        assertEquals("\"seven\"", server.seen.first().headers["If-None-Match"])
        assertEquals(KopeesLoadedFlow.Source.Cache, same.source)
        assertEquals(7, same.flow.version)
        assertNull(same.problem)

        for (broken in listOf(Answer(offline = true), Answer(500), Answer(body = "{\"flow\":{}}"), Answer(body = "<html>"), Answer(body = null))) {
            server.start { broken }
            val saved = client().loadFlow("main", fallback)
            assertEquals(KopeesLoadedFlow.Source.Cache, saved.source)
            assertEquals(7, saved.flow.version)
            assertNotNull(saved.problem)
        }
        // Another workspace's key must not show this one's flow.
        server.start { Answer(offline = true) }
        assertEquals(KopeesLoadedFlow.Source.Fallback, client(key = "kp_pub_other").loadFlow("main", fallback).source)
    }

    @Test
    fun fallsBackAndSaysWhy() = runBlocking {
        for ((status, words) in listOf(401 to "key was refused", 403 to "may not read", 404 to "isn't published", 426 to "newer SDK", 500 to "HTTP 500")) {
            server.start { Answer(status) }
            val loaded = client().loadFlow("main", fallback)
            assertEquals(KopeesLoadedFlow.Source.Fallback, loaded.source)
            assertEquals(fallback, loaded.flow)
            assertEquals(status, loaded.status)
            assertTrue(loaded.problem, words in loaded.problem!!)
        }
    }

    @Test
    fun neverWaitsLongerThanTheTimeLimit() = runBlocking {
        server.start { Answer(delay = 5000) }
        assertTrue(millis { assertEquals(KopeesLoadedFlow.Source.Fallback, client(300).loadFlow("main", fallback).source) } < 1000)

        // Storage that hangs: the request still goes out, and saving isn't waited for either.
        val answer = served(flow(3))
        server.start { answer }
        memory.readDelay = 3000
        memory.writeDelay = 3000
        assertTrue(millis { assertEquals(KopeesLoadedFlow.Source.Network, client(600).loadFlow("main", fallback).source) } < 1000)
    }

    @Test
    fun usesASavedCopyThatArrivesLate() = runBlocking {
        val answer = served(flow(9))
        server.start { answer }
        client().loadFlow("main", fallback)
        waitFor("the flow to be saved") { !memory.isEmpty }
        memory.readDelay = 800
        server.start { Answer(offline = true) }
        val loaded = client(1200).loadFlow("main", fallback)
        assertEquals(KopeesLoadedFlow.Source.Cache, loaded.source)
        assertEquals(9, loaded.flow.version)
    }

    @Test
    fun oneRequestWhenAskedTwiceAtOnce() = runBlocking {
        val answer = served(flow(2), delay = 100)
        server.start { answer }
        val client = client()
        val both = List(2) { async { client.loadFlow("main", fallback).flow.version } }
        assertEquals(listOf(2, 2), both.map { it.await() })
        assertEquals(1, server.seen.size)
        client.loadFlow("main", fallback)
        assertEquals(2, server.seen.size)
    }

    @Test
    fun badAddressesAndStorageDoNotCrash() = runBlocking {
        for (address in listOf("", "not a url", "https://", "ht tp://x", "file:///etc/hosts", "http://localhost:1", "http://localhost:99999999")) {
            val loaded = client(address = address, transport = UrlConnectionTransport).loadFlow("main", fallback)
            assertEquals(address, KopeesLoadedFlow.Source.Fallback, loaded.source)
        }
        storage = object : KopeesStorage {
            override fun read(key: String): String? = error("broken")
            override fun write(key: String, value: String): Unit = error("broken")
        }
        val answer = served(flow(5))
        server.start { answer }
        assertEquals(5, client().loadFlow("main", fallback).flow.version)
    }

    @Test
    fun filesKeepAFlow() {
        val folder = java.io.File.createTempFile("kopees", "").also { it.delete() }
        try {
            val files = KopeesFileStorage(folder)
            assertNull(files.read("flow-a/b"))
            files.write("flow-a/b", "one")
            files.write("flow-a/b", "zwei ä")
            assertEquals("zwei ä", files.read("flow-a/b"))
            assertEquals(1, folder.list()!!.size)
        } finally {
            folder.deleteRecursively()
        }
    }

    @Test
    fun verify() = runBlocking {
        val answer = served(flow(4))
        server.start { answer }
        val good = client().verify("main")
        assertTrue(good.ok)
        assertTrue("v4 (variant a)" in good.message)
        server.start { Answer(401) }
        val bad = client().verify("main")
        assertFalse(bad.ok)
        assertEquals(401, bad.status)
    }

    // Analytics

    @Test
    fun eventsSayWhichCampaignTheFlowCameFrom() = runBlocking {
        for (campaign in listOf(KopeesValue.Text("camp_1"), KopeesValue.Null, null)) {
            val answer = served(flow(1), campaign)
            server.start { if (it.body != null) Answer() else answer }
            val client = client()
            client.track("screen_viewed", client.loadFlow("main", fallback).flow)
            client.sendWaiting()
            assertEquals(campaign, server.events.first()["campaignId"])
        }
        storage = MemoryStorage()
        server.start { if (it.body != null) Answer() else Answer(offline = true) }
        val client = client()
        client.track("screen_viewed", client.loadFlow("main", fallback).flow)
        client.sendWaiting()
        assertEquals(KopeesValue.Null, server.events.first()["campaignId"])
    }

    @Test
    fun aStartGoesOutAtOnceWithTheVersionOfTheFlow() = runBlocking {
        server.start { Answer() }
        client().track("flow_started", flow(7))
        waitFor("the start") { server.events.isNotEmpty() }
        assertEquals(listOf("flow_started"), server.events.map { it.text("event") })
        assertEquals(KopeesValue.of(7), server.events.first()["flowVersion"])
    }

    @Test
    fun keepsTheNewestEventsWhileOffline() = runBlocking {
        server.start { Answer(offline = true) }
        val client = client()
        repeat(230) { client.track("screen_viewed", fallback, "s$it") }
        delay(300)
        server.start { Answer() }
        client.flush()
        waitFor("all events") { server.events.size >= 200 }
        assertEquals((30 until 230).map { "s$it" }, server.events.map { it.text("screenId") })
        assertTrue(server.seen.all { server.eventsOf(it).size <= 50 })
    }

    @Test
    fun dropsEventsTheServerRefuses() = runBlocking {
        server.start { Answer(400) }
        val client = client()
        client.track("screen_viewed", fallback)
        client.sendWaiting()
        server.start { Answer() }
        client.sendWaiting()
        assertEquals(0, server.seen.size)
    }

    @Test
    fun anEventDuringSendingIsNotLeftBehind() = runBlocking {
        server.start { Answer(delay = 100) }
        val client = client()
        repeat(5) { client.track("screen_viewed", fallback) }
        waitFor("the first batch") { server.seen.isNotEmpty() }
        client.track("flow_completed", fallback)
        waitFor("the last event") { server.events.any { it.text("event") == "flow_completed" } }
    }

    // Fonts

    @Test
    fun aSlowFontNeverHoldsUpTheFlow() = runBlocking {
        server.start { Answer(offline = true) }
        val files = listOf("good", "slow", "bad").map { mapOf("family" to it, "weight" to 700, "italic" to false, "url" to "https://example.com/$it.ttf") }
        val flow = KopeesFlow(KopeesValue.of((fallback.json as KopeesValue.Fields).value + ("fonts" to files)))
        val run = FlowRun(client(timeout = 200)) {
            if (it.family == "bad") error("not a font")
            if (it.family == "slow") delay(600)
            LoadedFont(it, FontFamily.Serif)
        }
        val started = System.nanoTime()
        run.load("main", flow, emptyMap())
        assertTrue((System.nanoTime() - started) / 1_000_000 < 500)
        assertEquals(listOf("good"), run.fonts.value.map { it.file.family })
        waitFor("the slow font") { run.fonts.value.map { it.file.family } == listOf("good", "slow") }
    }

    // A run through a flow

    @Test
    fun aRun() = runBlocking {
        server.start { if (it.body != null) Answer() else Answer(offline = true) }
        val run = FlowRun(client())
        val results = ArrayList<KopeesResult>()
        run.onComplete = { results.add(it) }
        run.load("main", fallback, mapOf("plan" to KopeesValue.Text("pro")))
        fun session() = run.shown.value!!.session
        val first = session().screenId
        run.screenAppeared()
        run.screenAppeared()
        assertFalse(run.back(first))
        run.next(first)
        // The second tap of a double tap.
        run.next(first)
        assertEquals(2, session().history.size)
        run.screenAppeared()
        val second = session().screenId
        run.answer("age", KopeesValue.of(30), FlowRun.Input.Moving)
        run.answer("age", KopeesValue.of(31))
        run.answer("name", KopeesValue.of("S"), FlowRun.Input.Typed)
        run.answer("name", KopeesValue.of("Sam"), FlowRun.Input.Typed)
        assertTrue(run.back(second))
        run.screenAppeared()
        run.next(first, skipping = true)
        while (!session().completed) {
            run.screenAppeared()
            run.next(session().screenId)
        }
        run.completeNow()
        assertEquals(1, results.size)
        assertEquals(31.0, results[0].answers["age"]?.number)
        assertEquals("Sam", results[0].answers["name"]?.string)

        waitFor("the last event") { server.events.lastOrNull()?.text("event") == "flow_completed" }
        val events = server.events
        assertEquals(KopeesValue.of(mapOf("shown" to "bundled")), events.first()["properties"])
        assertEquals(1, events.count { it.text("event") == "flow_completed" })
        val answers = events.filter { it.text("event") == "answer_selected" }.map { it["properties"] }
        assertEquals(listOf(KopeesValue.of(mapOf("key" to "age", "value" to 31)), KopeesValue.of(mapOf("key" to "name", "typed" to true))), answers)
        val views = events.filter { it.text("event") == "screen_viewed" }.map { it["properties"]!! }
        assertTrue(views[0].flag("first"))
        assertFalse(views[1].flag("first"))
        assertNull(views[1].text("via"))
        assertEquals("back" to second, views[2].text("via") to views[2].text("from"))
        assertEquals("skip", views[3].text("via"))
        assertFalse(events.any { "Sam" in it.json })
    }

    @Test
    fun `an answer prints as JSON`() {
        assertEquals("15", KopeesValue.of(15).toString())
        assertEquals("[\"read\",1.5,true,null]", KopeesValue.of(listOf("read", 1.5, true, null)).toString())
    }
}
