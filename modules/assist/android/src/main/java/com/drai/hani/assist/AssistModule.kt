package com.drai.hani.assist

import android.Manifest
import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import androidx.annotation.RequiresApi
import com.google.mlkit.genai.common.DownloadStatus
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.common.GenAiException
import com.google.mlkit.genai.common.audio.AudioSource
import com.google.mlkit.genai.prompt.Generation
import com.google.mlkit.genai.prompt.GenerativeModel
import com.google.mlkit.genai.prompt.ImagePart
import com.google.mlkit.genai.prompt.TextPart
import com.google.mlkit.genai.prompt.generateContentRequest
import com.google.mlkit.genai.speechrecognition.SpeechRecognition
import com.google.mlkit.genai.speechrecognition.SpeechRecognizer
import com.google.mlkit.genai.speechrecognition.SpeechRecognizerOptions
import com.google.mlkit.genai.speechrecognition.SpeechRecognizerResponse
import com.google.mlkit.genai.speechrecognition.speechRecognizerOptions
import com.google.mlkit.genai.speechrecognition.speechRecognizerRequest
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.interfaces.permissions.Permissions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.Locale
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlin.math.max
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext

/** Longest side of a photo given to the model. Small print stays readable, a full camera photo is wasteful. */
private const val PHOTO_SIDE = 1536

/** The same for finding text, which goes by the shapes of the letters and wants more of them. */
private const val PAGE_SIDE = 2560

/** How long the last words may take to arrive once listening was stopped. */
private const val LAST_WORDS_MS = 2500L

class AssistException(code: String, message: String?, cause: Throwable?) : CodedException(code, message, cause)

/**
 * Google's on-device model (Gemini Nano, through AICore) and speech recognition. Nothing given
 * to them leaves the phone. What to ask and what to make of the answer is decided in src/lib/assist.
 */
class AssistModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private var client: GenerativeModel? = null
  private val model: GenerativeModel
    get() = client ?: Generation.getClient().also { client = it }

  private var ears: SpeechRecognizer? = null
  private var listening: Job? = null

  override fun definition() = ModuleDefinition {
    Name("HaniAssist")

    Events("onHeard", "onDownload")

    /** What this phone can do: "ready", "download" (it can, once the model is fetched) or "none". */
    AsyncFunction("status") Coroutine { ->
      mapOf("model" to modelStatus(), "speech" to speechStatus())
    }

    /** Fetches what is missing. Android does the downloading and keeps it for every app. */
    AsyncFunction("prepare") Coroutine { speech: Boolean ->
      coded {
        if (modelStatus() == "download") fetch(model.download())
        if (speech && speechStatus() == "download") ears?.let { fetch(it.download()) }
      }
    }

    /** Loads the model ahead of the first question. */
    AsyncFunction("warmUp") Coroutine { ->
      try {
        model.warmup()
      } catch (e: GenAiException) {
        // It only saves time. The question itself reports what is wrong.
      }
    }

    AsyncFunction("ask") Coroutine { prompt: String, most: Int ->
      coded { answer(null, prompt, most) }
    }

    AsyncFunction("askAboutPhoto") Coroutine { uri: String, prompt: String, most: Int ->
      coded {
        val bitmap = withContext(Dispatchers.IO) { open(Uri.parse(uri), PHOTO_SIDE) }
        answer(bitmap, prompt, most)
      }
    }

    /**
     * The words in a photo and where they are: its size, and per line the words, each with its
     * four corners (x and y in turn). Found by ML Kit's text recognition, not by the model.
     */
    AsyncFunction("readText") Coroutine { uri: String ->
      coded {
        val bitmap = withContext(Dispatchers.IO) { open(Uri.parse(uri), PAGE_SIDE) }
        words(bitmap)
      }
    }

    /** Deletes the picker's copy of a photo, once the form it filled in is closed. */
    AsyncFunction("forgetPhoto") Coroutine { uri: String ->
      withContext(Dispatchers.IO) { forget(Uri.parse(uri)) }
    }

    AsyncFunction("askForMicrophone") { promise: Promise ->
      Permissions.askForPermissionsWithPermissionsManager(appContext.permissions, promise, Manifest.permission.RECORD_AUDIO)
    }

    /** Listens until `stopListening`, and gives everything that was said. "onHeard" has it so far. */
    AsyncFunction("listen") Coroutine { ->
      coded { listen() }
    }

    AsyncFunction("stopListening") Coroutine { ->
      stopListening()
    }

    OnDestroy {
      listening?.cancel()
      ears?.close()
      client?.close()
    }
  }

  // ---- The model ----

  private suspend fun modelStatus(): String {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return "none"
    return try {
      word(model.checkStatus())
    } catch (e: GenAiException) {
      "none"
    }
  }

  private suspend fun answer(photo: Bitmap?, prompt: String, most: Int): String {
    val text = TextPart(prompt)
    // The same bill should read the same every time: no randomness.
    val request =
      if (photo == null) {
        generateContentRequest(text) {
          temperature = 0f
          topK = 1
          maxOutputTokens = most
        }
      } else {
        generateContentRequest(ImagePart(photo), text) {
          temperature = 0f
          topK = 1
          maxOutputTokens = most
        }
      }
    return model.generateContent(request).candidates.firstOrNull()?.text ?: ""
  }

  /** Upright (ImageDecoder follows the camera's rotation mark) and no larger than needed. */
  @RequiresApi(Build.VERSION_CODES.P)
  private fun open(photo: Uri, longest: Int): Bitmap =
    ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, photo)) { decoder, info, _ ->
      decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
      val side = max(info.size.width, info.size.height)
      if (side > longest) {
        val by = longest.toFloat() / side
        decoder.setTargetSize(max(1, (info.size.width * by).toInt()), max(1, (info.size.height * by).toInt()))
      }
    }

  private suspend fun words(photo: Bitmap): Map<String, Any> {
    val reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    try {
      val found = suspendCancellableCoroutine<Text> { waiting ->
        reader.process(InputImage.fromBitmap(photo, 0))
          .addOnSuccessListener { waiting.resume(it) }
          .addOnFailureListener { waiting.resumeWithException(it) }
      }
      return mapOf(
        "width" to photo.width,
        "height" to photo.height,
        "lines" to found.textBlocks.flatMap { it.lines }.map { line ->
          line.elements.map { word ->
            mapOf("text" to word.text, "at" to (word.cornerPoints?.flatMap { listOf(it.x, it.y) } ?: emptyList()))
          }
        }
      )
    } finally {
      reader.close()
    }
  }

  /** Only ever a file in our own cache: never a photo of the person's. */
  private fun forget(photo: Uri) {
    if (photo.scheme != "file") return
    val file = File(photo.path ?: return).canonicalFile
    if (file.startsWith(context.cacheDir.canonicalFile)) file.delete()
  }

  // ---- Speech ----

  /** The phone's own language if it is understood, else English. */
  private suspend fun speechStatus(): String {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return "none"
    val languages = listOf(Locale.getDefault(), Locale.US).distinct()
    for (mode in listOf(SpeechRecognizerOptions.Mode.MODE_ADVANCED, SpeechRecognizerOptions.Mode.MODE_BASIC)) {
      for (language in languages) {
        val candidate = SpeechRecognition.getClient(
          speechRecognizerOptions {
            locale = language
            preferredMode = mode
          }
        )
        val status = try {
          word(candidate.checkStatus())
        } catch (e: GenAiException) {
          "none"
        }
        if (status != "none") {
          if (listening == null) {
            ears?.close()
            ears = candidate
          } else {
            candidate.close()
          }
          return status
        }
        candidate.close()
      }
    }
    return "none"
  }

  private suspend fun listen(): String {
    if (listening != null) throw AssistException("BUSY", "Already listening", null)
    if (ears == null) speechStatus()
    val recognizer = ears ?: throw AssistException("NOT_AVAILABLE", "No speech recognition", null)

    val said = StringBuilder()
    var saying = ""
    var failed: GenAiException? = null
    val heard = { (said.toString() + " " + saying).trim() }
    val source = AudioSource.fromMic()

    val job = CoroutineScope(Dispatchers.Default).launch {
      try {
        recognizer.startRecognition(speechRecognizerRequest { audioSource = source }).collect { response ->
          when (response) {
            is SpeechRecognizerResponse.PartialTextResponse -> saying = response.text
            is SpeechRecognizerResponse.FinalTextResponse -> {
              said.append(' ').append(response.text.trim())
              saying = ""
            }
            is SpeechRecognizerResponse.ErrorResponse -> failed = response.e
            else -> return@collect
          }
          sendEvent("onHeard", mapOf("text" to heard()))
        }
      } catch (e: GenAiException) {
        failed = e
      }
    }
    listening = job
    try {
      job.join()
    } finally {
      job.cancel()
      listening = null
      withContext(Dispatchers.IO) { source.close() }
    }
    val text = heard()
    failed?.let { if (text.isEmpty()) throw it }
    return text
  }

  private suspend fun stopListening() {
    val job = listening ?: return
    try {
      ears?.stopRecognition()
    } catch (e: GenAiException) {
      // Then it is cut off below.
    }
    // The last words are still being worked out. If they never come, what was heard is enough.
    var waited = 0L
    while (job.isActive && waited < LAST_WORDS_MS) {
      delay(50)
      waited += 50
    }
    job.cancel()
  }

  // ---- Both ----

  private fun word(status: Int) = when (status) {
    FeatureStatus.AVAILABLE -> "ready"
    FeatureStatus.DOWNLOADABLE, FeatureStatus.DOWNLOADING -> "download"
    else -> "none"
  }

  private suspend fun fetch(download: Flow<DownloadStatus>) {
    var total = 0L
    download.collect { status ->
      when (status) {
        is DownloadStatus.DownloadStarted -> total = status.bytesToDownload
        is DownloadStatus.DownloadProgress ->
          sendEvent("onDownload", mapOf("done" to status.totalBytesDownloaded.toDouble(), "total" to total.toDouble()))
        is DownloadStatus.DownloadFailed -> throw status.e
        else -> {}
      }
    }
  }

  /** Google's numbered errors as words the app can act on. */
  private suspend fun <T> coded(work: suspend () -> T): T =
    try {
      work()
    } catch (e: CancellationException) {
      throw e
    } catch (e: CodedException) {
      throw e
    } catch (e: GenAiException) {
      val code = when (e.errorCode) {
        GenAiException.ErrorCode.BUSY -> "BUSY"
        GenAiException.ErrorCode.PER_APP_BATTERY_USE_QUOTA_EXCEEDED -> "QUOTA"
        GenAiException.ErrorCode.NOT_ENOUGH_DISK_SPACE -> "NO_SPACE"
        GenAiException.ErrorCode.NEEDS_SYSTEM_UPDATE, GenAiException.ErrorCode.AICORE_INCOMPATIBLE -> "NEEDS_UPDATE"
        GenAiException.ErrorCode.NOT_AVAILABLE, GenAiException.ErrorCode.FEATURE_NOT_FOUND -> "NOT_AVAILABLE"
        else -> "FAILED"
      }
      throw AssistException(code, "${e.errorCode}: ${e.message}", e)
    } catch (e: Exception) {
      throw AssistException("FAILED", e.message, e)
    }
}
