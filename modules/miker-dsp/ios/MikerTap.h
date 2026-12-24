#import <AVFoundation/AVFoundation.h>
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// Wpina korektor w tor audio utworu odtwarzanego przez AVPlayer (expo-audio).
@interface MikerTap : NSObject
+ (void)attachToItem:(AVPlayerItem *)item;
+ (void)setEqualizerEnabled:(BOOL)enabled
                      gains:(NSArray<NSNumber *> *)gains
                       bass:(float)bass
                     treble:(float)treble
                      boost:(float)boost;
+ (void)setCaptureEnabled:(BOOL)enabled;
+ (NSArray<NSNumber *> *)spectrumWithBands:(NSInteger)bands;
@end

NS_ASSUME_NONNULL_END
