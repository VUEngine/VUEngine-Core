/*
 * VUEngine Core
 *
 * © Jorge Eremiev <jorgech3@gmail.com> and Christian Radke <c.radke@posteo.de>
 *
 * For the full copyright and license information, please view the LICENSE file
 * that was distributed with this source code.
 */

#ifndef STAGE_H_
#define STAGE_H_

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// INCLUDES
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

#include <Container.h>
#include <TileSet.h>
#include <Actor.h>
#include <ActorFactory.h>
#include <Printer.h>
#include <SoundManager.h>
#include <SpriteManager.h>
#include <Texture.h>
#include <Timer.h>
#include <UIContainer.h>

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// FORWARD DECLARATIONS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

class VirtualList;
class VirtualNode;

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' DATA
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

/// A Stage Camera Frustum specification
/// @memberof Stage
typedef struct StageCameraFrustum
{
	/// x0 frustum
	int16 x0;
	/// y0 frustum
	int16 y0;
	/// z0 frustum
	int16 z0;
	/// x1 frustum
	int16 x1;
	/// y1 frustum
	int16 y1;
	/// z1 frustum
	int16 z1;

} StageCameraFrustum;

/// A Stage Spec
/// @memberof Stage
typedef struct StageSpec
{
	AllocatorPointer allocator;

	/// Timer configuration
    TimerConfiguration timerConfiguration;

	/// General stage's attributes
	struct Level
	{
		/// Stage's size in pixels
		PixelSize pixelSize;

		/// Camera's initial position inside the stage
		PixelVector cameraInitialPosition;

		/// camera's frustum
		StageCameraFrustum cameraFrustum;

	} level;

	/// Streaming
	struct Streaming
	{
		/// Padding to be added to camera's frustum when checking if a actor spec
		/// describes an actor that is within the camera's range
		uint16 loadPadding;

		/// Padding to be added to camera's frustum when checking if a actor is 
		/// out of the camera's range
		uint16 unloadPadding;

		/// Amount of actor descriptions to check for streaming in entitis
		uint16 streamingAmplitude;
		
		/// If true, actor instantiation is done over time
		bool deferred;

	} streaming;

	/// Rendering
	RenderingConfig renderingConfig;

	/// Physics
	struct Physics
	{
		/// Physical world's gravity
		Vector3D gravity;

		/// Physical world's friction coefficient
		fixed_t frictionCoefficient;

	} physics;

	/// Assets
	struct Assets
	{
		/// Fonts to preload
		FontSpec** fontSpecs;

		// TileSets to preload
		TileSetSpec** tileSetSpecs;

		// Textures to preload
		TextureSpec** textureSpecs;

		/// Sounds to load
		SoundSpec** sounds;

	} assets;

	/// Actors
	struct Actors
	{
		/// UI configuration
		struct 
		{
			// UI's children actors
			PositionedActor* childrenSpecs;

			/// UI's class
			AllocatorPointer allocator;

		} UI;

		// Stage's children actors
		PositionedActor* children;

	} actors;

	/// Post processing effects
	PostProcessingEffect* postProcessingEffects;

} StageSpec;

/// A Stage spec that is stored in ROM
/// @memberof Stage
typedef const StageSpec StageROMSpec;

/// A struct that holds precomputed information about the configuration of
/// then entites that will populate the stage
/// @memberof Stage
typedef struct StageActorDescription
{
	/// Bounding box of the actor to 
	RightBox rightBox;
	
	/// Struct that defines which actor spec to use to configure the new actor
	PositionedActor* positionedActor;

	/// Pointer to the extra information that the actor might need
	void* extraInfo;

	/// ID to keep track internally of the actor
	int16 internalId;

	/// If false, the bounding box's volume is zero
	bool validRightBox;

} StageActorDescription;

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' DECLARATION
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

/// Class Stage
///
/// Inherits from Container
///
/// Implements a container that represents a game level.
class Stage : Container
{
	/// @protectedsection

	/// Pointer to the spec that defines how to initialize the stage 
	StageSpec* stageSpec;

	/// Factory to create this actor's children
	ActorFactory actorFactory;

	/// List of structs that holds precomputed information about the configuration of
	/// then entites that will populate the stage
	VirtualList stageActorDescriptions;

	/// Pivot node for streaming
	VirtualNode streamingHeadNode;

	/// List of listeners for actor loading
	VirtualList actorLoadingListeners;

	/// Index for streaming method to execute in the current game cycle
	uint16 streamingPhase;

	/// Amount of actor descriptions to check for streaming in entitis
	uint16 streamingAmplitude;

	/// Must keep track of the camera's focus actor in order to restore
	/// it when resuming the stage's owner state
	Actor focusActor;

	/// Flag to determine the direction of the stream in
	bool reverseStreaming;

	/// Cache of the camera's transformation for resuming the game
	Transformation cameraTransformation;

	/// @publicsection

	/// Class' constructor
	/// @param stageSpec: Specification that determines how to configure the stage
	void constructor(StageSpec* stageSpec);
	
	/// Process an event that the instance is listening for.
	/// @param eventFirer: ListenerObject that signals the event
	/// @param eventCode: Code of the firing event
	/// @return False if the listener has to be removed; true to keep it
	override bool onEvent(ListenerObject eventFirer, uint16 eventCode);

	/// Prepare to suspend this instance's logic.
	override void suspend();

	/// Prepare to resume this instance's logic.
	override void resume();

	/// Retrieve the stage's spec.
	/// @return Specification that determines how the stage was configured
	const StageSpec* getSpec();

	/// Retrieve the display unit's configuration for the stage.
	/// @return Display configuration struct
	DisplayUnitConfig getDisplayUnitConfig();

	/// Retrieve the display color configuration for the stage.
	/// @return Display color configuration struct
	DisplayColorConfig getDisplayColorConfig();

	/// Register the stage's spec actors in the streaming list
	void registerActors(VirtualList positionedActorsToIgnore);

	/// Register an event listener for the event when a new actor is instantiated.
	/// @param listener: Object that will be notified of event
	void addActorLoadingListener(ListenerObject listener);

	/// Spawn a new child and configure it with the provided positioned actor struct.
	/// @param positionedActor: Struct that defines which actor spec to use to configure the new child
	/// @param permanent: If true, the actor is not subject to the streaming
	/// @return The new child, owned by the stage (NULL if positionedActor is NULL or the actor could
	/// not be created)
	Actor spawnChildActor(const PositionedActor* const positionedActor, bool permanent);

	/// Destroy a stage's child.
	/// @param child: Actor to destroy
	void destroyChildActor(Actor child);
	
	/// Stream in or out actors within or outside the camera's range.
	/// @param complete: If true, the streaming will check all the actors in the list of specs
	bool stream(bool complete);
	
	/// Print the stage's state.
	/// @param x: Screen x coordinate where to print
	/// @param y: Screen y coordinate where to print
	void print(int32 x, int32 y);

	/// Reset the streaming state so the new cycle starts anew.
	virtual void resetStreaming();

	/// Configure the stage with the actors defined in its spec.
	/// @param positionedActorsToIgnore: List of positioned actor structs to register for streaming
	virtual void configure(VirtualList positionedActorsToIgnore);

	/// @privatesection

	/// These are not meant to be called externally. They are declared here
	/// because of the preprocessor's limitations for forward declarations
	/// in source files. Don't call these.
	bool unloadOutOfRangeActors(bool defer);
	bool loadInRangeActors(bool defer);
	bool updateActorFactory(bool defer);
	bool purgeActors(bool defer);
}

#endif
