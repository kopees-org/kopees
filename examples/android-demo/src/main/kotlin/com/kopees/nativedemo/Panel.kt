package com.kopees.nativedemo

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import com.kopees.sdk.KopeesClient
import kotlinx.coroutines.launch

@Composable
fun Panel(demo: Demo) = Surface(Modifier.fillMaxSize()) {
    val scope = rememberCoroutineScope()
    val padded = Modifier.fillMaxWidth().padding(horizontal = 20.dp)
    LazyColumn(contentPadding = WindowInsets.safeDrawing.asPaddingValues(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            Text("Kopees Native", padded.padding(top = 20.dp), style = MaterialTheme.typography.headlineMedium)
            Text("Drawn with Jetpack Compose by the native Kopees SDK ${KopeesClient.SDK_VERSION}.", padded, style = MaterialTheme.typography.bodyMedium)
        }
        item {
            Row(padded, Arrangement.spacedBy(10.dp)) {
                Button({ demo.launch() }) { Text("Launch onboarding") }
                OutlinedButton({ scope.launch { demo.check() } }) { Text("Check setup") }
            }
        }
        item { Heading("Where the flow comes from") }
        item { Choice(Demo.Server.entries, demo.server, { it.title }, demo::choose) }
        if (demo.server == Demo.Server.Custom) item { OutlinedTextField(demo.address, demo::changeAddress, padded, label = { Text("Address") }, singleLine = true) }
        item { OutlinedTextField(demo.placement, demo::changePlacement, padded, label = { Text("Placement") }, singleLine = true) }
        item {
            Row(padded, Arrangement.SpaceBetween, Alignment.CenterVertically) {
                Text("User ID: ${demo.userId}", style = MaterialTheme.typography.bodyMedium)
                TextButton(demo::newPerson) { Text("New") }
            }
        }
        item { Choice(Demo.Appearance.entries, demo.appearance, { it.name }) { demo.appearance = it } }
        item { Heading("Templates, not counted in analytics") }
        items(demo.templates) { template ->
            Text(template.name, Modifier.clickable { demo.open(template) }.then(padded).padding(vertical = 12.dp))
            HorizontalDivider(padded)
        }
        if (demo.answers.isNotEmpty()) {
            item { Heading("Last answers") }
            items(demo.answers.toList()) { (key, value) -> Text("$key: $value", padded) }
        }
        if (demo.entries.isNotEmpty()) {
            item { Heading("Log") }
            items(demo.entries) { Text(it, padded, fontFamily = FontFamily.Monospace, style = MaterialTheme.typography.bodySmall) }
        }
    }
}

@Composable
private fun Heading(text: String) = Text(text, Modifier.padding(start = 20.dp, top = 14.dp, end = 20.dp), color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.titleSmall)

@Composable
private fun <T> Choice(all: List<T>, chosen: T, title: (T) -> String, choose: (T) -> Unit) = Row(Modifier.padding(horizontal = 20.dp), Arrangement.spacedBy(8.dp)) {
    for (each in all) FilterChip(each == chosen, { choose(each) }, { Text(title(each)) })
}
