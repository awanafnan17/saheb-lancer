package com.saheb.locker.device

import android.app.Application
import dagger.hilt.internal.GeneratedComponentManager

class TestApplication : Application(), GeneratedComponentManager<Any> {

    companion object {
        var mockComponent: Any? = null
    }

    override fun generatedComponent(): Any {
        return mockComponent ?: throw IllegalStateException("mockComponent not initialized")
    }
}
