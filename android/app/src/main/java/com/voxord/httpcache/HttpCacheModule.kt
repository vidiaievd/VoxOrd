package com.voxord.httpcache

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/** `HttpCache.clear()` for the JS side — the account's data leaving the phone (1.8-178). */
class HttpCacheModule(ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  override fun getName() = "HttpCache"

  @ReactMethod
  fun clear(promise: Promise) {
    try {
      HttpCache.clear()
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("HTTP_CACHE_CLEAR_FAILED", e)
    }
  }
}
