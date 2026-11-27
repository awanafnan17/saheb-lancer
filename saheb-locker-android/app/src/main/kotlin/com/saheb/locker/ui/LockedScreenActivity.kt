package com.saheb.locker.ui

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import com.saheb.locker.R
import com.saheb.locker.device.DevicePolicyController
import dagger.hilt.android.AndroidEntryPoint
import timber.log.Timber
import javax.inject.Inject

/**
 * Fullscreen kiosk lock screen.
 *
 * Hardening:
 *   - FLAG_SECURE prevents screenshots and screen recordings, and blocks
 *     the activity from appearing in the recents thumbnail.
 *   - FLAG_SHOW_WHEN_LOCKED keeps us visible above the keyguard so a
 *     remote-lock event isn't bypassed by a fast power-button tap.
 *   - FLAG_KEEP_SCREEN_ON ensures the device doesn't sleep mid-display.
 *   - Immersive sticky mode hides the system bars; on API 30+ uses the
 *     non-deprecated WindowInsetsController path.
 *   - Back / volume / home key presses are swallowed (home additionally
 *     swallowed by LockTask mode).
 *   - LockTask is started ONLY when this app is Device Owner  -  anything
 *     less and stopLockTask would throw SecurityException.
 *
 * Self-finishing: if the persisted LockState transitions to UNLOCKED while
 * this activity is foreground (e.g., a remote unlock arrives), [onResume]
 * exits LockTask and finishes.
 */
@AndroidEntryPoint
class LockedScreenActivity : AppCompatActivity() {

    @Inject lateinit var devicePolicyController: DevicePolicyController

    private var lockTaskActive: Boolean = false

    override fun onCreate(savedInstanceState: Bundle?) {
        applyWindowFlags()
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_locked_screen)

        renderState()
        applyImmersive()
        installBackBlocker()
        enterLockTaskIfDeviceOwner()
    }

    override fun onResume() {
        super.onResume()
        // If a remote unlock arrived while we were paused, exit immediately.
        val state = devicePolicyController.getCurrentLockState()
        if (!state.isLocked) {
            Timber.i("LockedScreenActivity: state is unlocked  -  finishing")
            exitLockTaskIfActive()
            finishAndRemoveTask()
            return
        }

        // Re-assert compliance layout blocks
        devicePolicyController.disableStatusBar()

        renderState()
        applyImmersive()

        // Pin/Re-assert LockTask mode
        enterLockTaskIfDeviceOwner()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) applyImmersive()
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        // Swallow hardware keys that could route the user away from us.
        return when (keyCode) {
            KeyEvent.KEYCODE_BACK,
            KeyEvent.KEYCODE_HOME,
            KeyEvent.KEYCODE_APP_SWITCH,
            KeyEvent.KEYCODE_MENU,
            KeyEvent.KEYCODE_VOLUME_UP,
            KeyEvent.KEYCODE_VOLUME_DOWN,
            -> true
            else -> super.onKeyDown(keyCode, event)
        }
    }

    @android.annotation.SuppressLint("MissingSuperCall")
    override fun onUserLeaveHint() {
        // Intentionally prevent default leave behavior while active in managed kiosk mode.
        // Suppress - do not call super. Prevents the home-button leave path
        // from being interpreted as a clean exit on non-DO fallback devices.
        Timber.d("LockedScreenActivity: onUserLeaveHint suppressed")
    }

    override fun onDestroy() {
        exitLockTaskIfActive()
        super.onDestroy()
    }

    // region -------- window setup --------

    private fun applyWindowFlags() {
        // FLAG_SECURE must be set BEFORE setContentView for it to apply to
        // the surface. Same for SHOW_WHEN_LOCKED / TURN_SCREEN_ON.
        window.setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE,
        )
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
            )
        }
    }

    private fun applyImmersive() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.let { controller ->
                controller.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                controller.systemBarsBehavior =
                    WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_FULLSCREEN
                )
        }
    }

    private fun installBackBlocker() {
        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    // Intentionally a no-op: back press must not dismiss the
                    // lock screen. Logged sparingly to avoid log spam from
                    // a user mashing the button.
                    Timber.v("LockedScreenActivity: back press blocked")
                }
            },
        )
    }

    // endregion

    // region -------- content --------

    private fun renderState() {
        val state = devicePolicyController.getCurrentLockState()
        val reasonView = findViewById<TextView>(R.id.lockedReason)
        val reason = state.reason
        reasonView.text = if (reason.isNullOrBlank()) {
            getString(R.string.locked_screen_default_reason)
        } else {
            reason
        }
    }

    // endregion

    // region -------- LockTask --------

    private fun enterLockTaskIfDeviceOwner() {
        if (!devicePolicyController.isDeviceOwner()) {
            Timber.w("LockedScreenActivity: not Device Owner  -  skipping LockTask")
            return
        }
        if (isInLockTaskMode()) {
            lockTaskActive = true
            Timber.d("LockedScreenActivity: already in LockTask mode")
            return
        }
        try {
            startLockTask()
            lockTaskActive = true
            Timber.i("LockedScreenActivity: entered LockTask mode")
        } catch (t: Throwable) {
            // Most commonly an IllegalStateException because the package
            // isn't whitelisted via setLockTaskPackages. DevicePolicyController
            // whitelists us during lock(), so this should not happen  -  log and
            // continue; immersive + key blocking still keep the screen on top.
            Timber.e(t, "LockedScreenActivity: startLockTask failed")
        }
    }

    private fun exitLockTaskIfActive() {
        if (!lockTaskActive) return
        try {
            stopLockTask()
            lockTaskActive = false
            Timber.i("LockedScreenActivity: exited LockTask mode")
        } catch (t: Throwable) {
            Timber.w(t, "LockedScreenActivity: stopLockTask failed")
        }
    }

    private fun isInLockTaskMode(): Boolean {
        val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return false
        return am.lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE
    }

    // endregion

    companion object {
        /**
         * Build a properly-flagged Intent to bring up the lock screen from a
         * non-Activity context (e.g., HeartbeatService, BootReceiver).
         */
        fun newIntent(context: Context): Intent =
            Intent(context, LockedScreenActivity::class.java).apply {
                addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK or
                        Intent.FLAG_ACTIVITY_CLEAR_TOP or
                        Intent.FLAG_ACTIVITY_SINGLE_TOP or
                        Intent.FLAG_ACTIVITY_NO_USER_ACTION,
                )
            }
    }
}
