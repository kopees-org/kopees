package com.kopees.sdk

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.asExecutor
import kotlinx.coroutines.suspendCancellableCoroutine

internal class HttpRequest(val url: String, val headers: Map<String, String>, val body: String? = null, val timeoutMillis: Int)

/** `body` is null when the answer is too large. */
internal class HttpAnswer(val status: Int, val body: String?, val etag: String?)

/** Sends one request. Throws [IOException] when there is no answer. */
internal fun interface Transport {
    suspend fun send(request: HttpRequest): HttpAnswer
}

internal object UrlConnectionTransport : Transport {
    private const val MAX_BYTES = 5_000_000

    override suspend fun send(request: HttpRequest): HttpAnswer = suspendCancellableCoroutine { waiting ->
        val io = Dispatchers.IO.asExecutor()
        io.execute {
            var connection: HttpURLConnection? = null
            try {
                val opened = URL(request.url).openConnection() as? HttpURLConnection ?: throw IOException("\"${request.url}\" isn't a web address.")
                connection = opened
                // Reading blocks its thread, so a request nobody waits for is cut off.
                waiting.invokeOnCancellation { io.execute { opened.disconnect() } }
                val answer = ask(opened, request)
                if (waiting.isActive) waiting.resume(answer)
            } catch (problem: Exception) {
                val reason = problem as? IOException ?: IOException(problem.message, problem)
                if (waiting.isActive) waiting.resumeWithException(reason)
            } finally {
                connection?.disconnect()
            }
        }
    }

    private fun ask(connection: HttpURLConnection, request: HttpRequest): HttpAnswer {
        connection.connectTimeout = request.timeoutMillis
        connection.readTimeout = request.timeoutMillis
        // The SDK keeps the flow itself. A second cache could hold on to a broken answer.
        connection.useCaches = false
        for ((name, value) in request.headers) connection.setRequestProperty(name, value)
        if (request.body != null) {
            val bytes = request.body.encodeToByteArray()
            connection.requestMethod = "POST"
            connection.doOutput = true
            connection.setFixedLengthStreamingMode(bytes.size)
            connection.outputStream.use { it.write(bytes) }
        }
        val status = connection.responseCode
        val body = if (status in 200..299) connection.inputStream.use { stream ->
            val out = java.io.ByteArrayOutputStream()
            val buffer = ByteArray(16_384)
            var fits = true
            while (true) {
                val count = stream.read(buffer)
                if (count < 0) break
                out.write(buffer, 0, count)
                if (out.size() > MAX_BYTES) {
                    fits = false
                    break
                }
            }
            if (fits) out.toByteArray().decodeToString() else null
        } else null
        return HttpAnswer(status, body, connection.getHeaderField("ETag"))
    }
}
