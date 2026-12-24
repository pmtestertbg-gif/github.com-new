#import "MikerTap.h"

#import <AudioToolbox/AudioToolbox.h>
#import <MediaToolbox/MediaToolbox.h>
#import <objc/runtime.h>

#import "mp_dsp.h"

typedef struct {
  mp_dsp *dsp;
  BOOL supported;
  BOOL interleaved;
} MikerTapContext;

static void mikerTapInit(MTAudioProcessingTapRef tap, void *clientInfo, void **storageOut) {
  MikerTapContext *context = calloc(1, sizeof(MikerTapContext));
  if (context) {
    context->dsp = mp_dsp_create();
  }
  *storageOut = context;
}

static void mikerTapFinalize(MTAudioProcessingTapRef tap) {
  MikerTapContext *context = MTAudioProcessingTapGetStorage(tap);
  if (context) {
    mp_dsp_destroy(context->dsp);
    free(context);
  }
}

static void mikerTapPrepare(MTAudioProcessingTapRef tap, CMItemCount maxFrames, const AudioStreamBasicDescription *format) {
  MikerTapContext *context = MTAudioProcessingTapGetStorage(tap);
  if (!context || !context->dsp) {
    return;
  }
  context->supported = format->mFormatID == kAudioFormatLinearPCM
    && (format->mFormatFlags & kAudioFormatFlagIsFloat)
    && format->mBitsPerChannel == 32;
  context->interleaved = !(format->mFormatFlags & kAudioFormatFlagIsNonInterleaved);
  mp_dsp_prepare(context->dsp, format->mSampleRate);
}

static void mikerTapProcess(MTAudioProcessingTapRef tap, CMItemCount frames, MTAudioProcessingTapFlags flags,
                            AudioBufferList *buffers, CMItemCount *framesOut, MTAudioProcessingTapFlags *flagsOut) {
  OSStatus status = MTAudioProcessingTapGetSourceAudio(tap, frames, buffers, flagsOut, NULL, framesOut);
  MikerTapContext *context = MTAudioProcessingTapGetStorage(tap);
  if (status != noErr || !context || !context->dsp || !context->supported || buffers->mNumberBuffers < 1) {
    return;
  }

  float *channels[MP_MAX_CHANNELS] = {NULL, NULL};
  int count = 0;
  int stride = 1;
  if (context->interleaved) {
    stride = (int)buffers->mBuffers[0].mNumberChannels;
    for (; count < stride && count < MP_MAX_CHANNELS; count++) {
      channels[count] = (float *)buffers->mBuffers[0].mData + count;
    }
  } else {
    for (; count < (int)buffers->mNumberBuffers && count < MP_MAX_CHANNELS; count++) {
      channels[count] = (float *)buffers->mBuffers[count].mData;
    }
  }
  if (count > 0 && channels[0]) {
    mp_dsp_process(context->dsp, channels, count, stride, (int)*framesOut);
  }
}

@implementation MikerTap

+ (void)attachToItem:(AVPlayerItem *)item {
  // Każdy utwór podpinamy tylko raz.
  static const char kAttached = 0;
  @synchronized(item) {
    if (item.audioMix != nil || objc_getAssociatedObject(item, &kAttached)) {
      return;
    }
    objc_setAssociatedObject(item, &kAttached, @YES, OBJC_ASSOCIATION_RETAIN);
  }

  __weak AVPlayerItem *weakItem = item;
  [item.asset loadTracksWithMediaType:AVMediaTypeAudio completionHandler:^(NSArray<AVAssetTrack *> *tracks, NSError *error) {
    AVAssetTrack *track = tracks.firstObject;
    if (!track) {
      return;
    }
    MTAudioProcessingTapCallbacks callbacks = {
      .version = kMTAudioProcessingTapCallbacksVersion_0,
      .clientInfo = NULL,
      .init = mikerTapInit,
      .finalize = mikerTapFinalize,
      .prepare = mikerTapPrepare,
      .unprepare = NULL,
      .process = mikerTapProcess,
    };
    MTAudioProcessingTapRef tap = NULL;
    OSStatus status = MTAudioProcessingTapCreate(kCFAllocatorDefault, &callbacks, kMTAudioProcessingTapCreationFlag_PostEffects, &tap);
    if (status != noErr || !tap) {
      NSLog(@"[MikerDsp] Nie udało się utworzyć korektora: %d", (int)status);
      return;
    }
    AVMutableAudioMixInputParameters *parameters = [AVMutableAudioMixInputParameters audioMixInputParametersWithTrack:track];
    parameters.audioTapProcessor = tap; // właściwość zatrzymuje własną referencję
    CFRelease(tap);
    AVMutableAudioMix *mix = [AVMutableAudioMix audioMix];
    mix.inputParameters = @[parameters];
    dispatch_async(dispatch_get_main_queue(), ^{
      weakItem.audioMix = mix;
    });
  }];
}

+ (void)setEqualizerEnabled:(BOOL)enabled gains:(NSArray<NSNumber *> *)gains bass:(float)bass treble:(float)treble boost:(float)boost {
  float values[MP_BANDS] = {0};
  for (NSUInteger i = 0; i < MP_BANDS && i < gains.count; i++) {
    values[i] = gains[i].floatValue;
  }
  mp_set_equalizer(enabled, values, bass, treble, boost);
}

+ (void)setCaptureEnabled:(BOOL)enabled {
  mp_set_capture(enabled);
}

+ (NSArray<NSNumber *> *)spectrumWithBands:(NSInteger)bands {
  const int count = (int)MAX(1, MIN(bands, 64));
  float values[64];
  if (!mp_get_spectrum(values, count)) {
    return @[];
  }
  NSMutableArray<NSNumber *> *result = [NSMutableArray arrayWithCapacity:count];
  for (int i = 0; i < count; i++) {
    [result addObject:@(values[i])];
  }
  return result;
}

@end
