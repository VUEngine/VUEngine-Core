/*
 * VUEngine Core
 *
 * © Jorge Eremiev <jorgech3@gmail.com> and Christian Radke <c.radke@posteo.de>
 *
 * For the full copyright and license information, please view the LICENSE file
 * that was distributed with this source code.
 */

#ifndef SOUND_H_
#define SOUND_H_

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// INCLUDES
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

#include <Component.h>
#include <Entity.h>
#include <SoundTrack.h>

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// FORWARD DECLARATIONS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

class VirtualList;

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' DATA
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

/// Sound playback types
/// @memberof Sound
enum SoundPlaybackTypes
{
	kSoundPlaybackNone = 0,
	kSoundPlaybackNormal,
	kSoundPlaybackFadeIn,
	kSoundPlaybackFadeOut,
	kSoundPlaybackFadeOutAndRelease
};

/// Sound state
/// @memberof Sound
enum SoundState
{
	kSoundOff = 0,
	kSoundPaused,
	kSoundPlaying,
	kSoundFinished,
	kSoundRelease,
};

/// Sound volume group
/// @memberof Sound
enum SoundGroup
{
	kSoundGroupNone = 0,
	kSoundGroupGeneral,
	kSoundGroupEffects,
	kSoundGroupMusic,
	kSoundGroupOther
};

/// SoundComponent commands
/// @memberof SoundComponent
enum SoundComponentCommands
{
	cSoundComponentCommandPlay = cComponentCommandLast + 1,
	cSoundComponentCommandPause,
	cSoundComponentCommandUnpause,
	cSoundComponentCommandStop,
	cSoundComponentCommandLast
};

/// A Sound spec
/// @memberof Sound
typedef struct SoundSpec
{
	/// Component spec
	ComponentSpec componentSpec;

	/// Song/Sound's name
	char* name;

	/// Author's name
	char* author;

	/// Play in loop
	bool loop;

	/// Tick duration in US
	uint16 targetTimerResolutionUS;

	/// Tracks
	SoundTrackSpec** soundTrackSpecs;

	/// Sound group
	uint32 soundGroup;

} SoundSpec;

/// A Sound spec that is stored in ROM
/// @memberof Sound
typedef const SoundSpec SoundROMSpec;

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' DECLARATION
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

/// Class Sound
///
/// Inherits from ListenerObject
///
/// Implements sound playback.
class Sound : Component
{
	/// @protectedsection

	/// List of sound tracks
	VirtualList soundTracks;

	/// Main sound track
	SoundTrack mainSoundTrack;

	/// Playback speed
	fix7_9_ext speed;

	/// Sound's state
	uint32 state;

	/// Factor to apply to the tick step
	fix7_9_ext targetTimerResolutionFactor;

	/// Tick step per timer interrupt
	fix7_9_ext tickStep;

	/// Microseconds accumulated towards the next fade step
	uint32 fadeElapsedUS;

	/// Total elapsed ticks since the track started to play
	fix7_9_ext totalElapsedTicks;

	/// Total playback time
	uint32 totalPlaybackMilliseconds;

	/// Delta added to the frequency registers
	uint16 frequencyDelta;

	/// Volume reduction used for fade effects
	fix7_9 volumeReduction;

	/// Target volume reduction
	fix7_9 targetVolumeReduction;

	/// Type of playback to perform (SoundPlaybackTypes)
	uint8 playbackType;

	/// If true, sound is not muted
	bool unmute;

	/// If true, the sound is released when playback is complete
	bool autoReleaseOnFinish;

	/// If locked, it cannot be released by external calls
	bool locked;

	/// @publicsection

	/// Get a sound defined by the provided spec.
	/// @param soundSpec: Spec that defines the sound to play
	/// @param owner: Entity to which the component attaches to
	/// @param scope: ListenerObject on which to perform the callback
	/// @return Created sound
	static Sound get(const SoundSpec* soundSpec, Entity owner, ListenerObject scope);

	/// Play a sound defined by the provided spec.
	/// @param soundSpec: Spec that defines the sound to play
	/// @param owner: Entity to which the component attaches to
	/// @param playbackType: How to play the sound
	/// @param scope: ListenerObject on which to perform the callback
	static bool playSound(const SoundSpec* soundSpec, Entity owner, uint32 playbackType, ListenerObject scope);
	
	/// Set the volumen group's maximum volume.
	/// @param soundGroup: Volume group to configure
	/// @param volume: Maximun volume for the group
	static void setVolume(uint32 soundGroup, uint8 volume);

	/// Mirror the spatial positioning of the sound.
	/// @param mirror: Struct with a flag for each axis to mirror
	static void setMirror(Mirror mirror);

	/// Class' constructor
	/// @param owner: Entity to which the component attaches to
	/// @param soundSpec: Pointer to the spec that defines how to initialize the component
	void constructor(Entity owner, const SoundSpec* soundSpec);

	/// Handle a command.
	/// @param command: Command to handle
	/// @param args: Variable arguments list depending on the command to handle
	override void handleCommand(int32 command, va_list args);

	/// Retrieve the spec pointer that defined how to initialized the sound
	/// @return Sound spec pointer
	const SoundSpec* getSpec();

	/// Fast forward the sound by the number of elapsed ticks. 
	/// The sound must be playing for this to take effect.
	/// @param elapsedTicks: Number of elapsed ticks to fast forward the playback
	void fastForward(uint32 elapsedTicks);

	/// Play the sound.
	/// @param playbackType: Specifies how the playback should start
	void play(uint32 playbackType);

	/// Stop the playback.
	void stop();

	/// Pause the playback.
	void pause();

	/// Unpause the playback.
	void unpause();

	/// Suspend the output of sound.
	void suspend();

	/// Resume the output of sound.
	void resume();

	/// Mute the sound.
	void mute();

	/// Unmute the sound.
	void unmute();

	/// Rewind the playack
	void rewind();

	/// Release this sound.
	void release();

	/// Prevent other requests to get a sound to steal this sound's sources
	void lock();

	/// Allow other requests to get a sound to steal this sound's sources
	void unlock();

	/// Set the flag that allows the sound to auto release itself when playback is complete.
	/// @param autoReleaseOnFinish: If true, the sound is released when playaback is complete
	void autoReleaseOnFinish(bool autoReleaseOnFinish);

	/// Set the playback's speed.
	/// @param speed: Target playback speed
	void setSpeed(fix7_9_ext speed);

	/// Retrieve the playback's speed.
	/// @return Target playback speed
	fix7_9_ext getSpeed();

	/// Set the frequency delta to be added.
	/// @param frequencyDelta: Delta to be added to the frequency
	void setFrequencyDelta(uint16 frequencyDelta);

	/// Retrieve the frequency added delta.
	uint16 getFrequencyDelta();

	/// Retrieve the sound track's elapsed ticks.
	/// @return Elapsed ticks since playback started
	uint32 getTotalElapsedTicks();

	/// Set a constant volume reduction.
	/// @param volumeReduction: Volume reduction to apply
	void setVolumeReduction(fix7_9 volumeReduction);

	/// Retrieve the applied volume reduction.
	/// @return Current volume reduction
	fix7_9 getVolumeReduction();

	/// Check if the sound is playing.
	/// @return True if playback is going on
	bool isPlaying();

	/// Check if the sound is paused.
	/// @return True if playback is paused
	bool isPaused();

	/// Check if the sound is fading in.
	/// @return True if playback fading in
	bool isFadingIn();

	/// Check if the sound is fading out.
	/// @return True if playback fading out
	bool isFadingOut();

	/// Update the sound playback state.
	/// @return False if the sound has been released
	bool updatePlaybackState();

	/// Advance the playback on the sound's native tracks.
	void update();

	/// Print the sounds's properties.
	/// @param x: Screen x coordinate where to print
	/// @param y: Screen y coordinate where to print
	void print(int32 x, int32 y);

	/// Print the sounds's playback time.
	/// @param x: Screen x coordinate where to print
	/// @param y: Screen y coordinate where to print
	void printPlaybackTime(int32 x, int32 y);

	/// Print the sounds's playback progress.
	/// @param x: Screen x coordinate where to print
	/// @param y: Screen y coordinate where to print
	/// @param size: Total width of progress bar
	void printPlaybackProgress(int32 x, int32 y, int32 size);
}

#endif
