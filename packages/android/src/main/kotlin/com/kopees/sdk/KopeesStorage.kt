package com.kopees.sdk

import java.io.File

/** Where the last flow is kept, for the next time the phone is offline. Called off the main thread. */
public interface KopeesStorage {
    public fun read(key: String): String?
    public fun write(key: String, value: String)
}

/** Keeps flows in a folder, by default one in the app's cache. The system may clear it when the phone is full. */
public class KopeesFileStorage(private val folder: File) : KopeesStorage {
    private fun file(key: String) = File(folder, key.urlComponent + ".json")

    override fun read(key: String): String? = file(key).takeIf { it.exists() }?.readText()

    override fun write(key: String, value: String) {
        folder.mkdirs()
        // Moved into place when it's complete, so a crash never leaves half a flow.
        val part = File.createTempFile("flow", ".part", folder)
        try {
            part.writeText(value)
            part.renameTo(file(key))
        } finally {
            part.delete()
        }
    }
}
