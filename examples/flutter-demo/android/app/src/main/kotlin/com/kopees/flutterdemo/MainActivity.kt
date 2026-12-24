package com.kopees.flutterdemo

import io.flutter.embedding.android.FlutterActivity

class MainActivity : FlutterActivity() {
    /** Flutter ignores a route sent by another app, so scripts pass theirs as `screen`. See the README. */
    override fun getInitialRoute(): String? = intent.getStringExtra("screen") ?: super.getInitialRoute()
}
