package com.voxord.httpcache

import android.content.Context
import com.facebook.react.modules.network.OkHttpClientFactory
import com.facebook.react.modules.network.OkHttpClientProvider
import okhttp3.OkHttpClient

/**
 * React Native's HTTP client, built here so its disk cache can be emptied (platform plan 91,
 * 1.8-178): the stock factory makes a client whose `http-cache` nobody can reach, so the bodies
 * of the last learner's answers stayed on the phone after «Sign out». Same settings as React
 * Native's own (`createClientBuilder(context)`: 10 MB cache in `cacheDir/http-cache`, cookie jar,
 * no timeouts); one client for every module that asks, so one cache.
 */
class VoxOrdOkHttpFactory(private val context: Context) : OkHttpClientFactory {
  override fun createNewNetworkModuleClient(): OkHttpClient = HttpCache.client(context)
}

object HttpCache {
  @Volatile private var shared: OkHttpClient? = null

  fun client(context: Context): OkHttpClient =
    shared
      ?: synchronized(this) {
        shared ?: OkHttpClientProvider.createClientBuilder(context.applicationContext).build().also {
          shared = it
        }
      }

  /** Drops every cached response; nothing to do before the first request. */
  fun clear() {
    shared?.cache?.evictAll()
  }
}
