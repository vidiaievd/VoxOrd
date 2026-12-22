package com.voxord

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.voxord.audio.AudioRecorderPackage
import com.voxord.buildinfo.BuildInfoPackage
import com.facebook.react.modules.network.OkHttpClientProvider
import com.voxord.httpcache.HttpCachePackage
import com.voxord.httpcache.VoxOrdOkHttpFactory
import com.voxord.speech.SpeechRecognitionPackage
import com.voxord.systembars.SystemBarsPackage

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          add(SpeechRecognitionPackage())
          add(AudioRecorderPackage())
          add(SystemBarsPackage())
          add(BuildInfoPackage())
          add(HttpCachePackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    // Before React Native makes its client: ours keeps the cache reachable (1.8-178).
    OkHttpClientProvider.setOkHttpClientFactory(VoxOrdOkHttpFactory(this))
    loadReactNative(this)
  }
}
