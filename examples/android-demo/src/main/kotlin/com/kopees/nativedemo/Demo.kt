package com.kopees.nativedemo

import android.app.Application
import android.content.Context
import android.content.Intent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import com.kopees.sdk.KopeesClient
import com.kopees.sdk.KopeesColorMode
import com.kopees.sdk.KopeesConfiguration
import com.kopees.sdk.KopeesFlow
import com.kopees.sdk.KopeesResult
import java.text.DateFormat
import java.util.Date
import java.util.UUID
import org.json.JSONArray

/** Everything the demo remembers. */
class Demo(app: Application) : AndroidViewModel(app) {
    enum class Server(val title: String, val address: String?) {
        Cloud("Hosted", "https://api.kopees.com"),

        /** The computer the emulator runs on. */
        Local("Emulator", "http://10.0.2.2:8787"),
        Custom("Custom", null),
    }

    enum class Appearance(val mode: KopeesColorMode?) { Phone(null), Light(KopeesColorMode.Light), Dark(KopeesColorMode.Dark) }

    class Template(val key: String, val name: String, val flow: KopeesFlow)
    class Showing(val placement: String, val apiUrl: String, val timeoutMillis: Long, val fallback: KopeesFlow)

    private val saved = app.getSharedPreferences("demo", Context.MODE_PRIVATE)
    var server by mutableStateOf(Server.entries.firstOrNull { it.name == saved.getString("server", null) } ?: Server.Cloud)
        private set
    var address by mutableStateOf(saved.getString("address", null) ?: "http://192.168.1.10:8787")
        private set
    var placement by mutableStateOf(saved.getString("placement", null) ?: "main_onboarding")
        private set
    var userId by mutableStateOf(saved.getString("userId", null) ?: newId())
        private set
    var appearance by mutableStateOf(Appearance.Phone)
    var showing by mutableStateOf<Showing?>(null)
        private set
    var answers by mutableStateOf(emptyMap<String, String>())
        private set

    /** Newest first. */
    val entries = mutableStateListOf<String>()

    /** Opened by a script, for screenshots: no close button. */
    var isPlain = false
        private set

    /** Set for each app start, so a turned phone doesn't open the flow again. */
    private var isOpened = false

    /** `flows.json` has the templates of Studio, written by `npm run native-data`. */
    val templates: List<Template> by lazy { readFlows(null) }

    private val apiUrl get() = server.address ?: address

    init {
        saved.edit().putString("userId", userId).apply()
    }

    fun choose(server: Server) {
        this.server = server
        saved.edit().putString("server", server.name).apply()
    }

    fun changeAddress(text: String) {
        address = text
        saved.edit().putString("address", text).apply()
    }

    fun changePlacement(text: String) {
        placement = text
        saved.edit().putString("placement", text).apply()
    }

    fun newPerson() {
        userId = newId()
        saved.edit().putString("userId", userId).apply()
        log("New user ID: $userId")
    }

    fun log(text: String) {
        entries.add(0, "${DateFormat.getTimeInstance().format(Date())}  $text")
        if (entries.size > 50) entries.removeAt(entries.size - 1)
    }

    fun launch() {
        val demo = templates.firstOrNull { it.key == "demo" } ?: return
        log("Open $placement from $apiUrl")
        showing = Showing(placement, apiUrl, 1500, demo.flow)
    }

    /** A template runs as the flow in the app, with nothing to load, so it never shows up in analytics. */
    fun open(template: Template) {
        log("Try ${template.name}")
        showing = Showing("template_${template.key}", "http://localhost:1", 1, template.flow)
    }

    fun finished(result: KopeesResult) {
        answers = result.answers.toSortedMap().mapValues { (_, value) -> value.string ?: value.strings?.joinToString(", ") ?: value.toString() }
        close("Finished ${result.flowId} with ${result.answers.size} answer(s)")
    }

    fun close(why: String) {
        log(why)
        showing = null
    }

    suspend fun check() {
        val report = KopeesClient(getApplication(), userId, KopeesConfiguration(apiUrl)).verify(placement)
        log("${if (report.ok) "✓" else "✗"} ${report.message}")
    }

    private fun readFlows(startingAt: String?): List<Template> {
        val list = JSONArray(getApplication<Application>().assets.open("flows.json").use { it.readBytes().decodeToString() })
        return List(list.length()) { list.getJSONObject(it) }.mapNotNull { entry ->
            val flow = entry.getJSONObject("flow")
            if (startingAt != null) flow.put("entryScreenId", startingAt)
            runCatching { Template(entry.getString("key"), entry.getString("name"), KopeesFlow.fromJson(flow.toString())) }.getOrNull()
        }
    }

    /** For checks from a script: `adb shell am start -n com.kopees.nativedemo/.MainActivity --es template nutrition --es screen height --es mode dark`. */
    fun openFrom(intent: Intent) {
        val key = intent.getStringExtra("template") ?: return
        if (isOpened) return
        isOpened = true
        isPlain = true
        intent.getStringExtra("mode")?.let { appearance = if (it == "dark") Appearance.Dark else Appearance.Light }
        readFlows(intent.getStringExtra("screen")).firstOrNull { it.key == key }?.let(::open)
    }

    private companion object {
        fun newId() = "android-" + UUID.randomUUID().toString().take(8)
    }
}
