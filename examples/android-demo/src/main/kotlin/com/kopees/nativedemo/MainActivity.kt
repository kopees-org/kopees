package com.kopees.nativedemo

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.kopees.sdk.KopeesConfiguration
import com.kopees.sdk.KopeesCustomScreen
import com.kopees.sdk.KopeesOnboarding
import com.kopees.sdk.KopeesOptions
import com.kopees.sdk.KopeesPermission
import kotlinx.coroutines.CompletableDeferred

class MainActivity : ComponentActivity() {
    private val demo by viewModels<Demo>()

    private var answer: CompletableDeferred<Boolean>? = null
    private val question = registerForActivityResult(ActivityResultContracts.RequestPermission()) { answer?.complete(it) }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        demo.openFrom(intent)
        setContent {
            MaterialTheme(if (isSystemInDarkTheme()) darkColorScheme() else lightColorScheme()) {
                val showing = demo.showing
                if (showing == null) Panel(demo) else key(showing) { OnboardingScreen(showing) }
            }
        }
    }

    /** The part to copy into your own app. */
    @Composable
    private fun OnboardingScreen(showing: Demo.Showing) = Box {
        KopeesOnboarding(
            placement = showing.placement,
            userId = demo.userId,
            fallback = showing.fallback,
            onComplete = demo::finished,
            configuration = KopeesConfiguration(apiUrl = showing.apiUrl, timeoutMillis = showing.timeoutMillis, debug = true),
            options = KopeesOptions(
                colorMode = demo.appearance.mode,
                attributes = mapOf("platform" to "android"),
                requestPermission = ::ask,
                customScreens = mapOf("NativePromo" to { NativePromo(it) }),
                onColorModeChange = { demo.log("Color mode: $it") },
                onScreenTiming = { demo.log("Screen ${it.screenId} ready in ${it.readyMillis} ms" + if (it.first) " (${it.source})" else "") },
            ),
        )
        // Half-way down the edge, so it never covers the flow's own buttons.
        if (!demo.isPlain) {
            Box(
                Modifier.align(Alignment.CenterStart).background(Color.Black.copy(alpha = 0.35f), RoundedCornerShape(topEnd = 12.dp, bottomEnd = 12.dp))
                    .clickable { demo.close("Closed the flow") }.semantics { contentDescription = "Close the demo flow" }.size(26.dp, 44.dp),
                Alignment.Center,
            ) { Text("✕", color = Color.White) }
        }
    }

    /** Shows the system's own question. */
    private suspend fun ask(permission: KopeesPermission): Boolean {
        val name = when (permission) {
            KopeesPermission.Push -> if (Build.VERSION.SDK_INT >= 33) Manifest.permission.POST_NOTIFICATIONS else null
            KopeesPermission.Location -> Manifest.permission.ACCESS_COARSE_LOCATION
            KopeesPermission.Tracking -> return false
        }
        val granted = name == null || checkSelfPermission(name) == PackageManager.PERMISSION_GRANTED || CompletableDeferred<Boolean>().also {
            answer = it
            question.launch(name)
        }.await()
        demo.log("Permission $permission: ${if (granted) "yes" else "no"}")
        return granted
    }
}

/** A screen of the app's own, inside a flow. Add a Custom element named "NativePromo" in Studio to see it. */
@Composable
private fun NativePromo(screen: KopeesCustomScreen) = Card(Modifier.fillMaxWidth()) {
    Column(Modifier.padding(20.dp), Arrangement.spacedBy(10.dp)) {
        Text("YOUR OWN COMPOSABLE", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelMedium)
        Text(screen.props["title"]?.string ?: "Drawn by the app", style = MaterialTheme.typography.titleLarge)
        Text("The flow only knows this view by its name.")
        Button({
            screen.setAnswer("native_promo_seen", true)
            screen.next()
        }) { Text("Continue") }
    }
}
