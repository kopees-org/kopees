package com.kopees.sdk

import android.content.Context

/** An onboarding flow that was checked, so it can be shown safely. */
public class KopeesFlow internal constructor(value: KopeesValue) {
    /** Why a flow can't be used. */
    public class InvalidFlowException internal constructor(message: String) : IllegalArgumentException(message)

    internal val json: KopeesValue = try {
        (FlowFormat.shared ?: throw InvalidFlowException("The SDK can't read its own format.")).check(value)
    } catch (problem: FlowFormat.Problem) {
        throw InvalidFlowException("${problem.path.ifEmpty { "The flow" }} ${problem.problem}.")
    }

    public val id: String = json.text("id").orEmpty()
    public val name: String = json.text("name").orEmpty()
    public val placement: String = json.text("placement").orEmpty()
    public val version: Int = json.num("version")?.toInt() ?: 0
    public val variantId: String = json.text("variantId").orEmpty()

    internal val screens: List<KopeesValue> = json.list("screens")
    internal val calculations: List<KopeesValue> = json.list("calculations")
    internal val entryScreenId: String = json.text("entryScreenId").orEmpty()

    internal fun screen(id: String): KopeesValue? = screens.firstOrNull { it.text("id") == id }

    override fun equals(other: Any?): Boolean = other is KopeesFlow && other.json == json
    override fun hashCode(): Int = json.hashCode()
    override fun toString(): String = "KopeesFlow($id, v$version, $variantId)"

    public companion object {
        /** Reads a flow, or an answer of the API with a flow in it. Throws [InvalidFlowException]. */
        @JvmStatic
        public fun fromJson(json: String): KopeesFlow {
            val value = try {
                KopeesValue.parse(json)
            } catch (_: IllegalArgumentException) {
                throw InvalidFlowException("This isn't JSON.")
            }
            return KopeesFlow(if (value["screens"] == null) value["flow"] ?: value else value)
        }

        /** Reads a flow from a file in your app's `assets` folder: the one to show while the phone is offline. */
        @JvmStatic
        public fun fromAssets(context: Context, fileName: String): KopeesFlow {
            val json = try {
                context.assets.open(fileName).use { it.readBytes().decodeToString() }
            } catch (_: java.io.IOException) {
                throw InvalidFlowException("There is no $fileName in the app's assets.")
            }
            return fromJson(json)
        }
    }
}
