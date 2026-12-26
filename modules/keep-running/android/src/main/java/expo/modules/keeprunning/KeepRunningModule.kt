package expo.modules.keeprunning

import android.app.NotificationManager
import android.content.Intent
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Keeps the app running while recipes are being made, by showing the progress notification from a foreground
// service. Without it, Android freezes the app soon after it goes into the background.
class KeepRunningModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("KeepRunning")

    // Starts the service (or updates its notification). False if Android didn't allow it, e.g. from the background.
    Function("start") { title: String, text: String ->
      val context = appContext.reactContext ?: return@Function false
      if (RecipeWorkService.running) {
        RecipeWorkService.show(context, title, text)
        return@Function true
      }
      val intent = Intent(context, RecipeWorkService::class.java)
        .putExtra(RecipeWorkService.EXTRA_TITLE, title)
        .putExtra(RecipeWorkService.EXTRA_TEXT, text)
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent)
        else context.startService(intent)
        true
      } catch (e: Exception) {
        false
      }
    }

    Function("stop") {
      appContext.reactContext?.let { context ->
        context.stopService(Intent(context, RecipeWorkService::class.java))
        (context.getSystemService(android.content.Context.NOTIFICATION_SERVICE) as? NotificationManager)
          ?.cancel(RecipeWorkService.NOTIFICATION_ID)
      }
      null
    }
  }
}
